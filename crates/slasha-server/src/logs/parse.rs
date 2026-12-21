use std::sync::LazyLock;

use regex::Regex;
use slasha_db::{
    logs::{LogLevel, LogStream},
    repos::logs::parse_json_object,
};

const MAX_MESSAGE_BYTES: usize = 16 * 1024;
const LEVEL_SCAN_CHARS: usize = 48;
const JSON_LEVEL_KEYS: [&str; 6] = ["level", "severity", "lvl", "levelname", "log.level", "@l"];

static ANSI_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\x1b\[[0-9;?]*[ -/]*[@-~]|\x1b\][^\x07\x1b]*(\x07|\x1b\\)").unwrap()
});

static LOGFMT_LEVEL_RE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r#"(?:^|\s)(?:level|lvl|severity)="?([A-Za-z]+)"?"#).unwrap());

static UPPER_LEVEL_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"\b(TRACE|DEBUG|INFO|NOTICE|WARN|WARNING|ERROR|ERR|FATAL|CRITICAL|CRIT|PANIC|EMERG|ALERT)\b")
        .unwrap()
});

static MARKED_LEVEL_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"(?i)(?:^|[\[(<\s])(trace|debug|info|notice|warn|warning|error|err|fatal|critical|crit|panic)(?:[\])>:]|\s*\|)")
        .unwrap()
});

static STDERR_ERROR_RE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^(?:Uncaught\s+)?(?:[A-Za-z_][\w.]*(?:Error|Exception)\b|Error:|panic:|thread '.*' panicked|Traceback \(most recent call last\))")
        .unwrap()
});

pub fn clean_message(message: &str) -> String {
    let stripped = if message.contains('\x1b') {
        ANSI_RE.replace_all(message, "").into_owned()
    } else {
        message.to_string()
    };

    truncate(stripped, MAX_MESSAGE_BYTES)
}

pub fn truncate(mut text: String, max_bytes: usize) -> String {
    if text.len() <= max_bytes {
        return text;
    }

    let mut end = max_bytes;
    while !text.is_char_boundary(end) {
        end -= 1;
    }
    text.truncate(end);
    text.push('…');
    text
}

pub fn detect_level(message: &str, stream: LogStream) -> Option<LogLevel> {
    if let Some(object) = parse_json_object(message) {
        return JSON_LEVEL_KEYS
            .iter()
            .find_map(|key| object.get(*key))
            .and_then(level_from_json);
    }

    if let Some(captures) = LOGFMT_LEVEL_RE.captures(message)
        && let Some(level) = level_from_word(&captures[1])
    {
        return Some(level);
    }

    let head = head_chars(message, LEVEL_SCAN_CHARS);

    if let Some(found) = UPPER_LEVEL_RE.find(head) {
        return level_from_word(found.as_str());
    }

    if let Some(captures) = MARKED_LEVEL_RE.captures(head) {
        return level_from_word(&captures[1]);
    }

    if stream == LogStream::Stderr && STDERR_ERROR_RE.is_match(message.trim_start()) {
        return Some(LogLevel::Error);
    }

    None
}

fn head_chars(message: &str, count: usize) -> &str {
    match message.char_indices().nth(count) {
        Some((index, _)) => &message[..index],
        None => message,
    }
}

fn level_from_json(value: &serde_json::Value) -> Option<LogLevel> {
    match value {
        serde_json::Value::String(text) => level_from_word(text),
        serde_json::Value::Number(number) => {
            let value = number.as_u64()?;
            let level = match value {
                0..=20 => LogLevel::Debug,
                21..=30 => LogLevel::Info,
                31..=40 => LogLevel::Warn,
                41..=50 => LogLevel::Error,
                _ => LogLevel::Fatal,
            };
            Some(level)
        }
        _ => None,
    }
}

fn level_from_word(word: &str) -> Option<LogLevel> {
    let level = match word.to_ascii_lowercase().as_str() {
        "trace" | "debug" | "verbose" => LogLevel::Debug,
        "info" | "information" | "notice" | "log" => LogLevel::Info,
        "warn" | "warning" => LogLevel::Warn,
        "error" | "err" => LogLevel::Error,
        "fatal" | "critical" | "crit" | "panic" | "emerg" | "alert" => LogLevel::Fatal,
        _ => return None,
    };
    Some(level)
}
