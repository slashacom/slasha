use std::{
    sync::Arc,
    time::{Duration, Instant},
};

use axum::http::{StatusCode, header};
use dashmap::DashMap;
use sha2::{Digest, Sha256};

use crate::{HttpError, HttpResult};

const MAX_ATTEMPTS: u32 = 10;
const COOLDOWN: Duration = Duration::from_secs(5 * 60);
const PRUNE_THRESHOLD: usize = 1024;

type AccountKey = [u8; 32];

struct Attempts {
    count: u32,
    last_attempt: Instant,
}

#[derive(Clone, Default)]
pub struct LoginGuard {
    accounts: Arc<DashMap<AccountKey, Attempts>>,
}

fn account_key(email: &str) -> AccountKey {
    Sha256::digest(email.trim().to_lowercase().as_bytes()).into()
}

impl LoginGuard {
    pub fn begin(&self, email: &str) -> HttpResult<()> {
        if self.try_begin(email, Instant::now()) {
            return Ok(());
        }

        Err(HttpError::new(
            StatusCode::TOO_MANY_REQUESTS,
            "Too many failed attempts for this account. Try again in 5 minutes.",
        )
        .with_headers([(header::RETRY_AFTER, COOLDOWN.as_secs().to_string())]))
    }

    pub fn release(&self, email: &str) {
        if let Some(mut attempts) = self.accounts.get_mut(&account_key(email)) {
            attempts.count = attempts.count.saturating_sub(1);
        }
    }

    pub fn reset(&self, email: &str) {
        self.accounts.remove(&account_key(email));
    }

    fn try_begin(&self, email: &str, now: Instant) -> bool {
        if self.accounts.len() >= PRUNE_THRESHOLD {
            self.accounts
                .retain(|_, a| now.duration_since(a.last_attempt) < COOLDOWN);
        }

        let mut attempts = self.accounts.entry(account_key(email)).or_insert(Attempts {
            count: 0,
            last_attempt: now,
        });

        if now.duration_since(attempts.last_attempt) >= COOLDOWN {
            attempts.count = 0;
        }

        if attempts.count >= MAX_ATTEMPTS {
            return false;
        }

        attempts.count += 1;
        attempts.last_attempt = now;
        true
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const EMAIL: &str = "admin@example.com";

    #[test]
    fn blocks_after_ten_attempts_until_the_cooldown_passes() {
        let guard = LoginGuard::default();
        let start = Instant::now();

        for _ in 0..MAX_ATTEMPTS {
            assert!(guard.try_begin(EMAIL, start));
        }

        assert!(!guard.try_begin(EMAIL, start));
        assert!(!guard.try_begin(" ADMIN@example.com ", start + COOLDOWN / 2));
        assert!(guard.try_begin(EMAIL, start + COOLDOWN));
    }

    #[test]
    fn slow_guesses_still_add_up() {
        let guard = LoginGuard::default();
        let start = Instant::now();
        let gap = COOLDOWN - Duration::from_secs(1);

        for i in 0..MAX_ATTEMPTS {
            assert!(guard.try_begin(EMAIL, start + gap * i));
        }

        assert!(!guard.try_begin(EMAIL, start + gap * MAX_ATTEMPTS));
    }

    #[test]
    fn release_only_gives_back_one_attempt() {
        let guard = LoginGuard::default();
        let now = Instant::now();

        for _ in 0..MAX_ATTEMPTS {
            assert!(guard.try_begin(EMAIL, now));
        }

        guard.release(EMAIL);
        assert!(guard.try_begin(EMAIL, now));
        assert!(!guard.try_begin(EMAIL, now));
    }

    #[test]
    fn reset_clears_one_account_only() {
        let guard = LoginGuard::default();
        let now = Instant::now();

        for _ in 0..MAX_ATTEMPTS {
            assert!(guard.try_begin(EMAIL, now));
            assert!(guard.try_begin("other@example.com", now));
        }

        guard.reset(EMAIL);
        assert!(guard.try_begin(EMAIL, now));
        assert!(!guard.try_begin("other@example.com", now));
    }
}
