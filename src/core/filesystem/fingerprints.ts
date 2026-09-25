import { createHash } from "node:crypto";
import { readdirSync, statSync, readFileSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { containedPath } from "./paths";
import { AppError } from "../../shared/contracts";
export function snapshotFiles(root: string): string[] {
  const files: string[] = [];
  let bytes = 0;
  function visit(relative: string, ancestors: Set<string>) {
    const path = containedPath(root, relative || ".");
    const canonical = realpathSync(path);
    if (ancestors.has(canonical))
      throw new AppError("invalid_input", "Snapshot contains a link cycle");
    const stat = statSync(path);
    if (stat.isDirectory()) {
      const next = new Set(ancestors).add(canonical);
      for (const name of readdirSync(path).sort())
        visit(relative ? `${relative}/${name}` : name, next);
    } else if (stat.isFile()) {
      bytes += stat.size;
      if (bytes > 100 * 1024 * 1024 || files.length >= 10000)
        throw new AppError(
          "unsupported",
          "Snapshot exceeds preview size limits",
        );
      files.push(relative);
    } else
      throw new AppError("invalid_input", "Snapshot contains a special file");
  }
  visit("", new Set());
  return files;
}
export function fingerprint(root: string): string {
  const hash = createHash("sha256");
  for (const path of snapshotFiles(root)) {
    const data = readFileSync(join(root, path));
    hash.update(`${Buffer.byteLength(path)}:${path}:${data.length}:`);
    hash.update(data);
  }
  return hash.digest("hex");
}
