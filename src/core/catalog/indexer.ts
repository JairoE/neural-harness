import { basename, dirname, posix } from "node:path";
import { readFileSync } from "node:fs";
import { parse } from "yaml";
import type { Skill } from "../../shared/contracts";
import { snapshotFiles } from "../filesystem/fingerprints";
import { containedPath } from "../filesystem/paths";
import { frontmatterBlock } from "./frontmatter";

const excluded = new Set([".git", "node_modules", ".venv"]);

function fallbackName(path: string) {
  return path === "." ? "root" : basename(path);
}

function malformed(sourceId: string, path: string, reason: string): Skill {
  return {
    key: `${sourceId}:${path}`,
    sourceId,
    path,
    name: fallbackName(path),
    description: "",
    status: "malformed",
    reason,
  };
}

export function indexSnapshot(root: string, sourceId: string): Skill[] {
  const definitions = snapshotFiles(root)
    .filter((path) => !path.split("/").some((part) => excluded.has(part)))
    .filter((path) => path === "SKILL.md" || path.endsWith("/SKILL.md"))
    .sort();
  return definitions
    .map((definition) => {
      const path =
        definition === "SKILL.md" ? "." : posix.normalize(dirname(definition));
      const content = readFileSync(containedPath(root, definition), "utf8");
      const frontmatter = frontmatterBlock(content);
      if (frontmatter === undefined)
        return malformed(sourceId, path, "Skill metadata is missing");
      let metadata: unknown;
      try {
        metadata = parse(frontmatter, { maxAliasCount: 20 });
      } catch {
        return malformed(sourceId, path, "Skill metadata YAML is malformed");
      }
      if (!metadata || typeof metadata !== "object")
        return malformed(sourceId, path, "Skill metadata must be a mapping");
      const record = metadata as Record<string, unknown>;
      if (
        typeof record.name !== "string" ||
        !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,63}$/.test(record.name)
      )
        return malformed(sourceId, path, "Skill name is missing or invalid");
      if (typeof record.description !== "string" || !record.description.trim())
        return malformed(sourceId, path, "Skill description is missing");
      return {
        key: `${sourceId}:${path}`,
        sourceId,
        path,
        name: record.name,
        description: record.description.trim(),
        status: "valid" as const,
      };
    })
    .sort((a, b) =>
      a.path === "." ? -1 : b.path === "." ? 1 : a.path.localeCompare(b.path),
    );
}
