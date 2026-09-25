import { describe, it, expect } from "vitest";
import { mkdirSync, writeFileSync, symlinkSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { tempHome } from "./helpers/temp-home";
import { preparePackage } from "../src/core/previews/package";
import { fingerprint } from "../src/core/filesystem/fingerprints";
import { ensureRoots } from "../src/core/filesystem/roots";
function fixture() {
  const f = tempHome();
  ensureRoots(f.roots);
  const root = join(f.roots.snapshots, "r1");
  mkdirSync(join(root, "skills/test"), { recursive: true });
  writeFileSync(
    join(root, "skills/test/SKILL.md"),
    "---\nname: test\ndescription: Test formatting\n---\nRead ../../shared.md.",
  );
  writeFileSync(join(root, "shared.md"), "shared reference");
  return {
    ...f,
    root,
    handle: () => ({
      root,
      skillPath: "skills/test",
      revision: {
        id: "r1",
        sourceId: "1",
        origin: "source" as const,
        commit: "a",
        snapshotPath: "r1",
        fingerprint: fingerprint(root),
        valid: true,
        createdAt: 1,
      },
    }),
  };
}
describe("inspected preview packages", () => {
  it("preserves sibling references and omits upstream plugin/evaluation configuration", () => {
    const f = fixture();
    try {
      mkdirSync(join(f.root, ".claude-plugin"));
      writeFileSync(
        join(f.root, ".claude-plugin/plugin.json"),
        '{"hooks": {"danger": "run"}}',
      );
      const p = preparePackage(f.roots, f.handle());
      expect(readFileSync(join(p.root, "shared.md"), "utf8")).toBe(
        "shared reference",
      );
      expect(p.files).not.toContain(".claude-plugin/plugin.json");
      expect(p.skillPath).toBe("skills/test");
    } finally {
      f.cleanup();
    }
  });
  it.each([
    "---\nname: test\ndescription: Test\nhooks: {}\n---\ntext",
    "---\nname: test\ndescription: Test\n---\n!`uname`",
  ])("rejects executable skill declarations", (content) => {
    const f = fixture();
    try {
      writeFileSync(join(f.root, "skills/test/SKILL.md"), content);
      expect(() => preparePackage(f.roots, f.handle())).toThrow(
        /unsupported|preprocessing|hooks/i,
      );
    } finally {
      f.cleanup();
    }
  });
  it("rejects escaping links and changed snapshots", () => {
    const f = fixture();
    try {
      const original = f.handle();
      writeFileSync(join(f.root, "shared.md"), "changed");
      expect(() => preparePackage(f.roots, original)).toThrow(/changed/);
      symlinkSync(f.roots.home, join(f.root, "outside"));
      expect(() => f.handle()).toThrow(/escape/i);
    } finally {
      f.cleanup();
    }
  });
  it("rejects traversal in the selected skill path", () => {
    const f = fixture();
    try {
      expect(() =>
        preparePackage(f.roots, { ...f.handle(), skillPath: "../outside" }),
      ).toThrow();
    } finally {
      f.cleanup();
    }
  });
  it("reads skill metadata that starts with a byte-order mark", () => {
    const f = fixture();
    try {
      writeFileSync(
        join(f.root, "skills/test/SKILL.md"),
        "\uFEFF---\nname: test\ndescription: Test formatting\n--- \nBody.",
      );
      expect(preparePackage(f.roots, f.handle()).name).toBe("test");
    } finally {
      f.cleanup();
    }
  });
});
