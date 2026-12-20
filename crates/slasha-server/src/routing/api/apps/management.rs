use std::collections::HashMap;

use anyhow::Context;
use axum::{
    Json, Router,
    extract::{Path, State},
    http::StatusCode,
    response::IntoResponse,
    routing::{delete, get, patch, post, put},
};
use garde::Validate;
use serde::Deserialize;
use slasha_db::{
    DbPool, DbResult,
    app::{AppMember, AppMemberPermissions, AppSource, AppVisibility, NewApp},
    deployment::{Deployment, DeploymentStatus},
    git_connection::NewGitConnection,
    github_connection::{ConnectionStatus, NewGithubConnection},
    models::node::{LOCAL_NODE_ID, NodeStatus},
    repos::{
        app::{AppRepo, NewAppConnection},
        app_domain::AppDomainRepo,
        app_scale::AppScaleRepo,
        deployment::DeploymentRepo,
        git_connection::GitConnectionRepo,
        github_connection::GithubConnectionRepo,
        node::NodeRepo,
        user::UserRepo,
    },
    user::{User, UserRole},
};
use tokio::process::Command;
use uuid::Uuid;

use crate::{
    HttpError, HttpResult, auth,
    connections::{
        GithubError, sync_external_app, sync_selected_git_repository,
        sync_selected_github_repository,
    },
    docker::{AppDocker, app::network::create_app_network},
    extractors::{
        ValidatedJson,
        app::{AppAccess, AppMembersAccess, AppOwnerAccess, AppSettingsAccess},
        auth::AuthUser,
    },
    operations,
    routing::api::{
        deserialize::{trim_optional_string, trim_string},
        validation::not_empty,
    },
    state::{AppState, Config, Runtime, Storage},
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", post(create_app))
        .route("/", get(list_apps))
        .route("/check-slug", get(check_slug))
        .route("/{slug}", get(get_app))
        .route("/{slug}/connection", get(get_connection))
        .route("/{slug}/scales", get(list_scales))
        .route("/{slug}", delete(delete_app))
        .route("/{slug}/settings", put(update_settings))
        .route("/{slug}/visibility", patch(update_visibility))
        .route(
            "/{slug}/connection/github",
            put(reconnect_github).delete(disconnect_github),
        )
        .route("/{slug}/connection/branch", put(update_connection_branch))
        .route("/{slug}/sync", post(sync_app))
        .route("/{slug}/node", put(move_app_node))
        .route("/{slug}/members", get(list_members).post(add_member))
        .route(
            "/{slug}/members/{user_id}",
            put(update_member).delete(remove_member),
        )
        .route("/{slug}/transfer-ownership", post(transfer_ownership))
}

#[derive(Deserialize, Validate)]
struct CreateAppReq {
    #[serde(deserialize_with = "trim_string")]
    #[garde(custom(not_empty))]
    name: String,
    #[garde(skip)]
    #[serde(flatten)]
    source: CreateAppSource,
    #[garde(skip)]
    node_id: Option<String>,
}

#[derive(Deserialize)]
#[serde(tag = "source", rename_all = "lowercase")]
enum CreateAppSource {
    Local,
    Github {
        installation_id: i64,
        repository_id: i64,
        branch: Option<String>,
    },
    Git {
        url: String,
        branch: Option<String>,
    },
}

#[derive(Deserialize)]
struct CheckSlugReq {
    name: String,
}

fn slugify(name: &str) -> String {
    name.to_lowercase()
        .chars()
        .map(|c| {
            if c.is_alphanumeric() || c == '-' {
                c
            } else {
                '-'
            }
        })
        .collect::<String>()
        .split('-')
        .filter(|s| !s.is_empty())
        .collect::<Vec<_>>()
        .join("-")
}

async fn generate_unique_slug(pool: &DbPool, name: &str) -> DbResult<(String, bool)> {
    let base_slug = slugify(name);
    if base_slug.is_empty() {
        return Ok((String::new(), false));
    }

    if !AppRepo::slug_exists(pool, &base_slug).await? {
        return Ok((base_slug, true));
    }

    let mut counter = 1;
    loop {
        let candidate = format!("{}-{}", base_slug, counter);
        if !AppRepo::slug_exists(pool, &candidate).await? {
            return Ok((candidate, false));
        }
        counter += 1;
    }
}

