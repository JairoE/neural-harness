import Database from "better-sqlite3";
import { readFileSync, chmodSync, lstatSync } from "node:fs";
import { join } from "node:path";
import { ensureRoots, type AppRoots } from "../filesystem/roots";
export function openDatabase(roots: AppRoots) {
  ensureRoots(roots);
  const filename = join(roots.data, "registry.sqlite");
  let originalMode: number | undefined;
  for (const path of [filename, `${filename}-wal`, `${filename}-shm`]) {
    try {
      const stat = lstatSync(path);
      if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
        throw new Error("Database path is not an owned regular file");
      if (path === filename) originalMode = stat.mode & 0o777;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
  }
  const db = new Database(filename);
  try {
    let version = db.pragma("user_version", { simple: true }) as number;
    if (version > 2)
      throw new Error("This database requires a newer Skill Manager version");
    chmodSync(filename, 0o600);
    db.pragma("foreign_keys = ON");
    if (version === 0) {
      db.transaction(() => {
        db.exec(
          readFileSync(
            new URL("./migrations/001_initial.sql", import.meta.url),
            "utf8",
          ),
        );
        db.pragma("user_version = 1");
      })();
      version = 1;
    }
    if (version === 1)
      db.transaction(() => {
        db.exec(
          readFileSync(
            new URL(
              "./migrations/002_repository_search_cache.sql",
              import.meta.url,
            ),
            "utf8",
          ),
        );
        db.pragma("user_version = 2");
      })();
    db.pragma("journal_mode = WAL");
    return db;
  } catch (error) {
    db.close();
    if (originalMode !== undefined) chmodSync(filename, originalMode);
    throw error;
  }
}
