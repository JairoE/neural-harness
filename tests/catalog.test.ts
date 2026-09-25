import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CatalogService } from "../src/core/catalog/service";
import { indexSnapshot } from "../src/core/catalog/indexer";
import { fingerprint } from "../src/core/filesystem/fingerprints";
import { Registry } from "../src/core/storage/registry";
import { tempHome } from "./helpers/temp-home";

function fixture() {
  const home = tempHome();
  const registry = new Registry(home.roots);
  registry.saveSource({
    id: "101",
    originalUrl: "https://github.com/octo/skills",
    canonicalUrl: "https://github.com/octo/skills",
    defaultBranch: "main",
    notifyNewSkills: true,
    lastSuccessfulCheck: 1,
    lastCommit: "a".repeat(40),
    nextCheck: null,
    lastError: null,
  });
  const service = new CatalogService(registry, home.roots);
  return {
    ...home,
    registry,
    service,
    addRevision(id: string, files: Record<string, string>) {
      const root = join(home.roots.snapshots, id);
      for (const [path, content] of Object.entries(files)) {
        const target = join(root, path);
        mkdirSync(join(target, ".."), { recursive: true });
        writeFileSync(target, content);
      }
      registry.saveRevision({
        id,
        sourceId: "101",
        origin: "source",
        commit: id.padEnd(40, "a").slice(0, 40),
        snapshotPath: id,
        fingerprint: fingerprint(root),
        valid: true,
        createdAt: 1,
      });
      return root;
    },
    close() {
      registry.close();
      home.cleanup();
    },
  };
}

describe("skill catalog", () => {
  it("indexes root, nested, and dot-directory skills while retaining malformed siblings", async () => {
    const f = fixture();
    f.addRevision("r1", {
      "SKILL.md": "---\nname: root\ndescription: Root skill\n---\n",
      "skills/valid/SKILL.md":
        "---\nname: valid\ndescription: Nested skill\n---\n",
      "skills/valid/references/style.md": "support",
      ".hidden/quiet/SKILL.md":
        "---\nname: quiet\ndescription: Hidden path is valid\n---\n",
      "skills/missing/SKILL.md": "---\nname: missing\n---\n",
      "skills/broken/SKILL.md": "---\nname: [broken\ndescription: bad\n---\n",
      "node_modules/ignored/SKILL.md":
        "---\nname: ignored\ndescription: Ignore me\n---\n",
      ".venv/ignored/SKILL.md":
        "---\nname: ignored-venv\ndescription: Ignore me\n---\n",
      ".git/ignored/SKILL.md":
        "---\nname: ignored-git\ndescription: Ignore me\n---\n",
    });
    try {
      const skills = await f.service.index("r1");
      expect(skills.map((skill) => [skill.path, skill.status])).toEqual([
        [".", "valid"],
        [".hidden/quiet", "valid"],
        ["skills/broken", "malformed"],
        ["skills/missing", "malformed"],
        ["skills/valid", "valid"],
      ]);
      expect(f.service.detail("101:skills/missing").reason).toMatch(
        /description/i,
      );
      expect(f.service.list("hidden").map((skill) => skill.name)).toEqual([
        "quiet",
      ]);
      expect(
        readFileSync(
          join(f.roots.snapshots, "r1/skills/valid/references/style.md"),
          "utf8",
        ),
      ).toBe("support");
    } finally {
      f.close();
    }
  });

  it("marks missing paths removed, follows independently, and escapes revision diffs", async () => {
    const f = fixture();
    f.addRevision("r1", {
      "skills/valid/SKILL.md":
        "---\nname: valid\ndescription: Nested skill\n---\n",
      "skills/valid/references/style.md": "old <script>",
    });
    f.addRevision("r2", {
      "skills/new/SKILL.md": "---\nname: new\ndescription: New skill\n---\n",
      "skills/new/references/style.md": "new & better",
    });
    try {
      await f.service.index("r1");
      await f.service.index("r2");
      expect(f.service.detail("101:skills/valid").status).toBe("removed");
      f.service.follow("101", false);
      expect(f.registry.getSource("101")?.notifyNewSkills).toBe(false);

      const diff = await f.service.compareRevisions(
        "101:skills/new",
        "r1",
        "r2",
      );
      expect(diff).toContain("old &lt;script&gt;");
      expect(diff).toContain("new &amp; better");
      expect(diff).not.toContain("<script>");
    } finally {
      f.close();
    }
  });

  it("refuses to index a snapshot that changed after it was recorded", async () => {
    const f = fixture();
    const root = f.addRevision("r1", {
      "skills/valid/SKILL.md":
        "---\nname: valid\ndescription: Nested skill\n---\n",
      "skills/valid/references/style.md": "recorded",
    });
    writeFileSync(join(root, "skills/valid/references/style.md"), "changed");
    try {
      await expect(f.service.index("r1")).rejects.toMatchObject({
        code: "conflict",
      });
      expect(f.registry.listSkills()).toEqual([]);
    } finally {
      f.close();
    }
  });
});

describe("skill metadata parsing", () => {
  it("accepts a byte-order mark and trailing whitespace on the fences", () => {
    const fixture = tempHome();
    try {
      for (const [dir, text] of [
        ["bom", "\uFEFF---\nname: bom\ndescription: With BOM\n---\nbody\n"],
        ["space", "--- \nname: space\ndescription: Trailing space\n---\t\nbody\n"],
      ] as const) {
        mkdirSync(join(fixture.roots.home, "snap", dir), { recursive: true });
        writeFileSync(join(fixture.roots.home, "snap", dir, "SKILL.md"), text);
      }
      expect(indexSnapshot(join(fixture.roots.home, "snap"), "1")).toEqual([
        expect.objectContaining({ path: "bom", name: "bom", status: "valid" }),
        expect.objectContaining({ path: "space", name: "space", status: "valid" }),
      ]);
    } finally {
      fixture.cleanup();
    }
  });
});
