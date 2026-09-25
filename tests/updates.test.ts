import {
  mkdirSync,
  readFileSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { CatalogService } from "../src/core/catalog/service";
import { ActivityService } from "../src/core/activity/service";
import { fingerprint } from "../src/core/filesystem/fingerprints";
import type { JournalHooks } from "../src/core/filesystem/journal";
import { InstallationService } from "../src/core/installations/service";
import { UpdateScheduler } from "../src/core/updates/scheduler";
import { UpdateService } from "../src/core/updates/service";
import {
  AppError,
  type RepositoryProvider,
  type SnapshotHandle,
  type Source,
} from "../src/shared/contracts";
import { Registry } from "../src/core/storage/registry";
import { FakeClock } from "./helpers/fake-clock";
import { tempHome } from "./helpers/temp-home";

const week = 7 * 24 * 60 * 60 * 1000;

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

class FakeProvider implements RepositoryProvider {
  calls: string[] = [];
  results: Array<SnapshotHandle | Error | Promise<SnapshotHandle>> = [];
  async search() {
    return { sources: [] };
  }
  async inspect(url: string): Promise<Source> {
    void url;
    throw new Error("unused");
  }
  async snapshot(sourceId: string) {
    this.calls.push(sourceId);
    const result = this.results.shift();
    if (!result) throw new Error("Missing fake snapshot result");
    if (result instanceof Error) throw result;
    return result;
  }
}

function fixture(now = 0, hooks: JournalHooks = {}) {
  const home = tempHome();
  const registry = new Registry(home.roots);
  const clock = new FakeClock(now);
  const provider = new FakeProvider();
  registry.saveSource({
    id: "101",
    originalUrl: "https://github.com/octo/skills",
    canonicalUrl: "https://github.com/octo/skills",
    defaultBranch: "main",
    notifyNewSkills: true,
    lastSuccessfulCheck: 0,
    lastCommit: "a".repeat(40),
    nextCheck: week,
    lastError: null,
    consecutiveFailures: 0,
    catalogBaseline: true,
  });
  registry.saveSkill({
    key: "101:skills/locked",
    sourceId: "101",
    path: "skills/locked",
    name: "locked",
    description: "Locked fixture",
    status: "valid",
  });
  function revision(
    id: string,
    style: string,
    skill = true,
    definition = "---\nname: locked\ndescription: Locked fixture\n---\n",
  ) {
    const root = join(home.roots.snapshots, id);
    if (skill) {
      write(
        join(root, "skills/locked/SKILL.md"),
        definition,
      );
      write(join(root, "skills/locked/references/style.md"), style);
    } else write(join(root, "README.md"), "empty catalog");
    const record = {
      id,
      sourceId: "101",
      origin: "source" as const,
      commit: id.padEnd(40, "a").slice(0, 40),
      snapshotPath: id,
      fingerprint: fingerprint(root),
      valid: true,
      createdAt: id === "old" ? 1 : 2,
    };
    registry.saveRevision(record);
    return { revision: record, root, skillPath: "." } satisfies SnapshotHandle;
  }
  const old = revision("old", "old");
  const catalog = new CatalogService(registry, home.roots);
  const installations = new InstallationService(
    registry,
    home.roots,
    hooks,
    () => clock.now(),
  );
  const updates = new UpdateService(
    registry,
    provider,
    catalog,
    installations,
    clock,
  );
  return {
    ...home,
    registry,
    clock,
    provider,
    catalog,
    installations,
    updates,
    old,
    revision,
    async install() {
      await installations.install("101:skills/locked", ["codex", "claude-code"]);
    },
    close() {
      registry.close();
      home.cleanup();
    },
  };
}

describe("weekly update scheduling", () => {
  it("becomes due exactly at seven days and catches up on startup or wake", async () => {
    const f = fixture(week - 1);
    const scheduler = new UpdateScheduler(f.registry, f.updates, f.clock);
    try {
      expect(scheduler.dueSourceIds()).toEqual([]);
      f.clock.advance(1);
      expect(scheduler.dueSourceIds()).toEqual(["101"]);
      const next = f.revision("next", "next");
      f.provider.results.push(next);
      await scheduler.startup();
      expect(f.provider.calls).toEqual(["101"]);
      f.clock.advance(week);
      f.provider.results.push(next);
      await scheduler.wake();
      expect(f.provider.calls).toEqual(["101", "101"]);
    } finally {
      f.close();
    }
  });

  it("uses 1h, 6h, and 24h retries and honors a longer provider retry", async () => {
    const f = fixture(week);
    try {
      for (const delay of [1, 6, 24]) {
        f.provider.results.push(new AppError("offline", "offline"));
        await f.updates.check(["101"]);
        expect(f.registry.getSource("101")?.nextCheck).toBe(
          f.clock.now() + delay * 60 * 60 * 1000,
        );
        f.clock.advance(delay * 60 * 60 * 1000);
      }
      const retryAt = f.clock.now() + 48 * 60 * 60 * 1000;
      f.provider.results.push(
        new AppError("rate_limited", "limited", retryAt),
      );
      await f.updates.check(["101"]);
      expect(f.registry.getSource("101")?.nextCheck).toBe(retryAt);
      expect(f.registry.getSource("101")?.lastSuccessfulCheck).toBe(0);
    } finally {
      f.close();
    }
  });

  it("returns one job for overlapping checks", async () => {
    const f = fixture(week);
    let release!: (value: SnapshotHandle) => void;
    const pending = new Promise<SnapshotHandle>((resolve) => {
      release = resolve;
    });
    f.provider.results.push(pending);
    try {
      const first = f.updates.check(["101"]);
      const second = f.updates.check(["101"]);
      release(f.old);
      expect(await first).toBe(await second);
      expect(f.provider.calls).toEqual(["101"]);
    } finally {
      f.close();
    }
  });

  it("checks sources an overlapping job does not cover", async () => {
    const f = fixture(week);
    f.registry.saveSource({
      ...f.registry.getSource("101")!,
      id: "202",
      originalUrl: "https://github.com/octo/other",
      canonicalUrl: "https://github.com/octo/other",
      nextCheck: 2 * week,
    });
    let release!: (value: SnapshotHandle) => void;
    f.provider.results.push(
      new Promise<SnapshotHandle>((resolve) => {
        release = resolve;
      }),
      new AppError("offline", "offline"),
    );
    try {
      const due = f.updates.check(["101"]);
      const manual = f.updates.check();
      release(f.old);
      await due;
      await manual;
      expect(f.provider.calls).toEqual(["101", "202"]);
    } finally {
      f.close();
    }
  });

  it("serializes source checks with installation mutations", async () => {
    const f = fixture(week);
    const next = f.revision("next", "next");
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    f.provider.results.push(gate.then(() => next));
    try {
      const checking = f.updates.check(["101"]);
      let installed = false;
      const installing = f.installations
        .install("101:skills/locked", ["codex"])
        .then(() => {
          installed = true;
        });
      await Promise.resolve();
      await Promise.resolve();
      expect(installed).toBe(false);
      release();
      await Promise.all([checking, installing]);
      expect(installed).toBe(true);
      expect(f.registry.getSkillState("101:skills/locked")?.activeRevision).toBe(
        "next",
      );
    } finally {
      f.close();
    }
  });

  it("publishes one grouped activity batch across repositories", async () => {
    const f = fixture(week);
    f.registry.saveSkill({
      ...f.registry.getSkill("101:skills/locked")!,
      status: "removed",
    });
    f.registry.saveSource({
      id: "202",
      originalUrl: "https://github.com/octo/more-skills",
      canonicalUrl: "https://github.com/octo/more-skills",
      defaultBranch: "main",
      notifyNewSkills: true,
      lastSuccessfulCheck: 0,
      lastCommit: null,
      nextCheck: week,
      lastError: null,
      catalogBaseline: true,
    });
    const root = join(f.roots.snapshots, "second");
    write(
      join(root, "skills/two/SKILL.md"),
      "---\nname: two\ndescription: Second skill\n---\n",
    );
    const revision = {
      id: "second",
      sourceId: "202",
      origin: "source" as const,
      commit: "b".repeat(40),
      snapshotPath: "second",
      fingerprint: fingerprint(root),
      valid: true,
      createdAt: 2,
    };
    f.registry.saveRevision(revision);
    const batches: string[][] = [];
    const activity = new ActivityService(f.registry, {
      notify(events) {
        batches.push(events.map((event) => event.skillKey!));
      },
    });
    const updates = new UpdateService(
      f.registry,
      f.provider,
      f.catalog,
      f.installations,
      f.clock,
      activity,
    );
    f.provider.results.push(f.old, { revision, root, skillPath: "." });
    try {
      await updates.check(["101", "202"]);
      expect(batches).toEqual([
        ["101:skills/locked", "202:skills/two"],
      ]);
    } finally {
      f.close();
    }
  });
});

describe("managed updates", () => {
  it("switches one shared pointer so both agent destinations receive a valid update", async () => {
    const f = fixture(week);
    try {
      await f.install();
      const next = f.revision("next", "new");
      f.provider.results.push(next);
      await f.updates.check(["101"]);
      for (const path of [
        join(f.roots.home, ".agents/skills/locked/references/style.md"),
        join(f.roots.home, ".claude/skills/locked/references/style.md"),
      ])
        expect(readFileSync(path, "utf8")).toBe("new");
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "next",
        paused: false,
      });
      expect(f.registry.getSource("101")).toMatchObject({
        lastSuccessfulCheck: week,
        nextCheck: week * 2,
        consecutiveFailures: 0,
      });
    } finally {
      f.close();
    }
  });

  it("pauses on local edits or replaced destinations and keeps working bytes", async () => {
    const f = fixture(week);
    try {
      await f.install();
      const next = f.revision("next", "new");
      f.provider.results.push(next);
      write(
        join(f.roots.snapshots, "old/skills/locked/references/style.md"),
        "local edit",
      );
      await f.updates.check(["101"]);
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "old",
        paused: true,
      });
      expect(
        readFileSync(
          join(f.roots.home, ".agents/skills/locked/references/style.md"),
          "utf8",
        ),
      ).toBe("local edit");
      expect(f.registry.getSource("101")?.lastSuccessfulCheck).toBe(week);
    } finally {
      f.close();
    }
  });

  it("pauses a locally edited skill when the upstream commit is unchanged", async () => {
    const f = fixture(week);
    try {
      await f.install();
      f.registry.saveSource({
        ...f.registry.getSource("101")!,
        lastCommit: f.old.revision.commit,
      });
      write(
        join(f.roots.snapshots, "old/skills/locked/references/style.md"),
        "local edit",
      );
      f.provider.results.push(
        new AppError("conflict", "Stored snapshot changed unexpectedly"),
      );
      await f.updates.check(["101"]);
      const state = f.registry.getSkillState("101:skills/locked");
      expect(state).toMatchObject({ activeRevision: "old", paused: true });
      expect(state?.reason).toContain(join(f.roots.home, ".agents/skills/locked"));
      expect(state?.reason).toContain(join(f.roots.home, ".claude/skills/locked"));
      expect(f.registry.listActivity()).toEqual([
        expect.objectContaining({
          kind: "skill-conflict",
          skillKey: "101:skills/locked",
          message: state?.reason,
        }),
      ]);
      expect(f.registry.getSource("101")).toMatchObject({
        lastSuccessfulCheck: week,
        nextCheck: 2 * week,
        lastError: null,
        consecutiveFailures: 0,
      });
      expect(
        readFileSync(
          join(f.roots.home, ".agents/skills/locked/references/style.md"),
          "utf8",
        ),
      ).toBe("local edit");
    } finally {
      f.close();
    }
  });

  it("pauses a skill whose snapshot cannot be fingerprinted and keeps checking other sources", async () => {
    const f = fixture(week);
    try {
      await f.install();
      f.registry.saveSource({
        ...f.registry.getSource("101")!,
        id: "202",
        originalUrl: "https://github.com/octo/other",
        canonicalUrl: "https://github.com/octo/other",
      });
      symlinkSync(
        join(f.roots.home, "missing"),
        join(f.roots.home, ".agents/skills/locked/.#SKILL.md"),
      );
      f.provider.results.push(
        new AppError("invalid_input", "Dangling link"),
        new AppError("offline", "offline"),
      );
      await f.updates.check(["101", "202"]);
      expect(f.provider.calls).toEqual(["101", "202"]);
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        paused: true,
      });
      expect(f.registry.getSource("202")?.lastError).toBe("offline");
    } finally {
      f.close();
    }
  });

  it("pauses when one owned destination is replaced", async () => {
    const f = fixture(week);
    try {
      await f.install();
      const destination = join(f.roots.home, ".claude/skills/locked");
      unlinkSync(destination);
      writeFileSync(destination, "taken by another owner");
      const next = f.revision("next", "new");
      f.provider.results.push(next);
      await f.updates.check(["101"]);
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "old",
        paused: true,
      });
      expect(readFileSync(destination, "utf8")).toBe("taken by another owner");
      expect(
        readFileSync(
          join(f.roots.home, ".agents/skills/locked/references/style.md"),
          "utf8",
        ),
      ).toBe("old");
    } finally {
      f.close();
    }
  });

  it("records a malformed candidate separately while preserving the installation", async () => {
    const f = fixture(week);
    try {
      await f.install();
      const malformed = f.revision(
        "malformed",
        "new",
        true,
        "---\nname: locked\n---\n",
      );
      f.provider.results.push(malformed);
      await f.updates.check(["101"]);
      expect(f.registry.getSkill("101:skills/locked")?.status).toBe(
        "malformed",
      );
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "old",
        paused: true,
        reason: "malformed-upstream",
      });
      expect(f.registry.getSource("101")?.lastSuccessfulCheck).toBe(week);
    } finally {
      f.close();
    }
  });

  it("keeps removed upstream skills and emits new-skill events only after baseline", async () => {
    const f = fixture(week);
    try {
      await f.install();
      const empty = f.revision("empty", "", false);
      f.provider.results.push(empty);
      await f.updates.check(["101"]);
      expect(f.registry.getSkill("101:skills/locked")?.status).toBe("removed");
      expect(f.registry.listInstallations()).toHaveLength(2);
      expect(
        f.registry
          .listActivity()
          .filter((event) => event.kind === "new-skill"),
      ).toEqual([]);

      const added = f.revision("added", "new");
      f.provider.results.push(added);
      f.clock.advance(week);
      await f.updates.check(["101"]);
      const newSkills = f.registry
        .listActivity()
        .filter((event) => event.kind === "new-skill");
      expect(newSkills).toHaveLength(1);
      expect(newSkills[0]).toMatchObject({
        kind: "new-skill",
        skillKey: "101:skills/locked",
      });
    } finally {
      f.close();
    }
  });

  it("establishes the first catalog baseline without announcing existing skills", async () => {
    const f = fixture(week);
    const source = f.registry.getSource("101")!;
    f.registry.saveSource({ ...source, catalogBaseline: false });
    f.registry.saveSkill({
      ...f.registry.getSkill("101:skills/locked")!,
      status: "removed",
    });
    f.provider.results.push(f.old);
    try {
      await f.updates.check(["101"]);
      expect(f.registry.listActivity()).toEqual([]);
      expect(f.registry.getSource("101")?.catalogBaseline).toBe(true);
    } finally {
      f.close();
    }
  });

  it("keeps rollback paused until explicit resume", async () => {
    const f = fixture(week);
    try {
      await f.install();
      const next = f.revision("next", "new");
      await f.installations.rollback("101:skills/locked", "old");
      f.provider.results.push(next);
      await f.updates.check(["101"]);
      expect(f.registry.getSkillState("101:skills/locked")?.activeRevision).toBe(
        "old",
      );
      f.updates.resume("101:skills/locked");
      f.provider.results.push(next);
      await f.updates.check(["101"]);
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "next",
        paused: false,
      });
    } finally {
      f.close();
    }
  });

  it("recovers an interrupted shared-pointer update without exposing the candidate", async () => {
    let interrupt = false;
    const f = fixture(week, {
      checkpoint(point) {
        if (interrupt && point === "before-database-commit")
          throw new Error("simulated update interruption");
      },
    });
    try {
      await f.install();
      const next = f.revision("next", "new");
      f.provider.results.push(next);
      interrupt = true;
      await f.updates.check(["101"]);
      expect(
        f.registry
          .listOperations()
          .find((operation) => operation.kind === "update")?.state,
      ).toBe("pending");

      interrupt = false;
      await f.updates.recover();
      expect(
        f.registry
          .listOperations()
          .find((operation) => operation.kind === "update")?.state,
      ).toBe("recovered");
      expect(f.registry.getSkillState("101:skills/locked")).toMatchObject({
        activeRevision: "old",
        paused: true,
      });
      for (const path of [
        join(f.roots.home, ".agents/skills/locked/references/style.md"),
        join(f.roots.home, ".claude/skills/locked/references/style.md"),
      ])
        expect(readFileSync(path, "utf8")).toBe("old");
    } finally {
      f.close();
    }
  });
});
