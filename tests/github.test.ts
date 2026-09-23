import { describe, expect, it } from "vitest";
import { GitHubRepositoryProvider } from "../src/core/repositories/github";
import { Registry } from "../src/core/storage/registry";
import { FakeClock } from "./helpers/fake-clock";
import { FakeGitHub, githubRepository } from "./helpers/fake-github";
import { tempHome } from "./helpers/temp-home";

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
