import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import path from "node:path";

import { getEnv } from "@/lib/server/env";
import { runPostCobMigrations } from "@/lib/server/post-cob/migrations";

let cachedDb: Database.Database | null = null;

export function resolveWorkspacePath(configuredPath: string): string {
  return path.isAbsolute(configuredPath) ? configuredPath : path.join(process.cwd(), configuredPath);
}

export function getPostCobSqlitePath(): string {
  return resolveWorkspacePath(getEnv().POST_COB_SQLITE_PATH);
}

export function getPostCobDb(): Database.Database {
  if (cachedDb) {
    return cachedDb;
  }

  const sqlitePath = getPostCobSqlitePath();
  mkdirSync(path.dirname(sqlitePath), { recursive: true });
  cachedDb = new Database(sqlitePath);
  runPostCobMigrations(cachedDb);
  return cachedDb;
}

export function getPostCobDbInfo(): {
  path: string;
  exists: boolean;
  sqliteVersion: string;
} {
  const db = getPostCobDb();
  const version = db.prepare("SELECT sqlite_version() AS version").get() as { version: string };
  return {
    path: getPostCobSqlitePath(),
    exists: true,
    sqliteVersion: version.version
  };
}
