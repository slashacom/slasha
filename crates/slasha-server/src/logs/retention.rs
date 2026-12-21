use std::{path::Path, time::Duration};

use chrono::NaiveDateTime;
use serde::Serialize;
use slasha_db::{DuckdbPool, repos::logs::LogsRepo};
use sysinfo::Disks;

const FIRST_RUN_DELAY: Duration = Duration::from_secs(300);
const PURGE_INTERVAL: Duration = Duration::from_secs(3600);
const SIZE_CHECK_INTERVAL: Duration = Duration::from_secs(600);
const PURGE_CHUNK_DAYS: i64 = 1;
const DEFAULT_RETENTION_DAYS: i64 = 14;
const DEFAULT_BUILD_RETENTION_DAYS: i64 = 90;
const DEFAULT_MAX_SIZE_MB: u64 = 2048;
const MIN_SIZE_MB: u64 = 256;
const KEEP_RECENT_HOURS: i64 = 1;

#[derive(Debug, Clone, Copy, Serialize)]
pub struct LogSettings {
    pub retention_days: i64,
    pub build_retention_days: i64,
    pub max_size_bytes: u64,
}

impl LogSettings {
    pub fn from_env(data_dir: &Path) -> Self {
        let retention_days = env_number("SLASHA_LOG_RETENTION_DAYS")
            .map(|days| days.max(1) as i64)
            .unwrap_or(DEFAULT_RETENTION_DAYS);
        let build_retention_days = env_number("SLASHA_BUILD_LOG_RETENTION_DAYS")
            .map(|days| days.max(1) as i64)
            .unwrap_or(DEFAULT_BUILD_RETENTION_DAYS)
            .max(retention_days);
        let max_size_mb = env_number("SLASHA_LOG_MAX_SIZE_MB")
            .unwrap_or_else(|| default_max_size_mb(data_dir))
            .max(MIN_SIZE_MB);

        Self {
            retention_days,
            build_retention_days,
            max_size_bytes: max_size_mb * 1024 * 1024,
        }
    }
}

pub fn spawn_log_retention(pool: DuckdbPool, settings: LogSettings) {
    tokio::spawn(async move {
        tokio::time::sleep(FIRST_RUN_DELAY).await;

        let mut size_tick = tokio::time::interval(SIZE_CHECK_INTERVAL);
        let mut last_purge: Option<tokio::time::Instant> = None;

        loop {
            size_tick.tick().await;

            let purge_due = last_purge.is_none_or(|at| at.elapsed() >= PURGE_INTERVAL);
            if purge_due {
                last_purge = Some(tokio::time::Instant::now());
                purge(&pool, settings).await;
            }

            enforce_size_cap(&pool, settings).await;
        }
    });
}

async fn purge(pool: &DuckdbPool, settings: LogSettings) {
    let now = chrono::Utc::now().naive_utc();
    let runtime_cutoff = now - chrono::Duration::days(settings.retention_days);
    let build_cutoff = now - chrono::Duration::days(settings.build_retention_days);

    let Some(oldest) = oldest_log(pool).await else {
        return;
    };

    let mut deleted = 0;
    let mut chunk_end = oldest + chrono::Duration::days(PURGE_CHUNK_DAYS);

    loop {
        let runtime = chunk_end.min(runtime_cutoff);
        let build = chunk_end.min(build_cutoff);

        match LogsRepo::purge(pool, runtime, build).await {
            Ok(count) => deleted += count,
            Err(err) => {
                tracing::error!(error = ?err, "failed to purge old logs");
                return;
            }
        }

        if chunk_end >= runtime_cutoff {
            break;
        }
        chunk_end += chrono::Duration::days(PURGE_CHUNK_DAYS);
        tokio::task::yield_now().await;
    }

    if deleted == 0 {
        return;
    }

    tracing::info!(deleted, "removed old log lines");
    if let Err(err) = LogsRepo::checkpoint(pool).await {
        tracing::warn!(error = ?err, "failed to checkpoint logs database");
    }
}

async fn enforce_size_cap(pool: &DuckdbPool, settings: LogSettings) {
    let Ok(before) = LogsRepo::used_bytes(pool).await else {
        return;
    };
    if before <= settings.max_size_bytes {
        return;
    }

    let keep_after = chrono::Utc::now().naive_utc() - chrono::Duration::hours(KEEP_RECENT_HOURS);
    let deleted = match LogsRepo::trim_oldest_day(pool, keep_after).await {
        Ok(count) => count,
        Err(err) => {
            tracing::error!(error = ?err, "failed to trim logs over the size limit");
            return;
        }
    };

    if let Err(err) = LogsRepo::checkpoint(pool).await {
        tracing::warn!(error = ?err, "failed to checkpoint logs database");
    }

    let after = LogsRepo::used_bytes(pool).await.unwrap_or(before);
    if deleted == 0 || after >= before {
        tracing::warn!(
            used_mb = after / 1024 / 1024,
            limit_mb = settings.max_size_bytes / 1024 / 1024,
            "log storage is over its size limit and removing old logs did not free space; raise SLASHA_LOG_MAX_SIZE_MB"
        );
        return;
    }

    tracing::info!(
        deleted,
        "removed the oldest day of logs to stay under the size limit"
    );
}

async fn oldest_log(pool: &DuckdbPool) -> Option<NaiveDateTime> {
    match LogsRepo::oldest_timestamp(pool).await {
        Ok(value) => value,
        Err(err) => {
            tracing::error!(error = ?err, "failed to read the oldest log line");
            None
        }
    }
}

fn env_number(name: &str) -> Option<u64> {
    std::env::var(name).ok()?.trim().parse().ok()
}

fn default_max_size_mb(data_dir: &Path) -> u64 {
    let disks = Disks::new_with_refreshed_list();
    let disk = disks
        .list()
        .iter()
        .filter(|disk| data_dir.starts_with(disk.mount_point()))
        .max_by_key(|disk| disk.mount_point().as_os_str().len());

    let Some(disk) = disk else {
        return DEFAULT_MAX_SIZE_MB;
    };

    let tenth_mb = disk.total_space() / 10 / 1024 / 1024;
    tenth_mb.min(DEFAULT_MAX_SIZE_MB)
}
