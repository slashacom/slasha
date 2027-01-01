use axum::{
    body::Bytes,
    extract::State,
    http::{HeaderMap, StatusCode},
};
use hmac::{Hmac, KeyInit, Mac};
use serde::Deserialize;
use sha2::Sha256;
use slasha_db::{
    app::AppSource,
    github_connection::ConnectionStatus,
    repos::{app::AppRepo, github_connection::GithubConnectionRepo},
};

use crate::{AppState, HttpError, HttpResult, auto_deploy, connections::sync_github_app};

type HmacSha256 = Hmac<Sha256>;

#[derive(Deserialize)]
struct InstallationRef {
    id: i64,
}

#[derive(Deserialize)]
struct RepositoryRef {
    id: i64,
}

#[derive(Deserialize)]
struct PushPayload {
    installation: InstallationRef,
    repository: RepositoryRef,
    r#ref: String,
    deleted: bool,
}

#[derive(Deserialize)]
struct InstallationPayload {
    action: String,
    installation: InstallationRef,
}

#[derive(Deserialize)]
struct InstallationRepositoriesPayload {
    action: String,
    installation: InstallationRef,
    repositories_removed: Vec<RepositoryRef>,
}

pub async fn handle(
    State(state): State<AppState>,
    headers: HeaderMap,
    body: Bytes,
) -> HttpResult<StatusCode> {
    verify_signature(&state, &headers, &body).await?;

    let event = headers
        .get("x-github-event")
        .and_then(|value| value.to_str().ok())
        .ok_or_else(|| HttpError::bad_request("Missing GitHub event header"))?;

    match event {
        "push" => {
            let payload: PushPayload =
                serde_json::from_slice(&body).map_err(HttpError::internal)?;
            if !payload.deleted {
                tokio::spawn(handle_push(state, payload));
            }
        }
        "installation" => {
            let payload: InstallationPayload =
                serde_json::from_slice(&body).map_err(HttpError::internal)?;
            if matches!(payload.action.as_str(), "deleted" | "suspend") {
                disconnect_installation(&state, payload.installation.id).await?;
            }
        }
        "installation_repositories" => {
            let payload: InstallationRepositoriesPayload =
                serde_json::from_slice(&body).map_err(HttpError::internal)?;
            if payload.action == "removed" {
                for repository in payload.repositories_removed {
                    disconnect_repository(&state, payload.installation.id, repository.id).await?;
                }
            }
        }
        _ => {}
    }

    Ok(StatusCode::ACCEPTED)
}

async fn verify_signature(state: &AppState, headers: &HeaderMap, body: &[u8]) -> HttpResult<()> {
    let github = state
        .github_client()
        .await
        .ok_or_else(|| HttpError::not_found("GitHub integration is disabled"))?;

    let signature = headers
        .get("x-hub-signature-256")
        .and_then(|value| value.to_str().ok())
        .ok_or_else(HttpError::unauthorized)?;

    let Some(signature) = signature.strip_prefix("sha256=") else {
        return Err(HttpError::unauthorized());
    };

    let signature = hex::decode(signature).map_err(|_| HttpError::unauthorized())?;
    let mut mac =
        HmacSha256::new_from_slice(github.webhook_secret()).map_err(HttpError::internal)?;

    mac.update(body);
    mac.verify_slice(&signature)
        .map_err(|_| HttpError::unauthorized())
}

async fn disconnect_installation(state: &AppState, installation_id: i64) -> HttpResult<()> {
    GithubConnectionRepo::disconnect_installation(&state.storage.db_pool, installation_id).await?;
    Ok(())
}

async fn disconnect_repository(
    state: &AppState,
    installation_id: i64,
    repository_id: i64,
) -> HttpResult<()> {
    let connections = GithubConnectionRepo::list_for_repository(
        &state.storage.db_pool,
        installation_id,
        repository_id,
    )
    .await?;

    for connection in connections {
        GithubConnectionRepo::update_status(
            &state.storage.db_pool,
            &connection.app_id,
            ConnectionStatus::Disconnected,
        )
        .await?;
    }

    Ok(())
}

async fn handle_push(state: AppState, payload: PushPayload) {
    let Some(github) = state.github_client().await else {
        return;
    };

    // get all connections made to this repo
    let connections = match GithubConnectionRepo::list_for_repository(
        &state.storage.db_pool,
        payload.installation.id,
        payload.repository.id,
    )
    .await
    {
        Ok(connections) => connections,
        Err(error) => {
            tracing::warn!(error = %error, "github push lookup failed");
            return;
        }
    };

    for connection in connections {
        if connection.status != ConnectionStatus::Connected {
            continue;
        }

        let app = match AppRepo::find_by_id(&state.storage.db_pool, &connection.app_id).await {
            Ok(app) if app.source == AppSource::Github => app,
            _ => continue,
        };

        let is_default_branch = payload.r#ref == format!("refs/heads/{}", app.default_branch);
        if is_default_branch && app.auto_deploy {
            tokio::spawn(auto_deploy::run(state.clone(), app.id));
            continue;
        }

        if let Err(e) = sync_github_app(&github, &state.storage, &state.runtime, &app).await {
            tracing::warn!(app_id = %app.id, error = %e, "github repository sync failed");
        }
    }
}
