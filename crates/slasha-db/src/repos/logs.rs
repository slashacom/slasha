use std::time::Duration;

use chrono::NaiveDateTime;
use duckdb::{Connection, ToSql, params};
use tokio::sync::{Mutex, Semaphore, mpsc};

use crate::{
    connection::DuckdbPool,
    error::{DbError, DbResult},
    models::logs::{LogLevel, LogPrefix, LogRecord, LogStream, ResourceKind},
};

const READ_TIMEOUT: Duration = Duration::from_secs(15);
const CONTEXT_WINDOW_SECS: i64 = 3600;
const RESUME_WINDOW_DAYS: i64 = 30;
const BUILD_CONDITION: &str = "(resource_kind = 'deployment' AND coalesce(prefix, '') = 'system')";
const COLUMNS: &str =
    "id, timestamp, resource_kind, resource_id, app_id, prefix, stream, message, level";

static READ_PERMITS: Semaphore = Semaphore::const_new(3);
static DOWNLOAD_PERMITS: Semaphore = Semaphore::const_new(2);
const DOWNLOAD_SEND_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);
static DELETE_LOCK: Mutex<()> = Mutex::const_new(());

pub struct LogsRepo;

#[derive(Debug, Clone)]
pub enum LogScope {
    App(String),
    Resource(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogProcess {
    Web,
    Worker,
    Build,
}

#[derive(Debug, Clone)]
pub enum LogSource {
    Process(LogProcess),
    Resources(Vec<String>),
}

#[derive(Debug, Clone)]
pub enum LogTerm {
    Text {
        value: String,
        negate: bool,
    },
    Field {
        key: String,
        op: FieldOp,
        value: String,
        negate: bool,
    },
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FieldOp {
    Eq,
    Gt,
    Gte,
    Lt,
    Lte,
}

impl FieldOp {
    fn sql(self) -> &'static str {
        match self {
            Self::Eq => "=",
            Self::Gt => ">",
            Self::Gte => ">=",
            Self::Lt => "<",
            Self::Lte => "<=",
        }
    }

    fn compare(self, left: f64, right: f64) -> bool {
        match self {
            Self::Eq => left == right,
            Self::Gt => left > right,
            Self::Gte => left >= right,
            Self::Lt => left < right,
            Self::Lte => left <= right,
        }
    }
}

#[derive(Debug, Clone)]
pub struct LogFilter {
    pub scope: LogScope,
    pub resource_ids: Option<Vec<String>>,
    pub process: Option<LogProcess>,
    pub sources: Vec<LogSource>,
    pub exclude_sources: bool,
    pub min_level: Option<LogLevel>,
    pub terms: Vec<LogTerm>,
    pub stream: Option<LogStream>,
    pub prefix: Option<String>,
    pub resource_kind: Option<ResourceKind>,
    pub since: Option<NaiveDateTime>,
    pub until: Option<NaiveDateTime>,
}

#[derive(Debug, Clone)]
pub enum LogCursor {
    Before(NaiveDateTime, Option<String>),
    After(NaiveDateTime, Option<String>),
}

#[derive(Debug, Clone)]
pub struct LogPage {
    pub logs: Vec<LogRecord>,
    pub has_more: bool,
}

#[derive(Debug, Clone, Copy)]
pub struct VolumeBucket {
    pub at: i64,
    pub total: i64,
    pub warn: i64,
    pub error: i64,
}

#[derive(Debug, Clone)]
pub struct LogContext {
    pub before: Vec<LogRecord>,
    pub after: Vec<LogRecord>,
}

pub struct LogPosition {
    pub resource_id: String,
    pub prefix: Option<String>,
}

type SqlParams = Vec<Box<dyn ToSql + Send>>;

impl LogFilter {
    pub fn new(scope: LogScope) -> Self {
        Self {
            scope,
            resource_ids: None,
            process: None,
            sources: Vec::new(),
            exclude_sources: false,
            min_level: None,
            terms: Vec::new(),
            stream: None,
            prefix: None,
            resource_kind: None,
            since: None,
            until: None,
        }
    }

    pub fn matches(&self, record: &LogRecord) -> bool {
        let scope_matches = match &self.scope {
            LogScope::App(app_id) => record.app_id.as_deref() == Some(app_id.as_str()),
            LogScope::Resource(id) => record.resource_id == *id,
        };
        if !scope_matches {
            return false;
        }

        if let Some(ids) = &self.resource_ids
            && !ids.contains(&record.resource_id)
        {
            return false;
        }

        let prefix = record
            .prefix
            .as_ref()
            .map(ToString::to_string)
            .unwrap_or_default();
        let is_build = record.resource_kind == ResourceKind::Deployment && prefix == "system";
        let process_matches = |process: LogProcess| match process {
            LogProcess::Web => prefix.starts_with("web."),
            LogProcess::Worker => prefix.starts_with("worker."),
            LogProcess::Build => is_build,
        };
        if self
            .process
            .is_some_and(|process| !process_matches(process))
        {
            return false;
        }

        if !self.sources.is_empty() {
            let source_matches = self.sources.iter().any(|source| match source {
                LogSource::Process(process) => process_matches(*process),
                LogSource::Resources(ids) => ids.contains(&record.resource_id),
            });
            if source_matches == self.exclude_sources {
                return false;
            }
        }

        if let Some(min_level) = self.min_level
            && !record.level.is_some_and(|level| level >= min_level)
        {
            return false;
        }

        if self.stream.is_some_and(|stream| stream != record.stream) {
            return false;
        }

        if let Some(wanted) = &self.prefix
            && !prefix.to_lowercase().starts_with(&wanted.to_lowercase())
        {
            return false;
        }

        if self
            .resource_kind
            .is_some_and(|kind| kind != record.resource_kind)
        {
            return false;
        }

        let message = record.message.to_lowercase();
        let json = parse_json_object(&record.message);

        self.terms.iter().all(|term| match term {
            LogTerm::Text { value, negate } => message.contains(&value.to_lowercase()) != *negate,
            LogTerm::Field {
                key,
                op,
                value,
                negate,
            } => {
                let field = match &json {
                    Some(object) => json_field(object, key),
                    None => logfmt_field(&record.message, key),
                };
                let found = field.is_some_and(|field| match op {
                    FieldOp::Eq => field.eq_ignore_ascii_case(value),
                    _ => match (field.parse::<f64>(), value.parse::<f64>()) {
                        (Ok(left), Ok(right)) => op.compare(left, right),
                        _ => false,
                    },
                });
                found != *negate
            }
        })
    }

    fn to_sql(&self) -> (String, SqlParams) {
        let mut conditions: Vec<String> = Vec::new();
        let mut params: SqlParams = Vec::new();

        match &self.scope {
            LogScope::App(app_id) => {
                conditions.push("app_id = ?".into());
                params.push(Box::new(app_id.clone()));
            }
            LogScope::Resource(id) => {
                conditions.push("resource_id = ?".into());
                params.push(Box::new(id.clone()));
            }
        }

        if let Some(ids) = &self.resource_ids {
            if ids.is_empty() {
                conditions.push("FALSE".into());
            } else {
                let placeholders = vec!["?"; ids.len()].join(", ");
                conditions.push(format!("resource_id IN ({placeholders})"));
                for id in ids {
                    params.push(Box::new(id.clone()));
                }
            }
        }

        if let Some(process) = self.process {
            conditions.push(process_condition(process));
        }

        if !self.sources.is_empty() {
            let mut alternatives = Vec::new();
            for source in &self.sources {
                match source {
                    LogSource::Process(process) => alternatives.push(process_condition(*process)),
                    LogSource::Resources(ids) if ids.is_empty() => {
                        alternatives.push("FALSE".into())
                    }
                    LogSource::Resources(ids) => {
                        let placeholders = vec!["?"; ids.len()].join(", ");
                        alternatives.push(format!("resource_id IN ({placeholders})"));
                        for id in ids {
                            params.push(Box::new(id.clone()));
                        }
                    }
                }
            }
            let condition = alternatives.join(" OR ");
            conditions.push(negated(&condition, self.exclude_sources));
        }

        if let Some(level) = self.min_level {
            conditions.push("level >= ?".into());
            params.push(Box::new(level.number()));
        }

        if let Some(stream) = self.stream {
            conditions.push("stream = ?".into());
            params.push(Box::new(stream.to_string()));
        }

        if let Some(prefix) = &self.prefix {
            conditions.push("prefix ILIKE ? ESCAPE '\\'".into());
            params.push(Box::new(format!("{}%", escape_like(prefix))));
        }

        if let Some(kind) = self.resource_kind {
            conditions.push("resource_kind = ?".into());
            params.push(Box::new(kind.to_string()));
        }

        if let Some(since) = self.since {
            conditions.push("timestamp >= ?".into());
            params.push(Box::new(since));
        }

        if let Some(until) = self.until {
            conditions.push("timestamp <= ?".into());
            params.push(Box::new(until));
        }

        for term in &self.terms {
            match term {
                LogTerm::Text { value, negate } => {
                    let condition = "contains(lower(message), lower(?))";
                    conditions.push(negated(condition, *negate));
                    params.push(Box::new(value.clone()));
                }
                LogTerm::Field {
                    key,
                    op: FieldOp::Eq,
                    value,
                    negate,
                } => {
                    let condition = "CASE WHEN starts_with(message, '{') \
                         THEN regexp_matches(message, ?) ELSE regexp_matches(message, ?) END";
                    conditions.push(negated(condition, *negate));
                    params.push(Box::new(json_field_pattern(key, value)));
                    params.push(Box::new(logfmt_field_pattern(key, value)));
                }
                LogTerm::Field {
                    key,
                    op,
                    value,
                    negate,
                } => {
                    let condition = format!(
                        "TRY_CAST(nullif(CASE WHEN starts_with(message, '{{') \
                         THEN regexp_extract(message, ?, 1) ELSE regexp_extract(message, ?, 1) END, '') \
                         AS DOUBLE) {} ?",
                        op.sql()
                    );
                    conditions.push(negated(&condition, *negate));
                    let key = escape_regex(key);
                    params.push(Box::new(format!(
                        r#"(?i)"{key}"\s*:\s*"?(-?[0-9]+(?:\.[0-9]+)?)"#
                    )));
                    params.push(Box::new(format!(
                        r#"(?i)(?:^|\s){key}="?(-?[0-9]+(?:\.[0-9]+)?)"#
                    )));
                    params.push(Box::new(value.parse::<f64>().unwrap_or(f64::NAN)));
                }
            }
        }

        (conditions.join(" AND "), params)
    }
}

impl LogsRepo {
    pub async fn insert_batch(pool: &DuckdbPool, records: Vec<LogRecord>) -> DbResult<()> {
        if records.is_empty() {
            return Ok(());
        }

        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let conn = pool.get()?;
            append_records(&conn, &records)
        })
        .await?
    }

