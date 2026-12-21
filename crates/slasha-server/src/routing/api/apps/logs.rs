use axum::{
    Router,
    extract::{Query, State},
    response::Response,
    routing::get,
};
use slasha_db::{
    DbPool, DuckdbPool,
    repos::{
        cron::{CronJobRepo, CronRunRepo},
        logs::{LogFilter, LogScope, LogSource},
    },
};

use crate::{
    HttpResult,
    extractors::app::AppAccess,
    logs::LogBus,
    routing::api::logs::{
        LogContextQuery, LogQuery, download_logs, list_logs, log_context, log_volume,
        parse_process, stream_filtered_logs,
    },
    state::AppState,
};

const MAX_CRON_RUNS: i64 = 500;

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(get_logs))
        .route("/volume", get(get_volume))
        .route("/context", get(get_context))
        .route("/stream", get(stream_logs))
}

async fn get_logs(
    State(db_pool): State<DbPool>,
    State(duckdb_pool): State<DuckdbPool>,
    AppAccess { app, .. }: AppAccess,
    Query(query): Query<LogQuery>,
) -> HttpResult<Response> {
    let filter = app_filter(&db_pool, &app.id, &query).await?;
    if query.download.unwrap_or(false) {
        return download_logs(&duckdb_pool, filter, &app.name).await;
    }
    list_logs(&duckdb_pool, filter, &query).await
}

async fn get_volume(
    State(db_pool): State<DbPool>,
    State(duckdb_pool): State<DuckdbPool>,
    AppAccess { app, .. }: AppAccess,
    Query(query): Query<LogQuery>,
) -> HttpResult<Response> {
    let filter = app_filter(&db_pool, &app.id, &query).await?;
    log_volume(&duckdb_pool, filter).await
}

async fn get_context(
    State(duckdb_pool): State<DuckdbPool>,
    AppAccess { app, .. }: AppAccess,
    Query(query): Query<LogContextQuery>,
) -> HttpResult<Response> {
    log_context(&duckdb_pool, LogScope::App(app.id), query).await
}

async fn stream_logs(
    State(db_pool): State<DbPool>,
    State(log_bus): State<LogBus>,
    AppAccess { app, .. }: AppAccess,
    Query(query): Query<LogQuery>,
) -> HttpResult<Response> {
    let rx = log_bus.subscribe_app(&app.id);
    let filter = app_filter(&db_pool, &app.id, &query).await?;
    Ok(stream_filtered_logs(rx, filter))
}

async fn app_filter(db_pool: &DbPool, app_id: &str, query: &LogQuery) -> HttpResult<LogFilter> {
    let mut filter = query.filter(LogScope::App(app_id.to_string()))?;

    if let Some(cron_id) = query.cron.as_deref().filter(|value| !value.is_empty()) {
        let run_ids = cron_run_ids(db_pool, app_id, cron_id).await?;
        filter.resource_ids = Some(match filter.resource_ids.take() {
            Some(ids) => ids.into_iter().filter(|id| run_ids.contains(id)).collect(),
            None => run_ids,
        });
    }

    let sources = query.source.as_deref().unwrap_or_default();
    for source in sources
        .split(',')
        .map(str::trim)
        .filter(|value| !value.is_empty())
    {
        let parsed = match source.split_once(':') {
            Some(("service", id)) => LogSource::Resources(vec![id.to_string()]),
            Some(("cron", id)) => LogSource::Resources(cron_run_ids(db_pool, app_id, id).await?),
            _ => LogSource::Process(parse_process(source)?),
        };
        filter.sources.push(parsed);
    }
    filter.exclude_sources = query.source_op.as_deref() == Some("not");

    Ok(filter)
}

async fn cron_run_ids(db_pool: &DbPool, app_id: &str, cron_id: &str) -> HttpResult<Vec<String>> {
    CronJobRepo::find(db_pool, cron_id, app_id).await?;
    Ok(CronRunRepo::list_recent_ids_for_job(db_pool, cron_id, MAX_CRON_RUNS).await?)
}
