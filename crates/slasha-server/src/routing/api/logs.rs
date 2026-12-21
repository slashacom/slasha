use std::{convert::Infallible, time::Duration};

use axum::{
    Json,
    response::{
        IntoResponse, Response,
        sse::{Event, KeepAlive, Sse},
    },
};
use bytes::Bytes;
use chrono::NaiveDateTime;
use futures_util::{Stream, StreamExt};
use serde::Deserialize;
use slasha_db::{
    DuckdbPool,
    models::logs::{LogLevel, LogRecord, LogStream, ResourceKind},
    repos::logs::{FieldOp, LogCursor, LogFilter, LogProcess, LogScope, LogTerm, LogsRepo},
};
use tokio::sync::broadcast::{self, error::RecvError};
use tokio_stream::wrappers::{BroadcastStream, ReceiverStream};

use crate::{HttpError, HttpResult, logs::LogBus};

const DEFAULT_LIMIT: usize = 1000;
const MAX_LIMIT: usize = 5000;
const MAX_DOWNLOAD_ROWS: usize = 200_000;
const CONTEXT_SIZE: usize = 25;
const MAX_BUCKETS: i64 = 120;
const BUCKET_STEPS_SECS: [i64; 13] = [
    1, 5, 10, 30, 60, 300, 900, 1800, 3600, 10800, 21600, 43200, 86400,
];

#[derive(Deserialize, Default, Clone)]
pub struct LogQuery {
    pub limit: Option<usize>,
    pub before_ts: Option<NaiveDateTime>,
    pub before_id: Option<String>,
    pub after_ts: Option<NaiveDateTime>,
    pub after_id: Option<String>,
    pub search: Option<String>,
    pub q: Option<String>,
    pub stream: Option<LogStream>,
    pub prefix: Option<String>,
    pub resource_kind: Option<ResourceKind>,
    pub level: Option<LogLevel>,
    pub process: Option<String>,
    pub resource: Option<String>,
    pub cron: Option<String>,
    pub source: Option<String>,
    pub source_op: Option<String>,
    pub since: Option<NaiveDateTime>,
    pub until: Option<NaiveDateTime>,
    pub download: Option<bool>,
}

#[derive(Deserialize)]
pub struct LogContextQuery {
    pub resource_id: String,
    pub prefix: Option<String>,
    pub timestamp: NaiveDateTime,
    pub id: String,
}

impl LogQuery {
    pub fn filter(&self, scope: LogScope) -> HttpResult<LogFilter> {
        let mut filter = LogFilter::new(scope);
        let (terms, query_level) = parse_terms(self.q.as_deref().unwrap_or_default());

        filter.terms = terms;
        if let Some(search) = self.search.as_deref().filter(|value| !value.is_empty()) {
            filter.terms.push(LogTerm::Text {
                value: search.to_string(),
                negate: false,
            });
        }

        filter.min_level = self.level.or(query_level);
        filter.stream = self.stream;
        filter.prefix = self.prefix.clone().filter(|value| !value.is_empty());
        filter.resource_kind = self.resource_kind;
        filter.since = self.since;
        filter.until = self.until;
        filter.process = match self.process.as_deref() {
            None | Some("") => None,
            Some(value) => Some(parse_process(value)?),
        };

        if let Some(resource) = self.resource.as_deref().filter(|value| !value.is_empty()) {
            filter.resource_ids = Some(vec![resource.to_string()]);
        }

        Ok(filter)
    }

    fn cursor(&self) -> Option<LogCursor> {
        if let Some(ts) = self.before_ts {
            return Some(LogCursor::Before(ts, self.before_id.clone()));
        }
        if let Some(ts) = self.after_ts {
            return Some(LogCursor::After(ts, self.after_id.clone()));
        }
        None
    }

    fn limit(&self) -> usize {
        self.limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT)
    }
}

pub fn parse_process(value: &str) -> HttpResult<LogProcess> {
    match value {
        "web" => Ok(LogProcess::Web),
        "worker" => Ok(LogProcess::Worker),
        "build" => Ok(LogProcess::Build),
        other => Err(HttpError::bad_request(format!(
            "Unknown log source: {other}"
        ))),
    }
}