    pub async fn list(
        pool: &DuckdbPool,
        filter: LogFilter,
        cursor: Option<LogCursor>,
        limit: usize,
    ) -> DbResult<LogPage> {
        run_read(pool, move |conn| {
            let (mut where_clause, mut params) = filter.to_sql();
            let ascending = matches!(cursor, Some(LogCursor::After(..)));

            match cursor {
                Some(LogCursor::Before(ts, id)) => {
                    push_cursor(&mut where_clause, &mut params, "<", ts, id);
                }
                Some(LogCursor::After(ts, id)) => {
                    push_cursor(&mut where_clause, &mut params, ">", ts, id);
                }
                None => {}
            }

            let order = if ascending { "ASC" } else { "DESC" };
            let sql = format!(
                "SELECT {COLUMNS} FROM logs WHERE {where_clause} \
                 ORDER BY timestamp {order}, id {order} LIMIT ?"
            );
            params.push(Box::new((limit + 1) as i64));

            let mut logs = query_records(conn, &sql, &params)?;
            let has_more = logs.len() > limit;
            logs.truncate(limit);

            if !ascending {
                logs.reverse();
            }

            Ok(LogPage { logs, has_more })
        })
        .await
    }

    pub async fn stream(
        pool: &DuckdbPool,
        filter: LogFilter,
        max_rows: usize,
        tx: mpsc::Sender<LogRecord>,
    ) -> DbResult<()> {
        let pool = pool.clone();
        let _permit = DOWNLOAD_PERMITS.try_acquire().map_err(|_| {
            DbError::PreconditionFailed(
                "Another log download is running. Try again in a moment.".into(),
            )
        })?;
        let runtime = tokio::runtime::Handle::current();

        tokio::task::spawn_blocking(move || {
            let conn = pool.get()?;
            let (where_clause, mut params) = filter.to_sql();
            let sql = format!(
                "SELECT {COLUMNS} FROM logs WHERE {where_clause} \
                 ORDER BY timestamp ASC, id ASC LIMIT ?"
            );
            params.push(Box::new(max_rows as i64));

            let mut stmt = conn.prepare(&sql)?;
            let mut rows = stmt.query(duckdb::params_from_iter(param_refs(&params)))?;
            while let Some(row) = rows.next()? {
                let record = map_row(row)?;
                let sent =
                    runtime.block_on(tokio::time::timeout(DOWNLOAD_SEND_TIMEOUT, tx.send(record)));
                if !matches!(sent, Ok(Ok(()))) {
                    break;
                }
            }

            Ok(())
        })
        .await?
    }

