import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join } from "node:path";
import { describe, expect, it } from "vitest";
import { InstallationDetector } from "../src/core/installations/detection";
import { InstallationService } from "../src/core/installations/service";
import { fingerprint } from "../src/core/filesystem/fingerprints";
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

function writeLock(home: string, name = "locked") {
  const path = join(home, ".agents/.skill-lock.json");
  write(
    path,
    JSON.stringify(
      {
        version: 3,
        skills: {
          [name]: {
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
    ),
  );
  return path;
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
    addRevision(id: string, reference = "upstream") {
      const root = join(home.roots.snapshots, id);
      skill(join(root, "skills/locked"), "locked");
      write(join(root, "skills/locked/references/style.md"), reference);
      registry.saveRevision({
        id,
        sourceId: "101",
        origin: "source",
        commit: id.padEnd(40, "a").slice(0, 40),
        snapshotPath: id,
        fingerprint: fingerprint(root),
        valid: true,
        createdAt: 100,
      });
      return root;
    },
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
          "plugin-skill": {
            source: "octo/skills",
            sourceType: "github",
            sourceUrl: "https://github.com/octo/skills.git",
            skillPath: "skills/locked/SKILL.md",
            skillFolderHash: "def456",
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

describe("installation ownership", () => {
  it("adopts only a selected external symlink and links both agents through one active pointer", async () => {
    const f = fixture();
    const snapshot = f.addRevision("upstream");
    const shared = join(f.roots.home, "shared/locked");
    skill(shared, "locked");
    write(join(shared, "references/style.md"), "upstream");
    const legacy = join(f.roots.home, ".codex/skills/locked");
    mkdirSync(dirname(legacy), { recursive: true });
    symlinkSync(shared, legacy);
    const untouched = join(f.roots.home, ".codex/skills/leave-alone");
    skill(untouched, "leave-alone");
    writeLock(f.roots.home);
    const service = new InstallationService(f.registry, f.roots);

    try {
      const selected = (await service.scan()).find(
        (entry) => entry.path === legacy,
      );
      expect(selected?.ownership).toBe("standalone");
      const operation = await service.adopt(
        [selected!.id],
        ["codex", "claude-code"],
      );
      expect(operation.state).toBe("committed");

      const codex = join(f.roots.home, ".agents/skills/locked");
      const claude = join(f.roots.home, ".claude/skills/locked");
      expect(lstatSync(codex).isSymbolicLink()).toBe(true);
      expect(readlinkSync(codex)).toBe(readlinkSync(claude));
      const active = readlinkSync(codex);
      expect(lstatSync(active).isSymbolicLink()).toBe(true);
      expect(readlinkSync(active)).toBe(
        realpathSync(join(snapshot, "skills/locked")),
      );
      expect(existsSync(legacy)).toBe(false);
      expect(readFileSync(join(untouched, "SKILL.md"), "utf8")).toContain(
        "leave-alone",
      );
      expect(readFileSync(join(shared, "references/style.md"), "utf8")).toBe(
        "upstream",
      );

      const installations = f.registry.listInstallations();
      expect(installations).toHaveLength(2);
      expect(new Set(installations.map((item) => item.expectedTarget))).toEqual(
        new Set([active]),
      );
      const originalBackup = installations.find(
        (item) => item.agentId === "codex",
      )?.originalBackup;
      expect(originalBackup).toBeTruthy();
      expect(isAbsolute(originalBackup!)).toBe(false);
      const operationRow = f.registry.db.prepare("SELECT data FROM operations WHERE id = ?").get(operation.id) as { data: string };
      const storedChanges = (JSON.parse(operationRow.data) as { changes: Array<{ backup: string | null }> }).changes;
      expect(storedChanges.map((change) => change.backup)).toContain(originalBackup);
      expect(storedChanges.every((change) => change.backup === null || !isAbsolute(change.backup))).toBe(true);
      const backupPath = join(f.roots.backups, originalBackup!);
      expect(lstatSync(backupPath).isSymbolicLink()).toBe(true);
      expect(readlinkSync(backupPath)).toBe(shared);
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "upstream",
        paused: false,
      });

      await service.remove("101:skills/locked", ["codex"]);
      expect(existsSync(codex)).toBe(false);
      expect(lstatSync(claude).isSymbolicLink()).toBe(true);
      expect(lstatSync(backupPath).isSymbolicLink()).toBe(true);
    } finally {
      f.close();
    }
  });

  it("keeps a selected entry in its own agent when only the other agent is requested", async () => {
    for (const [directory, requested, own] of [
      [".agents/skills/locked", "claude-code", "codex"],
      [".claude/skills/locked", "codex", "claude-code"],
    ] as const) {
      const f = fixture();
      f.addRevision("upstream");
      const original = join(f.roots.home, directory);
      skill(original, "locked");
      write(join(original, "references/style.md"), "upstream");
      writeLock(f.roots.home);
      const service = new InstallationService(f.registry, f.roots);
      try {
        const selected = (await service.scan()).find(
          (entry) => entry.path === original,
        );
        expect(selected?.agentId).toBe(own);
        await service.adopt([selected!.id], [requested]);
        expect(lstatSync(original).isSymbolicLink()).toBe(true);
        const installations = f.registry.listInstallations();
        expect(new Set(installations.map((item) => item.agentId))).toEqual(
          new Set([own, requested]),
        );
        const kept = installations.find((item) => item.agentId === own);
        expect(kept?.destination).toBe(original);
        expect(kept?.originalBackup).toBeTruthy();
        expect(
          readFileSync(
            join(f.roots.backups, kept!.originalBackup!, "references/style.md"),
            "utf8",
          ),
        ).toBe("upstream");
      } finally {
        f.close();
      }
    }
  });

  it("refuses a destination collision before changing any selected destination", async () => {
    const f = fixture();
    f.addRevision("upstream");
    const codex = join(f.roots.home, ".agents/skills/locked");
    const claude = join(f.roots.home, ".claude/skills/locked");
    skill(claude, "unrelated");
    const service = new InstallationService(f.registry, f.roots);
    try {
      await expect(
        service.install("101:skills/locked", ["codex", "claude-code"]),
      ).rejects.toMatchObject({ code: "conflict" });
      expect(existsSync(codex)).toBe(false);
      expect(readFileSync(join(claude, "SKILL.md"), "utf8")).toContain(
        "unrelated",
      );
      expect(f.registry.listInstallations()).toEqual([]);
      expect(f.registry.listOperations()).toEqual([]);
    } finally {
      f.close();
    }
  });

  it("preserves unmatched installed bytes as an imported paused revision", async () => {
    const f = fixture();
    f.addRevision("upstream", "new upstream");
    const local = join(f.roots.home, ".agents/skills/locked");
    skill(local, "locked");
    write(join(local, "references/style.md"), "older release");
    writeLock(f.roots.home);
    const service = new InstallationService(f.registry, f.roots);
    try {
      const selected = (await service.scan()).find(
        (entry) => entry.path === local,
      );
      await service.adopt([selected!.id], ["codex"]);

      const state = f.registry.getSkillState("101:skills/locked")!;
      expect(state).toMatchObject({ paused: true, reason: "review-upstream" });
      const imported = f.registry.getRevision(state.activeRevision)!;
      expect(imported).toMatchObject({ origin: "imported", commit: null });
      expect(
        readFileSync(
          join(f.roots.snapshots, imported.snapshotPath, "skills/locked/references/style.md"),
          "utf8",
        ),
      ).toBe("older release");
      expect(
        readFileSync(
          join(f.roots.home, ".agents/skills/locked/references/style.md"),
          "utf8",
        ),
      ).toBe("older release");

      await service.remove("101:skills/locked", ["codex"]);
      const olderCopy = join(f.roots.home, ".codex/skills/older-copy");
      skill(olderCopy, "locked");
      write(join(olderCopy, "references/style.md"), "older release");
      const copyEntry = (await service.scan()).find(
        (entry) => entry.path === olderCopy,
      )!;
      await service.matchSource(copyEntry.id, "101", "skills/locked");
      await service.adopt([copyEntry.id], ["codex"]);
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: imported.id,
        paused: true,
      });
    } finally {
      f.close();
    }
  });

  it("requires an explicit source match before adopting unknown origin bytes", async () => {
    const f = fixture();
    f.addRevision("upstream");
    const local = join(f.roots.home, ".codex/skills/mystery");
    skill(local, "mystery");
    const service = new InstallationService(f.registry, f.roots);
    try {
      const selected = (await service.scan()).find(
        (entry) => entry.path === local,
      );
      await expect(
        service.adopt([selected!.id], ["codex"]),
      ).rejects.toMatchObject({ code: "not_owned" });
      const evidence = await service.matchSource(
        selected!.id,
        "101",
        "skills/locked",
      );
      expect(JSON.parse(evidence)).toMatchObject({
        sourceId: "101",
        skillPath: "skills/locked",
      });
      await service.adopt([selected!.id], ["codex"]);
      expect(f.registry.listInstallations()).toHaveLength(1);
      expect(existsSync(local)).toBe(false);
    } finally {
      f.close();
    }
  });

  it("refuses an unverified external reference without changing its link", async () => {
    const f = fixture();
    f.addRevision("upstream");
    const target = join(f.roots.home, "external/locked");
    const link = join(f.roots.home, ".claude/skills/locked");
    skill(target, "locked");
    mkdirSync(dirname(link), { recursive: true });
    symlinkSync(target, link);
    const service = new InstallationService(f.registry, f.roots);
    try {
      const selected = (await service.scan()).find(
        (entry) => entry.path === link,
      )!;
      expect(selected.ownership).toBe("external");
      await expect(
        service.adopt([selected.id], ["claude-code"]),
      ).rejects.toMatchObject({ code: "not_owned" });
      expect(readlinkSync(link)).toBe(target);
      expect(f.registry.listOperations()).toEqual([]);
    } finally {
      f.close();
    }
  });

  it("accepts a reviewed upstream revision only while local and candidate bytes remain unchanged", async () => {
    const f = fixture();
    f.addRevision("upstream", "new upstream");
    const local = join(f.roots.home, ".agents/skills/locked");
    skill(local, "locked");
    write(join(local, "references/style.md"), "older release");
    writeLock(f.roots.home);
    const service = new InstallationService(f.registry, f.roots);
    try {
      const selected = (await service.scan()).find(
        (entry) => entry.path === local,
      )!;
      await service.adopt([selected.id], ["codex", "claude-code"]);
      const before = f.registry.getSkillState("101:skills/locked")!;
      expect(before.paused).toBe(true);

      const operation = await service.acceptUpstream(
        "101:skills/locked",
        "upstream",
      );
      expect(operation.state).toBe("committed");
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "upstream",
        paused: false,
        reason: null,
      });
      expect(readFileSync(join(local, "references/style.md"), "utf8")).toBe(
        "new upstream",
      );
      const installations = f.registry.listInstallations();
      expect(installations).toHaveLength(2);
      expect(
        installations.every(
          (installation) =>
            readlinkSync(installation.destination) ===
            installation.expectedTarget,
        ),
      ).toBe(true);
    } finally {
      f.close();
    }
  });

  it("refuses upstream acceptance after local bytes change", async () => {
    const f = fixture();
    f.addRevision("upstream", "new upstream");
    const local = join(f.roots.home, ".agents/skills/locked");
    skill(local, "locked");
    write(join(local, "references/style.md"), "older release");
    writeLock(f.roots.home);
    const service = new InstallationService(f.registry, f.roots);
    try {
      const selected = (await service.scan()).find(
        (entry) => entry.path === local,
      )!;
      await service.adopt([selected.id], ["codex"]);
      write(join(local, "references/style.md"), "changed after adoption");
      await expect(
        service.acceptUpstream("101:skills/locked", "upstream"),
      ).rejects.toMatchObject({ code: "conflict" });
      expect(f.registry.getSkillState("101:skills/locked")?.paused).toBe(true);
    } finally {
      f.close();
    }
  });

  it("refuses to remove a managed destination whose link was replaced", async () => {
    const f = fixture();
    f.addRevision("upstream");
    const service = new InstallationService(f.registry, f.roots);
    const destination = join(f.roots.home, ".agents/skills/locked");
    try {
      await service.install("101:skills/locked", ["codex"]);
      unlinkSync(destination);
      writeFileSync(destination, "replaced link");
      await expect(
        service.remove("101:skills/locked", ["codex"]),
      ).rejects.toMatchObject({ code: "not_owned" });
      expect(readFileSync(destination, "utf8")).toBe("replaced link");
      expect(f.registry.listInstallations()).toHaveLength(1);
    } finally {
      f.close();
    }
  });
});
