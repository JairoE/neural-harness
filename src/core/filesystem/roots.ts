import { isAbsolute, join } from "node:path";
import { mkdirSync } from "node:fs";
export interface AppRoots {
  home: string;
  data: string;
  snapshots: string;
  backups: string;
  previews: string;
  logs: string;
}
export function appRoots(home: string): AppRoots {
  if (!isAbsolute(home)) throw new Error("Home must be absolute");
  const data = join(home, "Library/Application Support/Skill Manager");
  return {
    home,
    data,
    snapshots: join(data, "snapshots"),
    backups: join(data, "backups"),
    previews: join(data, "previews"),
    logs: join(data, "logs"),
  };
}
export function ensureRoots(roots: AppRoots) {
  for (const root of [
    roots.data,
    roots.snapshots,
    roots.backups,
    roots.previews,
    roots.logs,
  ])
    mkdirSync(root, { recursive: true, mode: 0o700 });
}