    pub async fn volume(
        pool: &DuckdbPool,
        filter: LogFilter,
        bucket_secs: i64,
    ) -> DbResult<Vec<VolumeBucket>> {
        run_read(pool, move |conn| {
            let (where_clause, filter_params) = filter.to_sql();
            let sql = format!(
                "SELECT (epoch_ms(timestamp) // (? * 1000)) * ? AS bucket_at, \
                    count(*) AS total, \
                    count(*) FILTER (WHERE level >= 13 AND level < 17) AS warn, \
                    count(*) FILTER (WHERE level >= 17) AS error \
                 FROM logs WHERE {where_clause} GROUP BY bucket_at ORDER BY bucket_at"
            );

            let mut params: SqlParams = vec![Box::new(bucket_secs), Box::new(bucket_secs)];
            params.extend(filter_params);

            let mut stmt = conn.prepare(&sql)?;
            let rows = stmt.query_map(duckdb::params_from_iter(param_refs(&params)), |row| {
                Ok(VolumeBucket {
                    at: row.get(0)?,
                    total: row.get(1)?,
                    warn: row.get(2)?,
                    error: row.get(3)?,
                })
            })?;

            Ok(rows.collect::<Result<Vec<_>, _>>()?)
        })
        .await
    }

    pub async fn context(
        pool: &DuckdbPool,
        scope: LogScope,
        resource_id: String,
        prefix: Option<String>,
        timestamp: NaiveDateTime,
        id: String,
        size: usize,
    ) -> DbResult<LogContext> {
        run_read(pool, move |conn| {
            let window = chrono::Duration::seconds(CONTEXT_WINDOW_SECS);
            let (scope_condition, scope_value) = match scope {
                LogScope::App(app_id) => ("app_id = ?", app_id),
                LogScope::Resource(id) => ("resource_id = ?", id),
            };

            let fetch = |comparison: &str, order: &str, bound: NaiveDateTime| {
                let time_bound = if comparison == "<" { ">=" } else { "<=" };
                let sql = format!(
                    "SELECT {COLUMNS} FROM logs \
                     WHERE {scope_condition} AND resource_id = ? AND prefix IS NOT DISTINCT FROM ? \
                     AND timestamp {time_bound} ? \
                     AND (timestamp {comparison} ? OR (timestamp = ? AND id {comparison} ?)) \
                     ORDER BY timestamp {order}, id {order} LIMIT ?"
                );
                let params: SqlParams = vec![
                    Box::new(scope_value.clone()),
                    Box::new(resource_id.clone()),
                    Box::new(prefix.clone()),
                    Box::new(bound),
                    Box::new(timestamp),
                    Box::new(timestamp),
                    Box::new(id.clone()),
                    Box::new(size as i64),
                ];
                query_records(conn, &sql, &params)
            };

            let mut before = fetch("<", "DESC", timestamp - window)?;
            before.reverse();
            let after = fetch(">", "ASC", timestamp + window)?;

            Ok(LogContext { before, after })
        })
        .await
    }