async fn init_local_repository(repo_path: &str) -> HttpResult<()> {
    let output = Command::new("git")
        .arg("init")
        .arg("--bare")
        .arg("--initial-branch=main")
        .arg(repo_path)
        .output()
        .await
        .context("Failed to init bare repo")?;

    if !output.status.success() {
        let stderr = String::from_utf8_lossy(&output.stderr);
        return Err(anyhow::anyhow!("git init --bare failed: {}", stderr).into());
    }
    Ok(())
}

fn validate_public_git_url(value: &str) -> HttpResult<String> {
    let url = reqwest::Url::parse(value)
        .map_err(|_| HttpError::bad_request("Git URL must be a valid HTTP(S) URL"))?;
    if !matches!(url.scheme(), "http" | "https")
        || url.host_str().is_none()
        || !url.username().is_empty()
        || url.password().is_some()
    {
        return Err(HttpError::bad_request(
            "Git URL must be a public HTTP(S) URL without credentials",
        ));
    }
    Ok(url.to_string())
}

async fn prepare_github_connection(
    state: &AppState,
    user_id: &str,
    app_id: &str,
    repo_path: &str,
    installation_id: i64,
    repository_id: i64,
    branch: Option<String>,
) -> HttpResult<(String, NewGithubConnection)> {
    let github = state
        .github_client()
        .await
        .ok_or_else(|| HttpError::not_found("GitHub integration is disabled"))?;

    ensure_github_installation_access(state, user_id, installation_id).await?;
    let repository = sync_selected_github_repository(
        &github,
        &state.runtime,
        app_id,
        std::path::PathBuf::from(repo_path),
        installation_id,
        repository_id,
        branch.clone(),
    )
    .await
    .map_err(|error| {
        HttpError::bad_request(format!("Failed to fetch GitHub repository: {}", error))
    })?;

    let final_branch = branch.unwrap_or(repository.default_branch);

    Ok((
        final_branch,
        NewGithubConnection {
            app_id: app_id.to_string(),
            installation_id,
            repository_id,
            status: ConnectionStatus::Connected,
        },
    ))
}

async fn ensure_github_installation_access(
    state: &AppState,
    user_id: &str,
    installation_id: i64,
) -> HttpResult<()> {
    if !GithubConnectionRepo::user_has_installation(
        &state.storage.db_pool,
        user_id,
        installation_id,
    )
    .await?
    {
        return Err(HttpError::forbidden(
            "GitHub installation is not connected to this user",
        ));
    }

    Ok(())
}

async fn check_slug(
    State(storage): State<Storage>,
    axum::extract::Query(query): axum::extract::Query<CheckSlugReq>,
) -> HttpResult<impl IntoResponse> {
    let (slug, available) = generate_unique_slug(&storage.db_pool, &query.name)
        .await
        .map_err(HttpError::internal)?;

    Ok(Json(serde_json::json!({
        "slug": slug,
        "available": available,
    })))
}

