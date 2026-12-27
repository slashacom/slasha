use anyhow::Context;
use base64::{Engine as _, engine::general_purpose::STANDARD as BASE64};
use qrcodegen::{QrCode, QrCodeEcc};
use serde::Serialize;
use sha2::{Digest, Sha256};
use slasha_db::{DbPool, crypto, repos::user::UserRepo, user::User};
use totp_rs::{Builder, Secret, Totp};

use crate::HttpResult;

const ISSUER: &str = "Slasha";
const CODE_DIGITS: usize = 6;
const RECOVERY_CODE_COUNT: usize = 10;
const RECOVERY_CODE_LENGTH: usize = 16;
const QR_BORDER: i32 = 4;

#[derive(Serialize)]
pub struct Enrollment {
    pub secret: String,
    pub url: String,
    pub qr_code: String,
}

pub fn generate_secret() -> String {
    Secret::generate().to_base32()
}

pub fn enrollment(secret: &str, email: &str) -> anyhow::Result<Enrollment> {
    let url = build_totp(secret, email)?
        .to_url()
        .context("Failed to build the authenticator URL")?;
    let qr_code = qr_code_data_url(&url)?;

    Ok(Enrollment {
        secret: secret.to_string(),
        url,
        qr_code,
    })
}

pub fn matched_step(secret: &str, code: &str, now: u64) -> anyhow::Result<Option<i64>> {
    let code = normalize_code(code);
    if !is_totp_code(&code) {
        return Ok(None);
    }

    let step = build_totp(secret, "")?.check(&code, now);

    step.map(i64::try_from)
        .transpose()
        .context("Invalid authenticator step")
}

pub fn generate_recovery_codes() -> Vec<String> {
    (0..RECOVERY_CODE_COUNT)
        .map(|_| {
            let secret = generate_secret().to_lowercase();
            secret.as_bytes()[..RECOVERY_CODE_LENGTH]
                .chunks(4)
                .map(String::from_utf8_lossy)
                .collect::<Vec<_>>()
                .join("-")
        })
        .collect()
}

pub fn hash_recovery_code(code: &str) -> String {
    hex::encode(Sha256::digest(normalize_code(code).as_bytes()))
}

pub async fn verify_code(pool: &DbPool, user: &User, code: &str) -> HttpResult<bool> {
    if !is_totp_code(&normalize_code(code)) {
        return Ok(
            UserRepo::consume_recovery_code(pool, &user.id, &hash_recovery_code(code)).await?,
        );
    }

    let encrypted = user
        .totp_secret
        .as_deref()
        .context("Two-factor authentication has no secret")?;
    let secret = crypto::decrypt(encrypted)?;

    let Some(step) = matched_step(&secret, code, unix_now())? else {
        return Ok(false);
    };

    Ok(UserRepo::consume_totp_step(pool, &user.id, step).await?)
}

pub fn unix_now() -> u64 {
    chrono::Utc::now().timestamp().unsigned_abs()
}

fn normalize_code(code: &str) -> String {
    code.chars()
        .filter(|c| !c.is_whitespace() && *c != '-')
        .collect::<String>()
        .to_uppercase()
}

fn is_totp_code(code: &str) -> bool {
    code.len() == CODE_DIGITS && code.bytes().all(|b| b.is_ascii_digit())
}

fn build_totp(secret: &str, email: &str) -> anyhow::Result<Totp> {
    let secret = Secret::try_from_base32(secret).context("Invalid authenticator secret")?;

    Builder::new()
        .with_secret(secret)
        .with_account_name(email.replace(':', ""))
        .with_issuer(Some(ISSUER))
        .build()
        .context("Failed to build the authenticator")
}

fn qr_code_data_url(text: &str) -> anyhow::Result<String> {
    let qr = QrCode::encode_text(text, QrCodeEcc::Medium).context("Failed to draw the QR code")?;
    let size = qr.size() + QR_BORDER * 2;
    let path: String = (0..qr.size())
        .flat_map(|y| (0..qr.size()).map(move |x| (x, y)))
        .filter(|(x, y)| qr.get_module(*x, *y))
        .map(|(x, y)| format!("M{},{}h1v1h-1z", x + QR_BORDER, y + QR_BORDER))
        .collect();
    let svg = format!(
        r##"<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {size} {size}" shape-rendering="crispEdges"><path fill="#fff" d="M0,0h{size}v{size}H0z"/><path d="{path}"/></svg>"##
    );

    Ok(format!("data:image/svg+xml;base64,{}", BASE64.encode(svg)))
}

#[cfg(test)]
mod tests {
    use super::*;

    const RFC_SECRET: &str = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

    #[test]
    fn accepts_the_rfc_6238_code_and_reports_its_step() {
        assert_eq!(matched_step(RFC_SECRET, "287082", 59).unwrap(), Some(1));
        assert_eq!(matched_step(RFC_SECRET, "287 082", 59).unwrap(), Some(1));
    }

    #[test]
    fn allows_one_step_of_clock_drift() {
        assert_eq!(matched_step(RFC_SECRET, "287082", 89).unwrap(), Some(1));
        assert_eq!(matched_step(RFC_SECRET, "287082", 90).unwrap(), None);
    }

    #[test]
    fn rejects_anything_that_is_not_six_digits() {
        for code in ["", "28708", "2870822", "28708a", "\u{ff12}87082"] {
            assert_eq!(matched_step(RFC_SECRET, code, 59).unwrap(), None);
        }
    }

    #[test]
    fn recovery_codes_are_unique_and_match_however_they_are_typed() {
        let codes = generate_recovery_codes();
        let unique: std::collections::HashSet<_> = codes.iter().collect();
        assert_eq!(unique.len(), RECOVERY_CODE_COUNT);

        let code = &codes[0];
        assert_eq!(code.len(), 19);
        assert_eq!(
            hash_recovery_code(code),
            hash_recovery_code(&code.replace('-', " ").to_uppercase())
        );
    }

    #[test]
    fn enrollment_describes_the_account() {
        let enrollment = enrollment(&generate_secret(), "admin@example.com").unwrap();
        assert!(enrollment.url.starts_with("otpauth://totp/Slasha:admin"));
        assert!(enrollment.url.contains("issuer=Slasha"));
        assert!(enrollment.qr_code.starts_with("data:image/svg+xml;base64,"));
    }
}
