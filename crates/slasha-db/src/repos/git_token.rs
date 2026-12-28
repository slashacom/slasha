use chrono::{Duration, Utc};
use diesel::prelude::*;

use crate::{
    connection::DbPool,
    error::{DbError, DbResult},
    models::{
        git_token::{GitToken, NewGitToken},
        schema::{git_tokens, users},
        user::User,
    },
};

pub struct GitTokenRepo;

impl GitTokenRepo {
    pub async fn list_for_user(pool: &DbPool, user_id: &str) -> DbResult<Vec<GitToken>> {
        let pool = pool.clone();
        let user_id = user_id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(git_tokens::table
                .filter(git_tokens::user_id.eq(&user_id))
                .order(git_tokens::created_at.desc())
                .select(GitToken::as_select())
                .load(&mut conn)?)
        })
        .await?
    }

    pub async fn name_exists(pool: &DbPool, user_id: &str, name: &str) -> DbResult<bool> {
        let tokens = Self::list_for_user(pool, user_id).await?;
        Ok(tokens.iter().any(|t| t.name.eq_ignore_ascii_case(name)))
    }

    pub async fn create(pool: &DbPool, token: NewGitToken) -> DbResult<GitToken> {
        let pool = pool.clone();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            Ok(diesel::insert_into(git_tokens::table)
                .values((
                    git_tokens::id.eq(uuid::Uuid::new_v4().to_string()),
                    git_tokens::user_id.eq(&token.user_id),
                    git_tokens::name.eq(&token.name),
                    git_tokens::token_hash.eq(&token.token_hash),
                ))
                .returning(GitToken::as_returning())
                .get_result(&mut conn)?)
        })
        .await?
    }

    pub async fn delete(pool: &DbPool, id: &str, user_id: &str) -> DbResult<()> {
        let pool = pool.clone();
        let id = id.to_string();
        let user_id = user_id.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let deleted = diesel::delete(
                git_tokens::table
                    .filter(git_tokens::id.eq(&id))
                    .filter(git_tokens::user_id.eq(&user_id)),
            )
            .execute(&mut conn)?;

            if deleted == 0 {
                return Err(DbError::NotFound("Git token not found".into()));
            }

            Ok(())
        })
        .await?
    }

    pub async fn authenticate(pool: &DbPool, token_hash: &str) -> DbResult<Option<User>> {
        let pool = pool.clone();
        let token_hash = token_hash.to_string();
        tokio::task::spawn_blocking(move || {
            let mut conn = pool.get()?;
            let found: Option<(GitToken, User)> = git_tokens::table
                .inner_join(users::table)
                .filter(git_tokens::token_hash.eq(&token_hash))
                .select((GitToken::as_select(), User::as_select()))
                .first(&mut conn)
                .optional()?;

            let Some((token, user)) = found else {
                return Ok(None);
            };

            let now = Utc::now().naive_utc();
            if token
                .last_used_at
                .is_none_or(|used| now - used >= Duration::minutes(1))
            {
                diesel::update(git_tokens::table.filter(git_tokens::id.eq(&token.id)))
                    .set(git_tokens::last_used_at.eq(now))
                    .execute(&mut conn)?;
            }

            Ok(Some(user))
        })
        .await?
    }
}
