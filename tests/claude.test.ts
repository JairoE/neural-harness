import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AppError } from "../src/shared/contracts";
import { ClaudePreviewRunner } from "../src/core/agents/claude";
import {
  claudeEvalArgs,
  createClaudeCase,
  parseClaudeEval,
  readClaudeResult,
} from "../src/core/agents/claude-cases";
import { ensureRoots } from "../src/core/filesystem/roots";
import { tempHome } from "./helpers/temp-home";

function inspectedPackage(root: string) {
  mkdirSync(join(root, "nested/format/references"), { recursive: true });
  writeFileSync(
    join(root, "nested/format/SKILL.md"),
    "---\nname: format-answer\ndescription: Format an answer\n---\nRead references/style.md.",
  );
  writeFileSync(join(root, "nested/format/references/style.md"), "style");
  writeFileSync(join(root, "shared.md"), "shared");
  return {
    root,
    skillPath: "nested/format",
    name: "format-answer",
    description: "Format an answer",
    fingerprint: "hash",
    files: [
      "nested/format/SKILL.md",
      "nested/format/references/style.md",
      "shared.md",
    ],
  };
}

function fakeClaude(
  root: string,
  options: { version?: string; loggedIn?: boolean; hang?: boolean } = {},
) {
  const path = join(root, "claude");
  const version = options.version ?? "2.1.270";
  const loggedIn = options.loggedIn ?? true;
  writeFileSync(
    path,
    `#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const args = process.argv.slice(2);
if (args[0] === "--version") {
  process.stdout.write(${JSON.stringify(`${version} (Claude Code)\n`)});
} else if (args[0] === "auth") {
  process.stdout.write(JSON.stringify({ loggedIn: ${loggedIn}, authMethod: ${loggedIn ? '"claude.ai"' : '"none"'} }));
} else if (${Boolean(options.hang)}) {
  setInterval(() => {}, 1000);
} else {
  const resultPath = args[args.indexOf("--json") + 1];
  const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), ".claude-plugin/plugin.json"), "utf8"));
  const treatment = Boolean(manifest.skills);
  const tracePath = path.join(process.env.TMPDIR, "trace.jsonl");
  fs.mkdirSync(path.dirname(tracePath), { recursive: true });
  const content = [{ type: "text", text: "## Clear answer" }];
  if (treatment) content.push({ type: "tool_use", name: "Skill", input: { skill: "skill-manager-preview:format-answer" } });
  fs.writeFileSync(tracePath, JSON.stringify({ type: "assistant", message: { model: "claude-sonnet-4-5-20250929", content } }) + "\\n" + JSON.stringify({ type: "result", result: "## Clear answer" }) + "\\n");
  fs.writeFileSync(resultPath, JSON.stringify({
    claudeVersion: "2.1.270",
    partial: false,
    suite: { modelOverride: "sonnet" },
    cases: [{ arms: { with: [{ passed: true, tracePath, graders: treatment ? [{ name: "skill-activation", passed: true }] : [{ name: "skill-activation", passed: true }] }] } }]
  }));
}
`,
    { mode: 0o700 },
  );
  return path;
}

