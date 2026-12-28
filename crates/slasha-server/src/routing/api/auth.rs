use std::time::Duration;

use axum::{
    Json, Router,
    extract::State,
    middleware,
    response::IntoResponse,
    routing::{get, post},
};
use garde::Validate;
use serde::Deserialize;
use slasha_db::{
    crypto,
    repos::user::UserRepo,
    user::{NewUser, User, UserChangeset, UserRole},
};

use crate::{
    HttpError, HttpResult,
    auth::{authenticate, hash_password, issue_token, verify_password},
    extractors::{ValidatedJson, auth::AuthUser},
    login_guard::LoginGuard,
    middleware::rate_limit::{RateLimit, RateLimiter, rate_limit_middleware},
    routing::api::{
        deserialize::{trim_optional_string, trim_string},
        validation::{not_empty, strong_password},
    },
    state::{AppState, Config, Runtime, Storage},
    two_factor,
};

pub fn router() -> Router<AppState> {
    let login_limiter = RateLimiter::new(RateLimit {
        max_requests: 10,
        window: Duration::from_secs(60),
    });
    let signup_limiter = RateLimiter::new(RateLimit {
        max_requests: 3,
        window: Duration::from_secs(60),
    });

    let auth_routes = Router::new()
        .route(
            "/signup",
            post(signup).layer(middleware::from_fn_with_state(
                signup_limiter,
                rate_limit_middleware,
            )),
        )
        .route(
            "/login",
            post(login).layer(middleware::from_fn_with_state(
                login_limiter,
                rate_limit_middleware,
            )),
        );

    Router::new()
        .merge(auth_routes)
        .route("/me", get(me))
        .route("/status", get(status))
        .route("/update", post(update_profile))
        .route("/2fa/setup", post(setup_two_factor))
        .route("/2fa/enable", post(enable_two_factor))
        .route("/2fa/disable", post(disable_two_factor))
}

async fn status(State(storage): State<Storage>) -> HttpResult<impl IntoResponse> {
    let admin_count = UserRepo::admin_count(&storage.db_pool).await?;

    Ok(Json(serde_json::json!({
        "has_admin": admin_count > 0,
        "setup_token_required": admin_count == 0,
    })))
}

#[derive(Deserialize, Validate)]
pub struct SignupReq {
    #[serde(deserialize_with = "trim_string")]
    #[garde(email)]
    pub email: String,
    #[garde(custom(strong_password))]
    pub password: String,
    #[garde(skip)]
    pub confirm_password: String,
    #[serde(default)]
    #[garde(skip)]
    pub setup_token: String,
}

async fn signup(
    State(storage): State<Storage>,
    State(config): State<Config>,
    State(runtime): State<Runtime>,
    ValidatedJson(payload): ValidatedJson<SignupReq>,
) -> HttpResult<impl IntoResponse> {
    let admin_count = UserRepo::admin_count(&storage.db_pool).await?;

    if admin_count > 0 {
        return Err(HttpError::bad_request("An admin already exists"));
    }

    let Some(setup_token) = runtime.setup_token.as_ref() else {
        return Err(HttpError::bad_request(
            "No setup token is available. Restart the server to generate one.",
        ));
    };

    if payload.setup_token.trim() != setup_token.token {
        return Err(HttpError::forbidden("Invalid setup token"));
    }

    if payload.password != payload.confirm_password {
        return Err(HttpError::bad_request("Passwords do not match"));
    }

    let hashed = hash_password(&payload.password)?;
    let new_user = NewUser {
        email: payload.email.clone(),
        password_hash: hashed,
        role: UserRole::Admin,
    };

    let Some(created_user) = UserRepo::create_first_admin(&storage.db_pool, new_user).await? else {
        return Err(HttpError::bad_request("An admin already exists"));
    };

    let _ = std::fs::remove_file(&setup_token.path);

    let token = issue_token(&created_user, &config.jwt_secret)?;

    Ok(Json(serde_json::json!({
        "token": token,
        "user": created_user,
    })))
}

