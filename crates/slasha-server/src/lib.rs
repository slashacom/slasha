pub mod alerts;
#[cfg(feature = "embed-web")]
pub mod assets;
pub mod auth;
pub mod auto_deploy;
pub mod connections;
pub mod cron;
pub mod docker;
pub mod domain_health;
pub mod extractors;
pub mod git_token;
pub mod login_guard;
pub mod logs;
pub mod metrics;
pub mod middleware;
pub mod node_registry;
pub mod operations;
pub mod proxy;

pub mod routing;
pub mod s3;

pub mod ssh;
pub mod state;
pub mod tunnel;
pub mod two_factor;
pub mod utils;

use std::{io::Write, net::SocketAddr, os::unix::fs::OpenOptionsExt, path::Path};

use dotenv::dotenv;
pub use routing::api::{HttpError, HttpResult};
use slasha_db::{
    DbPool,
    repos::{
        github_app_config::GithubAppConfigRepo, service_backup::ServiceBackupRepo, user::UserRepo,
    },
};
pub use state::AppState;
use tokio::net::TcpListener;
use tracing::{info, warn};

use crate::state::{Clients, Config, Env, Runtime, SetupToken, Storage};

pub const VERSION: &str = match option_env!("SLASHA_VERSION") {
    Some(version) => version,
    None => env!("CARGO_PKG_VERSION"),
};

fn setup_tracing() {
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()),
        )
        .init();
}

fn setup_dirs() -> (
    std::path::PathBuf, // sqlite db
    std::path::PathBuf, // duckdb
    std::path::PathBuf, // repos
    std::path::PathBuf, // logs
    std::path::PathBuf, // nodes
    std::path::PathBuf, // services backup dir
) {
    let data_dir = utils::ensure_dir(
        dirs::home_dir()
            .expect("Failed to get home directory")
            .join(".slasha"),
    );
    if let Err(e) = utils::restrict_to_owner(&data_dir) {
        warn!(path = %data_dir.display(), error = %e, "failed to restrict data directory permissions");
    }

    let services_backup_dir = match std::env::var("SLASHA_SERVICES_BACKUP_DIR") {
        Ok(dir) => utils::ensure_dir(std::path::PathBuf::from(dir)),
        Err(_) => utils::ensure_dir(data_dir.join("backups").join("services")),
    };

    (
        data_dir.join("slasha.db"),
        data_dir.join("slasha.duckdb"),
        data_dir.join("repos"),
        data_dir.join("logs"),
        utils::ensure_dir(data_dir.join("nodes")),
        services_backup_dir,
    )
}

async fn init_setup_token(pool: &DbPool, data_dir: &Path) -> anyhow::Result<Option<SetupToken>> {
    let path = data_dir.join("setup-token");
    let _ = std::fs::remove_file(&path);

    if UserRepo::admin_count(pool).await? > 0 {
        return Ok(None);
    }

    let token = std::env::var("SLASHA_SETUP_TOKEN")
        .ok()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .unwrap_or_else(|| uuid::Uuid::new_v4().simple().to_string());

    std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .mode(0o600)
        .open(&path)?
        .write_all(token.as_bytes())?;

    info!(
        "no admin account exists yet; the setup token required to create one is in {}",
        path.display()
    );

    Ok(Some(SetupToken { token, path }))
}

async fn run_server(address: SocketAddr, state: AppState) -> anyhow::Result<()> {
    info!("server starting on http://{}", address);

    let app = routing::router(state.clone()).with_state(state);
    let listener = TcpListener::bind(address).await?;
    axum::serve(
        listener,
        app.into_make_service_with_connect_info::<SocketAddr>(),
    )
    .await?;

    Ok(())
}

