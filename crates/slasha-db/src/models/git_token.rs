use diesel::prelude::*;
use serde::{Deserialize, Serialize};

#[derive(Queryable, Selectable, Insertable, Debug, Clone, Serialize, Deserialize, ts_rs::TS)]
#[diesel(table_name = crate::models::schema::git_tokens)]
#[ts(export, export_to = "./git-token.ts")]
pub struct GitToken {
    pub id: String,
    pub user_id: String,
    pub name: String,
    #[serde(skip)]
    #[ts(skip)]
    pub token_hash: String,
    pub last_used_at: Option<chrono::NaiveDateTime>,
    pub created_at: chrono::NaiveDateTime,
}

pub struct NewGitToken {
    pub user_id: String,
    pub name: String,
    pub token_hash: String,
}