#[derive(Deserialize, Validate)]
pub struct LoginReq {
    #[serde(deserialize_with = "trim_string")]
    #[garde(email)]
    pub email: String,
    #[garde(custom(not_empty))]
    pub password: String,
    #[serde(default, deserialize_with = "trim_optional_string")]
    #[garde(skip)]
    pub code: Option<String>,
}

async fn login(
    State(storage): State<Storage>,
    State(config): State<Config>,
    State(runtime): State<Runtime>,
    ValidatedJson(payload): ValidatedJson<LoginReq>,
) -> HttpResult<impl IntoResponse> {
    let guard = &runtime.login_guard;
    let user = authenticate(&storage.db_pool, guard, &payload.email, &payload.password)
        .await?
        .ok_or_else(|| HttpError::bad_request("Invalid email or password"))?;

    if user.two_factor_enabled {
        let Some(code) = payload.code.as_deref().filter(|c| !c.is_empty()) else {
            guard.release(&payload.email);
            return Ok(Json(serde_json::json!({ "two_factor_required": true })));
        };

        if !two_factor::verify_code(&storage.db_pool, &user, code).await? {
            return Err(HttpError::bad_request("Invalid two-factor code"));
        }
    }

    guard.reset(&payload.email);

    let token = issue_token(&user, &config.jwt_secret)?;

    Ok(Json(serde_json::json!({
        "token": token,
        "user": user,
    })))
}

async fn me(AuthUser(user): AuthUser) -> HttpResult<impl IntoResponse> {
    Ok(Json(serde_json::json!({
        "user": user
    })))
}

#[derive(Deserialize, Validate)]
pub struct UpdateProfileReq {
    #[serde(default, deserialize_with = "trim_optional_string")]
    #[garde(inner(email))]
    pub email: Option<String>,
    #[garde(skip)]
    pub current_password: Option<String>,
    #[garde(inner(custom(strong_password)))]
    pub new_password: Option<String>,
    #[garde(skip)]
    pub confirm_new_password: Option<String>,
}

fn confirm_password(guard: &LoginGuard, user: &User, password: &str) -> HttpResult<()> {
    guard.begin(&user.email)?;

    if !verify_password(password, &user.password_hash)? {
        return Err(HttpError::bad_request("Invalid current password"));
    }

    guard.release(&user.email);
    Ok(())
}

async fn update_profile(
    AuthUser(user): AuthUser,
    State(storage): State<Storage>,
    State(config): State<Config>,
    State(runtime): State<Runtime>,
    ValidatedJson(payload): ValidatedJson<UpdateProfileReq>,
) -> HttpResult<impl IntoResponse> {
    if payload.email.is_some() || payload.new_password.is_some() {
        let current_pwd = payload.current_password.as_deref().ok_or_else(|| {
            HttpError::bad_request("Current password is required to update settings")
        })?;

        confirm_password(&runtime.login_guard, &user, current_pwd)?;
    }

    let mut new_email = None;
    let mut new_pwd_hash = None;

    if let Some(ref email) = payload.email
        && email != &user.email
    {
        if UserRepo::find_by_email(&storage.db_pool, email)
            .await?
            .is_some()
        {
            return Err(HttpError::bad_request("Email is already in use"));
        }
        new_email = Some(email.clone());
    }

    if let Some(ref new_pwd) = payload.new_password {
        let confirm_pwd = payload
            .confirm_new_password
            .as_deref()
            .ok_or_else(|| HttpError::bad_request("Confirm new password is required"))?;
        if new_pwd != confirm_pwd {
            return Err(HttpError::bad_request("New passwords do not match"));
        }
        let hashed = hash_password(new_pwd)?;
        new_pwd_hash = Some(hashed);
    }

    let updated_user = UserRepo::update(
        &storage.db_pool,
        &user.id,
        UserChangeset {
            email: new_email,
            role: None,
            password_hash: new_pwd_hash,
        },
    )
    .await?;

    let token = issue_token(&updated_user, &config.jwt_secret)?;

    Ok(Json(serde_json::json!({
        "token": token,
        "user": updated_user,
    })))
}

