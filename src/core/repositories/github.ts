import { z } from "zod";
import {
  AppError,
  type Clock,
  type RepositoryProvider,
  type SnapshotHandle,
  type Source,
} from "../../shared/contracts";
import { repositoryUrlSchema } from "../../shared/validation";
import type { AppRoots } from "../filesystem/roots";
import type { Registry } from "../storage/registry";
import { snapshotGitHubRepository } from "./snapshots";

export interface HttpRequest {
  url: string;
  headers: Record<string, string>;
  allowedHosts: string[];
  maxBytes: number;
}

export interface HttpResponse {
  status: number;
  headers: Record<string, string>;
  body: Uint8Array;
  url: string;
}

export type HttpTransport = (request: HttpRequest) => Promise<HttpResponse>;

export const fetchTransport: HttpTransport = async (request) => {
  const response = await fetch(request.url, {
    headers: request.headers,
    redirect: "follow",
  });
  const finalUrl = new URL(response.url);
  if (
    finalUrl.protocol !== "https:" ||
    !request.allowedHosts.includes(finalUrl.hostname)
  )
    throw new AppError("unsupported", "GitHub redirected to an unsafe host");
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > request.maxBytes)
    throw new AppError(
      "unsupported",
      "GitHub response exceeded the size limit",
    );
  const chunks: Uint8Array[] = [];
  let length = 0;
  const reader = response.body?.getReader();
  while (reader) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > request.maxBytes) {
      await reader.cancel();
      throw new AppError(
        "unsupported",
        "GitHub response exceeded the size limit",
      );
    }
    chunks.push(part.value);
  }
  const body = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => {
    headers[key.toLowerCase()] = value;
  });
  return {
    status: response.status,
    headers,
    body,
    url: response.url,
  };
};

const repository = z
  .object({
    id: z.number().int().nonnegative(),
    name: z.string().min(1),
    full_name: z.string().min(3),
    owner: z.object({ login: z.string().min(1) }),
    html_url: repositoryUrlSchema,
    description: z.string().nullable().default(null),
    default_branch: z.string().min(1),
    topics: z.array(z.string()).default([]),
    archived: z.boolean().default(false),
  })
  .passthrough();

const searchResponse = z.object({ items: z.array(repository) }).passthrough();

function parseResponse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new AppError("io_error", "GitHub returned invalid repository data");
  return parsed.data;
}

// GitHub recommends its vendor media type, a dated API version, Link-header
// pagination, and Retry-After/rate-reset backoff:
// https://docs.github.com/en/rest/using-the-rest-api/getting-started-with-the-rest-api
// https://docs.github.com/en/rest/using-the-rest-api/using-pagination-in-the-rest-api
// https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
const apiHeaders = {
  accept: "application/vnd.github+json",
  "x-github-api-version": "2026-03-10",
  "user-agent": "Skill-Manager/0.1.0",
};

function parseJson(response: HttpResponse): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(response.body)) as unknown;
  } catch {
    throw new AppError("io_error", "GitHub returned invalid JSON");
  }
}

function nextPage(link: string | undefined) {
  if (!link) return undefined;
  for (const part of link.split(",")) {
    if (!/;\s*rel="next"\s*$/.test(part)) continue;
    const match = /<([^>]+)>/.exec(part);
    if (!match) continue;
    const url = new URL(match[1]!);
    if (url.protocol !== "https:" || url.hostname !== "api.github.com")
      throw new AppError("unsupported", "GitHub pagination host is invalid");
    const page = url.searchParams.get("page");
    if (page && /^[1-9]\d{0,3}$/.test(page)) return page;
  }
  return undefined;
}

export class GitHubRepositoryProvider implements RepositoryProvider {
  constructor(
    private registry: Registry,
    private roots: AppRoots,
    private transport: HttpTransport,
    private clock: Clock,
  ) {}

  private source(value: z.infer<typeof repository>, originalUrl?: string) {
    const id = String(value.id);
    const existing = this.registry.getSource(id);
    const source: Source = {
      id,
      originalUrl: existing?.originalUrl ?? originalUrl ?? value.html_url,
      canonicalUrl: value.html_url,
      defaultBranch: value.default_branch,
      name: value.name,
      owner: value.owner.login,
      description: value.description,
      topics: value.topics,
      archived: value.archived,
      notifyNewSkills: existing?.notifyNewSkills ?? false,
      lastSuccessfulCheck: existing?.lastSuccessfulCheck ?? null,
      lastCommit: existing?.lastCommit ?? null,
      nextCheck: existing?.nextCheck ?? null,
      lastError: existing?.lastError ?? null,
      consecutiveFailures: existing?.consecutiveFailures ?? 0,
      catalogBaseline: existing?.catalogBaseline ?? false,
    };
    return source;
  }

