import type Database from "better-sqlite3";

import {
  CREATE_INDEX_STATEMENTS,
  CREATE_TABLE_STATEMENTS,
  POST_COB_SCHEMA_VERSION
} from "@/lib/server/post-cob/schema";

function hasColumn(db: Database.Database, tableName: string, columnName: string): boolean {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name?: string }>;
  return rows.some((row) => row.name === columnName);
}

function ensureColumn(db: Database.Database, tableName: string, columnName: string, definition: string): void {
  if (!hasColumn(db, tableName, columnName)) {
    db.prepare(`ALTER TABLE ${tableName} ADD COLUMN ${definition}`).run();
  }
}

export function runPostCobMigrations(db: Database.Database): void {
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  const migrate = db.transaction(() => {
    for (const statement of CREATE_TABLE_STATEMENTS) {
      db.prepare(statement).run();
    }
    ensureColumn(db, "cob_chat_messages", "metadata_json", "metadata_json TEXT NOT NULL DEFAULT '{}'");
    ensureColumn(db, "cob_chat_query_audit", "conversation_id", "conversation_id TEXT");
    for (const statement of CREATE_INDEX_STATEMENTS) {
      db.prepare(statement).run();
    }

    db.prepare("INSERT OR IGNORE INTO schema_migrations (version, applied_at) VALUES (?, ?)").run(
      POST_COB_SCHEMA_VERSION,
      new Date().toISOString()
    );
  });

  migrate();
}
