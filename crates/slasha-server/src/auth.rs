use std::sync::LazyLock;

use anyhow::Context;
use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString, rand_core::OsRng},
};
use jsonwebtoken::{EncodingKey, Header, encode};
use serde::{Deserialize, Serialize};
use slasha_db::{DbPool, repos::user::UserRepo, user::User};

use crate::{HttpResult, login_guard::LoginGuard};

const TOKEN_LIFETIME_SECS: i64 = 30 * 24 * 60 * 60;

static UNKNOWN_USER_HASH: LazyLock<String> = LazyLock::new(|| {
    hash_password(&uuid::Uuid::new_v4().to_string()).expect("Failed to hash placeholder password")
});

pub fn hash_password(password: &str) -> anyhow::Result<String> {
    let salt = SaltString::generate(&mut OsRng);
    let argon2 = Argon2::default();

    let password_hash = argon2
        .hash_password(password.as_bytes(), &salt)
        .context("Failed to hash password")?
        .to_string();

    Ok(password_hash)
}

pub fn verify_password(password: &str, hash: &str) -> anyhow::Result<bool> {
    let parsed_hash = PasswordHash::new(hash).context("Invalid hash format")?;

    Ok(Argon2::default()
        .verify_password(password.as_bytes(), &parsed_hash)
        .is_ok())
}

#[derive(Debug, Serialize, Deserialize)]
pub struct TokenPayload {
    pub id: String,
    pub email: String,
    pub exp: usize,
    #[serde(default)]
    pub ver: i32,
}

pub async fn authenticate(
    pool: &DbPool,
    guard: &LoginGuard,
    email: &str,
    password: &str,
) -> HttpResult<Option<User>> {
    guard.begin(email)?;

    let user = UserRepo::find_by_email(pool, email).await?;
    let hash = user
        .as_ref()
        .map_or(UNKNOWN_USER_HASH.as_str(), |u| u.password_hash.as_str());

    if !verify_password(password, hash)? {
        return Ok(None);
    }

    Ok(user)
}

pub fn issue_token(user: &User, secret: &str) -> anyhow::Result<String> {
    let payload = TokenPayload {
        id: user.id.clone(),
        email: user.email.clone(),
        exp: (chrono::Utc::now().timestamp() + TOKEN_LIFETIME_SECS) as usize,
        ver: user.session_version,
    };

    create_jwt(&payload, secret)
}

fn create_jwt(payload: &TokenPayload, secret: &str) -> anyhow::Result<String> {
    let encoding_key = EncodingKey::from_secret(secret.as_bytes());

    encode(&Header::default(), payload, &encoding_key).context("Failed to encode JWT")
}