async fn create_app(
    State(state): State<AppState>,
    AuthUser(user): AuthUser,
    ValidatedJson(payload): ValidatedJson<CreateAppReq>,
) -> HttpResult<impl IntoResponse> {
    let name = payload.name;

    let (slug, _) = generate_unique_slug(&state.storage.db_pool, &name)
        .await
        .map_err(HttpError::internal)?;

    if slug.is_empty() {
        return Err(HttpError::bad_request(
            "App name must contain alphanumeric characters",
        ));
    }

    let repo_path = state
        .storage
        .repos_dir
        .join(format!("{}.git", slug))
        .to_str()
        .ok_or_else(|| HttpError::internal(anyhow::anyhow!("Invalid repo path")))?
        .to_string();

    let app_id = Uuid::new_v4().to_string();
    let (source, default_branch, connection) = match payload.source {
        CreateAppSource::Local => {
            init_local_repository(&repo_path).await?;
            (AppSource::Local, "main".to_string(), None)
        }
        CreateAppSource::Github {
            installation_id,
            repository_id,
            branch,
        } => {
            let (branch, connection) = prepare_github_connection(
                &state,
                &user.id,
                &app_id,
                &repo_path,
                installation_id,
                repository_id,
                branch,
            )
            .await?;
            (
                AppSource::Github,
                branch,
                Some(NewAppConnection::Github(connection)),
            )
        }
        CreateAppSource::Git { url, branch } => {
            let clone_url = validate_public_git_url(&url)?;
            let requested_branch = branch.filter(|branch| !branch.is_empty());
            let branch = sync_selected_git_repository(
                clone_url.clone(),
                requested_branch,
                std::path::PathBuf::from(&repo_path),
            )
            .await
            .map_err(|error| {
                HttpError::bad_request(format!("Failed to fetch Git repository: {error}"))
            })?;
            let connection = NewGitConnection {
                app_id: app_id.clone(),
                clone_url,
            };
            (
                AppSource::Git,
                branch,
                Some(NewAppConnection::Git(connection)),
            )
        }
    };

    let new_app = NewApp {
        id: app_id.clone(),
        slug: slug.clone(),
        name: name.clone(),
        repo_path,
        default_branch,
        auto_deploy: true,
        source,
        node_id: payload.node_id.unwrap_or_else(|| LOCAL_NODE_ID.to_string()),
    };

    let node = NodeRepo::get(&state.storage.db_pool, &new_app.node_id)
        .await
        .map_err(HttpError::internal)?;

    if node.status != NodeStatus::Ready {
        return Err(HttpError::bad_request("Selected node is not ready"));
    }

    let docker_client = state
        .node_registry
        .get_client(&node)
        .map_err(|e| HttpError::bad_request(format!("Target node is not available: {e}")))?;

    if docker_client.ping().await.is_err() {
        return Err(HttpError::bad_request("Node is offline"));
    }

    create_app_network(&docker_client, &app_id).await?;

    let new_app = match connection {
        Some(connection) => {
            AppRepo::create_with_connection(&state.storage.db_pool, new_app, &user.id, connection)
                .await?
        }
        None => AppRepo::create(&state.storage.db_pool, new_app, &user.id).await?,
    };

    Ok(Json(serde_json::json!({
        "app": new_app,
    })))
}

async fn get_app(
    State(storage): State<Storage>,
    State(config): State<Config>,
    State(runtime): State<Runtime>,
    AppAccess {
        app, membership, ..
    }: AppAccess,
) -> HttpResult<impl IntoResponse> {
    let domains = AppDomainRepo::list_for_app(&storage.db_pool, &app.id).await?;
    let url = match domains.first() {
        Some(domain) => format!(
            "https://{}",
            domain
                .domain
                .trim_start_matches("http://")
                .trim_start_matches("https://")
        ),
        None => {
            let scheme = if config.platform_domain.contains("localhost") {
                "http"
            } else {
                "https"
            };
            format!("{}://{}.{}", scheme, app.slug, config.platform_domain)
        }
    };

    let deployments = DeploymentRepo::list_for_app(&storage.db_pool, &app.id).await?;
    let runtime_status = derive_runtime_status(&deployments, &runtime, &app.id);

    Ok(Json(serde_json::json!({
        "app": app,
        "url": url,
        "runtime_status": runtime_status,
        "membership": membership,
    })))
}

async fn get_connection(
    State(state): State<AppState>,
    AppAccess { app, .. }: AppAccess,
) -> HttpResult<impl IntoResponse> {
    let connection = match app.source {
        AppSource::Local => None,
        AppSource::Git => GitConnectionRepo::find_for_app(&state.storage.db_pool, &app.id)
            .await?
            .map(|connection| {
                serde_json::json!({
                    "clone_url": connection.clone_url,
                })
            }),
        AppSource::Github => {
            let connection =
                GithubConnectionRepo::find_for_app(&state.storage.db_pool, &app.id).await?;
            match connection {
                Some(connection) => {
                    let repository = if connection.status == ConnectionStatus::Connected {
                        let github = state.github_client().await;
                        match github {
                            Some(github) => match github
                                .get_repository(
                                    connection.installation_id,
                                    connection.repository_id,
                                )
                                .await
                            {
                                Ok(repository) => Some(repository),
                                Err(GithubError::AccessRevoked) => {
                                    GithubConnectionRepo::update_status(
                                        &state.storage.db_pool,
                                        &app.id,
                                        ConnectionStatus::Disconnected,
                                    )
                                    .await?;
                                    None
                                }
                                Err(error) => {
                                    return Err(HttpError::internal(anyhow::Error::from(error)));
                                }
                            },
                            None => None,
                        }
                    } else {
                        None
                    };
                    Some(serde_json::json!({
                        "installation_id": connection.installation_id,
                        "repository_id": connection.repository_id,
                        "repository": repository.map(|repository| serde_json::json!({
                            "full_name": repository.full_name,
                            "html_url": repository.html_url,
                            "default_branch": repository.default_branch,
                        })),
                    }))
                }
                None => None,
            }
        }
    };

    Ok(Json(serde_json::json!({
        "connection": connection,
    })))
}

