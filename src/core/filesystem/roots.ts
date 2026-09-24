import { isAbsolute, join, relative, sep } from "node:path";
import { lstatSync, mkdirSync } from "node:fs";
import { AppError } from "../../shared/contracts";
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
  const ensureDirectory = (root: string) => {
    const path = relative(roots.home, root);
    if (!path || isAbsolute(path) || path === ".." || path.startsWith(`..${sep}`))
      throw new AppError("invalid_input", "Application directory is outside home");
    let current = roots.home;
    for (const component of path.split(sep)) {
      current = join(current, component);
      try {
        const stat = lstatSync(current);
        if (!stat.isDirectory() || stat.isSymbolicLink())
          throw new AppError("conflict", "Application directory is not owned");
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
        mkdirSync(current, { mode: 0o700 });
      }
    }
  };
  for (const root of [
    roots.data,
    roots.snapshots,
    roots.backups,
    roots.previews,
    roots.logs,
  ])
    ensureDirectory(root);
}
