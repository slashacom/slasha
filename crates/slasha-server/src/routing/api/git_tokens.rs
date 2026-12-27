use axum::{
    Json, Router,
    extract::{Path, State},
    routing::{delete, get, post},
};
use garde::Validate;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use slasha_db::{
    git_token::{GitToken, NewGitToken},
    repos::git_token::GitTokenRepo,
};

use crate::{
    HttpError, HttpResult,
    extractors::{ValidatedJson, auth::AuthUser},
    git_token,
    routing::api::{deserialize::trim_string, validation::not_empty},
    state::{AppState, Storage},
};

pub fn router() -> Router<AppState> {
    Router::new()
        .route("/", get(list_git_tokens))
        .route("/", post(create_git_token))
        .route("/{id}", delete(delete_git_token))
}

#[derive(Serialize)]
struct ListGitTokensResponse {
    tokens: Vec<GitToken>,
}

async fn list_git_tokens(
    State(storage): State<Storage>,
    AuthUser(user): AuthUser,
) -> HttpResult<Json<ListGitTokensResponse>> {
    let tokens = GitTokenRepo::list_for_user(&storage.db_pool, &user.id).await?;

    Ok(Json(ListGitTokensResponse { tokens }))
}

#[derive(Deserialize, Validate)]
struct CreateGitTokenRequest {
    #[serde(deserialize_with = "trim_string")]
    #[garde(custom(not_empty))]
    name: String,
}

#[derive(Serialize)]
struct CreateGitTokenResponse {
    token: String,
    git_token: GitToken,
}

async fn create_git_token(
    State(storage): State<Storage>,
    AuthUser(user): AuthUser,
    ValidatedJson(payload): ValidatedJson<CreateGitTokenRequest>,
) -> HttpResult<Json<CreateGitTokenResponse>> {
    if GitTokenRepo::name_exists(&storage.db_pool, &user.id, &payload.name).await? {
        return Err(HttpError::bad_request(format!(
            "Git token with name '{}' already exists",
            payload.name
        )));
    }

    let token = git_token::generate();
    let new_token = NewGitToken {
        user_id: user.id,
        name: payload.name,
        token_hash: git_token::hash(&token),
    };
    let git_token = GitTokenRepo::create(&storage.db_pool, new_token).await?;

    Ok(Json(CreateGitTokenResponse { token, git_token }))
}

async fn delete_git_token(
    State(storage): State<Storage>,
    AuthUser(user): AuthUser,
    Path(id): Path<String>,
) -> HttpResult<Json<Value>> {
    GitTokenRepo::delete(&storage.db_pool, &id, &user.id).await?;

    Ok(Json(json!({ "status": "ok" })))
}
