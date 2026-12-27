use sha2::{Digest, Sha256};

use crate::two_factor::generate_secret;

const PREFIX: &str = "slasha_git_";

pub fn generate() -> String {
    format!("{PREFIX}{}", generate_secret().to_lowercase())
}

pub fn is_git_token(value: &str) -> bool {
    value.starts_with(PREFIX)
}

pub fn hash(token: &str) -> String {
    hex::encode(Sha256::digest(token.as_bytes()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tokens_are_long_unique_and_recognisable() {
        let token = generate();
        assert_eq!(token.len(), PREFIX.len() + 32);
        assert!(is_git_token(&token));
        assert!(!is_git_token("correct horse battery"));
        assert_ne!(token, generate());
        assert_ne!(hash(&token), hash(&generate()));
        assert!(!hash(&token).contains(&token[PREFIX.len()..]));
    }
}
