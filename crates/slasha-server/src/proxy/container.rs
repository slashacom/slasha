use std::{collections::HashMap, time::Duration};

use bollard::{
    Docker,
    models::{
        ContainerCreateBody, EndpointSettings, HostConfig, Mount, MountType, NetworkConnectRequest,
        NetworkCreateRequest, NetworkDisconnectRequest, NetworkingConfig, PortBinding,
        RestartPolicy, RestartPolicyNameEnum, VolumeCreateRequest,
    },
    query_parameters::{
        CreateContainerOptions, CreateImageOptions, RemoveContainerOptionsBuilder,
        StartContainerOptionsBuilder,
    },
};
use bytes::Bytes;
use futures_util::{StreamExt, stream};
use tokio::time::sleep;

use super::{ProxyError, error::ProxyResult};
use crate::{
    docker::{exec::start_container_exec, log_driver::default_log_config},
    state::Env,
};

pub const PROXY_CONTAINER_NAME: &str = "slasha-proxy";
pub const PROXY_NETWORK_NAME: &str = "slasha-proxy";
pub const CADDY_IMAGE: &str = "caddy:2.11.9";
const LEGACY_ADMIN_LISTEN: &str = "0.0.0.0:2019";

/// Ensures the Caddy proxy container and its network are created and running.
///
/// # Arguments
///
/// * `docker` - The Docker API client.
///
/// # Returns
///
/// A [`ProxyResult`] indicating success or failure.
pub async fn ensure_caddy_ready(docker: &Docker, env: Env) -> ProxyResult<()> {
    let mut container = docker
        .inspect_container(PROXY_CONTAINER_NAME, None)
        .await
        .ok();

    let config = container.as_ref().and_then(|c| c.config.as_ref());
    let is_legacy = config
        .and_then(|c| c.cmd.as_ref())
        .is_some_and(|cmd| cmd.iter().any(|arg| arg.contains(LEGACY_ADMIN_LISTEN)));
    let is_outdated = env.is_production()
        && container.is_some()
        && config.and_then(|c| c.image.as_deref()) != Some(CADDY_IMAGE);
    let is_current = container.is_some() && !is_legacy && !is_outdated;

    let has_image = is_current || ensure_image(docker).await;

    if (is_legacy || is_outdated) && has_image {
        tracing::info!(
            container = %PROXY_CONTAINER_NAME,
            image = %CADDY_IMAGE,
            "recreating proxy container"
        );
        docker
            .remove_container(
                PROXY_CONTAINER_NAME,
                Some(RemoveContainerOptionsBuilder::new().force(true).build()),
            )
            .await?;
        container = None;
    }

    if let Some(s) = container.and_then(|c| c.state) {
        // container exists, just start it
        if s.running != Some(true) {
            docker
                .start_container(
                    PROXY_CONTAINER_NAME,
                    Some(StartContainerOptionsBuilder::new().build()),
                )
                .await?;
        }

        // container running already
        return wait_for_admin_api(docker).await;
    }

    match docker
        .create_network(NetworkCreateRequest {
            name: PROXY_NETWORK_NAME.to_string(),
            driver: Some("bridge".to_string()),
            ..Default::default()
        })
        .await
    {
        // network already exists
        Ok(_)
        | Err(bollard::errors::Error::DockerResponseServerError {
            status_code: 409, ..
        }) => {}
        Err(e) => return Err(ProxyError::DockerApi(e)),
    }

    for name in ["slasha-caddy-data", "slasha-caddy-config"] {
        docker
            .create_volume(VolumeCreateRequest {
                name: Some(name.to_string()),
                ..Default::default()
            })
            .await?;
    }

    let mut port_bindings: HashMap<String, Option<Vec<PortBinding>>> = HashMap::new();

    port_bindings.insert(
        "80/tcp".into(),
        Some(vec![PortBinding {
            host_ip: None,
            host_port: Some("80".into()),
        }]),
    );
    port_bindings.insert(
        "443/tcp".into(),
        Some(vec![PortBinding {
            host_ip: None,
            host_port: Some("443".into()),
        }]),
    );

    let mut labels = HashMap::new();
    labels.insert("slasha.managed".into(), "true".into());
    labels.insert("slasha.role".into(), "proxy".into());

    docker.create_container(
        Some(CreateContainerOptions { name: Some(PROXY_CONTAINER_NAME.to_string()), ..Default::default() }),
        ContainerCreateBody {
            image: Some(CADDY_IMAGE.to_string()),
            labels: Some(labels),
            cmd: Some(vec![
                "/bin/sh".into(),
                "-c".into(),
                "printf '{\n  admin localhost:2019\n}\n' > /etc/caddy/Caddyfile && caddy run --config /etc/caddy/Caddyfile --adapter caddyfile".into(),
            ]),
            host_config: Some(HostConfig {
                port_bindings: Some(port_bindings),
                extra_hosts: Some(vec!["host.docker.internal:host-gateway".into()]),
                restart_policy: Some(RestartPolicy {
                    name: Some(RestartPolicyNameEnum::UNLESS_STOPPED),
                    ..Default::default()
                }),
                mounts: Some(vec![
                    Mount { typ: Some(MountType::VOLUME), source: Some("slasha-caddy-data".into()),   target: Some("/data".into()),   ..Default::default() },
                    Mount { typ: Some(MountType::VOLUME), source: Some("slasha-caddy-config".into()), target: Some("/config".into()), ..Default::default() },
                ]),
                log_config: Some(default_log_config()),
                ..Default::default()
            }),
            networking_config: Some(NetworkingConfig {
                endpoints_config: Some(HashMap::from([(
                    PROXY_NETWORK_NAME.to_string(),
                    EndpointSettings { network_id: Some(PROXY_NETWORK_NAME.to_string()), ..Default::default() },
                )])),
            }),
            ..Default::default()
        },
    ).await?;

    tracing::info!(
        container = %PROXY_CONTAINER_NAME,
        "container created"
    );

    docker
        .start_container(
            PROXY_CONTAINER_NAME,
            Some(StartContainerOptionsBuilder::new().build()),
        )
        .await?;

    wait_for_admin_api(docker).await
}

