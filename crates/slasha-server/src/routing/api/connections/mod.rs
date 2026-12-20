use axum::Router;

pub mod git;
pub mod github;

use crate::{AppState, HttpError, HttpResult};

pub fn router(state: AppState) -> Router<AppState> {
    Router::new()
        .merge(github::router(state.clone()))
        .nest("/git", git::router())
}

pub(crate) fn validate_public_git_url(value: &str) -> HttpResult<String> {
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
