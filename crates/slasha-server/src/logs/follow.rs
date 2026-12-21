use std::{
    sync::{
        Arc,
        atomic::{AtomicU64, Ordering},
    },
    time::Duration,
};

use bollard::{Docker, container::LogOutput, query_parameters::LogsOptionsBuilder};
use chrono::{NaiveDateTime, SubsecRound};
use dashmap::{DashMap, mapref::entry::Entry};
use futures_util::StreamExt;
use slasha_db::{
    logs::{LogLevel, LogStream},
    repos::logs::{LogPosition, LogsRepo},
};
use tokio::{sync::Notify, task::JoinHandle, time::Instant};

use super::LogWriter;

const HOLD_DURATION: Duration = Duration::from_millis(300);
const MAX_PARTIAL_BYTES: usize = 64 * 1024;
const MAX_JOINED_BYTES: usize = 16 * 1024;
const MAX_JOINED_LINES: usize = 200;
const BUDGET_WINDOW: Duration = Duration::from_secs(60);
const BUDGET_BYTES: usize = 5 * 1024 * 1024;
const LINE_OVERHEAD_BYTES: usize = 64;
const START_LOOKBACK_SECS: i64 = 1;
const MAX_FUTURE_SKEW_SECS: i64 = 300;
const MIN_BACKOFF: Duration = Duration::from_secs(1);
const MAX_BACKOFF: Duration = Duration::from_secs(30);
const EXITED_POLL: Duration = Duration::from_secs(5);
const EXITED_POLLS: u32 = 12;
const HEALTHY_STREAM: Duration = Duration::from_secs(10);

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FollowMode {
    Fresh,
    Restarted,
    Resume,
    Once,
}

#[derive(Clone, Default)]
pub struct Followers {
    entries: Arc<DashMap<String, Follower>>,
    generation: Arc<AtomicU64>,
}

struct Follower {
    generation: u64,
    handle: JoinHandle<()>,
    wake: Arc<Notify>,
}

enum Start {
    Beginning,
    Container,
    Stored,
}

impl Followers {
    pub fn follow(
        &self,
        writer: LogWriter,
        docker: Docker,
        container: String,
        mode: FollowMode,
    ) -> Option<JoinHandle<()>> {
        if mode == FollowMode::Once {
            let wake = Arc::new(Notify::new());
            return Some(tokio::spawn(run(
                writer,
                docker,
                container,
                Start::Beginning,
                true,
                wake,
            )));
        }

        let entry = self.entries.entry(container.clone());
        if let Entry::Occupied(existing) = &entry
            && !existing.get().handle.is_finished()
        {
            existing.get().wake.notify_one();
            return None;
        }

        let start = match mode {
            FollowMode::Resume => Start::Stored,
            FollowMode::Fresh | FollowMode::Restarted | FollowMode::Once => Start::Container,
        };

        let generation = self.generation.fetch_add(1, Ordering::Relaxed);
        let wake = Arc::new(Notify::new());
        let entries = self.entries.clone();
        let task_wake = wake.clone();

        let handle = tokio::spawn(async move {
            run(writer, docker, container.clone(), start, false, task_wake).await;
            entries.remove_if(&container, |_, entry| entry.generation == generation);
        });

        entry.insert(Follower {
            generation,
            handle,
            wake,
        });

        None
    }
}

async fn run(
    writer: LogWriter,
    docker: Docker,
    container: String,
    start: Start,
    once: bool,
    wake: Arc<Notify>,
) {
    let mut last_ts = match start {
        Start::Beginning => None,
        Start::Container => container_started_at(&docker, &container).await,
        Start::Stored => match stored_position(&writer).await {
            Some(ts) => Some(ts),
            None => container_started_at(&docker, &container).await,
        },
    };
    let mut assembler = Assembler::new(writer);
    let mut backoff = MIN_BACKOFF;

    loop {
        let started = Instant::now();
        let failed = stream_once(&docker, &container, &mut assembler, &mut last_ts).await;
        assembler.flush_all();

        if once {
            return;
        }

        if started.elapsed() >= HEALTHY_STREAM {
            backoff = MIN_BACKOFF;
        }

        match wait_until_running(&docker, &container, &wake).await {
            Wait::Gone => return,
            Wait::Running if failed || started.elapsed() < HEALTHY_STREAM => {
                sleep_or_wake(&wake, &mut backoff).await
            }
            Wait::Running => tokio::time::sleep(Duration::from_millis(250)).await,
            Wait::Unreachable => sleep_or_wake(&wake, &mut backoff).await,
        }
    }
}

