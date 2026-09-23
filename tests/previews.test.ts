import { describe, it, expect } from "vitest";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tempHome } from "./helpers/temp-home";
import { FakeAgent } from "./helpers/fake-agent";
import { FakeClock } from "./helpers/fake-clock";
import { Registry } from "../src/core/storage/registry";
import { PreviewService } from "../src/core/previews/service";
import { fingerprint } from "../src/core/filesystem/fingerprints";
import { cacheKey } from "../src/core/previews/cache";
const request = {
  skillKey: "1:test",
  revisionId: "r1",
  agentId: "codex" as const,
  model: "default",
  taskText: "Explain a queue.",
  forceRerun: false,
};
function fixture(deadlineMs = 1000) {
  const f = tempHome();
  const registry = new Registry(f.roots);
  const root = join(f.roots.snapshots, "r1");
  mkdirSync(join(root, "test"), { recursive: true });
  writeFileSync(
    join(root, "test/SKILL.md"),
    "---\nname: test\ndescription: Test skill\n---\nSay test.",
  );
  registry.saveSource({
    id: "1",
    originalUrl: "https://github.com/a/b",
    canonicalUrl: "https://github.com/a/b",
    defaultBranch: "main",
    notifyNewSkills: true,
    lastSuccessfulCheck: null,
    lastCommit: null,
    nextCheck: null,
    lastError: null,
  });
  registry.saveSkill({
    key: "1:test",
    sourceId: "1",
    path: "test",
    name: "test",
    description: "Test skill",
    status: "valid",
  });
  registry.saveRevision({
    id: "r1",
    sourceId: "1",
    origin: "source",
    commit: "a",
    snapshotPath: "r1",
    fingerprint: fingerprint(root),
    valid: true,
    createdAt: 1,
  });
  const agent = new FakeAgent();
  const service = new PreviewService(
    registry,
    { codex: agent, "claude-code": agent },
    new FakeClock(),
    deadlineMs,
  );
  return {
    ...f,
    registry,
    agent,
    service,
    cleanup: () => {
      registry.close();
      f.cleanup();
    },
  };
}
describe("explicit previews", () => {
  it("makes no call on get, runs two sequential arms, persists and reuses only complete exact matches", async () => {
    const f = fixture();
    try {
      expect(f.service.get("missing")).toBeUndefined();
      expect(f.agent.calls).toHaveLength(0);
      const run = await f.service.run(request);
      const result = await f.service.wait(run.id);
      expect(result.status).toBe("complete");
      expect(f.agent.calls.map((r) => r.arm)).toEqual([
        "baseline",
        "treatment",
      ]);
      expect(f.agent.calls[0]?.taskText).toBe(f.agent.calls[1]?.taskText);
      expect(f.agent.calls[0]?.model).toBe("model-1");
      expect((await f.service.run(request)).cached).toBe(true);
      expect(f.agent.calls).toHaveLength(2);
      expect(f.registry.getPreview(run.id)?.arms.treatment?.output).toBe(
        "treatment",
      );
      await f.service.wait(
        (await f.service.run({ ...request, taskText: "Another task" })).id,
      );
      expect(f.agent.calls).toHaveLength(4);
      await f.service.wait(
        (await f.service.run({ ...request, forceRerun: true })).id,
      );
      expect(f.agent.calls).toHaveLength(6);
    } finally {
      f.cleanup();
    }
  });
  it("suggests editable text without running a comparison", async () => {
    const f = fixture();
    try {
      expect(await f.service.suggestPrompt(request)).toContain("queue");
      expect(f.agent.suggestions).toBe(1);
      expect(f.agent.calls).toHaveLength(0);
    } finally {
      f.cleanup();
    }
  });
  it.each(["no-activation", "model-mismatch", "failure"])(
    "preserves partial outputs and rejects %s as a complete pair",
    async (mode) => {
      const f = fixture();
      f.agent.handler = async (r) => ({
        status:
          mode === "failure" && r.arm === "treatment" ? "failed" : "complete",
        output: r.arm,
        actualModel:
          mode === "model-mismatch" && r.arm === "treatment"
            ? "other-model"
            : r.model,
        agentVersion: "1.0",
        activationEvidence:
          mode === "no-activation" || r.arm === "baseline"
            ? []
            : ["native:test"],
        referenceReads: [],
      });
      try {
        const result = await f.service.wait((await f.service.run(request)).id);
        expect(result.status).toBe("incomplete");
        expect(result.arms.baseline?.output).toBe("baseline");
      } finally {
        f.cleanup();
      }
    },
  );
  it.each(["cancel", "timeout"])(
    "stops the active arm on %s and never starts the second",
    async (mode) => {
      const f = fixture(20);
      f.agent.handler = async (_r, signal) =>
        new Promise((_, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
          });
        });
      try {
        const run = await f.service.run(request);
        if (mode === "cancel") f.service.cancel(run.id);
        const result = await f.service.wait(run.id);
        expect(result.status).toBe("incomplete");
        expect(result.reason).toBe(mode === "cancel" ? "cancelled" : "timeout");
        expect(f.agent.calls.length).toBeLessThanOrEqual(1);
      } finally {
        f.cleanup();
      }
    },
  );
  it("does not retry authentication failures or return an alias-only cache hit", async () => {
    const f = fixture();
    try {
      f.agent.probeResult.authenticated = false;
      await expect(f.service.run(request)).rejects.toThrow(/sign.in/i);
      expect(f.agent.calls).toHaveLength(0);
      f.agent.probeResult.authenticated = true;
      f.agent.probeResult.resolvedModel = null;
      f.agent.handler = async (r) => ({
        status: "complete",
        output: r.arm,
        actualModel: "actual-1",
        agentVersion: "1.0",
        activationEvidence: r.arm === "treatment" ? ["native:test"] : [],
        referenceReads: [],
      });
      await f.service.wait((await f.service.run(request)).id);
      expect((await f.service.run(request)).cached).toBe(false);
      await f.service.wait();
      expect(f.agent.calls).toHaveLength(4);
    } finally {
      f.cleanup();
    }
  });
  it("rejects overlapping explicit runs", async () => {
    const f = fixture();
    f.agent.handler = async (_r, signal) =>
      new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        }),
      );
    try {
      const run = await f.service.run(request);
      await expect(f.service.run(request)).rejects.toThrow(/already/);
      f.service.cancel(run.id);
      await f.service.wait(run.id);
    } finally {
      f.cleanup();
    }
  });
  it("includes all execution identity fields in its cache key", () => {
    const inputs = {
      fingerprint: "a",
      skillPath: "test",
      agentId: "codex",
      agentVersion: "1",
      model: "model-1",
      taskText: "task",
      settings: "read-only",
      protocol: 1,
    };
    const original = cacheKey(inputs);
    for (const key of Object.keys(inputs))
      expect(cacheKey({ ...inputs, [key]: "changed" })).not.toBe(original);
  });
});

describe("partial terminal evidence", () => {
  it("retains partial text returned by an arm when cancellation terminates its process", async () => {
    const f = fixture();
    f.agent.handler = async (r, signal) =>
      new Promise((resolve) =>
        signal.addEventListener(
          "abort",
          () =>
            resolve({
              status: "cancelled",
              output: "Partial response",
              actualModel: r.model,
              agentVersion: "1.0",
              activationEvidence: [],
              referenceReads: [],
            }),
          { once: true },
        ),
      );
    try {
      const run = await f.service.run(request);
      f.service.cancel(run.id);
      const result = await f.service.wait(run.id);
      expect(result.arms.baseline?.output).toBe("Partial response");
      expect(result.reason).toBe("cancelled");
    } finally {
      f.cleanup();
    }
  });
});
