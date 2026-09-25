import { chmodSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveAgentExecutable } from "../src/main/executables";
import { tempHome } from "./helpers/temp-home";

describe("packaged agent executable resolution", () => {
  it("prefers explicit then saved executable paths and supports spaces", () => {
    const fixture = tempHome();
    try {
      const saved = join(fixture.roots.home, "Agent Tools", "codex");
      const override = join(fixture.roots.home, "Override Tools", "codex");
      for (const path of [saved, override]) {
        const directory = path.slice(0, path.lastIndexOf("/"));
        mkdirSync(directory, { recursive: true });
        writeFileSync(path, "#!/bin/sh\n", { mode: 0o700 });
        chmodSync(path, 0o700);
      }
      expect(resolveAgentExecutable({ agentId: "codex", home: fixture.roots.home, saved, override })).toBe(override);
      expect(resolveAgentExecutable({ agentId: "codex", home: fixture.roots.home, saved, override: "/missing" })).toBe(saved);
    } finally { fixture.cleanup(); }
  });

  it("returns a deterministic missing path instead of assuming an interactive PATH", () => {
    const fixture = tempHome();
    try {
      expect(resolveAgentExecutable({ agentId: "claude-code", home: fixture.roots.home, extraCandidates: [] })).toBe(join(fixture.roots.home, ".skill-manager-missing/claude"));
    } finally { fixture.cleanup(); }
  });
});
