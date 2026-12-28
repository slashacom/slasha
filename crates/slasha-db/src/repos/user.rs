use chrono::Utc;
use diesel::prelude::*;

use crate::{
    connection::DbPool,
    error::{DbError, DbResult},
    models::{
        schema::users,
        user::{NewUser, User, UserChangeset, UserRole},
    },
};

pub struct UserRepo;

impl UserRepo {
    pub async fn admin_count(pool: &DbPool) -> DbResult<i64> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let count = users::table
                .filter(users::role.eq(UserRole::Admin))
                .count()
                .get_result::<i64>(&mut conn)?;
            Ok(count)
        })
        .await?
    }

    pub async fn find_by_id(pool: &DbPool, id: &str) -> DbResult<User> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            users::table
                .filter(users::id.eq(&id))
                .first::<User>(&mut conn)
                .optional()?
                .ok_or_else(|| DbError::NotFound(format!("user '{}' not found", id)))
        })
        .await?
    }

    pub async fn find_by_email(pool: &DbPool, email: &str) -> DbResult<Option<User>> {
        let pool = pool.clone();
        let email = email.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(users::table
                .filter(users::email.eq(&email))
                .first::<User>(&mut conn)
                .optional()?)
        })
        .await?
    }

    pub async fn list(pool: &DbPool) -> DbResult<Vec<User>> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(users::table
                .order(users::created_at.desc())
                .load::<User>(&mut conn)?)
        })
        .await?
    }

    pub async fn create(pool: &DbPool, user: NewUser) -> DbResult<User> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let id = uuid::Uuid::new_v4().to_string();
            let inserted_user: User = diesel::insert_into(users::table)
                .values((
                    users::id.eq(&id),
                    users::email.eq(&user.email),
                    users::password_hash.eq(&user.password_hash),
                    users::role.eq(user.role),
                ))
                .returning(User::as_returning())
                .get_result(&mut conn)?;

            Ok(inserted_user)
        })
        .await?
    }

    pub async fn create_first_admin(pool: &DbPool, user: NewUser) -> DbResult<Option<User>> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            conn.immediate_transaction::<_, DbError, _>(|conn| {
                let admin_count = users::table
                    .filter(users::role.eq(UserRole::Admin))
                    .count()
                    .get_result::<i64>(conn)?;

                if admin_count > 0 {
                    return Ok(None);
                }

                let id = uuid::Uuid::new_v4().to_string();
                let inserted_user: User = diesel::insert_into(users::table)
                    .values((
                        users::id.eq(&id),
                        users::email.eq(&user.email),
                        users::password_hash.eq(&user.password_hash),
                        users::role.eq(UserRole::Admin),
                    ))
                    .returning(User::as_returning())
                    .get_result(conn)?;

                Ok(Some(inserted_user))
            })
        })
        .await?
    }

    pub async fn update(pool: &DbPool, id: &str, changeset: UserChangeset) -> DbResult<User> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let version_bump = i32::from(changeset.password_hash.is_some());

            let updated_user: User = diesel::update(users::table.filter(users::id.eq(&id)))
                .set((
                    &changeset,
                    users::session_version.eq(users::session_version + version_bump),
                    users::updated_at.eq(Utc::now().naive_utc()),
                ))
                .returning(User::as_returning())
                .get_result(&mut conn)?;

            Ok(updated_user)
        })
        .await?
    }

    pub async fn set_pending_totp_secret(
        pool: &DbPool,
        id: &str,
        encrypted_secret: &str,
    ) -> DbResult<bool> {
        let pool = pool.clone();
        let id = id.to_string();
        let encrypted_secret = encrypted_secret.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let updated = diesel::update(
                users::table
                    .filter(users::id.eq(&id))
                    .filter(users::two_factor_enabled.eq(false)),
            )
            .set(users::totp_secret.eq(&encrypted_secret))
            .execute(&mut conn)?;

            Ok(updated == 1)
        })
        .await?
    }

    pub async fn enable_two_factor(
        pool: &DbPool,
        id: &str,
        encrypted_secret: &str,
        step: i64,
        recovery_code_hashes: &[String],
    ) -> DbResult<Option<User>> {
        let pool = pool.clone();
        let id = id.to_string();
        let encrypted_secret = encrypted_secret.to_string();
        let recovery_codes = serde_json::to_string(recovery_code_hashes)
            .map_err(|e| DbError::Data(format!("invalid recovery codes: {e}")))?;
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(diesel::update(
                users::table
                    .filter(users::id.eq(&id))
                    .filter(users::two_factor_enabled.eq(false))
                    .filter(users::totp_secret.eq(&encrypted_secret)),
            )
            .set((
                users::two_factor_enabled.eq(true),
                users::totp_last_step.eq(step),
                users::recovery_codes.eq(&recovery_codes),
                users::session_version.eq(users::session_version + 1),
                users::updated_at.eq(Utc::now().naive_utc()),
            ))
            .returning(User::as_returning())
            .get_result(&mut conn)
            .optional()?)
        })
        .await?
    }

    pub async fn disable_two_factor(pool: &DbPool, id: &str) -> DbResult<User> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(diesel::update(users::table.filter(users::id.eq(&id)))
                .set((
                    users::two_factor_enabled.eq(false),
                    users::totp_secret.eq(None::<String>),
                    users::totp_last_step.eq(None::<i64>),
                    users::recovery_codes.eq(None::<String>),
                    users::session_version.eq(users::session_version + 1),
                    users::updated_at.eq(Utc::now().naive_utc()),
                ))
                .returning(User::as_returning())
                .get_result(&mut conn)?)
        })
        .await?
    }

    pub async fn consume_totp_step(pool: &DbPool, id: &str, step: i64) -> DbResult<bool> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let updated = diesel::update(
                users::table.filter(users::id.eq(&id)).filter(
                    users::totp_last_step
                        .is_null()
                        .or(users::totp_last_step.lt(step)),
                ),
            )
            .set(users::totp_last_step.eq(step))
            .execute(&mut conn)?;

            Ok(updated == 1)
        })
        .await?
    }

    pub async fn consume_recovery_code(pool: &DbPool, id: &str, code_hash: &str) -> DbResult<bool> {
        let pool = pool.clone();
        let id = id.to_string();
        let code_hash = code_hash.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            conn.immediate_transaction::<_, DbError, _>(|conn| {
                let stored = users::table
                    .filter(users::id.eq(&id))
                    .select(users::recovery_codes)
                    .first::<Option<String>>(conn)?;

                let Some(stored) = stored else {
                    return Ok(false);
                };

                let mut hashes: Vec<String> = serde_json::from_str(&stored)
                    .map_err(|e| DbError::Data(format!("invalid recovery codes: {e}")))?;
                let before = hashes.len();
                hashes.retain(|hash| hash != &code_hash);

                if hashes.len() == before {
                    return Ok(false);
                }

                let remaining = serde_json::to_string(&hashes)
                    .map_err(|e| DbError::Data(format!("invalid recovery codes: {e}")))?;
                diesel::update(users::table.filter(users::id.eq(&id)))
                    .set(users::recovery_codes.eq(remaining))
                    .execute(conn)?;

                Ok(true)
            })
        })
        .await?
    }

    pub async fn delete(pool: &DbPool, id: &str) -> DbResult<User> {
        let pool = pool.clone();
        let id = id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let user = users::table
                .filter(users::id.eq(&id))
                .first::<User>(&mut conn)
                .optional()?
                .ok_or_else(|| DbError::NotFound(format!("user '{}' not found", id)))?;

            diesel::delete(users::table.filter(users::id.eq(&id))).execute(&mut conn)?;
            Ok(user)
        })
        .await?
    }
}
