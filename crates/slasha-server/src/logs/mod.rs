mod follow;
pub mod parse;
pub mod retention;

use std::{
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use chrono::{NaiveDateTime, SubsecRound};
use dashmap::DashMap;
pub use follow::FollowMode;
use slasha_db::{
    DuckdbPool,
    models::logs::{LogLevel, LogPrefix, LogRecord, LogStream, ResourceKind},
    repos::logs::LogsRepo,
};
use tokio::sync::{broadcast, mpsc};

const RESOURCE_CHANNEL_CAPACITY: usize = 1024;
const APP_CHANNEL_CAPACITY: usize = 4096;
const BATCH_QUEUE_CAPACITY: usize = 100_000;
const BATCH_INTERVAL_MS: u64 = 100;
const MAX_BATCH_SIZE: usize = 2000;
const DROP_WARNING_INTERVAL: Duration = Duration::from_secs(60);

#[derive(Clone)]
pub struct LogBus {
    channels: Arc<DashMap<String, broadcast::Sender<LogRecord>>>,
    app_channels: Arc<DashMap<String, broadcast::Sender<LogRecord>>>,
    batch_tx: mpsc::Sender<LogRecord>,
    dropped: Arc<AtomicU64>,
    followers: follow::Followers,
    pool: DuckdbPool,
}

#[derive(Clone)]
pub struct LogWriter {
    bus: LogBus,
    pub resource_kind: ResourceKind,
    pub resource_id: String,
    pub app_id: Option<String>,
    pub prefix: Option<LogPrefix>,
}

impl LogBus {
    pub fn new(pool: DuckdbPool) -> Self {
        let (batch_tx, batch_rx) = mpsc::channel(BATCH_QUEUE_CAPACITY);
        let bus = Self {
            channels: Arc::new(DashMap::new()),
            app_channels: Arc::new(DashMap::new()),
            batch_tx,
            dropped: Arc::new(AtomicU64::new(0)),
            followers: follow::Followers::default(),
            pool: pool.clone(),
        };

        Self::spawn_flusher(pool, batch_rx, bus.dropped.clone());
        bus
    }

    pub fn writer(&self, resource_kind: ResourceKind, resource_id: impl Into<String>) -> LogWriter {
        LogWriter {
            bus: self.clone(),
            resource_kind,
            resource_id: resource_id.into(),
            app_id: None,
            prefix: Some(LogPrefix::System),
        }
    }

    pub fn publish(&self, record: LogRecord) {
        send_live(&self.channels, &record.resource_id, &record);

        if let Some(app_id) = &record.app_id {
            send_live(&self.app_channels, app_id, &record);
        }

        if self.batch_tx.try_send(record).is_err() {
            self.dropped.fetch_add(1, Ordering::Relaxed);
        }
    }

    pub fn subscribe(&self, resource_id: &str) -> broadcast::Receiver<LogRecord> {
        subscribe_to(&self.channels, resource_id, RESOURCE_CHANNEL_CAPACITY)
    }

    pub fn subscribe_app(&self, app_id: &str) -> broadcast::Receiver<LogRecord> {
        subscribe_to(&self.app_channels, app_id, APP_CHANNEL_CAPACITY)
    }

    pub fn remove(&self, resource_id: &str) {
        self.channels.remove(resource_id);
    }

    pub fn pool(&self) -> &DuckdbPool {
        &self.pool
    }

    fn spawn_flusher(pool: DuckdbPool, mut rx: mpsc::Receiver<LogRecord>, dropped: Arc<AtomicU64>) {
        tokio::spawn(async move {
            let mut interval = tokio::time::interval(Duration::from_millis(BATCH_INTERVAL_MS));
            let mut buffer = Vec::with_capacity(MAX_BATCH_SIZE);
            let mut last_drop_warning = tokio::time::Instant::now();

            loop {
                tokio::select! {
                    _ = interval.tick() => {
                        flush(&pool, &mut buffer).await;

                        if last_drop_warning.elapsed() >= DROP_WARNING_INTERVAL {
                            last_drop_warning = tokio::time::Instant::now();
                            let count = dropped.swap(0, Ordering::Relaxed);
                            if count > 0 {
                                tracing::warn!(count, "log queue was full, dropped log lines");
                            }
                        }
                    }

                    item = rx.recv() => {
                        let Some(record) = item else {
                            flush(&pool, &mut buffer).await;
                            break;
                        };

                        buffer.push(record);
                        if buffer.len() >= MAX_BATCH_SIZE {
                            flush(&pool, &mut buffer).await;
                        }
                    }
                }
            }
        });
    }
}

impl LogWriter {
    pub fn app_id(mut self, app_id: impl Into<String>) -> Self {
        self.app_id = Some(app_id.into());
        self
    }

    pub fn prefix(mut self, prefix: LogPrefix) -> Self {
        self.prefix = Some(prefix);
        self
    }

    pub fn stdout(&self, message: impl Into<String>) {
        self.emit(LogStream::Stdout, message.into(), None, None);
    }

    pub fn stderr(&self, message: impl Into<String>) {
        self.emit(LogStream::Stderr, message.into(), None, None);
    }

    pub fn follow(
        &self,
        docker: bollard::Docker,
        container: impl Into<String>,
        mode: FollowMode,
    ) -> Option<tokio::task::JoinHandle<()>> {
        self.bus
            .followers
            .follow(self.clone(), docker, container.into(), mode)
    }

    pub(crate) fn emit(
        &self,
        stream: LogStream,
        message: String,
        timestamp: Option<NaiveDateTime>,
        level: Option<LogLevel>,
    ) {
        let message = parse::clean_message(&message);
        let level = level.or_else(|| parse::detect_level(&message, stream));
        let timestamp = timestamp
            .unwrap_or_else(|| chrono::Utc::now().naive_utc())
            .trunc_subsecs(6);

        let record = LogRecord {
            id: uuid::Uuid::now_v7().to_string(),
            timestamp,
            resource_kind: self.resource_kind,
            resource_id: self.resource_id.clone(),
            app_id: self.app_id.clone(),
            prefix: self.prefix.clone(),
            stream,
            message,
            level,
        };

        self.bus.publish(record);
    }
}

fn send_live(
    channels: &DashMap<String, broadcast::Sender<LogRecord>>,
    key: &str,
    record: &LogRecord,
) {
    let Some(entry) = channels.get(key) else {
        return;
    };

    if entry.value().receiver_count() > 0 {
        let _ = entry.value().send(record.clone());
        return;
    }

    drop(entry);
    channels.remove_if(key, |_, tx| tx.receiver_count() == 0);
}

fn subscribe_to(
    channels: &DashMap<String, broadcast::Sender<LogRecord>>,
    key: &str,
    capacity: usize,
) -> broadcast::Receiver<LogRecord> {
    channels
        .entry(key.to_string())
        .or_insert_with(|| broadcast::channel(capacity).0)
        .subscribe()
}

async fn flush(pool: &DuckdbPool, buffer: &mut Vec<LogRecord>) {
    if buffer.is_empty() {
        return;
    }

    let batch = std::mem::take(buffer);
    if let Err(err) = LogsRepo::insert_batch(pool, batch).await {
        tracing::error!(error = ?err, "failed to insert log batch to duckdb");
    }
}