async fn delete_app(
    State(state): State<AppState>,
    AppOwnerAccess { app, .. }: AppOwnerAccess,
) -> HttpResult<impl IntoResponse> {
    AppDocker::new(state, app.clone())
        .await?
        .purge_from_node()
        .await?;

    Ok(StatusCode::NO_CONTENT)
}

fn derive_runtime_status(
    deployments: &[Deployment],
    runtime: &crate::state::Runtime,
    app_id: &str,
) -> String {
    if let Some(status) = runtime
        .operations
        .status_of(&operations::ResourceKey::app(app_id))
    {
        return status.to_string();
    }

    if deployments
        .iter()
        .any(|d| d.status == DeploymentStatus::Running)
    {
        return DeploymentStatus::Running.to_string();
    }

    match deployments.first().map(|d| d.status) {
        Some(DeploymentStatus::Building) | Some(DeploymentStatus::Pending) => {
            "deploying".to_string()
        }
        Some(status) => status.to_string(),
        None => "idle".to_string(),
    }
}

async fn list_apps(
    State(storage): State<Storage>,
    State(config): State<Config>,
    State(runtime): State<Runtime>,
    AuthUser(user): AuthUser,
) -> HttpResult<impl IntoResponse> {
    let user_apps = AppRepo::list_for_user(&storage.db_pool, &user.id).await?;

    let scheme = if config.platform_domain.contains("localhost") {
        "http"
    } else {
        "https"
    };

    let app_ids = user_apps.iter().map(|app| app.id.clone()).collect();
    let domains = AppDomainRepo::list_for_apps(&storage.db_pool, app_ids).await?;
    let mut primary_domains: HashMap<String, String> = HashMap::new();
    for domain in domains {
        primary_domains
            .entry(domain.app_id)
            .or_insert(domain.domain);
    }

    let mut items = Vec::with_capacity(user_apps.len());
    for app in user_apps {
        let deployments = DeploymentRepo::list_for_app(&storage.db_pool, &app.id).await?;
        let url = match primary_domains.get(&app.id) {
            Some(domain) => format!(
                "https://{}",
                domain
                    .trim_start_matches("http://")
                    .trim_start_matches("https://")
            ),
            None => format!("{}://{}.{}", scheme, app.slug, config.platform_domain),
        };

        let runtime_status = derive_runtime_status(&deployments, &runtime, &app.id);

        items.push(serde_json::json!({
            "app": app,
            "url": url,
            "runtime_status": runtime_status,
        }));
    }

    Ok(Json(serde_json::json!({
        "apps": items,
    })))
}

async fn list_scales(
    State(storage): State<Storage>,
    AppAccess { app, .. }: AppAccess,
) -> HttpResult<impl IntoResponse> {
    let scales = AppScaleRepo::list_for_app(&storage.db_pool, &app.id).await?;

    Ok(Json(serde_json::json!({ "scales": scales })))
}

fn normalize_root_dir(value: &str) -> anyhow::Result<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() || trimmed == "/" || trimmed == "./" {
        return Ok(String::new());
    }

    if trimmed.starts_with('/') {
        anyhow::bail!("Root directory path must be relative");
    }

    let path = std::path::Path::new(trimmed);
    for component in path.components() {
        if matches!(component, std::path::Component::ParentDir) {
            anyhow::bail!("Root directory cannot contain '..'");
        }
    }

    let clean = trimmed.trim_start_matches("./").trim_matches('/');
    Ok(clean.to_string())
}

#[derive(Deserialize, Validate)]
struct UpdateSettingsReq {
    #[serde(
        default,
        deserialize_with = "crate::routing::api::deserialize::trim_optional_string"
    )]
    #[garde(inner(custom(not_empty)))]
    name: Option<String>,
    #[garde(skip)]
    auto_deploy: Option<bool>,
    #[serde(
        default,
        deserialize_with = "crate::routing::api::deserialize::trim_optional_string"
    )]
    #[garde(skip)]
    root_dir: Option<String>,
}