  private rateLimit(response: HttpResponse): AppError | undefined {
    if (
      response.status !== 429 &&
      !(
        response.status === 403 &&
        (response.headers["retry-after"] !== undefined ||
          response.headers["x-ratelimit-remaining"] === "0")
      )
    )
      return undefined;
    const retryAfter = Number(response.headers["retry-after"]);
    const reset = Number(response.headers["x-ratelimit-reset"]);
    const retryAt =
      Number.isFinite(retryAfter) && retryAfter >= 0
        ? this.clock.now() + retryAfter * 1000
        : Number.isFinite(reset) && reset > 0
          ? reset * 1000
          : this.clock.now() + 60_000;
    return new AppError("rate_limited", "GitHub rate limit reached", retryAt);
  }

  private async request(
    url: string,
    allowedHosts = ["api.github.com"],
    maxBytes = 5 * 1024 * 1024,
  ) {
    const response = await this.transport({
      url,
      headers: apiHeaders,
      allowedHosts,
      maxBytes,
    });
    const finalUrl = new URL(response.url);
    if (
      finalUrl.protocol !== "https:" ||
      !allowedHosts.includes(finalUrl.hostname)
    )
      throw new AppError("unsupported", "GitHub redirected to an unsafe host");
    const limited = this.rateLimit(response);
    if (limited) throw limited;
    if (response.status === 404)
      throw new AppError("not_found", "GitHub repository was not found");
    if (response.status < 200 || response.status >= 300)
      throw new AppError(
        response.status >= 500 ? "offline" : "io_error",
        "GitHub request failed",
      );
    return response;
  }

  private cached(query: string) {
    const lower = query.trim().toLowerCase();
    const owner = /^user:(.+)$/.exec(lower)?.[1];
    const topic = /^topic:(.+)$/.exec(lower)?.[1];
    return this.registry.listSources().filter((source) => {
      if (owner) return source.owner?.toLowerCase() === owner;
      if (topic)
        return source.topics?.some((item) => item.toLowerCase() === topic);
      const searchable = [
        source.name,
        source.owner,
        source.description,
        ...(source.topics ?? []),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return lower.split(/\s+/).every((term) => searchable.includes(term));
    });
  }

  async search(query: string, cursor?: string) {
    const trimmed = query.trim();
    if (!trimmed || trimmed.length > 256)
      throw new AppError("invalid_input", "Enter a repository search");
    if (cursor && !/^[1-9]\d{0,3}$/.test(cursor))
      throw new AppError("invalid_input", "Invalid search cursor");
    const page = cursor ?? "1";
    const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(trimmed)}&per_page=20&page=${page}`;
    try {
      const response = await this.request(url);
      const parsed = parseResponse(searchResponse, parseJson(response));
      const sources = parsed.items.map((item) => this.source(item));
      const value = { sources, cursor: nextPage(response.headers.link) };
      this.registry.transaction(() => {
        sources.forEach((source) => this.registry.saveSource(source));
        this.registry.saveRepositorySearch(trimmed, Number(page), value);
      });
      return value;
    } catch (error) {
      if (error instanceof AppError && error.code !== "offline") throw error;
      const saved = this.registry.getRepositorySearch(trimmed, Number(page));
      if (saved) return saved;
      const sources = this.cached(trimmed);
      if (sources.length) return { sources };
      throw new AppError("offline", "GitHub is unavailable");
    }
  }

  async inspect(url: string) {
    const checked = repositoryUrlSchema.safeParse(url);
    if (!checked.success)
      throw new AppError(
        "invalid_input",
        checked.error.issues[0]?.message ?? "Invalid GitHub URL",
      );
    const parsedUrl = checked.data;
    const [owner, name] = new URL(parsedUrl).pathname
      .split("/")
      .filter(Boolean);
    try {
      const response = await this.request(
        `https://api.github.com/repos/${encodeURIComponent(owner!)}/${encodeURIComponent(name!)}`,
      );
      const source = this.source(
        parseResponse(repository, parseJson(response)),
        parsedUrl,
      );
      this.registry.saveSource(source);
      return source;
    } catch (error) {
      if (error instanceof AppError && error.code !== "offline") throw error;
      const cached = this.registry
        .listSources()
        .find(
          (source) =>
            source.originalUrl === parsedUrl ||
            source.canonicalUrl === parsedUrl,
        );
      if (cached) return cached;
      throw new AppError("offline", "GitHub is unavailable");
    }
  }

  async snapshot(sourceId: string): Promise<SnapshotHandle> {
    return snapshotGitHubRepository(
      this.registry,
      this.roots,
      this.clock,
      sourceId,
      (url, allowedHosts, maxBytes) =>
        this.request(url, allowedHosts, maxBytes),
    );
  }
}
