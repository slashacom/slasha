use std::collections::HashMap;

use bollard::{
    Docker,
    errors::Error,
    models::{ContainerInspectResponse, EndpointSettings, NetworkConnectRequest},
    query_parameters::{ListContainersOptions, RenameContainerOptions},
};
use slasha_db::{
    DbPool,
    repos::service::ServiceRepo,
    service::{Service, ServiceStatus},
};

use crate::docker::{
    DockerError, DockerResult,
    app::network::create_app_network,
    labels::{LABEL_APP_ID, LABEL_SERVICE_ID},
    naming::{app_network_name, service_container_name, service_volume_name},
    service::ServiceKindDockerExt,
};

pub fn legacy_service_container_name(service_id: &str) -> String {
    format!("slasha-svc-{}", service_id)
}

pub fn legacy_app_network_name(app_id: &str) -> String {
    format!("slasha-{}", app_id)
}

fn legacy_service_volume_name(service_id: &str) -> String {
    format!("slasha-vol-{}", service_id)
}

fn found<T>(result: Result<T, Error>) -> DockerResult<Option<T>> {
    match result {
        Ok(value) => Ok(Some(value)),
        Err(Error::DockerResponseServerError {
            status_code: 404, ..
        }) => Ok(None),
        Err(e) => Err(DockerError::from(e)),
    }
}

async fn connect(
    docker_client: &Docker,
    network: &str,
    container: &str,
    aliases: Option<Vec<String>>,
) -> DockerResult<()> {
    docker_client
        .connect_network(
            network,
            NetworkConnectRequest {
                container: container.to_string(),
                endpoint_config: Some(EndpointSettings {
                    aliases,
                    ..Default::default()
                }),
            },
        )
        .await?;

    Ok(())
}

pub async fn adopt_app_network(docker_client: &Docker, app_id: &str) -> DockerResult<()> {
    create_app_network(docker_client, app_id).await?;

    let network = app_network_name(app_id);
    let legacy_network = legacy_app_network_name(app_id);

    let containers = docker_client
        .list_containers(Some(ListContainersOptions {
            all: true,
            filters: Some(HashMap::from([(
                "label".to_string(),
                vec![format!("{}={}", LABEL_APP_ID, app_id)],
            )])),
            ..Default::default()
        }))
        .await?;

    for container in containers {
        let is_service = container
            .labels
            .is_some_and(|labels| labels.contains_key(LABEL_SERVICE_ID));
        if is_service {
            continue;
        }

        let networks = container
            .network_settings
            .and_then(|settings| settings.networks)
            .unwrap_or_default();
        if !networks.contains_key(&legacy_network) || networks.contains_key(&network) {
            continue;
        }

        let Some(id) = container.id else {
            continue;
        };

        if let Err(e) = connect(docker_client, &network, &id, None).await {
            tracing::warn!(container = %id, error = ?e, "Failed to connect legacy app container");
        }
    }

    Ok(())
}

pub async fn adopt_service(
    db_pool: &DbPool,
    docker_client: &Docker,
    mut service: Service,
) -> DockerResult<Service> {
    let name = service_container_name(&service.id);
    let legacy_name = legacy_service_container_name(&service.id);

    let current = found(docker_client.inspect_container(&name, None).await)?;
    let legacy = found(docker_client.inspect_container(&legacy_name, None).await)?;

    let Some(legacy) = legacy else {
        if current.is_none() && service.volume_name.is_none() {
            adopt_volume_only(db_pool, docker_client, &mut service).await?;
        }
        return Ok(service);
    };

    if current.is_some() {
        tracing::warn!(
            service_id = %service.id,
            container = %name,
            legacy_container = %legacy_name,
            "service already has a new container, leaving the legacy one untouched"
        );
        return Ok(service);
    }

    let volume_name = mounted_volume(&legacy, service.kind.volume_mount_path())
        .unwrap_or_else(|| legacy_service_volume_name(&service.id));
    let is_running = legacy.state.as_ref().and_then(|s| s.running) == Some(true);

    let network = app_network_name(&service.app_id);
    let is_connected = legacy
        .network_settings
        .and_then(|settings| settings.networks)
        .is_some_and(|networks| networks.contains_key(&network));
    if !is_connected {
        let aliases = vec![service.name.clone(), legacy_name.clone()];
        connect(docker_client, &network, &legacy_name, Some(aliases)).await?;
    }

    ServiceRepo::update_volume_name(db_pool, &service.id, &volume_name).await?;
    service.volume_name = Some(volume_name);

    docker_client
        .rename_container(&legacy_name, RenameContainerOptions { name: name.clone() })
        .await?;

    if service.status != ServiceStatus::Stopped {
        service.status = if is_running {
            ServiceStatus::Running
        } else {
            ServiceStatus::Stopped
        };
        ServiceRepo::update_status(db_pool, &service.id, service.status).await?;
    }

    tracing::info!(service_id = %service.id, container = %name, "adopted legacy service container");

    Ok(service)
}

async fn adopt_volume_only(
    db_pool: &DbPool,
    docker_client: &Docker,
    service: &mut Service,
) -> DockerResult<()> {
    let legacy_volume = legacy_service_volume_name(&service.id);
    if found(docker_client.inspect_volume(&legacy_volume).await)?.is_none() {
        return Ok(());
    }

    let volume = service_volume_name(service);
    if found(docker_client.inspect_volume(&volume).await)?.is_some() {
        tracing::warn!(
            service_id = %service.id,
            volume = %volume,
            legacy_volume = %legacy_volume,
            "service has both a new and a legacy volume, using the new one"
        );
        return Ok(());
    }

    ServiceRepo::update_volume_name(db_pool, &service.id, &legacy_volume).await?;
    service.volume_name = Some(legacy_volume);

    Ok(())
}

fn mounted_volume(container: &ContainerInspectResponse, mount_path: &str) -> Option<String> {
    container
        .mounts
        .as_ref()?
        .iter()
        .find(|mount| mount.destination.as_deref() == Some(mount_path))?
        .name
        .clone()
}