async fn stream_once(
    docker: &Docker,
    container: &str,
    assembler: &mut Assembler,
    last_ts: &mut Option<NaiveDateTime>,
) -> bool {
    let mut options = LogsOptionsBuilder::new()
        .follow(true)
        .stdout(true)
        .stderr(true)
        .timestamps(true);
    if let Some(ts) = *last_ts {
        options = options.since(ts.and_utc().timestamp() as i32);
    }

    let mut stream = docker.logs(container, Some(options.build()));
    let floor = *last_ts;

    loop {
        let deadline = assembler.next_deadline();
        let item = tokio::select! {
            item = stream.next() => item,
            _ = sleep_until(deadline) => {
                assembler.flush_due();
                continue;
            }
        };

        match item {
            Some(Ok(LogOutput::StdOut { message } | LogOutput::Console { message })) => {
                assembler.push(LogStream::Stdout, &message, floor, last_ts);
            }
            Some(Ok(LogOutput::StdErr { message })) => {
                assembler.push(LogStream::Stderr, &message, floor, last_ts);
            }
            Some(Ok(LogOutput::StdIn { .. })) => {}
            Some(Err(err)) => {
                tracing::debug!(container, error = ?err, "container log stream ended with an error");
                return true;
            }
            None => return false,
        }
    }
}

enum Wait {
    Running,
    Gone,
    Unreachable,
}

async fn wait_until_running(docker: &Docker, container: &str, wake: &Notify) -> Wait {
    for _ in 0..=EXITED_POLLS {
        match docker.inspect_container(container, None).await {
            Ok(info) => {
                let state = info.state.unwrap_or_default();
                if state.running == Some(true) || state.restarting == Some(true) {
                    return Wait::Running;
                }
            }
            Err(bollard::errors::Error::DockerResponseServerError {
                status_code: 404, ..
            }) => {
                return Wait::Gone;
            }
            Err(_) => return Wait::Unreachable,
        }

        tokio::select! {
            _ = tokio::time::sleep(EXITED_POLL) => {}
            _ = wake.notified() => {}
        }
    }

    Wait::Gone
}

async fn sleep_or_wake(wake: &Notify, backoff: &mut Duration) {
    tokio::select! {
        _ = tokio::time::sleep(*backoff) => {}
        _ = wake.notified() => {}
    }
    *backoff = (*backoff * 2).min(MAX_BACKOFF);
}

async fn sleep_until(deadline: Option<Instant>) {
    match deadline {
        Some(deadline) => tokio::time::sleep_until(deadline).await,
        None => std::future::pending().await,
    }
}

async fn container_started_at(docker: &Docker, container: &str) -> Option<NaiveDateTime> {
    let info = docker.inspect_container(container, None).await.ok()?;
    let started_at = info.state?.started_at?;
    let parsed = chrono::DateTime::parse_from_rfc3339(&started_at).ok()?;
    Some(parsed.naive_utc() - chrono::Duration::seconds(START_LOOKBACK_SECS))
}

async fn stored_position(writer: &LogWriter) -> Option<NaiveDateTime> {
    let position = LogPosition {
        resource_id: writer.resource_id.clone(),
        prefix: writer.prefix.as_ref().map(ToString::to_string),
    };

    match LogsRepo::last_timestamps(writer.bus.pool(), vec![position]).await {
        Ok(values) => values.into_iter().next().flatten(),
        Err(err) => {
            tracing::warn!(error = ?err, "failed to read last log position");
            None
        }
    }
}

struct Pending {
    timestamp: NaiveDateTime,
    text: String,
}

struct Held {
    timestamp: NaiveDateTime,
    text: String,
    lines: usize,
    traceback_open: bool,
    deadline: Instant,
}

struct StreamState {
    pending: Option<Pending>,
    held: Option<Held>,
}

struct Budget {
    window_start: Instant,
    used: usize,
    dropped: u64,
}

struct Assembler {
    writer: LogWriter,
    stdout: StreamState,
    stderr: StreamState,
    budget: Budget,
}

impl Assembler {
    fn new(writer: LogWriter) -> Self {
        Self {
            writer,
            stdout: StreamState::new(),
            stderr: StreamState::new(),
            budget: Budget {
                window_start: Instant::now(),
                used: 0,
                dropped: 0,
            },
        }
    }

    fn state(&mut self, stream: LogStream) -> &mut StreamState {
        match stream {
            LogStream::Stdout => &mut self.stdout,
            LogStream::Stderr => &mut self.stderr,
        }
    }

    fn push(
        &mut self,
        stream: LogStream,
        bytes: &[u8],
        floor: Option<NaiveDateTime>,
        last_ts: &mut Option<NaiveDateTime>,
    ) {
        let text = String::from_utf8_lossy(bytes);

        for segment in text.split_inclusive('\n') {
            let (timestamp, body) = split_timestamp(segment);
            let complete = body.ends_with('\n');
            let body = body.trim_end_matches(['\n', '\r']);

            let state = self.state(stream);
            let (timestamp, line) = match state.pending.take() {
                Some(mut pending) => {
                    if pending.text.len() < MAX_PARTIAL_BYTES {
                        pending.text.push_str(body);
                    }
                    (pending.timestamp, pending.text)
                }
                None => (timestamp, body.to_string()),
            };

            if !complete {
                state.pending = Some(Pending {
                    timestamp,
                    text: line,
                });
                continue;
            }

            if floor.is_some_and(|floor| timestamp.trunc_subsecs(6) <= floor) {
                continue;
            }
            if last_ts.is_none_or(|last| timestamp > last) {
                *last_ts = Some(timestamp);
            }

            self.accept(stream, timestamp, line);
        }
    }

