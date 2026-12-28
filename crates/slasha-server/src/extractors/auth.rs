use axum::{
    extract::FromRequestParts,
    http::{Method, header, request::Parts},
};
use axum_extra::{
    TypedHeader,
    extract::CookieJar,
    headers::{Authorization, authorization::Bearer},
};
use jsonwebtoken::{DecodingKey, Validation, decode};
use slasha_db::{repos::user::UserRepo, user::User};

use crate::{AppState, HttpError, HttpResult, auth::TokenPayload};

fn needs_origin_check(parts: &Parts) -> bool {
    if !matches!(parts.method, Method::GET | Method::HEAD | Method::OPTIONS) {
        return true;
    }

    parts
        .headers
        .get(header::UPGRADE)
        .and_then(|v| v.to_str().ok())
        .is_some_and(|v| v.eq_ignore_ascii_case("websocket"))
}

fn is_trusted_origin(parts: &Parts, state: &AppState) -> bool {
    let Some(origin) = parts
        .headers
        .get(header::ORIGIN)
        .and_then(|v| v.to_str().ok())
    else {
        return false;
    };

    let Ok(url) = reqwest::Url::parse(origin) else {
        return false;
    };

    let Some(host) = url.host_str() else {
        return false;
    };

    let platform_host = state
        .config
        .platform_domain
        .split(':')
        .next()
        .unwrap_or_default();
    if host.eq_ignore_ascii_case(platform_host) {
        return true;
    }

    !state.config.env.is_production() && url.scheme() == "http" && host == "localhost"
}

pub struct AuthUser(pub User);

impl FromRequestParts<AppState> for AuthUser
where
    AppState: Send + Sync,
{
    type Rejection = HttpError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> HttpResult<Self> {
        if let Some(user) = parts.extensions.get::<User>() {
            return Ok(AuthUser(user.clone()));
        }

        let token = if let Ok(TypedHeader(Authorization(bearer))) =
            TypedHeader::<Authorization<Bearer>>::from_request_parts(parts, state).await
        {
            bearer.token().to_string()
        } else if let Some(cookie) = CookieJar::from_headers(&parts.headers).get("__slasha_jwt__")
            && !cookie.value().is_empty()
        {
            if needs_origin_check(parts) && !is_trusted_origin(parts, state) {
                return Err(HttpError::forbidden("Invalid request origin"));
            }
            cookie.value().to_string()
        } else {
            return Err(HttpError::unauthorized());
        };

        let decoding_key = DecodingKey::from_secret(state.config.jwt_secret.as_bytes());
        let mut validation = Validation::default();
        validation.validate_exp = true;

        let token_data = decode::<TokenPayload>(&token, &decoding_key, &validation)
            .map_err(|_| HttpError::unauthorized())?;

        let user = UserRepo::find_by_id(&state.storage.db_pool, &token_data.claims.id)
            .await
            .map_err(|_| HttpError::unauthorized())?;

        if token_data.claims.ver != user.session_version {
            return Err(HttpError::unauthorized());
        }

        parts.extensions.insert(user.clone());

        Ok(AuthUser(user))
    }
}

pub struct OptionalAuthUser(pub Option<User>);

impl FromRequestParts<AppState> for OptionalAuthUser
where
    AppState: Send + Sync,
{
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(
        parts: &mut Parts,
        state: &AppState,
    ) -> Result<Self, Self::Rejection> {
        let user = AuthUser::from_request_parts(parts, state)
            .await
            .ok()
            .map(|u| u.0);
        Ok(OptionalAuthUser(user))
    }
}