async fn ensure_image(docker: &Docker) -> bool {
    if docker.inspect_image(CADDY_IMAGE).await.is_ok() {
        return true;
    }

    let mut stream = docker.create_image(
        Some(CreateImageOptions {
            from_image: Some(CADDY_IMAGE.to_string()),
            ..Default::default()
        }),
        None,
        None,
    );

    while let Some(result) = stream.next().await {
        if let Err(e) = result {
            tracing::warn!(image = %CADDY_IMAGE, error = ?e, "Failed to pull image");
            return false;
        }
    }

    true
}

pub async fn exec_in_proxy(
    docker: &Docker,
    cmd: &[&str],
    stdin: Option<Vec<u8>>,
) -> ProxyResult<()> {
    let cmd = cmd.iter().map(|s| s.to_string()).collect();
    let mut exec = start_container_exec(docker, PROXY_CONTAINER_NAME, cmd, vec![], stdin.is_some())
        .await
        .map_err(|e| ProxyError::Caddy(format!("proxy exec failed: {e}")))?;

    let stderr = match stdin {
        Some(body) => {
            exec.pipe_stream_and_drain_stderr(stream::iter([Ok(Bytes::from(body))]))
                .await
        }
        None => exec.drain_stderr().await,
    }
    .map_err(|e| ProxyError::Caddy(format!("proxy exec failed: {e}")))?;

    let exit_code = exec
        .inspect_exit_code()
        .await
        .map_err(|e| ProxyError::Caddy(format!("proxy exec failed: {e}")))?;

    if exit_code != Some(0) {
        return Err(ProxyError::Caddy(stderr));
    }

    Ok(())
}

async fn wait_for_admin_api(docker: &Docker) -> ProxyResult<()> {
    for _ in 0..20 {
        if exec_in_proxy(
            docker,
            &[
                "wget",
                "-q",
                "-O",
                "/dev/null",
                "http://127.0.0.1:2019/config/",
            ],
            None,
        )
        .await
        .is_ok()
        {
            return Ok(());
        }
        sleep(Duration::from_millis(500)).await;
    }

    Err(ProxyError::Timeout(format!(
        "Caddy admin API did not become ready within 10s — check `docker logs {PROXY_CONTAINER_NAME}`"
    )))
}

pub async fn attach_proxy_alias(
    docker: &Docker,
    container_name: &str,
    alias: &str,
) -> ProxyResult<()> {
    docker
        .disconnect_network(
            PROXY_NETWORK_NAME,
            NetworkDisconnectRequest {
                container: container_name.to_string(),
                force: Some(true),
            },
        )
        .await?;

    docker
        .connect_network(
            PROXY_NETWORK_NAME,
            NetworkConnectRequest {
                container: container_name.to_string(),
                endpoint_config: Some(EndpointSettings {
                    aliases: Some(vec![alias.to_string()]),
                    ..Default::default()
                }),
            },
        )
        .await?;

    Ok(())
}