pub async fn fetch_resource_logs(
    duckdb_pool: &DuckdbPool,
    resource_id: &str,
    query: LogQuery,
) -> HttpResult<Response> {
    let filter = query.filter(LogScope::Resource(resource_id.to_string()))?;
    if query.download.unwrap_or(false) {
        return download_logs(duckdb_pool, filter, resource_id).await;
    }
    list_logs(duckdb_pool, filter, &query).await
}

pub async fn list_logs(
    duckdb_pool: &DuckdbPool,
    filter: LogFilter,
    query: &LogQuery,
) -> HttpResult<Response> {
    let page = LogsRepo::list(duckdb_pool, filter, query.cursor(), query.limit()).await?;

    Ok(Json(serde_json::json!({ "logs": page.logs, "has_more": page.has_more })).into_response())
}

pub async fn log_volume(duckdb_pool: &DuckdbPool, mut filter: LogFilter) -> HttpResult<Response> {
    let until = filter
        .until
        .unwrap_or_else(|| chrono::Utc::now().naive_utc());
    let since = filter
        .since
        .unwrap_or_else(|| until - chrono::Duration::hours(1));
    filter.since = Some(since);
    filter.until = Some(until);

    let span = (until - since).num_seconds().max(1);
    let bucket_secs = BUCKET_STEPS_SECS
        .iter()
        .copied()
        .find(|step| span / step <= MAX_BUCKETS)
        .unwrap_or(86400);

    let buckets = LogsRepo::volume(duckdb_pool, filter, bucket_secs).await?;
    let buckets: Vec<_> = buckets
        .into_iter()
        .map(|bucket| {
            serde_json::json!({
                "at": bucket.at,
                "total": bucket.total,
                "warn": bucket.warn,
                "error": bucket.error,
            })
        })
        .collect();

    Ok(Json(serde_json::json!({
        "bucket_secs": bucket_secs,
        "since": since,
        "until": until,
        "buckets": buckets,
    }))
    .into_response())
}

pub async fn log_context(
    duckdb_pool: &DuckdbPool,
    scope: LogScope,
    query: LogContextQuery,
) -> HttpResult<Response> {
    let context = LogsRepo::context(
        duckdb_pool,
        scope,
        query.resource_id,
        query.prefix.filter(|value| !value.is_empty()),
        query.timestamp,
        query.id,
        CONTEXT_SIZE,
    )
    .await?;

    Ok(
        Json(serde_json::json!({ "before": context.before, "after": context.after }))
            .into_response(),
    )
}

pub async fn download_logs(
    duckdb_pool: &DuckdbPool,
    mut filter: LogFilter,
    name: &str,
) -> HttpResult<Response> {
    if filter.since.is_none() && matches!(filter.scope, LogScope::App(_)) {
        filter.since = Some(chrono::Utc::now().naive_utc() - chrono::Duration::days(1));
    }

    let (tx, rx) = tokio::sync::mpsc::channel(1000);
    let pool = duckdb_pool.clone();
    tokio::spawn(async move {
        if let Err(err) = LogsRepo::stream(&pool, filter, MAX_DOWNLOAD_ROWS, tx).await {
            tracing::warn!(error = ?err, "log download failed");
        }
    });

    let stream = ReceiverStream::new(rx)
        .map(|record| Ok::<_, axum::Error>(Bytes::from(format_download_line(&record))));

    let mut response = axum::body::Body::from_stream(stream).into_response();
    response.headers_mut().insert(
        axum::http::header::CONTENT_TYPE,
        axum::http::HeaderValue::from_static("text/plain; charset=utf-8"),
    );

    let disposition = format!("attachment; filename=\"logs-{name}.txt\"");
    if let Ok(value) = axum::http::HeaderValue::from_str(&disposition) {
        response
            .headers_mut()
            .insert(axum::http::header::CONTENT_DISPOSITION, value);
    }

    Ok(response)
}

pub async fn stream_resource_logs(log_bus: &LogBus, resource_id: &str) -> HttpResult<Response> {
    let rx = log_bus.subscribe(resource_id);
    let live_stream = BroadcastStream::new(rx).filter_map(|res| async move {
        match res {
            Ok(rec) => Event::default()
                .json_data(rec)
                .ok()
                .map(Ok::<Event, Infallible>),
            Err(_) => None,
        }
    });

    Ok(Sse::new(live_stream)
        .keep_alive(KeepAlive::default())
        .into_response())
}