    pub async fn last_timestamps(
        pool: &DuckdbPool,
        positions: Vec<LogPosition>,
    ) -> DbResult<Vec<Option<NaiveDateTime>>> {
        if positions.is_empty() {
            return Ok(Vec::new());
        }

        run_read(pool, move |conn| {
            let since = chrono::Utc::now().naive_utc() - chrono::Duration::days(RESUME_WINDOW_DAYS);
            let mut stmt = conn.prepare(
                "SELECT max(timestamp) FROM logs \
                 WHERE timestamp > ? AND resource_id = ? AND prefix IS NOT DISTINCT FROM ?",
            )?;

            positions
                .iter()
                .map(|position| {
                    let value: Option<NaiveDateTime> = stmt.query_row(
                        params![since, position.resource_id, position.prefix],
                        |row| row.get(0),
                    )?;
                    Ok(value)
                })
                .collect()
        })
        .await
    }

    pub async fn purge(
        pool: &DuckdbPool,
        runtime_cutoff: NaiveDateTime,
        build_cutoff: NaiveDateTime,
    ) -> DbResult<usize> {
        with_delete_lock(pool, move |conn| {
            let runtime = conn.execute(
                &format!("DELETE FROM logs WHERE timestamp < ? AND NOT {BUILD_CONDITION}"),
                params![runtime_cutoff],
            )?;
            let build = conn.execute(
                "DELETE FROM logs WHERE timestamp < ?",
                params![build_cutoff],
            )?;
            Ok(runtime + build)
        })
        .await
    }

