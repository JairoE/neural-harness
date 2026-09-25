import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { parse } from "yaml";
import { AppError, type SnapshotHandle } from "../../shared/contracts";
import { containedPath } from "../filesystem/paths";
import type { AppRoots } from "../filesystem/roots";
import { fingerprint, snapshotFiles } from "../filesystem/fingerprints";
import type { InspectedPackage } from "./types";
import { frontmatterBlock } from "../catalog/frontmatter";
const excluded = new Set([
  ".git",
  ".claude-plugin",
  ".codex-plugin",
  ".mcp.json",
  ".claude",
  ".codex",
  "node_modules",
  ".venv",
  "evals",
  "hooks",
]);
export function preparePackage(
  roots: AppRoots,
  handle: SnapshotHandle,
): InspectedPackage {
  const skillFile = containedPath(handle.root, `${handle.skillPath}/SKILL.md`);
  const content = readFileSync(skillFile, "utf8");
  const match = frontmatterBlock(content);
  if (match === undefined)
    throw new AppError("unsupported", "Skill metadata is missing");
  let metadata: Record<string, unknown>;
  try {
    metadata = parse(match, { maxAliasCount: 20 }) as Record<string, unknown>;
  } catch {
    throw new AppError("unsupported", "Skill metadata is malformed");
  }
  if (
    !metadata ||
    typeof metadata !== "object" ||
    typeof metadata.name !== "string" ||
    !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(metadata.name) ||
    typeof metadata.description !== "string" ||
    !metadata.description.trim()
  )
    throw new AppError("unsupported", "Skill name or description is invalid");
  if ("hooks" in metadata || /!`/.test(content))
    throw new AppError(
      "unsupported",
      "Skill hooks or executable preprocessing are unsupported",
    );
  const allowedTools = metadata["allowed-tools"];
  if (
    allowedTools &&
    !String(allowedTools)
      .split(/[\s,]+/)
      .every((tool) => ["Read", "Glob", "Grep", "Skill"].includes(tool))
  )
    throw new AppError(
      "unsupported",
      "Skill declares capabilities unavailable in previews",
    );
  const actual = fingerprint(handle.root);
  if (actual !== handle.revision.fingerprint)
    throw new AppError("conflict", "Snapshot changed since it was recorded");
  const files = snapshotFiles(handle.root).filter(
    (path) => !path.split("/").some((part) => excluded.has(part)),
  );
  if (!files.includes(`${handle.skillPath}/SKILL.md`))
    throw new AppError(
      "unsupported",
      "Selected skill is inside excluded configuration",
    );
  const root = join(roots.previews, randomUUID());
  mkdirSync(root, { mode: 0o700 });
  try {
    for (const file of files) {
      const destination = join(root, file);
      mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
      writeFileSync(
        destination,
        readFileSync(containedPath(handle.root, file)),
        { mode: 0o600 },
      );
    }
    if (fingerprint(handle.root) !== actual)
      throw new AppError("conflict", "Snapshot changed during inspection");
    return {
      root,
      skillPath: handle.skillPath,
      name: metadata.name,
      description: metadata.description,
      fingerprint: actual,
      files,
    };
  } catch (error) {
    rmSync(root, { recursive: true, force: true });
    throw error;
  }
}
