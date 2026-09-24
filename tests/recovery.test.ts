import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { fingerprint } from "../src/core/filesystem/fingerprints";
import type { JournalCheckpoint } from "../src/core/filesystem/journal";
import { InstallationService } from "../src/core/installations/service";
import { Registry } from "../src/core/storage/registry";
import { tempHome } from "./helpers/temp-home";

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

function setup() {
  const home = tempHome();
  let registry = new Registry(home.roots);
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
  const snapshot = join(home.roots.snapshots, "upstream");
  write(
    join(snapshot, "skills/locked/SKILL.md"),
    "---\nname: locked\ndescription: Locked fixture\n---\n",
  );
  write(join(snapshot, "skills/locked/references/style.md"), "original");
  registry.saveRevision({
    id: "upstream",
    sourceId: "101",
    origin: "source",
    commit: "a".repeat(40),
    snapshotPath: "upstream",
    fingerprint: fingerprint(snapshot),
    valid: true,
    createdAt: 1,
  });
  const installed = join(home.roots.home, ".agents/skills/locked");
  write(
    join(installed, "SKILL.md"),
    "---\nname: locked\ndescription: Locked fixture\n---\n",
  );
  write(join(installed, "references/style.md"), "original");
  write(
    join(home.roots.home, ".agents/.skill-lock.json"),
    JSON.stringify({
      version: 3,
      skills: {
        locked: {
          source: "octo/skills",
          sourceType: "github",
          sourceUrl: "https://github.com/octo/skills",
          skillPath: "skills/locked/SKILL.md",
          skillFolderHash: "abc123",
        },
      },
    }),
  );
  return {
    ...home,
    installed,
    get registry() {
      return registry;
    },
    restart() {
      registry.close();
      registry = new Registry(home.roots);
      return new InstallationService(registry, home.roots);
    },
    close() {
      registry.close();
      home.cleanup();
    },
  };
}

describe("installation journal recovery", () => {
  it.each([
    ["before-backup", 1],
    ["after-backup", 1],
    ["after-link", 1],
    ["after-link", 2],
    ["before-database-commit", 1],
  ] as const)(
    "restores the original after interruption at %s occurrence %s",
    async (failurePoint, occurrence) => {
      const f = setup();
      let seen = 0;
      const service = new InstallationService(f.registry, f.roots, {
        checkpoint(point: JournalCheckpoint) {
          if (point === failurePoint && ++seen === occurrence)
            throw new Error("simulated interruption");
        },
      });
      try {
        const selected = (await service.scan()).find(
          (entry) => entry.path === f.installed,
        )!;
        await expect(
          service.adopt([selected.id], ["codex", "claude-code"]),
        ).rejects.toThrow(/simulated interruption/);
        expect(f.registry.listOperations()[0]?.state).toBe("pending");

        const restarted = f.restart();
        await restarted.recover();
        expect(lstatSync(f.installed).isDirectory()).toBe(true);
        expect(
          readFileSync(join(f.installed, "references/style.md"), "utf8"),
        ).toBe("original");
        expect(
          existsSync(join(f.roots.home, ".claude/skills/locked")),
        ).toBe(false);
        expect(f.registry.listInstallations()).toEqual([]);
        expect(f.registry.listOperations()[0]?.state).toBe("recovered");
      } finally {
        f.close();
      }
    },
  );

  it("keeps the backup and marks attention when another process takes a pending path", async () => {
    const f = setup();
    const service = new InstallationService(f.registry, f.roots, {
      checkpoint(point) {
        if (point === "after-backup") throw new Error("simulated interruption");
      },
    });
    try {
      const selected = (await service.scan()).find(
        (entry) => entry.path === f.installed,
      )!;
      await expect(service.adopt([selected.id], ["codex"])).rejects.toThrow(
        /simulated interruption/,
      );
      const pending = f.registry.listOperations()[0]!;
      const backup = pending.changes[0]!.backup!;
      write(join(f.installed, "owner.txt"), "another process");

      const restarted = f.restart();
      await restarted.recover();
      expect(readFileSync(join(f.installed, "owner.txt"), "utf8")).toBe(
        "another process",
      );
      expect(readFileSync(join(backup, "references/style.md"), "utf8")).toBe(
        "original",
      );
      expect(f.registry.listOperations()[0]?.state).toBe("needs-attention");
    } finally {
      f.close();
    }
  });

  it("restores the imported pointer when upstream acceptance stops before commit", async () => {
    const f = setup();
    write(join(f.installed, "references/style.md"), "older release");
    try {
      const service = new InstallationService(f.registry, f.roots);
      const selected = (await service.scan()).find(
        (entry) => entry.path === f.installed,
      )!;
      await service.adopt([selected.id], ["codex"]);
      const imported = f.registry.getSkillState("101:skills/locked")!;
      expect(imported.paused).toBe(true);

      const interrupted = new InstallationService(f.registry, f.roots, {
        checkpoint(point) {
          if (point === "before-database-commit")
            throw new Error("simulated interruption");
        },
      });
      await expect(
        interrupted.acceptUpstream("101:skills/locked", "upstream"),
      ).rejects.toThrow(/simulated interruption/);

      const restarted = f.restart();
      await restarted.recover();
      expect(f.registry.getSkillState("101:skills/locked")).toEqual(imported);
      expect(
        readFileSync(join(f.installed, "references/style.md"), "utf8"),
      ).toBe("older release");
      expect(
        f.registry
          .listOperations()
          .find((operation) => operation.kind === "accept-upstream")?.state,
      ).toBe("recovered");
    } finally {
      f.close();
    }
  });
});