    pub async fn trim_oldest_day(pool: &DuckdbPool, keep_after: NaiveDateTime) -> DbResult<usize> {
        with_delete_lock(pool, move |conn| {
            let runtime = format!("NOT {BUILD_CONDITION}");
            for condition in [runtime.as_str(), "TRUE"] {
                let oldest: Option<NaiveDateTime> = conn.query_row(
                    &format!("SELECT min(timestamp) FROM logs WHERE {condition}"),
                    [],
                    |row| row.get(0),
                )?;

                let Some(oldest) = oldest else {
                    continue;
                };

                let cutoff = (oldest + chrono::Duration::days(1)).min(keep_after);
                if cutoff <= oldest {
                    continue;
                }

                return Ok(conn.execute(
                    &format!("DELETE FROM logs WHERE timestamp < ? AND {condition}"),
                    params![cutoff],
                )?);
            }

            Ok(0)
        })
        .await
    }

    pub async fn oldest_timestamp(pool: &DuckdbPool) -> DbResult<Option<NaiveDateTime>> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let conn = pool.get()?;
            Ok(conn.query_row("SELECT min(timestamp) FROM logs", [], |row| row.get(0))?)
        })
        .await?
    }

    pub async fn used_bytes(pool: &DuckdbPool) -> DbResult<u64> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let conn = pool.get()?;
            let used: i64 = conn.query_row(
                "SELECT (count(DISTINCT block_id) * (SELECT any_value(block_size) FROM pragma_database_size()))::BIGINT \
                 FROM pragma_storage_info('logs') WHERE block_id IS NOT NULL AND block_id >= 0",
                [],
                |row| row.get(0),
            )?;
            Ok(used.max(0) as u64)
        })
        .await?
    }

    pub async fn checkpoint(pool: &DuckdbPool) -> DbResult<()> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let conn = pool.get()?;
            conn.execute_batch("CHECKPOINT")?;
            Ok(())
        })
        .await?
    }

    pub async fn delete_by_resource_id(pool: &DuckdbPool, resource_id: &str) -> DbResult<usize> {
        let resource_id = resource_id.to_string();
        with_delete_lock(pool, move |conn| {
            Ok(conn.execute(
                "DELETE FROM logs WHERE resource_id = ?",
                params![resource_id],
            )?)
        })
        .await
    }

    pub async fn delete_by_app_id(pool: &DuckdbPool, app_id: &str) -> DbResult<usize> {
        let app_id = app_id.to_string();
        with_delete_lock(pool, move |conn| {
            Ok(conn.execute("DELETE FROM logs WHERE app_id = ?", params![app_id])?)
        })
        .await
    }
}

