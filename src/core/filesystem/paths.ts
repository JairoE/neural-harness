import { basename, dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { lstatSync, realpathSync } from "node:fs";
import { AppError } from "../../shared/contracts";
export function isWithin(root: string, path: string) {
  const rel = relative(root, path);
  return (
    rel === "" ||
    (!isAbsolute(rel) && rel !== ".." && !rel.startsWith(`..${sep}`))
  );
}
export function containedPath(root: string, child: string): string {
  if (
    !child ||
    isAbsolute(child) ||
    child.includes("\\") ||
    child.includes("\0") ||
    child.split("/").includes("..")
  )
    throw new AppError("invalid_input", "Unsafe relative path");
  const base = realpathSync(root);
  let current = base;
  for (const component of child.split("/")) {
    current = join(current, component);
    try {
      const stat = lstatSync(current);
      if (stat.isSymbolicLink()) current = realpathSync(current);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      // A dangling symlink must not be treated as an ordinary new path.
      try {
        if (lstatSync(current).isSymbolicLink())
          throw new AppError("invalid_input", "Dangling link");
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      }
    }
    if (!isWithin(base, current))
      throw new AppError("invalid_input", "Path escapes its owned root");
  }
  return resolve(current);
}

// A backup may itself be a symlink. Validate its parent without following the
// final entry, so the stored path stays inside backup storage.
export function containedEntryPath(root: string, child: string): string {
  if (
    !child ||
    isAbsolute(child) ||
    child.includes("\\") ||
    child.includes("\0") ||
    child.split("/").some((component) => !component || component === "." || component === "..")
  )
    throw new AppError("invalid_input", "Unsafe relative path");
  return join(containedPath(root, dirname(child)), basename(child));
}
