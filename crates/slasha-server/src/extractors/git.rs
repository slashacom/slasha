use axum::{
    extract::FromRequestParts,
    http::{HeaderValue, StatusCode, header, request::Parts},
    response::{IntoResponse, Response},
};
use base64::prelude::*;
use slasha_db::{
    app::{App, AppMember},
    repos::{app::AppRepo, git_token::GitTokenRepo},
    user::{User, UserRole},
};
use thiserror::Error;

use crate::{AppState, HttpError, HttpResult, auth::authenticate, git_token};

#[derive(Error, Debug)]
pub enum GitError {
    #[error("Unauthorized")]
    Unauthorized,
    #[error("Wrong email, password or Git token.")]
    InvalidCredentials,
    #[error(
        "Two-factor authentication is on, so Git needs a token instead of your password. Create one in the dashboard under Settings, Git tokens."
    )]
    TwoFactorEnabled,
    #[error("Repository Not Found")]
    RepoNotFound,
    #[error("Not a member")]
    NotMember,
    #[error("Bad Request: {0}")]
    BadRequest(String),
    #[error("Internal Server Error: {0}")]
    Internal(#[from] anyhow::Error),
}

impl From<GitError> for HttpError {
    fn from(e: GitError) -> Self {
        match e {
            e @ (GitError::Unauthorized
            | GitError::InvalidCredentials
            | GitError::TwoFactorEnabled) => {
                HttpError::new(StatusCode::UNAUTHORIZED, e.to_string())
                    .with_headers([(header::WWW_AUTHENTICATE, "Basic realm=\"Git\"".to_string())])
            }
            GitError::RepoNotFound => HttpError::not_found("Repository not found"),
            GitError::NotMember => HttpError::forbidden("Not a member"),
            GitError::BadRequest(msg) => HttpError::bad_request(msg),
            GitError::Internal(e) => HttpError::internal(e),
        }
    }
}

pub struct GitRejection(HttpError);

impl IntoResponse for GitRejection {
    fn into_response(self) -> Response {
        let message = self.0.message.clone();
        let (mut parts, _) = self.0.into_response().into_parts();
        parts.headers.remove(header::CONTENT_LENGTH);
        parts.headers.insert(
            header::CONTENT_TYPE,
            HeaderValue::from_static("text/plain; charset=utf-8"),
        );

        Response::from_parts(parts, message.into())
    }
}

pub struct GitAuth {
    pub user: User,
    pub app: App,
    pub membership: Option<AppMember>,
}

impl GitAuth {
    pub fn can_pull(&self) -> bool {
        self.user.role == UserRole::Admin || self.membership.as_ref().is_some_and(|m| m.can_pull())
    }

    pub fn can_push(&self) -> bool {
        self.user.role == UserRole::Admin || self.membership.as_ref().is_some_and(|m| m.can_push())
    }
}

impl FromRequestParts<AppState> for GitAuth
where
    AppState: Send + Sync,
{
    type Rejection = GitRejection;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        Self::authorize(parts, state).await.map_err(GitRejection)
    }
}

impl GitAuth {
    async fn authorize(parts: &Parts, state: &AppState) -> HttpResult<Self> {
        let path = parts.uri.path();
        let slug = path
            .split('/')
            .find(|s| !s.is_empty())
            .ok_or_else(|| GitError::BadRequest("Missing slug".into()))?
            .trim_end_matches(".git");

        let auth_header = parts
            .headers
            .get(header::AUTHORIZATION)
            .and_then(|h| h.to_str().ok())
            .and_then(|s| s.strip_prefix("Basic "))
            .ok_or(GitError::Unauthorized)?;

        let decoded = BASE64_STANDARD
            .decode(auth_header)
            .map_err(|_| GitError::InvalidCredentials)?;

        let decoded = String::from_utf8(decoded).map_err(|_| GitError::InvalidCredentials)?;
        let (email, password) = decoded
            .split_once(':')
            .ok_or(GitError::InvalidCredentials)?;

        let user = sign_in(state, email, password).await?;

        let app = AppRepo::find_by_slug_for_user(&state.storage.db_pool, slug, &user.id)
            .await
            .map_err(|_| GitError::RepoNotFound)?;

        let membership =
            AppRepo::find_membership(&state.storage.db_pool, &app.id, &user.id).await?;

        tracing::debug!(user_id = %user.id, app_slug = %app.slug, "git auth ok");

        Ok(GitAuth {
            user,
            app,
            membership,
        })
    }
}

async fn sign_in(state: &AppState, email: &str, password: &str) -> HttpResult<User> {
    let pool = &state.storage.db_pool;

    if git_token::is_git_token(password) {
        let user = GitTokenRepo::authenticate(pool, &git_token::hash(password)).await?;
        return user.ok_or_else(|| GitError::InvalidCredentials.into());
    }

    let guard = &state.runtime.login_guard;
    let user = authenticate(pool, guard, email, password)
        .await?
        .ok_or(GitError::InvalidCredentials)?;

    if user.two_factor_enabled {
        guard.release(email);
        return Err(GitError::TwoFactorEnabled.into());
    }

    guard.reset(email);
    Ok(user)
}
