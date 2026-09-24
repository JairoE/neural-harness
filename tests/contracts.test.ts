import { describe, expect, it } from "vitest";
import {
  agentSchema,
  previewRequestSchema,
  repositoryUrlSchema,
} from "../src/shared/validation";
import { containedPath } from "../src/core/filesystem/paths";
import { mkdirSync, symlinkSync, realpathSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tempHome } from "./helpers/temp-home";
import { appRoots, ensureRoots } from "../src/core/filesystem/roots";
describe("request boundaries", () => {
  it("accepts only supported agent IDs", () => {
    expect(agentSchema.parse("codex")).toBe("codex");
    expect(agentSchema.parse("claude-code")).toBe("claude-code");
    expect(() => agentSchema.parse("claude")).toThrow();
  });
  it.each([
    "http://github.com/a/b",
    "https://evil.test/a/b",
    "https://github.com/a",
    "https://user:pass@github.com/a/b",
    "https://github.com/a/b?token=x",
  ])("rejects invalid repository URL %s", (url) => {
    expect(() => repositoryUrlSchema.parse(url)).toThrow();
  });
  it("accepts an HTTPS GitHub repository", () =>
    expect(repositoryUrlSchema.parse("https://github.com/a/b")).toBe(
      "https://github.com/a/b",
    ));
  it("rejects empty prompts and extra privileged arguments", () => {
    const request = {
      skillKey: "1:skills/test",
      revisionId: "r1",
      agentId: "codex",
      model: "default",
      taskText: " ",
      forceRerun: false,
    };
    expect(() => previewRequestSchema.parse(request)).toThrow();
    expect(() =>
      previewRequestSchema.parse({
        ...request,
        taskText: "Hello",
        shell: "whoami",
      }),
    ).toThrow();
  });
  it("rejects lexical and symlink escapes, including nonexistent descendants", () => {
    const fixture = tempHome();
    try {
      const root = join(fixture.roots.home, "owned");
      mkdirSync(root);
      symlinkSync(fixture.roots.home, join(root, "escape"));
      for (const path of [
        "../other",
        "/tmp/other",
        "escape/new/file",
        "a/../../other",
        "a\\..\\b",
        "a\0b",
      ]) {
        expect(() => containedPath(root, path)).toThrow();
      }
      expect(containedPath(root, "safe/new")).toBe(
        join(realpathSync(root), "safe/new"),
      );
    } finally {
      fixture.cleanup();
    }
  });
  it("rejects linked application directories before writing into them", () => {
    const fixture = tempHome();
    try {
      const foreign = join(fixture.roots.home, "foreign-plugin-cache");
      mkdirSync(foreign);
      mkdirSync(join(fixture.roots.home, "Library", "Application Support"), { recursive: true });
      symlinkSync(foreign, fixture.roots.data, "dir");
      expect(() => ensureRoots(appRoots(fixture.roots.home))).toThrow();
      expect(existsSync(join(foreign, "snapshots"))).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });
  it("rejects linked managed child directories", () => {
    const fixture = tempHome();
    try {
      const foreign = join(fixture.roots.home, "foreign-logs");
      mkdirSync(foreign);
      mkdirSync(fixture.roots.data, { recursive: true });
      symlinkSync(foreign, fixture.roots.logs, "dir");
      expect(() => ensureRoots(fixture.roots)).toThrow();
      expect(existsSync(join(foreign, "diagnostic.log"))).toBe(false);
    } finally {
      fixture.cleanup();
    }
  });
});
