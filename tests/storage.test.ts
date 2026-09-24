import { describe, expect, it } from "vitest";
import { Registry } from "../src/core/storage/registry";
import { tempHome } from "./helpers/temp-home";
import { chmodSync, linkSync, mkdirSync, statSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import Database from "better-sqlite3";
const source = {
  id: "1",
  originalUrl: "https://github.com/a/b",
  canonicalUrl: "https://github.com/a/b",
  defaultBranch: "main",
  notifyNewSkills: true,
  lastSuccessfulCheck: null,
  lastCommit: null,
  nextCheck: null,
  lastError: null,
};
const skill = {
  key: "1:skills/format",
  sourceId: "1",
  path: "skills/format",
  name: "format",
  description: "Format an answer",
  status: "valid" as const,
};
const revision = {
  id: "r1",
  sourceId: "1",
  origin: "source" as const,
  commit: "abc123",
  snapshotPath: "r1",
  fingerprint: "hash",
  valid: true,
  createdAt: 1,
};
describe("registry", () => {
  it("closes a failed migration without changing the existing database mode or journal", () => {
    const fixture = tempHome();
    try {
      mkdirSync(fixture.roots.data, { recursive: true });
      const filename = join(fixture.roots.data, "registry.sqlite");
      const invalid = new Database(filename);
      invalid.exec("CREATE TABLE sources (id TEXT)");
      invalid.close();
      chmodSync(filename, 0o644);
      expect(() => new Registry(fixture.roots)).toThrow(/sources already exists/);
      expect(statSync(filename).mode & 0o777).toBe(0o644);
      const unchanged = new Database(filename);
      expect(unchanged.pragma("journal_mode", { simple: true })).toBe("delete");
      expect(unchanged.pragma("user_version", { simple: true })).toBe(0);
      unchanged.close();
    } finally {
      fixture.cleanup();
    }
  });
  it("refuses a newer database without changing its mode or journal", () => {
    const fixture = tempHome();
    try {
      mkdirSync(fixture.roots.data, { recursive: true });
      const filename = join(fixture.roots.data, "registry.sqlite");
      const future = new Database(filename);
      future.pragma("user_version = 3");
      expect(future.pragma("journal_mode", { simple: true })).toBe("delete");
      future.close();
      chmodSync(filename, 0o644);
      expect(() => new Registry(fixture.roots)).toThrow("newer Skill Manager version");
      expect(statSync(filename).mode & 0o777).toBe(0o644);
      const unchanged = new Database(filename);
      expect(unchanged.pragma("journal_mode", { simple: true })).toBe("delete");
      expect(unchanged.pragma("user_version", { simple: true })).toBe(3);
      unchanged.close();
    } finally {
      fixture.cleanup();
    }
  });
  it("rejects a linked database file before opening its target", () => {
    const fixture = tempHome();
    try {
      const foreign = join(fixture.roots.home, "foreign.sqlite");
      const external = new Database(foreign);
      external.exec("CREATE TABLE foreign_marker (id INTEGER)");
      external.close();
      chmodSync(foreign, 0o644);
      mkdirSync(fixture.roots.data, { recursive: true });
      symlinkSync(foreign, join(fixture.roots.data, "registry.sqlite"));
      expect(() => new Registry(fixture.roots)).toThrow();
      const unchanged = new Database(foreign);
      expect(unchanged.pragma("user_version", { simple: true })).toBe(0);
      unchanged.close();
    } finally {
      fixture.cleanup();
    }
  });
  it("rejects a hard-linked database file before changing its target", () => {
    const fixture = tempHome();
    try {
      const foreign = join(fixture.roots.home, "foreign.sqlite");
      const external = new Database(foreign);
      external.exec("CREATE TABLE foreign_marker (id INTEGER)");
      external.close();
      mkdirSync(fixture.roots.data, { recursive: true });
      linkSync(foreign, join(fixture.roots.data, "registry.sqlite"));
      expect(() => new Registry(fixture.roots)).toThrow();
      const unchanged = new Database(foreign);
      expect(unchanged.pragma("user_version", { simple: true })).toBe(0);
      unchanged.close();
    } finally {
      fixture.cleanup();
    }
  });
  it("migrates idempotently and persists relationships across restart", () => {
    const fixture = tempHome();
    let registry = new Registry(fixture.roots);
    try {
      registry.transaction(() => {
        registry.saveSource(source);
        registry.saveSkill(skill);
        registry.saveRevision(revision);
        registry.saveSkillState({
          skillKey: skill.key,
          activeRevision: "r1",
          paused: false,
          reason: null,
        });
      });
      registry.close();
      registry = new Registry(fixture.roots);
      expect(registry.getSource("1")).toEqual(source);
      expect(registry.getSkill(skill.key)).toEqual(skill);
      expect(registry.getRevision("r1")).toEqual(revision);
      expect(registry.getSkillState(skill.key)?.activeRevision).toBe("r1");
      expect(registry.schemaVersion()).toBe(2);
    } finally {
      registry.close();
      fixture.cleanup();
    }
  });
  it("rejects dangling relationships and rolls back an entire failed transaction", () => {
    const fixture = tempHome();
    const registry = new Registry(fixture.roots);
    try {
      expect(() => registry.saveSkill(skill)).toThrow();
      expect(() =>
        registry.transaction(() => {
          registry.saveSource(source);
          registry.saveSkillState({
            skillKey: skill.key,
            activeRevision: "missing",
            paused: false,
            reason: null,
          });
        }),
      ).toThrow();
      expect(registry.getSource("1")).toBeUndefined();
      expect(() =>
        registry.saveInstallation({
          id: "i1",
          skillKey: skill.key,
          agentId: "codex",
          destination: "/tmp/dest",
          expectedTarget: "/tmp/owned",
          ownershipFingerprint: "hash",
          originalBackup: null,
        }),
      ).toThrow();
    } finally {
      registry.close();
      fixture.cleanup();
    }
  });
  it("keeps updated relationship and unique columns consistent with saved records", () => {
    const fixture = tempHome();
    const registry = new Registry(fixture.roots);
    try {
      registry.saveSource(source);
      registry.saveSkill(skill);
      registry.saveRevision(revision);
      registry.saveSkillState({
        skillKey: skill.key,
        activeRevision: "r1",
        paused: false,
        reason: null,
      });
      const installation = {
        id: "i1",
        skillKey: skill.key,
        agentId: "codex" as const,
        destination: "/tmp/old",
        expectedTarget: "/tmp/active",
        ownershipFingerprint: "hash",
        originalBackup: null,
      };
      registry.saveInstallation(installation);
      registry.saveInstallation({ ...installation, destination: "/tmp/new" });
      expect(() =>
        registry.saveInstallation({
          ...installation,
          id: "i2",
          agentId: "claude-code",
          destination: "/tmp/new",
        }),
      ).toThrow();
      expect(() =>
        registry.saveInstallation({ ...installation, skillKey: "missing" }),
      ).toThrow();
      expect(() =>
        registry.saveSkill({ ...skill, sourceId: "missing" }),
      ).toThrow();
      expect(registry.listInstallations()[0]?.destination).toBe("/tmp/new");
    } finally {
      registry.close();
      fixture.cleanup();
    }
  });
  it("requires both destinations to use a single shared skill state and unique paths", () => {
    const fixture = tempHome();
    const registry = new Registry(fixture.roots);
    try {
      registry.saveSource(source);
      registry.saveSkill(skill);
      registry.saveRevision(revision);
      registry.saveSkillState({
        skillKey: skill.key,
        activeRevision: "r1",
        paused: false,
        reason: null,
      });
      registry.saveInstallation({
        id: "i1",
        skillKey: skill.key,
        agentId: "codex",
        destination: "/tmp/codex",
        expectedTarget: "/tmp/active",
        ownershipFingerprint: "hash",
        originalBackup: null,
      });
      expect(() =>
        registry.saveInstallation({
          id: "i2",
          skillKey: skill.key,
          agentId: "claude-code",
          destination: "/tmp/codex",
          expectedTarget: "/tmp/active",
          ownershipFingerprint: "hash",
          originalBackup: null,
        }),
      ).toThrow();
      expect(registry.listInstallations()).toHaveLength(1);
    } finally {
      registry.close();
      fixture.cleanup();
    }
  });
  it("stores only validated relative original backup paths", () => {
    const fixture = tempHome();
    const registry = new Registry(fixture.roots);
    try {
      registry.saveSource(source);
      registry.saveSkill(skill);
      registry.saveRevision(revision);
      registry.saveSkillState({ skillKey: skill.key, activeRevision: revision.id, paused: false, reason: null });
      const installation = {
        id: "i1",
        skillKey: skill.key,
        agentId: "codex" as const,
        destination: "/tmp/dest",
        expectedTarget: "/tmp/owned",
        ownershipFingerprint: "hash",
        originalBackup: "operation-1/original",
      };
      for (const originalBackup of ["/tmp/outside", "../outside", ".", "operation-1/.", "operation-1//original"]) {
        expect(() => registry.saveInstallation({ ...installation, originalBackup })).toThrow();
      }
      registry.saveInstallation(installation);
      expect(registry.listInstallations()[0]?.originalBackup).toBe("operation-1/original");
    } finally {
      registry.close();
      fixture.cleanup();
    }
  });
  it("rejects stored paths that alias an owned storage root", () => {
    const fixture = tempHome();
    const registry = new Registry(fixture.roots);
    try {
      registry.saveSource(source);
      registry.saveSkill(skill);
      registry.saveRevision(revision);
      registry.saveSkillState({ skillKey: skill.key, activeRevision: revision.id, paused: false, reason: null });
      const installation = {
        id: "i1",
        skillKey: skill.key,
        agentId: "codex" as const,
        destination: "/tmp/dest",
        expectedTarget: "/tmp/owned",
        ownershipFingerprint: "hash",
        originalBackup: null,
      };
      const operation = {
        id: "operation-1",
        kind: "adopt",
        state: "pending" as const,
        changes: [{ path: "/tmp/dest", expected: null, target: null, backup: null }],
        createdAt: 1,
      };
      for (const alias of [".", "./", "./.", "a/.."]) {
        expect(() => registry.saveRevision({ ...revision, id: "r2", snapshotPath: alias })).toThrow();
        expect(() => registry.saveInstallation({ ...installation, originalBackup: alias })).toThrow();
        expect(() =>
          registry.saveOperation({ ...operation, changes: [{ ...operation.changes[0]!, backup: alias }] }),
        ).toThrow();
      }
      expect(registry.getRevision("r2")).toBeUndefined();
      expect(registry.listInstallations()).toHaveLength(0);
      expect(registry.listOperations()).toHaveLength(0);
    } finally {
      registry.close();
      fixture.cleanup();
    }
  });
  it("stores journal backup paths relative to backup storage", () => {
    const fixture = tempHome();
    const registry = new Registry(fixture.roots);
    try {
      const backup = join(fixture.roots.backups, "operation-1", "original");
      const operation = {
        id: "operation-1",
        kind: "adopt",
        state: "pending" as const,
        changes: [{ path: "/tmp/dest", expected: null, target: null, backup }],
        createdAt: 1,
      };
      registry.saveOperation(operation);
      const row = registry.db.prepare("SELECT data FROM operations WHERE id = ?").get(operation.id) as { data: string };
      expect(JSON.parse(row.data).changes[0].backup).toBe("operation-1/original");
      expect(registry.listOperations()[0]?.changes[0]?.backup).toBe(backup);
      registry.db.prepare("UPDATE operations SET data = ? WHERE id = ?").run(JSON.stringify(operation), operation.id);
      expect(registry.listOperations()[0]?.changes[0]?.backup).toBe(backup);
      expect(() => registry.saveOperation({ ...operation, changes: [{ ...operation.changes[0]!, backup: "/tmp/outside" }] })).toThrow();
    } finally {
      registry.close();
      fixture.cleanup();
    }
  });
});
