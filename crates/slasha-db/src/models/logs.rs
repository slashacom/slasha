use std::{fmt, str};

use chrono::NaiveDateTime;
use serde::{Deserialize, Serialize};
use strum_macros::{Display, EnumString, VariantNames};
use ts_rs::TS;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Display, EnumString, TS)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
#[ts(export, export_to = "./logs.ts")]
pub enum ResourceKind {
    Deployment,
    Service,
    Cron,
    Node,
}

#[derive(
    Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize, Display, EnumString, VariantNames, TS,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
#[ts(export, export_to = "./logs.ts")]
pub enum LogStream {
    Stdout,
    Stderr,
}

#[derive(
    Debug,
    Clone,
    Copy,
    PartialEq,
    Eq,
    PartialOrd,
    Ord,
    Serialize,
    Deserialize,
    Display,
    EnumString,
    TS,
)]
#[serde(rename_all = "snake_case")]
#[strum(serialize_all = "snake_case")]
#[ts(export, export_to = "./logs.ts")]
pub enum LogLevel {
    Debug,
    Info,
    Warn,
    Error,
    Fatal,
}

impl LogLevel {
    pub fn number(self) -> u8 {
        match self {
            Self::Debug => 5,
            Self::Info => 9,
            Self::Warn => 13,
            Self::Error => 17,
            Self::Fatal => 21,
        }
    }

    pub fn from_number(value: u8) -> Self {
        match value {
            0..=8 => Self::Debug,
            9..=12 => Self::Info,
            13..=16 => Self::Warn,
            17..=20 => Self::Error,
            _ => Self::Fatal,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize, TS)]
#[serde(rename_all = "snake_case")]
#[ts(export, export_to = "./logs.ts")]
pub enum LogPrefix {
    System,
    Web(u32),
    Worker(u32),
    Service,
    Custom(String),
}

impl fmt::Display for LogPrefix {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::System => f.write_str("system"),
            Self::Web(idx) => write!(f, "web.{idx}"),
            Self::Worker(idx) => write!(f, "worker.{idx}"),
            Self::Service => f.write_str("service"),
            Self::Custom(value) => f.write_str(value),
        }
    }
}

impl str::FromStr for LogPrefix {
    type Err = std::convert::Infallible;

    fn from_str(value: &str) -> Result<Self, Self::Err> {
        let value_lower = value.to_ascii_lowercase();

        let parse_index = |prefix: &str| {
            value_lower
                .strip_prefix(prefix)
                .and_then(|index| index.parse::<u32>().ok())
        };

        let prefix = match value_lower.as_str() {
            "system" => Self::System,
            "service" => Self::Service,

            _ => match parse_index("web.") {
                Some(index) => Self::Web(index),
                None => match parse_index("worker.") {
                    Some(index) => Self::Worker(index),
                    None => Self::Custom(value.to_string()),
                },
            },
        };

        Ok(prefix)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[ts(export, export_to = "./logs.ts")]
pub struct LogRecord {
    pub id: String,
    pub timestamp: NaiveDateTime,
    pub resource_kind: ResourceKind,
    pub resource_id: String,
    pub app_id: Option<String>,
    pub prefix: Option<LogPrefix>,
    pub stream: LogStream,
    pub message: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub level: Option<LogLevel>,
}