pub fn parse_json_object(message: &str) -> Option<serde_json::Map<String, serde_json::Value>> {
    if !message.starts_with('{') {
        return None;
    }

    match serde_json::from_str::<serde_json::Value>(message) {
        Ok(serde_json::Value::Object(object)) => Some(object),
        _ => None,
    }
}

fn json_field(object: &serde_json::Map<String, serde_json::Value>, key: &str) -> Option<String> {
    let value = object.get(key)?;

    match value {
        serde_json::Value::String(text) => Some(text.clone()),
        serde_json::Value::Null => None,
        other => Some(other.to_string()),
    }
}

fn append_records(conn: &Connection, records: &[LogRecord]) -> DbResult<()> {
    let mut appender = conn.appender("logs")?;

    for record in records {
        appender.append_row(params![
            record.id,
            record.timestamp,
            record.resource_kind.to_string(),
            record.resource_id,
            record.app_id,
            record.prefix.as_ref().map(ToString::to_string),
            record.stream.to_string(),
            record.message,
            record.level.map(LogLevel::number),
        ])?;
    }

    appender.flush()?;
    Ok(())
}

async fn run_read<T, F>(pool: &DuckdbPool, work: F) -> DbResult<T>
where
    T: Send + 'static,
    F: FnOnce(&Connection) -> DbResult<T> + Send + 'static,
{
    let _permit = READ_PERMITS.acquire().await.map_err(|_| closed_error())?;
    let conn = {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || pool.get()).await??
    };
    let interrupt = conn.interrupt_handle();
    let task = tokio::task::spawn_blocking(move || work(&conn));

    match tokio::time::timeout(READ_TIMEOUT, task).await {
        Ok(result) => result?,
        Err(_) => {
            interrupt.interrupt();
            Err(DbError::PreconditionFailed(
                "This search took too long. Try a shorter time range or a narrower filter.".into(),
            ))
        }
    }
}

async fn with_delete_lock<T, F>(pool: &DuckdbPool, work: F) -> DbResult<T>
where
    T: Send + 'static,
    F: FnOnce(&Connection) -> DbResult<T> + Send + 'static,
{
    let _guard = DELETE_LOCK.lock().await;
    let pool = pool.clone();
    tokio::task::spawn_blocking(move || {
        let conn = pool.get()?;
        work(&conn)
    })
    .await?
}

fn push_cursor(
    where_clause: &mut String,
    params: &mut SqlParams,
    comparison: &str,
    timestamp: NaiveDateTime,
    id: Option<String>,
) {
    match id {
        Some(id) => {
            where_clause.push_str(&format!(
                " AND (timestamp {comparison} ? OR (timestamp = ? AND id {comparison} ?))"
            ));
            params.push(Box::new(timestamp));
            params.push(Box::new(timestamp));
            params.push(Box::new(id));
        }
        None => {
            where_clause.push_str(&format!(" AND timestamp {comparison} ?"));
            params.push(Box::new(timestamp));
        }
    }
}

