import {
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { InstallationDetector } from "../src/core/installations/detection";
import { Registry } from "../src/core/storage/registry";
import { tempHome } from "./helpers/temp-home";

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function skill(path: string, name: string) {
  write(
    join(path, "SKILL.md"),
    `---\nname: ${name}\ndescription: ${name} fixture\n---\n`,
  );
}

function fixture() {
  const home = tempHome();
  const registry = new Registry(home.roots);
  registry.saveSource({
    id: "101",
    originalUrl: "https://github.com/octo/skills",
    canonicalUrl: "https://github.com/octo/skills",
    defaultBranch: "main",
    notifyNewSkills: false,
    lastSuccessfulCheck: null,
    lastCommit: null,
    nextCheck: null,
    lastError: null,
  });
  registry.saveSkill({
    key: "101:skills/locked",
    sourceId: "101",
    path: "skills/locked",
    name: "locked",
    description: "Locked fixture",
    status: "valid",
  });
  return {
    ...home,
    registry,
    close() {
      registry.close();
      home.cleanup();
    },
  };
}

describe("installation discovery", () => {
  it("classifies lockfile, unknown, duplicate, external, and plugin-managed entries without writes", async () => {
    const f = fixture();
    const agentsLocked = join(f.roots.home, ".agents/skills/locked");
    const claudeLocked = join(f.roots.home, ".claude/skills/locked");
    const unknown = join(f.roots.home, ".codex/skills/unknown");
    const externalTarget = join(f.roots.home, "shared/external-skill");
    const externalLink = join(f.roots.home, ".claude/skills/external");
    const pluginTarget = join(
      f.roots.home,
      ".codex/plugins/cache/vendor/plugin/skill",
    );
    const pluginLink = join(f.roots.home, ".claude/skills/plugin-skill");
    const systemSkill = join(f.roots.home, ".codex/skills/.system/internal");
    skill(agentsLocked, "locked");
    skill(claudeLocked, "locked");
    skill(unknown, "unknown");
    skill(externalTarget, "external");
    skill(pluginTarget, "plugin-skill");
    skill(systemSkill, "internal");
    mkdirSync(dirname(externalLink), { recursive: true });
    symlinkSync(externalTarget, externalLink);
    symlinkSync(pluginTarget, pluginLink);
    const lock = JSON.stringify(
      {
        version: 3,
        skills: {
          locked: {
            source: "octo/skills",
            sourceType: "github",
            sourceUrl: "https://github.com/octo/skills.git",
            skillPath: "skills/locked/SKILL.md",
            skillFolderHash: "abc123",
            installedAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
          },
        },
      },
      null,
      2,
    );
    const lockPath = join(f.roots.home, ".agents/.skill-lock.json");
    write(lockPath, lock);

    try {
      const before = {
        lock: readFileSync(lockPath, "utf8"),
        unknown: readFileSync(join(unknown, "SKILL.md"), "utf8"),
        external: readlinkSync(externalLink),
        plugin: readlinkSync(pluginLink),
      };
      const entries = await new InstallationDetector(
        f.registry,
        f.roots,
      ).scan();

      expect(
        entries.map((entry) => ({
          agentId: entry.agentId,
          path: entry.path.slice(f.roots.home.length),
          ownership: entry.ownership,
          sourceId: entry.sourceId,
          skillPath: entry.skillPath,
        })),
      ).toEqual([
        {
          agentId: "codex",
          path: "/.agents/skills/locked",
          ownership: "standalone",
          sourceId: "101",
          skillPath: "skills/locked",
        },
        {
          agentId: "claude-code",
          path: "/.claude/skills/external",
          ownership: "external",
          sourceId: null,
          skillPath: null,
        },
        {
          agentId: "claude-code",
          path: "/.claude/skills/locked",
          ownership: "standalone",
          sourceId: "101",
          skillPath: "skills/locked",
        },
        {
          agentId: "claude-code",
          path: "/.claude/skills/plugin-skill",
          ownership: "external",
          sourceId: null,
          skillPath: null,
        },
        {
          agentId: "codex",
          path: "/.codex/skills/unknown",
          ownership: "unknown-origin",
          sourceId: null,
          skillPath: null,
        },
      ]);
      expect(readFileSync(lockPath, "utf8")).toBe(before.lock);
      expect(readFileSync(join(unknown, "SKILL.md"), "utf8")).toBe(
        before.unknown,
      );
      expect(readlinkSync(externalLink)).toBe(before.external);
      expect(readlinkSync(pluginLink)).toBe(before.plugin);
      expect(lstatSync(systemSkill).isDirectory()).toBe(true);
    } finally {
      f.close();
    }
  });

  it("ignores malformed lockfile records instead of guessing provenance", async () => {
    const f = fixture();
    const entry = join(f.roots.home, ".agents/skills/locked");
    skill(entry, "locked");
    write(
      join(f.roots.home, ".agents/.skill-lock.json"),
      JSON.stringify({ version: 3, skills: { locked: { sourceType: "github" } } }),
    );
    try {
      const [detected] = await new InstallationDetector(
        f.registry,
        f.roots,
      ).scan();
      expect(detected).toMatchObject({
        ownership: "unknown-origin",
        sourceId: null,
        skillPath: null,
      });
    } finally {
      f.close();
    }
  });
});
