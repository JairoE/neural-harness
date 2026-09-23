import { describe, it, expect } from "vitest";
import { join } from "node:path";
import { mkdirSync, writeFileSync, symlinkSync } from "node:fs";
import { tempHome } from "./helpers/temp-home";
import { readReference } from "../src/core/agents/reference-reader";
import { runProcess } from "../src/core/agents/process";
import { detectAgent } from "../src/core/agents/detection";
describe("preview process and reference boundaries", () => {
  it("allows only treatment reads from the inspected file list", () => {
    const f = tempHome();
    const root = join(f.roots.home, "package");
    mkdirSync(root);
    writeFileSync(join(root, "reference.md"), "style guide");
    symlinkSync(f.roots.home, join(root, "outside"));
    const pkg = {
      root,
      skillPath: ".",
      name: "test",
      description: "test",
      fingerprint: "hash",
      files: ["reference.md", "outside/private"],
    };
    try {
      expect(readReference(pkg, "treatment", "reference.md")).toBe(
        "style guide",
      );
      for (const path of [
        "../private",
        "/tmp/private",
        "outside/private",
        "unknown",
      ])
        expect(() => readReference(pkg, "treatment", path)).toThrow();
      expect(() => readReference(pkg, "baseline", "reference.md")).toThrow();
    } finally {
      f.cleanup();
    }
  });
  it("resolves skill-local and sibling references from the selected skill directory", () => {
    const f = tempHome();
    const root = join(f.roots.home, "package");
    mkdirSync(join(root, "skills/test/references"), { recursive: true });
    writeFileSync(join(root, "skills/test/references/style.md"), "style guide");
    writeFileSync(join(root, "shared.md"), "shared guide");
    const pkg = {
      root,
      skillPath: "skills/test",
      name: "test",
      description: "test",
      fingerprint: "hash",
      files: ["skills/test/references/style.md", "shared.md"],
    };
    try {
      expect(readReference(pkg, "treatment", "references/style.md")).toBe(
        "style guide",
      );
      expect(readReference(pkg, "treatment", "../../shared.md")).toBe(
        "shared guide",
      );
      expect(() =>
        readReference(pkg, "treatment", "../../../private"),
      ).toThrow();
    } finally {
      f.cleanup();
    }
  });
  it("passes prompts as literal stdin, never shell interpolation", async () => {
    const input = '$(touch bad) `whoami` "a"\nnext line';
    const result = await runProcess(
      process.execPath,
      ["-e", "process.stdin.pipe(process.stdout)"],
      { input, signal: new AbortController().signal },
    );
    expect(result.stdout).toBe(input);
    expect(result.code).toBe(0);
  });
  it("terminates the process on cancellation", async () => {
    const controller = new AbortController();
    const promise = runProcess(
      process.execPath,
      ["-e", "setInterval(()=>{},1000)"],
      { signal: controller.signal },
    );
    controller.abort();
    const result = await promise;
    expect(result.cancelled).toBe(true);
  });
  it("reports missing executables", async () => {
    await expect(
      runProcess("/nonexistent/skill-manager-agent", [], {
        signal: new AbortController().signal,
      }),
    ).rejects.toThrow(/executable/i);
  });
  it("detects missing and versioned executables independently", async () => {
    const signal = new AbortController().signal;
    const missing = await detectAgent(
      "codex",
      "/nonexistent/skill-manager-agent",
      signal,
    );
    expect(missing).toMatchObject({
      agentId: "codex",
      available: false,
      version: null,
    });

    const f = tempHome();
    const executable = join(f.roots.home, "version-agent");
    writeFileSync(executable, "#!/bin/sh\necho agent 1.2.3\n", { mode: 0o700 });
    try {
      expect(await detectAgent("claude-code", executable, signal)).toEqual({
        agentId: "claude-code",
        executable,
        available: true,
        version: "1.2.3",
      });
    } finally {
      f.cleanup();
    }
  });
});

import { isolationConfig, nativeInput } from "../src/core/agents/codex";
import { agentEnvironment } from "../src/core/agents/process";
describe("Codex isolation envelope", () => {
  it("disables all discovered MCP servers, skills, hooks, tools, and personal instruction discovery", () => {
    const config = isolationConfig(
      ["personal-server"],
      ["/home/user/private/SKILL.md"],
    );
    expect(config.mcp_servers["personal-server"]).toEqual({ enabled: false });
    expect(config.skills.config).toEqual([
      { path: "/home/user/private/SKILL.md", enabled: false },
    ]);
    expect(config.features.shell_tool).toBe(false);
    expect(config.features.hooks).toBe(false);
    expect(config.project_doc_max_bytes).toBe(0);
    expect(config.notify).toEqual([]);
  });
  it("does not pass API-key or current task credentials/context to the child", () => {
    expect(
      agentEnvironment({
        HOME: "/home/test",
        PATH: "/bin",
        OPENAI_API_KEY: "private",
        ANTHROPIC_API_KEY: "private",
        CODEX_THREAD_ID: "thread",
      }),
    ).toEqual({ HOME: "/home/test", PATH: "/bin" });
  });
  it("uses identical task text and native skill input only in treatment", () => {
    const f = tempHome();
    writeFileSync(join(f.roots.home, "SKILL.md"), "fixture");
    const request = {
      arm: "baseline" as const,
      taskText: "$(literal)",
      model: "test",
      profile: "text",
      package: {
        root: f.roots.home,
        skillPath: ".",
        name: "test",
        description: "test",
        fingerprint: "h",
        files: ["SKILL.md"],
      },
    };
    try {
      expect(nativeInput(request)).toEqual([
        { type: "text", text: "$(literal)" },
      ]);
      const treatment = nativeInput({ ...request, arm: "treatment" });
      expect(treatment[0]).toEqual(nativeInput(request)[0]);
      expect(treatment[1]?.type).toBe("skill");
    } finally {
      f.cleanup();
    }
  });
});

import { CodexProtocol } from "../src/core/agents/codex-protocol";
describe("Codex protocol failures", () => {
  it("rejects invalid JSON and terminates the process", async () => {
    const f = tempHome();
    const rpc = new CodexProtocol(
      process.execPath,
      [
        "-e",
        'process.stdin.once("data",()=>process.stdout.write("not-json\\n"))',
      ],
      f.roots.home,
    );
    try {
      await expect(rpc.call("initialize", {})).rejects.toThrow(
        /invalid protocol JSON/,
      );
    } finally {
      await rpc.close();
      f.cleanup();
    }
  });
  it("rejects pending requests when the process exits", async () => {
    const f = tempHome();
    const rpc = new CodexProtocol(
      process.execPath,
      ["-e", 'process.stdin.once("data",()=>process.exit(2))'],
      f.roots.home,
    );
    try {
      await expect(rpc.call("initialize", {})).rejects.toThrow(/exited/);
    } finally {
      await rpc.close();
      f.cleanup();
    }
  });
});