async fn update_settings(
    State(storage): State<Storage>,
    AppSettingsAccess { app, .. }: AppSettingsAccess,
    ValidatedJson(payload): ValidatedJson<UpdateSettingsReq>,
) -> HttpResult<impl IntoResponse> {
    if let Some(auto_deploy) = payload.auto_deploy {
        AppRepo::update_auto_deploy(&storage.db_pool, &app.id, auto_deploy).await?;
    }

    if let Some(name) = payload.name {
        AppRepo::update_name(&storage.db_pool, &app.id, &name).await?;
    }

    if let Some(root_dir) = payload.root_dir {
        let normalized =
            normalize_root_dir(&root_dir).map_err(|e| HttpError::bad_request(e.to_string()))?;
        AppRepo::update_root_dir(&storage.db_pool, &app.id, &normalized).await?;
    }

    Ok(Json(serde_json::json!({
        "success": true,
    })))
}

#[derive(Deserialize, Validate)]
struct ReconnectGithubReq {
    #[garde(skip)]
    installation_id: i64,
    #[garde(skip)]
    repository_id: i64,
}

async fn reconnect_github(
    State(state): State<AppState>,
    AppSettingsAccess { app, user, .. }: AppSettingsAccess,
    ValidatedJson(payload): ValidatedJson<ReconnectGithubReq>,
) -> HttpResult<impl IntoResponse> {
    if app.source != AppSource::Github {
        return Err(HttpError::bad_request("App does not use GitHub"));
    }

    let github = state
        .github_client()
        .await
        .ok_or_else(|| HttpError::not_found("GitHub integration is disabled"))?;
    ensure_github_installation_access(&state, &user.id, payload.installation_id).await?;

    sync_selected_github_repository(
        &github,
        &state.runtime,
        &app.id,
        std::path::PathBuf::from(&app.repo_path),
        payload.installation_id,
        payload.repository_id,
        Some(app.default_branch.clone()),
    )
    .await
    .map_err(|error| {
        HttpError::bad_request(format!("Failed to fetch GitHub repository: {}", error))
    })?;

    GithubConnectionRepo::reconnect(
        &state.storage.db_pool,
        &app.id,
        payload.installation_id,
        payload.repository_id,
        &app.default_branch,
    )
    .await?;

    Ok(StatusCode::NO_CONTENT)
}

async fn disconnect_github(
    State(state): State<AppState>,
    AppSettingsAccess { app, .. }: AppSettingsAccess,
) -> HttpResult<impl IntoResponse> {
    if app.source != AppSource::Github {
        return Err(HttpError::bad_request("App does not use GitHub"));
    }

    GithubConnectionRepo::update_status(
        &state.storage.db_pool,
        &app.id,
        ConnectionStatus::Disconnected,
    )
    .await?;

    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize, Validate)]
struct UpdateBranchReq {
    #[serde(deserialize_with = "trim_string")]
    #[garde(custom(not_empty))]
    branch: String,
}

async fn update_connection_branch(
    State(state): State<AppState>,
    AppSettingsAccess { mut app, .. }: AppSettingsAccess,
    ValidatedJson(payload): ValidatedJson<UpdateBranchReq>,
) -> HttpResult<impl IntoResponse> {
    if !matches!(app.source, AppSource::Git | AppSource::Github) {
        return Err(HttpError::bad_request(
            "App does not use a remote connection",
        ));
    }

    let branch = payload.branch;

    AppRepo::update_default_branch(&state.storage.db_pool, &app.id, &branch).await?;
    app.default_branch = branch.clone();

    sync_external_app(
        state.github_client().await.as_ref(),
        &state.storage,
        &state.runtime,
        &app,
    )
    .await
    .map_err(|e| HttpError::bad_request(format!("Failed to sync with new branch: {}", e)))?;

    Ok(StatusCode::NO_CONTENT)
}

