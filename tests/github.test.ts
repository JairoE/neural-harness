import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  GitHubRepositoryProvider,
  fetchTransport,
} from "../src/core/repositories/github";
import { CatalogService } from "../src/core/catalog/service";
import { Registry } from "../src/core/storage/registry";
import { FakeClock } from "./helpers/fake-clock";
import { FakeGitHub, githubRepository } from "./helpers/fake-github";
import { tempHome } from "./helpers/temp-home";
import { tarGzip } from "./helpers/tar";

function fixture() {
  const home = tempHome();
  const registry = new Registry(home.roots);
  const github = new FakeGitHub();
  const clock = new FakeClock(1_700_000_000_000);
  const provider = new GitHubRepositoryProvider(
    registry,
    home.roots,
    github.transport,
    clock,
  );
  return {
    ...home,
    registry,
    github,
    clock,
    provider,
    close() {
      registry.close();
      home.cleanup();
    },
  };
}

describe("GitHub repository discovery", () => {
  it.each(["queue", "user:octo", "topic:agents"])(
    "searches repository metadata for %s and exposes pagination",
    async (query) => {
      const f = fixture();
      f.github.respond(
        200,
        { items: [githubRepository()] },
        {
          link: '<https://api.github.com/search/repositories?q=x&page=2>; rel="next"',
        },
      );
      try {
        const result = await f.provider.search(query);
        expect(result.sources[0]).toMatchObject({
          id: "101",
          originalUrl: "https://github.com/octo/skill-pack",
          canonicalUrl: "https://github.com/octo/skill-pack",
          defaultBranch: "main",
          name: "skill-pack",
          owner: "octo",
          topics: ["agents", "skills"],
        });
        expect(result.cursor).toBe("2");
        expect(f.github.requests[0]?.url).toContain(
          `q=${encodeURIComponent(query)}`,
        );
        expect(f.github.requests[0]?.headers).toMatchObject({
          accept: "application/vnd.github+json",
          "x-github-api-version": "2026-03-10",
        });
      } finally {
        f.close();
      }
    },
  );

  it("uses an opaque numeric cursor and returns an empty result", async () => {
    const f = fixture();
    f.github.respond(200, { items: [] });
    try {
      expect(await f.provider.search("none", "3")).toEqual({ sources: [] });
      expect(f.github.requests[0]?.url).toContain("page=3");
      await expect(
        f.provider.search("none", "https://evil.test"),
      ).rejects.toThrow(/cursor/i);
    } finally {
      f.close();
    }
  });

  it("inspects pasted HTTPS URLs and keeps identity through canonical renames", async () => {
    const f = fixture();
    f.github.respond(200, githubRepository());
    f.github.respond(
      200,
      githubRepository({
        name: "renamed",
        full_name: "octo/renamed",
        html_url: "https://github.com/octo/renamed",
      }),
    );
    try {
      const first = await f.provider.inspect(
        "https://github.com/octo/skill-pack",
      );
      const renamed = await f.provider.inspect(
        "https://github.com/octo/renamed",
      );
      expect(renamed).toMatchObject({
        id: first.id,
        originalUrl: "https://github.com/octo/skill-pack",
        canonicalUrl: "https://github.com/octo/renamed",
        name: "renamed",
      });
      await expect(
        f.provider.inspect("https://github.com/octo/skill-pack?tab=readme"),
      ).rejects.toThrow(/HTTPS GitHub repository URL/);
    } finally {
      f.close();
    }
  });

  it("reports provider retry timing from Retry-After and rate reset headers", async () => {
    const f = fixture();
    f.github.respond(
      429,
      { message: "rate limited" },
      { "retry-after": "120" },
    );
    f.github.respond(
      403,
      { message: "rate limited" },
      { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1700000300" },
    );
    try {
      await expect(f.provider.search("skills")).rejects.toMatchObject({
        code: "rate_limited",
        retryAt: 1_700_000_120_000,
      });
      await expect(f.provider.search("skills")).rejects.toMatchObject({
        code: "rate_limited",
        retryAt: 1_700_000_300_000,
      });
    } finally {
      f.close();
    }
  });

  it("serves cached metadata when GitHub is offline", async () => {
    const home = tempHome();
    let registry = new Registry(home.roots);
    const online = new FakeGitHub();
    online.respond(200, { items: [githubRepository()] });
    let provider = new GitHubRepositoryProvider(
      registry,
      home.roots,
      online.transport,
      new FakeClock(),
    );
    try {
      await provider.search("skill-pack");
      registry.close();
      registry = new Registry(home.roots);

      const offline = new FakeGitHub();
      offline.fail();
      provider = new GitHubRepositoryProvider(
        registry,
        home.roots,
        offline.transport,
        new FakeClock(),
      );
      const cached = await provider.search("skill-pack");
      expect(cached.sources.map((source) => source.id)).toEqual(["101"]);

      offline.fail();
      await expect(provider.search("uncached")).rejects.toMatchObject({
        code: "offline",
      });
    } finally {
      registry.close();
      home.cleanup();
    }
  });
});

describe("immutable GitHub snapshots", () => {
  it("downloads a commit-pinned archive and preserves source contents", async () => {
    const f = fixture();
    f.registry.saveSource({
      id: "101",
      originalUrl: "https://github.com/octo/skill-pack",
      canonicalUrl: "https://github.com/octo/skill-pack",
      defaultBranch: "main",
      notifyNewSkills: true,
      lastSuccessfulCheck: null,
      lastCommit: null,
      nextCheck: null,
      lastError: null,
    });
    const sha = "a".repeat(40);
    f.github.respond(200, { sha });
    f.github.respond(
      200,
      tarGzip([
        { path: "octo-skill-pack-a/", type: "directory" },
        {
          path: "octo-skill-pack-a/SKILL.md",
          content: "---\nname: root\ndescription: Root skill\n---\n",
        },
        {
          path: "octo-skill-pack-a/references/style.md",
          content: "amber",
        },
      ]),
      {},
      `https://codeload.github.com/octo/skill-pack/legacy.tar.gz/${sha}`,
    );
    try {
      const snapshot = await f.provider.snapshot("101");
      expect(snapshot.revision).toMatchObject({
        sourceId: "101",
        commit: sha,
        valid: true,
      });
      expect(readFileSync(join(snapshot.root, "SKILL.md"), "utf8")).toContain(
        "name: root",
      );
      expect(
        readFileSync(join(snapshot.root, "references/style.md"), "utf8"),
      ).toBe("amber");
      expect(f.registry.getSource("101")).toMatchObject({
        lastCommit: sha,
        lastSuccessfulCheck: f.clock.now(),
      });
      expect(f.github.requests[1]?.url).toContain(`/tarball/${sha}`);
    } finally {
      f.close();
    }
  });

  it("indexes valid and malformed skills from the finalized archive", async () => {
    const f = fixture();
    f.registry.saveSource({
      id: "101",
      originalUrl: "https://github.com/octo/skill-pack",
      canonicalUrl: "https://github.com/octo/skill-pack",
      defaultBranch: "main",
      notifyNewSkills: true,
      lastSuccessfulCheck: null,
      lastCommit: null,
      nextCheck: null,
      lastError: null,
    });
    const sha = "e".repeat(40);
    f.github.respond(200, { sha });
    f.github.respond(
      200,
      tarGzip([
        { path: "octo-skill-pack-e/", type: "directory" },
        {
          path: "octo-skill-pack-e/SKILL.md",
          content: "---\nname: root\ndescription: Root skill\n---\n",
        },
        {
          path: "octo-skill-pack-e/skills/nested/SKILL.md",
          content: "---\nname: nested\ndescription: Nested skill\n---\n",
        },
        {
          path: "octo-skill-pack-e/skills/nested/references/style.md",
          content: "support",
        },
        {
          path: "octo-skill-pack-e/.hidden/quiet/SKILL.md",
          content: "---\nname: quiet\ndescription: Hidden skill\n---\n",
        },
        {
          path: "octo-skill-pack-e/skills/broken/SKILL.md",
          content: "---\nname: [broken\ndescription: bad\n---\n",
        },
        {
          path: "octo-skill-pack-e/node_modules/ignored/SKILL.md",
          content: "---\nname: ignored\ndescription: Ignore me\n---\n",
        },
      ]),
      {},
      `https://codeload.github.com/octo/skill-pack/legacy.tar.gz/${sha}`,
    );
    try {
      const snapshot = await f.provider.snapshot("101");
      const catalog = new CatalogService(f.registry, f.roots);
      const skills = await catalog.index(snapshot.revision.id);
      expect(skills.map(({ path, status }) => [path, status])).toEqual([
        [".", "valid"],
        [".hidden/quiet", "valid"],
        ["skills/broken", "malformed"],
        ["skills/nested", "valid"],
      ]);
      expect(
        readFileSync(
          join(snapshot.root, "skills/nested/references/style.md"),
          "utf8",
        ),
      ).toBe("support");
    } finally {
      f.close();
    }
  });

  it.each([
    ["path traversal", [{ path: "repo-a/../../escape", content: "bad" }]],
    [
      "escaping link",
      [
        { path: "repo-a/", type: "directory" as const },
        {
          path: "repo-a/link",
          type: "symlink" as const,
          link: "../../escape",
        },
      ],
    ],
  ])(
    "rejects archive %s without recording a successful check",
    async (_, entries) => {
      const f = fixture();
      f.registry.saveSource({
        id: "101",
        originalUrl: "https://github.com/octo/skill-pack",
        canonicalUrl: "https://github.com/octo/skill-pack",
        defaultBranch: "main",
        notifyNewSkills: false,
        lastSuccessfulCheck: null,
        lastCommit: null,
        nextCheck: null,
        lastError: null,
      });
      const sha = "b".repeat(40);
      f.github.respond(200, { sha });
      f.github.respond(
        200,
        tarGzip(entries),
        {},
        `https://codeload.github.com/octo/skill-pack/legacy.tar.gz/${sha}`,
      );
      try {
        await expect(f.provider.snapshot("101")).rejects.toThrow();
        expect(f.registry.getSource("101")).toMatchObject({
          lastSuccessfulCheck: null,
          lastCommit: null,
        });
        expect(f.registry.listRevisions()).toEqual([]);
      } finally {
        f.close();
      }
    },
  );

  it("rejects an archive redirect that changes repository identity", async () => {
    const f = fixture();
    f.registry.saveSource({
      id: "101",
      originalUrl: "https://github.com/octo/skill-pack",
      canonicalUrl: "https://github.com/octo/skill-pack",
      defaultBranch: "main",
      notifyNewSkills: false,
      lastSuccessfulCheck: null,
      lastCommit: null,
      nextCheck: null,
      lastError: null,
    });
    const sha = "c".repeat(40);
    f.github.respond(200, { sha });
    f.github.respond(
      200,
      tarGzip([
        { path: "other-repo/", type: "directory" },
        { path: "other-repo/SKILL.md", content: "untrusted" },
      ]),
      {},
      `https://codeload.github.com/other/repo/legacy.tar.gz/${sha}`,
    );
    try {
      await expect(f.provider.snapshot("101")).rejects.toThrow(
        /repository identity/,
      );
      expect(f.registry.listRevisions()).toEqual([]);
    } finally {
      f.close();
    }
  });

  it("never deletes a preexisting snapshot destination on collision", async () => {
    const f = fixture();
    f.registry.saveSource({
      id: "101",
      originalUrl: "https://github.com/octo/skill-pack",
      canonicalUrl: "https://github.com/octo/skill-pack",
      defaultBranch: "main",
      notifyNewSkills: false,
      lastSuccessfulCheck: null,
      lastCommit: null,
      nextCheck: null,
      lastError: null,
    });
    const sha = "d".repeat(40);
    const occupied = join(f.roots.snapshots, `101/${sha}`);
    mkdirSync(occupied, { recursive: true });
    writeFileSync(join(occupied, "owner-marker"), "unrelated");
    f.github.respond(200, { sha });
    f.github.respond(
      200,
      tarGzip([
        { path: "octo-skill-pack-d/", type: "directory" },
        { path: "octo-skill-pack-d/SKILL.md", content: "candidate" },
      ]),
      {},
      `https://codeload.github.com/octo/skill-pack/legacy.tar.gz/${sha}`,
    );
    try {
      await expect(f.provider.snapshot("101")).rejects.toThrow(
        /already exists/,
      );
      expect(readFileSync(join(occupied, "owner-marker"), "utf8")).toBe(
        "unrelated",
      );
    } finally {
      f.close();
    }
  });
});

describe("GitHub transport", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("stops reading an undeclared-length body once it exceeds the size limit", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let pulled = 0;
    vi.stubGlobal("fetch", async () => {
      const response = new Response(
        new ReadableStream<Uint8Array>({
          pull(controller) {
            pulled += 1;
            if (pulled > 40) controller.close();
            else controller.enqueue(chunk);
          },
        }),
      );
      Object.defineProperty(response, "url", {
        value: "https://codeload.github.com/o/r/tar.gz/sha",
      });
      return response;
    });
    await expect(
      fetchTransport({
        url: "https://codeload.github.com/o/r/tar.gz/sha",
        headers: {},
        allowedHosts: ["codeload.github.com"],
        maxBytes: 4 * 1024 * 1024,
      }),
    ).rejects.toThrow("size limit");
    expect(pulled).toBeLessThanOrEqual(8);
  });
});
