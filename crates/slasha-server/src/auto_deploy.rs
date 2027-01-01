use slasha_db::{
    deployment::Deployment,
    repos::{app::AppRepo, deployment::DeploymentRepo},
};

use crate::{
    AppState,
    connections::sync_external_app,
    docker::{AppDocker, DockerResult, app::deploy::context::resolve_head_commit},
    operations::ResourceKey,
};

pub async fn run(state: AppState, app_id: String) {
    let operations = &state.runtime.operations;
    let key = ResourceKey::app(&app_id);

    while let Some(queued) = operations.try_queue_deploy(&app_id) {
        operations.wait_until_idle(&key).await;
        drop(queued);

        match deploy_latest_commit(&state, &app_id).await {
            Ok(Some(deployment)) => {
                tracing::info!(app_id, deployment_id = %deployment.id, "auto-deploy triggered from push");
                return;
            }
            Ok(None) => return,
            Err(error) if error.is_busy() => continue,
            Err(error) => {
                tracing::warn!(app_id, error = %error, "auto-deploy from push failed");
                return;
            }
        }
    }
}

async fn deploy_latest_commit(state: &AppState, app_id: &str) -> DockerResult<Option<Deployment>> {
    let app = AppRepo::find_by_id(&state.storage.db_pool, app_id).await?;
    if !app.auto_deploy {
        return Ok(None);
    }

    sync_external_app(
        state.github_client().await.as_ref(),
        &state.storage,
        &state.runtime,
        &app,
    )
    .await?;

    let Ok((head, _)) = resolve_head_commit(&app.repo_path, &app.default_branch) else {
        return Ok(None);
    };

    let deployments = DeploymentRepo::list_for_app(&state.storage.db_pool, &app.id).await?;
    if deployments.first().map(|d| d.commit_sha.as_str()) == Some(head.as_str()) {
        return Ok(None);
    }

    AppDocker::new(state.clone(), app)
        .await?
        .deploy(Some(head))
        .await
        .map(Some)
}
