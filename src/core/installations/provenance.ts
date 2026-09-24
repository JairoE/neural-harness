import { readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { z } from "zod";
import type { AppRoots } from "../filesystem/roots";
import type { Registry } from "../storage/registry";

// The external installer currently stores versioned records with sourceUrl,
// skillPath, and skillFolderHash. This parser reads usable records as evidence
// without applying that installer's destructive old-version migration:
// https://github.com/vercel-labs/skills/blob/main/src/skill-lock.ts
const lockEntry = z.object({
  source: z.string().min(1),
  sourceType: z.literal("github"),
  sourceUrl: z.string().min(1),
  skillPath: z.string().min(1),
  skillFolderHash: z.string(),
});

const lockFile = z.object({
  version: z.number().int(),
  skills: z.record(z.string(), z.unknown()),
});

export interface Provenance {
  sourceId: string;
  skillPath: string;
  evidence: string;
}

function canonicalRepository(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.hostname !== "github.com")
      return undefined;
    const parts = url.pathname
      .replace(/\.git\/?$/, "")
      .split("/")
      .filter(Boolean);
    if (parts.length !== 2) return undefined;
    return `https://github.com/${parts[0]}/${parts[1]}`.toLowerCase();
  } catch {
    return undefined;
  }
}

function canonicalSource(value: string) {
  if (!/^[^/\s]+\/[^/\s]+$/.test(value)) return undefined;
  return `https://github.com/${value}`.toLowerCase();
}

function normalizedSkillPath(value: string) {
  if (value.includes("\\") || value.includes("\0")) return undefined;
  const normalized = posix.normalize(value.replace(/^\.\//, ""));
  if (
    normalized === ".." ||
    normalized.startsWith("../") ||
    normalized.startsWith("/")
  )
    return undefined;
  const path = posix.basename(normalized) === "SKILL.md"
    ? dirname(normalized)
    : normalized;
  return path === "" ? "." : path;
}

export function readLockProvenance(
  roots: AppRoots,
  registry: Registry,
): Map<string, Provenance> {
  let parsed: z.infer<typeof lockFile>;
  try {
    const value: unknown = JSON.parse(
      readFileSync(join(roots.home, ".agents/.skill-lock.json"), "utf8"),
    );
    const result = lockFile.safeParse(value);
    if (!result.success) return new Map();
    parsed = result.data;
  } catch {
    return new Map();
  }
  const sources = registry.listSources();
  const provenance = new Map<string, Provenance>();
  for (const [name, value] of Object.entries(parsed.skills)) {
    const checked = lockEntry.safeParse(value);
    if (!checked.success) continue;
    const canonical =
      canonicalRepository(checked.data.sourceUrl) ??
      canonicalSource(checked.data.source);
    const source = sources.find(
      (candidate) =>
        canonicalRepository(candidate.originalUrl) === canonical ||
        canonicalRepository(candidate.canonicalUrl) === canonical,
    );
    const skillPath = normalizedSkillPath(checked.data.skillPath);
    if (!source || !skillPath) continue;
    provenance.set(name, {
      sourceId: source.id,
      skillPath,
      evidence: JSON.stringify({
        kind: "skill-lock-v3",
        source: checked.data.source,
        sourceUrl: checked.data.sourceUrl,
        skillPath: checked.data.skillPath,
        skillFolderHash: checked.data.skillFolderHash,
      }),
    });
  }
  return provenance;
}