describe("private Claude cases", () => {
  it("keeps the exact user task and exposes only the treatment skill", () => {
    const f = tempHome();
    const source = join(f.roots.home, "source");
    const pkg = inspectedPackage(source);
    try {
      const baseline = createClaudeCase(
        join(f.roots.home, "baseline"),
        pkg,
        "Explain a queue.",
        "baseline",
      );
      const treatment = createClaudeCase(
        join(f.roots.home, "treatment"),
        pkg,
        "Explain a queue.",
        "treatment",
      );

      expect(readFileSync(baseline.promptPath, "utf8")).toContain(
        "\nExplain a queue.\n",
      );
      expect(readFileSync(treatment.promptPath, "utf8")).toContain(
        "\nExplain a queue.\n",
      );
      expect(baseline.skillPath).toBeNull();
      expect(readFileSync(treatment.skillPath!, "utf8")).toContain(
        "name: format-answer",
      );
      expect(
        JSON.parse(readFileSync(treatment.manifestPath, "utf8")),
      ).toMatchObject({
        name: "skill-manager-preview",
        skills: "./source/nested/format",
      });
      expect(readFileSync(treatment.promptPath, "utf8")).toContain(
        "allowed_tools: [Read, Glob, Grep, Skill]",
      );

      const suggestion = createClaudeCase(
        join(f.roots.home, "suggestion"),
        pkg,
        "Suggest a task.",
        "baseline",
        { allowedTools: [], includeActivationGrader: false },
      );
      expect(readFileSync(suggestion.promptPath, "utf8")).toContain(
        "allowed_tools: []",
      );
      expect(suggestion.graderPaths).toHaveLength(1);
    } finally {
      f.cleanup();
    }
  });

  it("uses free transcript graders and excludes executable plugin components", () => {
    const f = tempHome();
    const source = join(f.roots.home, "source");
    const pkg = inspectedPackage(source);
    mkdirSync(join(source, "hooks"));
    writeFileSync(join(source, "hooks/run.sh"), "echo unsafe");
    pkg.files.push("hooks/run.sh");
    try {
      const generated = createClaudeCase(
        join(f.roots.home, "treatment"),
        pkg,
        "Explain a queue.",
        "treatment",
      );
      expect(() =>
        readFileSync(join(generated.root, "source/hooks/run.sh")),
      ).toThrow();
      const graders = generated.graderPaths.map((path) =>
        readFileSync(path, "utf8"),
      );
      expect(graders.join("\n")).not.toMatch(/type:\s*(llm|baseline)/);
      expect(graders.join("\n")).toContain("tool: Skill");
    } finally {
      f.cleanup();
    }
  });

  it("builds a single local-only run with no scaffold, paid judge, or real server", () => {
    const args = claudeEvalArgs(
      "/private/plugin",
      "/private/result.json",
      "/private/output",
      "claude-sonnet-4-5",
    );
    expect(args).toEqual([
      "plugin",
      "eval",
      "/private/plugin",
      "--ablation",
      "none",
      "--runs",
      "1",
      "--concurrency",
      "1",
      "--model",
      "claude-sonnet-4-5",
      "--mocks",
      "record",
      "--no-publish",
      "--no-scaffold",
      "--keep-temp",
      "--trust-plugin",
      "--json",
      "/private/result.json",
      "--output-dir",
      "/private/output",
    ]);
    expect(args).not.toContain("--judge-model");
    expect(args).not.toContain("--allow-real-servers");
    expect(args).not.toContain("--allow-tools");
  });

  it("extracts final text, model, activation, and partial failures", () => {
    const complete = parseClaudeEval(
      {
        claudeVersion: "2.1.270",
        partial: false,
        suite: { modelOverride: "sonnet" },
        cases: [
          {
            arms: {
              with: [
                {
                  passed: true,
                  graders: [{ name: "skill-activation", passed: true }],
                },
              ],
            },
          },
        ],
      },
      `${JSON.stringify({
        type: "assistant",
        message: {
          model: "claude-sonnet-4-5-20250929",
          content: [
            { type: "text", text: "## Clear answer" },
            {
              type: "tool_use",
              name: "Skill",
              input: { skill: "skill-manager-preview:format-answer" },
            },
          ],
        },
      })}\n`,
      true,
    );
    expect(complete).toMatchObject({
      status: "complete",
      output: "## Clear answer",
      actualModel: "claude-sonnet-4-5-20250929",
      agentVersion: "2.1.270",
      activationEvidence: ["native-skill-tool"],
    });

    const partial = parseClaudeEval(
      {
        claudeVersion: "2.1.270",
        partial: true,
        partialReason: "auth_failed",
        suite: { modelOverride: "sonnet" },
        cases: [
          {
            arms: {
              with: [{ passed: false, error: "Not logged in", graders: [] }],
            },
          },
        ],
      },
      `${JSON.stringify({ type: "result", result: "Partial" })}\n`,
    );
    expect(partial).toMatchObject({
      status: "failed",
      output: "Partial",
      reason: "Not logged in",
    });
  });

  it("refuses trace paths outside the private preview root", () => {
    const f = tempHome();
    const ownedRoot = join(f.roots.home, "owned");
    const outside = join(f.roots.home, "outside.jsonl");
    const resultPath = join(ownedRoot, "result.json");
    mkdirSync(ownedRoot);
    writeFileSync(outside, "{}\n");
    writeFileSync(
      resultPath,
      JSON.stringify({
        claudeVersion: "2.1.270",
        partial: false,
        suite: { modelOverride: "sonnet" },
        cases: [
          {
            arms: {
              with: [
                {
                  passed: true,
                  tracePath: outside,
                  error: null,
                  graders: [],
                },
              ],
            },
          },
        ],
      }),
    );
    try {
      expect(() => readClaudeResult(resultPath, ownedRoot, false)).toThrow(
        /escaped preview storage/,
      );
    } finally {
      f.cleanup();
    }
  });

  it("reads and removes the native evaluator's sealed temporary trace", () => {
    const f = tempHome();
    const ownedRoot = join(f.roots.home, "owned");
    const externalRoot = mkdtempSync(join(tmpdir(), "e-"));
    const tracePath = join(externalRoot, "out/trace.jsonl");
    const resultPath = join(ownedRoot, "result.json");
    mkdirSync(join(externalRoot, "out"));
    mkdirSync(ownedRoot);
    writeFileSync(
      tracePath,
      `${JSON.stringify({
        type: "assistant",
        message: {
          model: "claude-sonnet-5",
          content: [{ type: "text", text: "Complete" }],
        },
      })}\n`,
    );
    writeFileSync(
      resultPath,
      JSON.stringify({
        claudeVersion: "2.1.270",
        partial: false,
        partialReason: null,
        suite: { modelOverride: "sonnet" },
        cases: [
          {
            arms: {
              with: [
                {
                  passed: true,
                  tracePath,
                  error: null,
                  graders: [],
                },
              ],
            },
          },
        ],
      }),
    );
    chmodSync(externalRoot, 0o500);
    try {
      expect(readClaudeResult(resultPath, ownedRoot, false)).toMatchObject({
        status: "complete",
        output: "Complete",
        actualModel: "claude-sonnet-5",
      });
      expect(existsSync(externalRoot)).toBe(false);
    } finally {
      if (existsSync(externalRoot)) {
        chmodSync(externalRoot, 0o700);
        rmSync(externalRoot, { recursive: true, force: true });
      }
      f.cleanup();
    }
  });
});