async fn sync_app(
    State(state): State<AppState>,
    AppSettingsAccess { app, .. }: AppSettingsAccess,
) -> HttpResult<impl IntoResponse> {
    if !matches!(app.source, AppSource::Git | AppSource::Github) {
        return Err(HttpError::bad_request(
            "App does not use a remote connection",
        ));
    }

    sync_external_app(
        state.github_client().await.as_ref(),
        &state.storage,
        &state.runtime,
        &app,
    )
    .await
    .map_err(|e| HttpError::bad_request(format!("Failed to sync repository: {}", e)))?;

    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize, garde::Validate)]
struct MoveAppNodeReq {
    #[garde(skip)]
    node_id: String,
}

async fn move_app_node(
    State(state): State<AppState>,
    AppOwnerAccess { app, .. }: AppOwnerAccess,
    ValidatedJson(payload): ValidatedJson<MoveAppNodeReq>,
) -> HttpResult<impl IntoResponse> {
    AppDocker::new(state, app)
        .await?
        .move_to_node(&payload.node_id)
        .await?;

    Ok(Json(serde_json::json!({
        "migrating": true,
    })))
}

#[derive(Deserialize, Validate)]
struct AddMemberReq {
    #[serde(deserialize_with = "trim_string")]
    #[garde(custom(not_empty))]
    user_id: String,
    #[garde(skip)]
    #[serde(flatten)]
    permissions: AppMemberPermissions,
}

#[derive(Deserialize, Validate)]
struct UpdateMemberReq {
    #[garde(skip)]
    #[serde(flatten)]
    permissions: AppMemberPermissions,
}

fn exceeds_own_permissions(
    user: &User,
    membership: Option<&AppMember>,
    requested: &AppMemberPermissions,
    current: Option<&AppMember>,
) -> bool {
    if user.role == UserRole::Admin {
        return false;
    }

    let Some(m) = membership else {
        return true;
    };

    if m.is_owner() {
        return false;
    }

    let had = |f: fn(&AppMember) -> bool| current.is_some_and(f);

    (requested.can_pull && !m.can_pull() && !had(|c| c.can_pull))
        || (requested.can_push && !m.can_push() && !had(|c| c.can_push))
        || (requested.can_deploy && !m.can_deploy() && !had(|c| c.can_deploy))
        || (requested.can_manage_services
            && !m.can_manage_services()
            && !had(|c| c.can_manage_services))
        || (requested.can_manage_settings
            && !m.can_manage_settings()
            && !had(|c| c.can_manage_settings))
        || (requested.can_manage_members
            && !m.can_manage_members()
            && !had(|c| c.can_manage_members))
}

async fn list_members(
    State(storage): State<Storage>,
    AppAccess { app, .. }: AppAccess,
) -> HttpResult<impl IntoResponse> {
    let members = AppRepo::list_members_with_users(&storage.db_pool, &app.id).await?;

    Ok(Json(serde_json::json!({
        "members": members,
    })))
}

async fn add_member(
    State(storage): State<Storage>,
    AppMembersAccess {
        app,
        user,
        membership,
    }: AppMembersAccess,
    ValidatedJson(payload): ValidatedJson<AddMemberReq>,
) -> HttpResult<impl IntoResponse> {
    if exceeds_own_permissions(&user, membership.as_ref(), &payload.permissions, None) {
        return Err(HttpError::forbidden(
            "You cannot grant permissions you do not have",
        ));
    }

    let target_user = UserRepo::find_by_id(&storage.db_pool, &payload.user_id).await?;

    if target_user.role == UserRole::Admin {
        return Err(HttpError::bad_request(
            "System administrators already have full access to all applications",
        ));
    }

    let existing = AppRepo::find_membership(&storage.db_pool, &app.id, &payload.user_id).await?;
    if existing.is_some() {
        return Err(HttpError::bad_request(
            "User is already a member of this application",
        ));
    }

    let member = AppRepo::upsert_member(
        &storage.db_pool,
        &app.id,
        &payload.user_id,
        payload.permissions,
    )
    .await?;

    Ok(Json(serde_json::json!({
        "member": member,
    })))
}

