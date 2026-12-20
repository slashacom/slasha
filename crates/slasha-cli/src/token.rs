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
    if has_http_scheme(trimmed) {
        return trimmed.to_string();
    }

    let scheme = if is_loopback_server(&format!("http://{trimmed}")) {
        "http"
    } else {
        "https"
    };
    format!("{scheme}://{trimmed}")
}

fn has_http_scheme(url: &str) -> bool {
    let lower = url.to_ascii_lowercase();
    lower.starts_with("http://") || lower.starts_with("https://")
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
    if !canonical.to_ascii_lowercase().starts_with("http://") || is_loopback_server(&canonical) {
        return None;
    }

    Some(format!(
        "{canonical} uses plain HTTP: your credentials and API token are sent unencrypted. Use https:// unless this network is trusted."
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

fn legacy_keyring_user_key(server_url: &str) -> Option<String> {
    let trimmed = server_url.trim().trim_end_matches('/');
    if trimmed.is_empty() || has_http_scheme(trimmed) {
        return None;
    }

    let legacy = format!("auth_token@http://{trimmed}");
    if legacy == keyring_user_key(server_url) {
        return None;
    }
    Some(legacy)
}

fn migrate_legacy_token(server_url: &str, entry: &keyring::Entry) -> Result<Option<String>> {
    let Some(legacy_key) = legacy_keyring_user_key(server_url) else {
        return Ok(None);
    };

    let legacy = keyring::Entry::new(SERVICE, &legacy_key)?;
    let token = match legacy.get_password() {
        Ok(token) => token,
        Err(keyring::Error::NoEntry) => return Ok(None),
        Err(e) => return Err(anyhow::anyhow!("Failed to read keyring: {e}")),
    };

    entry
        .set_password(&token)
        .context("Failed to write to keyring")?;
    let _ = legacy.delete_credential();

    Ok(Some(token))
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
        Err(keyring::Error::NoEntry) => migrate_legacy_token(server_url, &entry),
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
    if let Some(legacy_key) = legacy_keyring_user_key(server_url) {
        let _ = keyring::Entry::new(SERVICE, &legacy_key)?.delete_credential();
    }

    let user_key = keyring_user_key(server_url);
    let entry = keyring::Entry::new(SERVICE, &user_key)?;

    match entry.delete_credential() {
        Err(keyring::Error::NoEntry) => Ok(()),
        Err(e) => anyhow::bail!("Failed to delete keyring: {e}"),
        _ => Ok(()),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn defaults_remote_hosts_to_https() {
        assert_eq!(
            canonicalize_server_url("slasha.example.com"),
            "https://slasha.example.com"
        );
        assert_eq!(
            canonicalize_server_url("slasha.example.com:8443/"),
            "https://slasha.example.com:8443"
        );
        assert_eq!(
            canonicalize_server_url("10.0.0.5:3000"),
            "https://10.0.0.5:3000"
        );
    }

    #[test]
    fn keeps_http_for_loopback_hosts() {
        for (input, expected) in [
            ("localhost:3000", "http://localhost:3000"),
            ("LOCALHOST:3000", "http://LOCALHOST:3000"),
            ("app.localhost", "http://app.localhost"),
            ("127.0.0.1:3000", "http://127.0.0.1:3000"),
            ("127.1.2.3", "http://127.1.2.3"),
            ("[::1]:3000", "http://[::1]:3000"),
        ] {
            assert_eq!(canonicalize_server_url(input), expected);
        }
    }

    #[test]
    fn keeps_explicit_schemes() {
        assert_eq!(
            canonicalize_server_url("http://slasha.example.com/"),
            "http://slasha.example.com"
        );
        assert_eq!(
            canonicalize_server_url("HTTPS://slasha.example.com"),
            "HTTPS://slasha.example.com"
        );
    }

    #[test]
    fn warns_only_for_remote_plain_http() {
        assert!(insecure_server_warning("http://slasha.example.com").is_some());
        assert!(insecure_server_warning("http://10.0.0.5:3000").is_some());
        assert!(insecure_server_warning("https://slasha.example.com").is_none());
        assert!(insecure_server_warning("slasha.example.com").is_none());
        assert!(insecure_server_warning("http://localhost:3000").is_none());
        assert!(insecure_server_warning("localhost:3000").is_none());
        assert!(insecure_server_warning("http://[::1]:3000").is_none());
    }

    #[test]
    fn computes_legacy_keyring_keys() {
        assert_eq!(
            legacy_keyring_user_key("slasha.example.com/").as_deref(),
            Some("auth_token@http://slasha.example.com")
        );
        assert_eq!(legacy_keyring_user_key("localhost:3000"), None);
        assert_eq!(legacy_keyring_user_key("https://slasha.example.com"), None);
        assert_eq!(legacy_keyring_user_key("http://slasha.example.com"), None);
    }
}