#[derive(Deserialize, Validate)]
struct SetupTwoFactorReq {
    #[garde(custom(not_empty))]
    password: String,
}

async fn setup_two_factor(
    AuthUser(user): AuthUser,
    State(storage): State<Storage>,
    State(runtime): State<Runtime>,
    ValidatedJson(payload): ValidatedJson<SetupTwoFactorReq>,
) -> HttpResult<impl IntoResponse> {
    confirm_password(&runtime.login_guard, &user, &payload.password)?;

    let secret = two_factor::generate_secret();
    let enrollment = two_factor::enrollment(&secret, &user.email)?;
    let encrypted = crypto::encrypt(&secret)?;

    if !UserRepo::set_pending_totp_secret(&storage.db_pool, &user.id, &encrypted).await? {
        return Err(HttpError::bad_request(
            "Two-factor authentication is already on",
        ));
    }

    Ok(Json(enrollment))
}

#[derive(Deserialize, Validate)]
struct EnableTwoFactorReq {
    #[garde(custom(not_empty))]
    code: String,
}

async fn enable_two_factor(
    AuthUser(user): AuthUser,
    State(storage): State<Storage>,
    State(config): State<Config>,
    ValidatedJson(payload): ValidatedJson<EnableTwoFactorReq>,
) -> HttpResult<impl IntoResponse> {
    if user.two_factor_enabled {
        return Err(HttpError::bad_request(
            "Two-factor authentication is already on",
        ));
    }

    let Some(encrypted) = user.totp_secret.as_deref() else {
        return Err(HttpError::bad_request(
            "Start the two-factor setup before entering a code",
        ));
    };

    let secret = crypto::decrypt(encrypted)?;
    let step = two_factor::matched_step(&secret, &payload.code, two_factor::unix_now())?
        .ok_or_else(|| HttpError::bad_request("Invalid two-factor code"))?;

    let recovery_codes = two_factor::generate_recovery_codes();
    let hashes: Vec<String> = recovery_codes
        .iter()
        .map(|code| two_factor::hash_recovery_code(code))
        .collect();

    let updated_user =
        UserRepo::enable_two_factor(&storage.db_pool, &user.id, encrypted, step, &hashes)
            .await?
            .ok_or_else(|| {
                HttpError::bad_request("The two-factor setup has changed. Start it again.")
            })?;

    tracing::info!(user_id = %user.id, "two-factor authentication turned on");

    Ok(Json(serde_json::json!({
        "token": issue_token(&updated_user, &config.jwt_secret)?,
        "user": updated_user,
        "recovery_codes": recovery_codes,
    })))
}

#[derive(Deserialize, Validate)]
struct DisableTwoFactorReq {
    #[garde(custom(not_empty))]
    password: String,
    #[garde(custom(not_empty))]
    code: String,
}

async fn disable_two_factor(
    AuthUser(user): AuthUser,
    State(storage): State<Storage>,
    State(config): State<Config>,
    State(runtime): State<Runtime>,
    ValidatedJson(payload): ValidatedJson<DisableTwoFactorReq>,
) -> HttpResult<impl IntoResponse> {
    if !user.two_factor_enabled {
        return Err(HttpError::bad_request(
            "Two-factor authentication is already off",
        ));
    }

    let guard = &runtime.login_guard;
    guard.begin(&user.email)?;

    if !verify_password(&payload.password, &user.password_hash)? {
        return Err(HttpError::bad_request("Invalid current password"));
    }

    if !two_factor::verify_code(&storage.db_pool, &user, &payload.code).await? {
        return Err(HttpError::bad_request("Invalid two-factor code"));
    }

    guard.reset(&user.email);

    let updated_user = UserRepo::disable_two_factor(&storage.db_pool, &user.id).await?;

    tracing::info!(user_id = %user.id, "two-factor authentication turned off");

    Ok(Json(serde_json::json!({
        "token": issue_token(&updated_user, &config.jwt_secret)?,
        "user": updated_user,
    })))
}
