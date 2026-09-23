import { it, expect } from "vitest";
import { cpSync } from "node:fs";
import { join, resolve } from "node:path";
import { tempHome } from "../helpers/temp-home";
import { ensureRoots } from "../../src/core/filesystem/roots";
import { fingerprint } from "../../src/core/filesystem/fingerprints";
import { preparePackage } from "../../src/core/previews/package";
import { CodexPreviewRunner } from "../../src/core/agents/codex";
import { ClaudePreviewRunner } from "../../src/core/agents/claude";
import type { ArmResult } from "../../src/core/previews/types";
it("produces an isolated real Codex baseline and native skill treatment", async () => {
  expect(
    process.env.SKILL_MANAGER_LIVE_TESTS,
    "Live model tests require explicit opt-in",
  ).toBe("1");
  const f = tempHome();
  ensureRoots(f.roots);
  try {
    const root = join(f.roots.snapshots, "fixture");
    cpSync(resolve("tests/fixtures/skills"), root, { recursive: true });
    const pkg = preparePackage(f.roots, {
      root,
      skillPath: "format-answer",
      revision: {
        id: "fixture",
        sourceId: "fixture",
        origin: "source",
        commit: "fixture",
        snapshotPath: "fixture",
        fingerprint: fingerprint(root),
        valid: true,
        createdAt: Date.now(),
      },
    });
    const runner = new CodexPreviewRunner(
      process.env.SKILL_MANAGER_CODEX_PATH ?? "codex",
      f.roots,
    );
    const probe = await runner.probe();
    expect(probe.available, probe.reason).toBe(true);
    expect(probe.authenticated, probe.reason).toBe(true);
    expect(probe.capabilities, probe.reason).toBe(true);
    expect(probe.resolvedModel).toBeTruthy();
    const results: ArmResult[] = [];
    for (const arm of ["baseline", "treatment"] as const) {
      const result = await runner.runArm(
        {
          arm,
          package: pkg,
          taskText: "Explain why a queue is useful in two sentences.",
          model: probe.resolvedModel!,
          profile: "text-code",
        },
        AbortSignal.timeout(300000),
      );
      console.info(
        JSON.stringify({
          agent: "codex",
          arm,
          status: result.status,
          model: result.actualModel,
          version: result.agentVersion,
          activation: result.activationEvidence,
          reads: result.referenceReads,
          reason: result.reason,
          output: result.output,
        }),
      );
      results.push(result);
      expect(result.status, result.reason).toBe("complete");
    }
    expect(results[0]?.activationEvidence).toEqual([]);
    expect(results[0]?.referenceReads).toEqual([]);
    expect(results[1]?.activationEvidence).not.toEqual([]);
    expect(results[1]?.output).toContain("## Clear answer");
    expect(results[1]?.output).toContain("Reference checked: amber otter.");
    expect(results[1]?.actualModel).toBe(results[0]?.actualModel);
  } finally {
    f.cleanup();
  }
});

it("produces an isolated real Claude baseline and native skill treatment", async () => {
  expect(
    process.env.SKILL_MANAGER_LIVE_TESTS,
    "Live model tests require explicit opt-in",
  ).toBe("1");
  const f = tempHome();
  ensureRoots(f.roots);
  try {
    const root = join(f.roots.snapshots, "fixture");
    cpSync(resolve("tests/fixtures/skills"), root, { recursive: true });
    const pkg = preparePackage(f.roots, {
      root,
      skillPath: "format-answer",
      revision: {
        id: "fixture",
        sourceId: "fixture",
        origin: "source",
        commit: "fixture",
        snapshotPath: "fixture",
        fingerprint: fingerprint(root),
        valid: true,
        createdAt: Date.now(),
      },
    });
    const runner = new ClaudePreviewRunner(
      process.env.SKILL_MANAGER_CLAUDE_PATH ?? "claude",
      f.roots,
    );
    const model = process.env.SKILL_MANAGER_CLAUDE_MODEL ?? "sonnet";
    const probe = await runner.probe(model);
    expect(probe.available, probe.reason).toBe(true);
    expect(probe.authenticated, probe.reason).toBe(true);
    expect(probe.capabilities, probe.reason).toBe(true);
    const results: ArmResult[] = [];
    for (const arm of ["baseline", "treatment"] as const) {
      const result = await runner.runArm(
        {
          arm,
          package: pkg,
          taskText: "Explain why a queue is useful in two sentences.",
          model: probe.resolvedModel ?? model,
          profile: "text-code",
        },
        AbortSignal.timeout(300000),
      );
      console.info(
        JSON.stringify({
          agent: "claude-code",
          arm,
          status: result.status,
          model: result.actualModel,
          version: result.agentVersion,
          activation: result.activationEvidence,
          reads: result.referenceReads,
          reason: result.reason,
          output: result.output,
        }),
      );
      results.push(result);
      expect(result.status, result.reason).toBe("complete");
    }
    expect(results[0]?.activationEvidence).toEqual([]);
    expect(results[0]?.referenceReads).toEqual([]);
    expect(results[1]?.activationEvidence).not.toEqual([]);
    expect(results[1]?.output).toContain("## Clear answer");
    expect(results[1]?.output).toContain("Reference checked: amber otter.");
    expect(results[1]?.actualModel).toBe(results[0]?.actualModel);
  } finally {
    f.cleanup();
  }
});
