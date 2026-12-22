use diesel::prelude::*;

use crate::{
    connection::DbPool,
    crypto,
    error::{DbError, DbResult},
    models::{
        app::App,
        schema::{apps, service_env_vars, services},
        service::{NewService, NewServiceEnvVar, Service, ServiceEnvVar, ServiceStatus},
    },
};

pub struct ServiceRepo;

impl ServiceRepo {
    pub async fn list_for_node(pool: &DbPool, node_id: &str) -> DbResult<Vec<(App, Service)>> {
        let pool = pool.clone();
        let node_id = node_id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(services::table
                .inner_join(apps::table)
                .filter(apps::node_id.eq(&node_id))
                .order(services::created_at.desc())
                .select((App::as_select(), Service::as_select()))
                .load::<(App, Service)>(&mut conn)?)
        })
        .await?
    }

    pub async fn list_for_app(pool: &DbPool, app_id: &str) -> DbResult<Vec<Service>> {
        let pool = pool.clone();
        let app_id = app_id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(services::table
                .filter(services::app_id.eq(&app_id))
                .order(services::created_at.desc())
                .load::<Service>(&mut conn)?)
        })
        .await?
    }

    pub async fn find(pool: &DbPool, id: &str, app_id: &str) -> DbResult<Service> {
        let pool = pool.clone();
        let id = id.to_string();
        let app_id = app_id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            services::table
                .filter(services::id.eq(&id))
                .filter(services::app_id.eq(&app_id))
                .first::<Service>(&mut conn)
                .optional()?
                .ok_or_else(|| DbError::NotFound("service not found".into()))
        })
        .await?
    }

    pub async fn find_by_id(pool: &DbPool, id: &str) -> DbResult<Service> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            services::table
                .filter(services::id.eq(&id))
                .first::<Service>(&mut conn)
                .optional()?
                .ok_or_else(|| DbError::NotFound("service not found".into()))
        })
        .await?
    }

    pub async fn name_exists(pool: &DbPool, app_id: &str, name: &str) -> DbResult<bool> {
        let pool = pool.clone();
        let app_id = app_id.to_string();
        let name = name.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let existing_names: Vec<String> = services::table
                .filter(services::app_id.eq(&app_id))
                .select(services::name)
                .load::<String>(&mut conn)?;

            Ok(existing_names.iter().any(|n| n.eq_ignore_ascii_case(&name)))
        })
        .await?
    }

    pub async fn find_by_name(
        pool: &DbPool,
        app_id: &str,
        name: &str,
    ) -> DbResult<Option<Service>> {
        let pool = pool.clone();
        let app_id = app_id.to_string();
        let name = name.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let services: Vec<Service> = services::table
                .filter(services::app_id.eq(&app_id))
                .load::<Service>(&mut conn)?;

            Ok(services
                .into_iter()
                .find(|s| s.name.eq_ignore_ascii_case(&name)))
        })
        .await?
    }

    pub async fn create_with_env_vars(
        pool: &DbPool,
        service: NewService,
        vars: Vec<NewServiceEnvVar>,
    ) -> DbResult<Service> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            conn.transaction::<_, DbError, _>(|tx| {
                let inserted_service: Service = diesel::insert_into(services::table)
                    .values(&service)
                    .returning(Service::as_returning())
                    .get_result(tx)?;

                if !vars.is_empty() {
                    let mut inserts = Vec::with_capacity(vars.len());
                    for v in vars {
                        let encrypted_value = crypto::encrypt(&v.value)?;
                        inserts.push((
                            service_env_vars::id.eq(uuid::Uuid::new_v4().to_string()),
                            service_env_vars::service_id.eq(v.service_id),
                            service_env_vars::key.eq(v.key),
                            service_env_vars::value.eq(encrypted_value),
                        ));
                    }
                    diesel::insert_into(service_env_vars::table)
                        .values(&inserts)
                        .execute(tx)?;
                }

                Ok(inserted_service)
            })
        })
        .await?
    }

    pub async fn update_status(pool: &DbPool, id: &str, status: ServiceStatus) -> DbResult<()> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            diesel::update(services::table.filter(services::id.eq(&id)))
                .set((
                    services::status.eq(status.to_string()),
                    services::updated_at.eq(chrono::Utc::now().naive_utc()),
                ))
                .execute(&mut conn)?;
            Ok(())
        })
        .await?
    }

    pub async fn update_image_digest(pool: &DbPool, id: &str, digest: &str) -> DbResult<()> {
        let pool = pool.clone();
        let id = id.to_string();
        let digest = digest.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            diesel::update(services::table.filter(services::id.eq(&id)))
                .set((
                    services::image_digest.eq(Some(digest)),
                    services::updated_at.eq(chrono::Utc::now().naive_utc()),
                ))
                .execute(&mut conn)?;
            Ok(())
        })
        .await?
    }

    pub async fn update_volume_name(pool: &DbPool, id: &str, volume_name: &str) -> DbResult<()> {
        let pool = pool.clone();
        let id = id.to_string();
        let volume_name = volume_name.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            diesel::update(services::table.filter(services::id.eq(&id)))
                .set((
                    services::volume_name.eq(Some(volume_name)),
                    services::updated_at.eq(chrono::Utc::now().naive_utc()),
                ))
                .execute(&mut conn)?;
            Ok(())
        })
        .await?
    }

    pub async fn delete(pool: &DbPool, id: &str) -> DbResult<Service> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let svc = services::table
                .filter(services::id.eq(&id))
                .first::<Service>(&mut conn)
                .optional()?
                .ok_or_else(|| DbError::NotFound("service not found".into()))?;

            diesel::delete(services::table.filter(services::id.eq(&id))).execute(&mut conn)?;
            Ok(svc)
        })
        .await?
    }

    pub async fn get_env_vars(pool: &DbPool, service_id: &str) -> DbResult<Vec<ServiceEnvVar>> {
        let pool = pool.clone();
        let service_id = service_id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let mut vars = service_env_vars::table
                .filter(service_env_vars::service_id.eq(&service_id))
                .order(service_env_vars::key.asc())
                .load::<ServiceEnvVar>(&mut conn)?;

            for var in &mut vars {
                var.value = crypto::decrypt(&var.value)?;
            }

            Ok(vars)
        })
        .await?
    }

    pub async fn set_env_vars(
        pool: &DbPool,
        service_id: &str,
        vars: Vec<NewServiceEnvVar>,
    ) -> DbResult<Vec<ServiceEnvVar>> {
        let pool = pool.clone();
        let service_id_str = service_id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            conn.transaction::<_, DbError, _>(|tx| {
                diesel::delete(
                    service_env_vars::table
                        .filter(service_env_vars::service_id.eq(&service_id_str)),
                )
                .execute(tx)?;
                if !vars.is_empty() {
                    let mut inserts = Vec::with_capacity(vars.len());
                    for v in vars {
                        let encrypted_value = crypto::encrypt(&v.value)?;
                        inserts.push((
                            service_env_vars::id.eq(uuid::Uuid::new_v4().to_string()),
                            service_env_vars::service_id.eq(v.service_id),
                            service_env_vars::key.eq(v.key),
                            service_env_vars::value.eq(encrypted_value),
                        ));
                    }
                    diesel::insert_into(service_env_vars::table)
                        .values(&inserts)
                        .execute(tx)?;
                }

                let mut vars = service_env_vars::table
                    .filter(service_env_vars::service_id.eq(&service_id_str))
                    .order(service_env_vars::key.asc())
                    .load::<ServiceEnvVar>(tx)?;

                for var in &mut vars {
                    var.value = crypto::decrypt(&var.value)?;
                }

                Ok(vars)
            })
        })
        .await?
    }

    pub async fn get_env_var_value(
        pool: &DbPool,
        service_id: &str,
        key: &str,
    ) -> DbResult<Option<String>> {
        let pool = pool.clone();
        let service_id = service_id.to_string();
        let key = key.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let val: Option<String> = service_env_vars::table
                .filter(service_env_vars::service_id.eq(&service_id))
                .filter(service_env_vars::key.eq(&key))
                .select(service_env_vars::value)
                .first::<String>(&mut conn)
                .optional()?;

            match val {
                Some(v) => Ok(Some(crypto::decrypt(&v)?)),
                None => Ok(None),
            }
        })
        .await?
    }
}
