import { readFileSync, statSync } from "node:fs";
import { posix } from "node:path";
import { AppError } from "../../shared/contracts";
import { containedPath } from "../filesystem/paths";
import type { InspectedPackage } from "../previews/types";
export function readReference(
  pkg: InspectedPackage,
  arm: "baseline" | "treatment",
  path: string,
): string {
  if (arm !== "treatment")
    throw new AppError("unsupported", "Baseline has no skill references");
  // Skill instructions name files relative to their own directory. Normalizing
  // from skillPath also preserves safe sibling references such as ../../shared.md.
  if (path.startsWith("/") || path.includes("\\") || path.includes("\0"))
    throw new AppError("invalid_input", "Invalid reference path");
  const relative = posix.normalize(posix.join(pkg.skillPath, path));
  if (relative === ".." || relative.startsWith("../"))
    throw new AppError(
      "invalid_input",
      "Reference escapes the inspected package",
    );
  if (!pkg.files.includes(relative))
    throw new AppError(
      "unsupported",
      "Reference is not in the inspected package",
    );
  const target = containedPath(pkg.root, relative);
  if (statSync(target).size > 1024 * 1024)
    throw new AppError("unsupported", "Reference exceeds the read limit");
  return readFileSync(target, "utf8");
}
