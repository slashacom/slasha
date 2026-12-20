use anyhow::{Context, Result};

const SERVICE: &str = "slasha";
const TOKEN_ENV: &str = "SLASHA_TOKEN";

/// Canonicalizes a server URL by ensuring a scheme and stripping trailing slashes.
///
/// # Arguments
///
/// * `server_url` - Raw server URL string slice.
///
/// # Returns
///
/// A normalized canonical URL string.
pub fn canonicalize_server_url(server_url: &str) -> String {
    let trimmed = server_url.trim().trim_end_matches('/');
    if let Some((scheme, rest)) = split_http_scheme(trimmed) {
        return format!("{scheme}://{rest}");
    }

    let trimmed = match trimmed.parse::<std::net::Ipv6Addr>() {
        Ok(ip) => format!("[{ip}]"),
        Err(_) => trimmed.to_string(),
    };

    let scheme = if is_loopback_server(&format!("http://{trimmed}")) {
        "http"
    } else {
        "https"
    };
    format!("{scheme}://{trimmed}")
}

fn split_http_scheme(url: &str) -> Option<(&'static str, &str)> {
    let (scheme, rest) = url.split_once("://")?;
    if scheme.eq_ignore_ascii_case("https") {
        return Some(("https", rest));
    }
    if scheme.eq_ignore_ascii_case("http") {
        return Some(("http", rest));
    }
    None
}

pub fn is_loopback_server(server_url: &str) -> bool {
    let Ok(url) = url::Url::parse(server_url) else {
        return false;
    };

    match url.host() {
        Some(url::Host::Domain(domain)) => {
            let domain = domain.trim_end_matches('.').to_ascii_lowercase();
            domain == "localhost" || domain.ends_with(".localhost")
        }
        Some(url::Host::Ipv4(ip)) => ip.is_loopback(),
        Some(url::Host::Ipv6(ip)) => ip.is_loopback(),
        None => false,
    }
}

pub fn insecure_server_warning(server_url: &str) -> Option<String> {
    let canonical = canonicalize_server_url(server_url);
    if !canonical.starts_with("http://") || is_loopback_server(&canonical) {
        return None;
    }

    let origin = url::Url::parse(&canonical)
        .map(|url| url.origin().ascii_serialization())
        .unwrap_or_else(|_| "this server".to_string());

    Some(format!(
        "{origin} uses plain HTTP: your credentials and API token are sent unencrypted. Use https:// unless this network is trusted."
    ))
}

/// Formats the OS keyring account key for a given server URL.
///
/// # Arguments
///
/// * `server_url` - Target server base URL slice.
///
/// # Returns
///
/// A formatted keyring account string.
pub fn keyring_user_key(server_url: &str) -> String {
    let normalized = canonicalize_server_url(server_url);
    format!("auth_token@{}", normalized)
}

/// Retrieves the stored authentication token from `SLASHA_TOKEN` env var or OS keyring.
///
/// # Arguments
///
/// * `server_url` - Target server base URL slice.
///
/// # Returns
///
/// An optional authentication token string.
pub fn get_auth_token(server_url: &str) -> Result<Option<String>> {
    if let Ok(token) = std::env::var(TOKEN_ENV) {
        let trimmed = token.trim();
        if !trimmed.is_empty() {
            return Ok(Some(trimmed.to_string()));
        }
    }

    let user_key = keyring_user_key(server_url);
    let entry = keyring::Entry::new(SERVICE, &user_key)?;

    match entry.get_password() {
        Ok(token) => Ok(Some(token)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(anyhow::anyhow!("Failed to read keyring: {e}")),
    }
}

/// Persists an authentication token into the OS keyring for a target server URL.
///
/// # Arguments
///
/// * `server_url` - Target server base URL slice.
/// * `token` - Authentication token string.
pub fn set_auth_token(server_url: &str, token: &str) -> Result<()> {
    let user_key = keyring_user_key(server_url);
    let entry = keyring::Entry::new(SERVICE, &user_key)?;
    entry
        .set_password(token)
        .context("Failed to write to keyring")?;

    Ok(())
}

/// Removes the stored authentication token from the OS keyring for a target server URL.
///
/// # Arguments
///
/// * `server_url` - Target server base URL slice.
pub fn clear_auth_token(server_url: &str) -> Result<()> {
    let user_key = keyring_user_key(server_url);
    let entry = keyring::Entry::new(SERVICE, &user_key)?;

    match entry.delete_credential() {
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => anyhow::bail!("Failed to delete keyring: {e}"),
        _ => Ok(()),
    }
}