    fn accept(&mut self, stream: LogStream, timestamp: NaiveDateTime, line: String) {
        let state = self.state(stream);

        if let Some(held) = state.held.as_mut()
            && held.can_join(&line)
        {
            held.traceback_open = held.traceback_open && starts_with_whitespace(&line);
            held.text.push('\n');
            held.text.push_str(&line);
            held.lines += 1;
            held.deadline = Instant::now() + HOLD_DURATION;
            return;
        }

        let previous = state.held.replace(Held {
            timestamp,
            traceback_open: line.starts_with("Traceback (most recent call last)"),
            text: line,
            lines: 1,
            deadline: Instant::now() + HOLD_DURATION,
        });

        if let Some(previous) = previous {
            self.send(stream, previous);
        }
    }

    fn next_deadline(&self) -> Option<Instant> {
        let stdout = self.stdout.held.as_ref().map(|held| held.deadline);
        let stderr = self.stderr.held.as_ref().map(|held| held.deadline);

        match (stdout, stderr) {
            (Some(a), Some(b)) => Some(a.min(b)),
            (a, b) => a.or(b),
        }
    }

    fn flush_due(&mut self) {
        let now = Instant::now();
        for stream in [LogStream::Stdout, LogStream::Stderr] {
            let due = self
                .state(stream)
                .held
                .as_ref()
                .is_some_and(|held| held.deadline <= now);
            if !due {
                continue;
            }
            if let Some(held) = self.state(stream).held.take() {
                self.send(stream, held);
            }
        }
    }

    fn flush_all(&mut self) {
        for stream in [LogStream::Stdout, LogStream::Stderr] {
            let state = self.state(stream);
            let pending = state.pending.take();
            let held = state.held.take();

            if let Some(held) = held {
                self.send(stream, held);
            }
            if let Some(pending) = pending {
                self.send(
                    stream,
                    Held {
                        timestamp: pending.timestamp,
                        text: pending.text,
                        lines: 1,
                        traceback_open: false,
                        deadline: Instant::now(),
                    },
                );
            }
        }
        self.report_drops();
    }

    fn send(&mut self, stream: LogStream, held: Held) {
        if self.budget.window_start.elapsed() >= BUDGET_WINDOW {
            self.report_drops();
            self.budget.window_start = Instant::now();
            self.budget.used = 0;
        }

        let cost = held.text.len() + LINE_OVERHEAD_BYTES;
        if self.budget.used + cost > BUDGET_BYTES {
            self.budget.dropped += 1;
            return;
        }
        self.budget.used += cost;

        self.writer
            .emit(stream, held.text, Some(held.timestamp), None);
    }

    fn report_drops(&mut self) {
        let dropped = std::mem::take(&mut self.budget.dropped);
        if dropped == 0 {
            return;
        }

        let source = self
            .writer
            .prefix
            .as_ref()
            .map(ToString::to_string)
            .unwrap_or_else(|| "this container".to_string());
        self.writer.emit(
            LogStream::Stderr,
            format!(
                "Slasha dropped {dropped} log lines from {source} because it wrote more than 5 MB in a minute"
            ),
            None,
            Some(LogLevel::Warn),
        );
    }
}

impl StreamState {
    fn new() -> Self {
        Self {
            pending: None,
            held: None,
        }
    }
}

impl Held {
    fn can_join(&self, line: &str) -> bool {
        if self.lines >= MAX_JOINED_LINES || self.text.len() + line.len() > MAX_JOINED_BYTES {
            return false;
        }
        if line.is_empty() || line.starts_with('{') || self.text.starts_with('{') {
            return false;
        }
        if starts_with_whitespace(line) {
            return true;
        }
        if line.starts_with("Caused by:") || is_more_frames(line) {
            return true;
        }

        self.traceback_open && is_exception_line(line)
    }
}

fn starts_with_whitespace(line: &str) -> bool {
    line.starts_with(' ') || line.starts_with('\t')
}

fn is_more_frames(line: &str) -> bool {
    let Some(rest) = line.strip_prefix("... ") else {
        return false;
    };
    rest.trim_end().ends_with(" more")
}

fn is_exception_line(line: &str) -> bool {
    let name = line.split(':').next().unwrap_or_default();
    !name.is_empty()
        && name
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '.')
}

fn split_timestamp(segment: &str) -> (NaiveDateTime, &str) {
    let now = chrono::Utc::now().naive_utc();

    let Some((head, rest)) = segment.split_once(' ') else {
        return (now, segment);
    };

    let Ok(parsed) = chrono::DateTime::parse_from_rfc3339(head) else {
        return (now, segment);
    };

    let timestamp = parsed.naive_utc();
    if timestamp > now + chrono::Duration::seconds(MAX_FUTURE_SKEW_SECS) {
        return (now, rest);
    }

    (timestamp, rest)
}