fn query_records(conn: &Connection, sql: &str, params: &SqlParams) -> DbResult<Vec<LogRecord>> {
    let mut stmt = conn.prepare(sql)?;
    let rows = stmt.query_map(duckdb::params_from_iter(param_refs(params)), map_row)?;
    Ok(rows.collect::<Result<Vec<_>, _>>()?)
}

fn param_refs(params: &SqlParams) -> Vec<&dyn ToSql> {
    params
        .iter()
        .map(|param| param.as_ref() as &dyn ToSql)
        .collect()
}

fn process_condition(process: LogProcess) -> String {
    match process {
        LogProcess::Web => "prefix LIKE 'web.%'".into(),
        LogProcess::Worker => "prefix LIKE 'worker.%'".into(),
        LogProcess::Build => BUILD_CONDITION.into(),
    }
}

fn negated(condition: &str, negate: bool) -> String {
    if negate {
        return format!("NOT coalesce(({condition}), false)");
    }
    format!("coalesce(({condition}), false)")
}

fn json_field_pattern(key: &str, value: &str) -> String {
    let key = escape_regex(key);
    let value = escape_regex(value);
    format!(r#"(?i)"{key}"\s*:\s*("{value}"|{value})\s*[,}}]"#)
}

fn logfmt_field_pattern(key: &str, value: &str) -> String {
    let key = escape_regex(key);
    let value = escape_regex(value);
    format!(r#"(?i)(?:^|\s){key}=("{value}"|{value})(?:\s|$)"#)
}

fn logfmt_field(message: &str, key: &str) -> Option<String> {
    let needle = format!("{}=", key.to_ascii_lowercase());
    let lower = message.to_ascii_lowercase();
    let mut from = 0;

    while let Some(found) = lower[from..].find(&needle) {
        let start = from + found;
        from = start + needle.len();
        let at_boundary = message[..start]
            .chars()
            .next_back()
            .is_none_or(char::is_whitespace);
        if !at_boundary {
            continue;
        }

        let rest = &message[from..];
        if let Some(quoted) = rest.strip_prefix('"') {
            return quoted.split('"').next().map(ToString::to_string);
        }
        return Some(rest.split_whitespace().next().unwrap_or("").to_string());
    }

    None
}

fn escape_regex(value: &str) -> String {
    let mut escaped = String::with_capacity(value.len());
    for c in value.chars() {
        if c.is_ascii_punctuation() {
            escaped.push('\\');
        }
        escaped.push(c);
    }
    escaped
}

fn escape_like(value: &str) -> String {
    value
        .replace('\\', "\\\\")
        .replace('%', "\\%")
        .replace('_', "\\_")
}

fn closed_error() -> DbError {
    DbError::Data("log reader is shutting down".into())
}

fn map_row(row: &duckdb::Row<'_>) -> duckdb::Result<LogRecord> {
    let resource_kind: String = row.get(2)?;
    let prefix: Option<String> = row.get(5)?;
    let stream: String = row.get(6)?;
    let level: Option<u8> = row.get(8)?;

    Ok(LogRecord {
        id: row.get(0)?,
        timestamp: row.get(1)?,
        resource_kind: resource_kind
            .parse::<ResourceKind>()
            .unwrap_or(ResourceKind::Deployment),
        resource_id: row.get(3)?,
        app_id: row.get(4)?,
        prefix: prefix.and_then(|value| value.parse::<LogPrefix>().ok()),
        stream: stream.parse::<LogStream>().unwrap_or(LogStream::Stdout),
        message: row.get(7)?,
        level: level.map(LogLevel::from_number),
    })
}
