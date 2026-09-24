import Database from "better-sqlite3";
import { chmodSync } from "node:fs";
import { join } from "node:path";
import { ensureRoots, type AppRoots } from "../filesystem/roots";
import initialSql from "./migrations/001_initial.sql?raw";
import repositorySearchSql from "./migrations/002_repository_search_cache.sql?raw";
export function openDatabase(roots: AppRoots) {
  ensureRoots(roots);
  const filename = join(roots.data, "registry.sqlite");
  const db = new Database(filename);
  chmodSync(filename, 0o600);
  db.pragma("foreign_keys = ON");
  db.pragma("journal_mode = WAL");
  let version = db.pragma("user_version", { simple: true }) as number;
  if (version > 2) {
    db.close();
    throw new Error("This database requires a newer Skill Manager version");
  }
  if (version === 0) {
    db.transaction(() => {
      db.exec(initialSql);
      db.pragma("user_version = 1");
    })();
    version = 1;
  }
  if (version === 1)
    db.transaction(() => {
      db.exec(repositorySearchSql);
      db.pragma("user_version = 2");
    })();
  return db;
}
