use axum::{Json, Router, extract::State, middleware::from_fn_with_state, routing::get};
use serde_json::{Value, json};

use crate::AppState;

pub mod alerts;
pub mod apps;
pub mod auth;
pub mod connections;
pub mod deserialize;
pub mod error;
pub mod git_tokens;
pub mod logs;
pub mod nodes;
pub mod s3_storages;
pub mod service_kinds;
pub mod ssh_keys;
pub mod users;
pub mod validation;

pub use error::{HttpError, HttpResult};

use crate::middleware::{admin::admin_middleware, auth::auth_middleware};

pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .route("/health", get(health_check))
        .nest("/auth", auth::router())
        .nest("/connections", connections::router(state.clone()))
        .nest("/apps", apps::router())
        .nest(
            "/alerts",
            alerts::router().route_layer(from_fn_with_state(state.clone(), admin_middleware)),
        )
        .nest(
            "/services",
            service_kinds::router().route_layer(from_fn_with_state(state.clone(), auth_middleware)),
        )
        .nest(
            "/s3-storages",
            s3_storages::router(state.clone())
                .route_layer(from_fn_with_state(state.clone(), auth_middleware)),
        )
        .nest(
            "/git-tokens",
            git_tokens::router().route_layer(from_fn_with_state(state.clone(), auth_middleware)),
        )
        .nest(
            "/ssh-keys",
            ssh_keys::router().route_layer(from_fn_with_state(state.clone(), auth_middleware)),
        )
        .nest(
            "/users",
            users::router(state.clone())
                .route_layer(from_fn_with_state(state.clone(), auth_middleware)),
        )
        .nest(
            "/nodes",
            nodes::router(state.clone())
                .route_layer(from_fn_with_state(state.clone(), auth_middleware)),
        )
}

async fn health_check(State(state): State<AppState>) -> HttpResult<Json<Value>> {
    let mut status = "ok";
    let mut db_status = "ok";
    let mut docker_status = "ok";

    if let Err(e) = state.storage.db_pool.get() {
        tracing::error!("DB health check failed: {}", e);
        db_status = "error";
        status = "error";
    }

    let docker_client = match state.node_registry.get_local_client() {
        Ok(client) => Some(client),
        Err(e) => {
            tracing::error!("Failed to get local docker client: {}", e);
            docker_status = "error";
            status = "error";
            None
        }
    };

    if let Some(client) = docker_client
        && let Err(e) = client.ping().await
    {
        tracing::error!("Docker health check failed: {}", e);
        docker_status = "error";
        status = "error";
    }

    Ok(Json(json!({
        "status": status,
        "version": crate::VERSION,
        "services": {
            "database": db_status,
            "docker": docker_status,
        }
    })))
}