pub async fn serve() -> anyhow::Result<()> {
    dotenv().ok();
    setup_tracing();

    let (db_path, duckdb_path, repos_dir, _logs_dir, nodes_dir, services_backup_dir) = setup_dirs();

    let slasha_env = Env::from_str_or_default(
        &std::env::var("SLASHA_ENV").unwrap_or_else(|_| "development".to_string()),
    );

    // fallback to legacy jwt_secret if slasha_jwt_secret is not set
    let jwt_secret = std::env::var("SLASHA_JWT_SECRET")
        .or_else(|_| std::env::var("JWT_SECRET"))
        .expect("SLASHA_JWT_SECRET must be set");
    let platform_domain =
        std::env::var("SLASHA_PLATFORM_DOMAIN").expect("SLASHA_PLATFORM_DOMAIN must be set");
    let port = std::env::var("SLASHA_PORT")
        .ok()
        .and_then(|p| p.parse().ok())
        .unwrap_or(3000);

    if jwt_secret.len() < 32 {
        if slasha_env.is_production() {
            anyhow::bail!("SLASHA_JWT_SECRET must be at least 32 characters in production");
        }
        warn!(
            "SLASHA_JWT_SECRET is shorter than 32 characters. Use a long random value in production."
        );
    }

    let config = Config::new(slasha_env, jwt_secret, platform_domain, port);

    let slasha_key = std::env::var("SLASHA_KEY").ok();
    if slasha_key.is_none() {
        if slasha_env.is_production() {
            anyhow::bail!("SLASHA_KEY must be set in production");
        }
        warn!(
            "SLASHA_KEY is not set. Sensitive credentials will be stored unencrypted in the database. This is dangerous! Set SLASHA_KEY and restart the server."
        );
    }

    slasha_db::init(
        db_path.to_str().expect("Invalid DB path"),
        duckdb_path.to_str().expect("Invalid DuckDB path"),
        slasha_key.as_deref(),
    );

    let storage = Storage::new(&db_path, &duckdb_path, repos_dir, services_backup_dir)?;

    let data_dir = db_path
        .parent()
        .ok_or_else(|| anyhow::anyhow!("Invalid DB path"))?;
    let setup_token = init_setup_token(&storage.db_pool, data_dir).await?;
    logs::retention::spawn_log_retention(
        storage.duckdb_pool.clone(),
        logs::retention::LogSettings::from_env(data_dir),
    );

    let github_config = GithubAppConfigRepo::get(&storage.db_pool).await?;
    let github_client = github_config
        .as_ref()
        .map(connections::GithubClient::from_config)
        .transpose()?;

    let clients = Clients::new(github_client);
    let node_registry = node_registry::NodeRegistry::new(nodes_dir);

    let docker_client = node_registry
        .get_local_client()
        .expect("Failed to connect to local Docker daemon");

    proxy::container::ensure_caddy_ready(&docker_client, slasha_env).await?;
    metrics::app::AppMetricsCollector::new(
        storage.duckdb_pool.clone(),
        storage.db_pool.clone(),
        node_registry.clone(),
    )
    .spawn();
    metrics::node::NodeMetricsCollector::new(
        storage.duckdb_pool.clone(),
        storage.db_pool.clone(),
        node_registry.clone(),
    )
    .spawn();
    let alert_check_trigger = alerts::spawn_alert_worker(
        storage.db_pool.clone(),
        storage.duckdb_pool.clone(),
        config.clone(),
    );

    let proxy_sync_trigger = proxy::spawn_route_syncer(
        node_registry.clone(),
        clients.clone(),
        storage.db_pool.clone(),
        config.clone(),
    );

    proxy::spawn_container_watcher(
        node_registry.clone(),
        storage.db_pool.clone(),
        proxy_sync_trigger.clone(),
    );

    let runtime = Runtime::new(
        storage.duckdb_pool.clone(),
        proxy_sync_trigger,
        alert_check_trigger,
        setup_token,
    )
    .await?;

    cron::spawn_cron_scheduler(
        storage.db_pool.clone(),
        node_registry.clone(),
        runtime.log_bus.clone(),
    );

    let state = AppState::new(config, node_registry, clients, storage, runtime);

    ServiceBackupRepo::mark_zombie_backups_failed(&state.storage.db_pool).await?;

    if state.config.env.is_production()
        && let Err(e) = ssh::regenerate_authorized_keys(&state.storage).await
    {
        warn!("Failed to regenerate authorized_keys: {e:#}");
    }

    docker::service::scheduler::spawn_service_backup_scheduler(state.clone());

    docker::sync::startup_container_sync(&state).await?;

    state.runtime.proxy_sync_trigger.notify_one();

    run_server(SocketAddr::from(([0, 0, 0, 0], port)), state).await?;

    Ok(())
}