async fn update_member(
    State(storage): State<Storage>,
    AppMembersAccess {
        app,
        user,
        membership,
    }: AppMembersAccess,
    Path((_, user_id)): Path<(String, String)>,
    ValidatedJson(payload): ValidatedJson<UpdateMemberReq>,
) -> HttpResult<impl IntoResponse> {
    let is_owner = user.role == UserRole::Admin || membership.as_ref().is_some_and(|m| m.is_owner);
    if user.id == user_id && !is_owner {
        return Err(HttpError::bad_request(
            "You cannot modify your own permissions",
        ));
    }
    let target_user = UserRepo::find_by_id(&storage.db_pool, &user_id).await?;
    if target_user.role == UserRole::Admin {
        return Err(HttpError::bad_request(
            "Cannot modify permissions for system administrators",
        ));
    }

    let target = AppRepo::find_membership(&storage.db_pool, &app.id, &user_id).await?;
    if target.as_ref().is_some_and(|m| m.is_owner) {
        return Err(HttpError::bad_request(
            "Cannot modify permissions for the app owner",
        ));
    }

    if exceeds_own_permissions(
        &user,
        membership.as_ref(),
        &payload.permissions,
        target.as_ref(),
    ) {
        return Err(HttpError::forbidden(
            "You cannot grant permissions you do not have",
        ));
    }

    let member =
        AppRepo::upsert_member(&storage.db_pool, &app.id, &user_id, payload.permissions).await?;

    Ok(Json(serde_json::json!({
        "member": member,
    })))
}

async fn remove_member(
    State(storage): State<Storage>,
    AppAccess {
        app,
        user,
        membership,
    }: AppAccess,
    Path((_, member_user_id)): Path<(String, String)>,
) -> HttpResult<impl IntoResponse> {
    let is_self = user.id == member_user_id;
    let is_admin = user.role == UserRole::Admin;
    let can_manage_members =
        is_admin || membership.as_ref().is_some_and(|m| m.can_manage_members());

    if !is_self && !can_manage_members {
        return Err(HttpError::forbidden(
            "You do not have permission to manage members for this application",
        ));
    }

    let target_user = UserRepo::find_by_id(&storage.db_pool, &member_user_id).await?;
    if target_user.role == UserRole::Admin {
        return Err(HttpError::bad_request(
            "Cannot remove system administrators",
        ));
    }

    let target = AppRepo::find_membership(&storage.db_pool, &app.id, &member_user_id).await?;
    if target.as_ref().is_some_and(|m| m.is_owner) {
        return Err(HttpError::bad_request(
            "App owner cannot leave without transferring ownership",
        ));
    }

    AppRepo::remove_member(&storage.db_pool, &app.id, &member_user_id).await?;

    Ok(StatusCode::NO_CONTENT)
}

#[derive(Deserialize, Validate)]
struct TransferOwnershipReq {
    #[garde(custom(not_empty))]
    user_id: String,
}

async fn transfer_ownership(
    State(storage): State<Storage>,
    AppOwnerAccess { app, .. }: AppOwnerAccess,
    ValidatedJson(payload): ValidatedJson<TransferOwnershipReq>,
) -> HttpResult<impl IntoResponse> {
    let target_user = UserRepo::find_by_id(&storage.db_pool, &payload.user_id).await?;

    let member = AppRepo::transfer_ownership(&storage.db_pool, &app.id, &target_user.id).await?;

    Ok(Json(serde_json::json!({
        "member": member,
    })))
}

#[derive(Deserialize, Validate)]
struct UpdateVisibilityReq {
    #[garde(skip)]
    visibility: AppVisibility,
    #[serde(default, deserialize_with = "trim_optional_string")]
    #[garde(skip)]
    password: Option<String>,
}

async fn update_visibility(
    State(state): State<AppState>,
    AppSettingsAccess { app, .. }: AppSettingsAccess,
    ValidatedJson(payload): ValidatedJson<UpdateVisibilityReq>,
) -> HttpResult<impl IntoResponse> {
    let password_hash = match payload.visibility {
        AppVisibility::Password => {
            let pass = payload.password.as_deref().unwrap_or_default();
            if pass.is_empty() && app.visibility_password_hash.is_none() {
                return Err(HttpError::bad_request(
                    "Password is required when setting password visibility",
                ));
            }

            if !pass.is_empty() {
                Some(auth::hash_password(pass).map_err(HttpError::internal)?)
            } else {
                app.visibility_password_hash.clone()
            }
        }
        _ => None,
    };

    AppRepo::update_visibility(
        &state.storage.db_pool,
        &app.id,
        payload.visibility,
        password_hash,
    )
    .await?;

    state.runtime.proxy_sync_trigger.notify_one();

    Ok(Json(serde_json::json!({ "success": true })))
}
