import { describe, expect, it } from "vitest";
import { projectInstructions } from "../src/core/instructions";

describe("project skill instructions", () => {
  it.each([
    ["codex", ".agents/skills"],
    ["claude-code", ".claude/skills"],
  ] as const)("creates portable pinned instructions for %s", (agentId, destination) => {
    const value = projectInstructions({
      agentId,
      repositoryId: "101",
      commit: "abc123def456",
      skillPath: "skills/format-answer",
      skillName: "format-answer",
      sourceUrl: "https://github.com/octo/skills",
      imported: false,
    });
    expect(value).toContain(destination);
    expect(value).toContain(".agent-skill-sources/101/abc123def456");
    expect(value).toContain("skills/format-answer");
    expect(value).toContain("https://github.com/octo/skills");
    expect(value).toContain("manual");
    expect(value).not.toContain("Library/Application Support/Skill Manager");
  });

  it("does not invent portable instructions for an imported revision", () => {
    expect(() => projectInstructions({
      agentId: "codex",
      repositoryId: "101",
      commit: null,
      skillPath: "skills/local",
      skillName: "local",
      sourceUrl: "https://github.com/octo/skills",
      imported: true,
    })).toThrow(/imported/i);
  });
});