pub fn stream_filtered_logs(rx: broadcast::Receiver<LogRecord>, filter: LogFilter) -> Response {
    Sse::new(filtered_events(rx, filter))
        .keep_alive(KeepAlive::new().interval(Duration::from_secs(15)))
        .into_response()
}

fn filtered_events(
    rx: broadcast::Receiver<LogRecord>,
    filter: LogFilter,
) -> impl Stream<Item = Result<Event, Infallible>> {
    futures_util::stream::unfold((rx, filter), |(mut rx, filter)| async move {
        loop {
            match rx.recv().await {
                Ok(record) => {
                    if !filter.matches(&record) {
                        continue;
                    }
                    let event = Event::default().event("log").json_data(&record).ok()?;
                    return Some((Ok(event), (rx, filter)));
                }
                Err(RecvError::Lagged(skipped)) => {
                    rx = rx.resubscribe();
                    let event = Event::default().event("lagged").data(skipped.to_string());
                    return Some((Ok(event), (rx, filter)));
                }
                Err(RecvError::Closed) => return None,
            }
        }
    })
}

fn format_download_line(record: &LogRecord) -> String {
    let prefix = match &record.prefix {
        Some(prefix) => format!(" [{prefix}]"),
        None => String::new(),
    };
    let level = match record.level {
        Some(level) => format!(" [{level}]"),
        None => String::new(),
    };

    format!(
        "[{}]{}{} [{}] {}\n",
        record.timestamp.format("%Y-%m-%d %H:%M:%S%.3f"),
        prefix,
        level,
        record.stream,
        record.message
    )
}

fn parse_terms(query: &str) -> (Vec<LogTerm>, Option<LogLevel>) {
    let mut terms = Vec::new();
    let mut level = None;

    for token in tokenize(query) {
        let (negate, quoted, body) = token;
        if body.is_empty() {
            continue;
        }

        if !quoted
            && let Some((key, value)) = body.split_once(':')
            && is_field_key(key)
            && !value.is_empty()
            && !value.starts_with("//")
        {
            if key.eq_ignore_ascii_case("level")
                && !negate
                && let Ok(parsed) = value.to_ascii_lowercase().parse::<LogLevel>()
            {
                level = Some(parsed);
                continue;
            }

            let (op, value) = parse_field_value(value);
            terms.push(LogTerm::Field {
                key: key.to_string(),
                op,
                value: value.trim_matches('"').to_string(),
                negate,
            });
            continue;
        }

        terms.push(LogTerm::Text {
            value: body,
            negate,
        });
    }

    (terms, level)
}

fn parse_field_value(value: &str) -> (FieldOp, &str) {
    let ops = [
        (">=", FieldOp::Gte),
        ("<=", FieldOp::Lte),
        (">", FieldOp::Gt),
        ("<", FieldOp::Lt),
    ];

    for (symbol, op) in ops {
        if let Some(number) = value.strip_prefix(symbol)
            && number.parse::<f64>().is_ok()
        {
            return (op, number);
        }
    }

    (FieldOp::Eq, value)
}

fn tokenize(query: &str) -> Vec<(bool, bool, String)> {
    let mut tokens = Vec::new();
    let mut chars = query.chars().peekable();

    while let Some(&c) = chars.peek() {
        if c.is_whitespace() {
            chars.next();
            continue;
        }

        let mut negate = false;
        if c == '-' {
            chars.next();
            negate = true;
        }

        if chars.peek() == Some(&'"') {
            chars.next();
            let mut value = String::new();
            for c in chars.by_ref() {
                if c == '"' {
                    break;
                }
                value.push(c);
            }
            tokens.push((negate, true, value));
            continue;
        }

        let mut value = String::new();
        let mut in_quotes = false;
        while let Some(&c) = chars.peek() {
            if c.is_whitespace() && !in_quotes {
                break;
            }
            if c == '"' {
                in_quotes = !in_quotes;
            }
            value.push(c);
            chars.next();
        }

        if negate && value.is_empty() {
            tokens.push((false, false, "-".to_string()));
            continue;
        }
        tokens.push((negate, false, value));
    }

    tokens
}

fn is_field_key(key: &str) -> bool {
    !key.is_empty()
        && key.len() <= 64
        && key
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | '@' | '-'))
}