describe("Claude runner lifecycle", () => {
  it("rejects unverified versions and reports expired native auth", async () => {
    const f = tempHome();
    ensureRoots(f.roots);
    try {
      const old = new ClaudePreviewRunner(
        fakeClaude(f.roots.home, { version: "2.1.269" }),
        f.roots,
      );
      expect(await old.probe()).toMatchObject({
        available: true,
        capabilities: false,
        authenticated: false,
      });
      const loggedOut = new ClaudePreviewRunner(
        fakeClaude(f.roots.home, { loggedIn: false }),
        f.roots,
      );
      expect(await loggedOut.probe()).toMatchObject({
        available: true,
        capabilities: true,
        authenticated: false,
      });
    } finally {
      f.cleanup();
    }
  });

  it("extracts the real model and native treatment evidence", async () => {
    const f = tempHome();
    ensureRoots(f.roots);
    const source = join(f.roots.home, "source");
    const pkg = inspectedPackage(source);
    try {
      const runner = new ClaudePreviewRunner(fakeClaude(f.roots.home), f.roots);
      const result = await runner.runArm(
        {
          arm: "treatment",
          taskText: "Explain a queue.",
          model: "sonnet",
          package: pkg,
          profile: "text-code",
        },
        new AbortController().signal,
      );
      expect(result).toMatchObject({
        status: "complete",
        output: "## Clear answer",
        actualModel: "claude-sonnet-4-5-20250929",
        agentVersion: "2.1.270",
        activationEvidence: ["native-skill-tool"],
      });
    } finally {
      f.cleanup();
    }
  });

  it.each([
    ["cancelled", new AppError("cancelled", "cancelled")],
    ["timeout", new AppError("timeout", "deadline")],
  ] as const)("preserves the %s terminal reason", async (status, reason) => {
    const f = tempHome();
    ensureRoots(f.roots);
    const source = join(f.roots.home, "source");
    const pkg = inspectedPackage(source);
    try {
      const runner = new ClaudePreviewRunner(
        fakeClaude(f.roots.home, { hang: true }),
        f.roots,
      );
      const controller = new AbortController();
      const pending = runner.runArm(
        {
          arm: "baseline",
          taskText: "Explain a queue.",
          model: "sonnet",
          package: pkg,
          profile: "text-code",
        },
        controller.signal,
      );
      setTimeout(() => controller.abort(reason), 20);
      expect(await pending).toMatchObject({ status });
    } finally {
      f.cleanup();
    }
  });
});
