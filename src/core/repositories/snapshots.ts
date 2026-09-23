import { randomUUID } from "node:crypto";
import {
  existsSync,
  linkSync,
  mkdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, posix, resolve } from "node:path";
import { gunzipSync } from "node:zlib";
import { z } from "zod";
import {
  AppError,
  type Clock,
  type SnapshotHandle,
} from "../../shared/contracts";
import { fingerprint } from "../filesystem/fingerprints";
import { containedPath, isWithin } from "../filesystem/paths";
import type { AppRoots } from "../filesystem/roots";
import type { Registry } from "../storage/registry";
import type { HttpResponse } from "./github";

export type GitHubRequest = (
  url: string,
  allowedHosts?: string[],
  maxBytes?: number,
) => Promise<HttpResponse>;

const commitResponse = z.object({
  sha: z.string().regex(/^[0-9a-f]{40,64}$/),
});

function json(response: HttpResponse): unknown {
  try {
    return JSON.parse(new TextDecoder().decode(response.body)) as unknown;
  } catch {
    throw new AppError("io_error", "GitHub returned invalid commit data");
  }
}

function text(block: Buffer, offset: number, length: number) {
  const end = block.indexOf(0, offset);
  return block
    .subarray(
      offset,
      end >= offset && end < offset + length ? end : offset + length,
    )
    .toString("utf8")
    .trim();
}

function octal(block: Buffer, offset: number, length: number) {
  const value = text(block, offset, length).replace(/\0/g, "").trim();
  if (!/^[0-7]*$/.test(value))
    throw new AppError("unsupported", "Archive contains an invalid tar number");
  return value ? Number.parseInt(value, 8) : 0;
}

function verifyChecksum(block: Buffer) {
  const expected = octal(block, 148, 8);
  let actual = 0;
  for (let index = 0; index < 512; index++)
    actual += index >= 148 && index < 156 ? 0x20 : block[index]!;
  if (actual !== expected)
    throw new AppError("unsupported", "Archive checksum is invalid");
}

function parsePax(body: Buffer) {
  const values: Record<string, string> = {};
  let offset = 0;
  while (offset < body.length) {
    const space = body.indexOf(0x20, offset);
    if (space < 0) break;
    const length = Number(body.subarray(offset, space).toString("ascii"));
    if (
      !Number.isInteger(length) ||
      length <= 0 ||
      offset + length > body.length
    )
      throw new AppError("unsupported", "Archive PAX metadata is invalid");
    const record = body
      .subarray(space + 1, offset + length - 1)
      .toString("utf8");
    const equals = record.indexOf("=");
    if (equals > 0) values[record.slice(0, equals)] = record.slice(equals + 1);
    offset += length;
  }
  return values;
}

function checkedArchivePath(path: string) {
  if (
    !path ||
    isAbsolute(path) ||
    path.includes("\\") ||
    path.includes("\0") ||
    path.split("/").includes("..")
  )
    throw new AppError("unsupported", "Archive path escapes the snapshot");
  const normalized = posix.normalize(path).replace(/\/$/, "");
  if (!normalized || normalized === ".")
    throw new AppError("unsupported", "Archive path is invalid");
  return normalized;
}

interface DeferredLink {
  path: string;
  target: string;
  hard: boolean;
}

export function extractGitHubTarGzip(archive: Uint8Array, destination: string) {
  let tar: Buffer;
  try {
    tar = gunzipSync(archive, { maxOutputLength: 100 * 1024 * 1024 });
  } catch {
    throw new AppError("unsupported", "GitHub archive is not valid gzip data");
  }
  let offset = 0;
  let rootPrefix: string | undefined;
  let localPax: Record<string, string> = {};
  let longName: string | undefined;
  let longLink: string | undefined;
  let count = 0;
  let retainedBytes = 0;
  const retained = new Set<string>();
  const links: DeferredLink[] = [];
  mkdirSync(destination, { recursive: true, mode: 0o700 });
  while (offset + 512 <= tar.length) {
    const header = tar.subarray(offset, offset + 512);
    if (header.every((byte) => byte === 0)) break;
    verifyChecksum(header);
    const size = octal(header, 124, 12);
    const bodyStart = offset + 512;
    const bodyEnd = bodyStart + size;
    if (bodyEnd > tar.length)
      throw new AppError("unsupported", "Archive entry is truncated");
    const body = tar.subarray(bodyStart, bodyEnd);
    const type = String.fromCharCode(header[156] || 0);
    const headerName = [text(header, 345, 155), text(header, 0, 100)]
      .filter(Boolean)
      .join("/");
    if (type === "x") localPax = parsePax(body);
    else if (type === "g") {
      // Global metadata has no retained path.
    } else if (type === "L")
      longName = body.toString("utf8").replace(/\0.*$/, "");
    else if (type === "K")
      longLink = body.toString("utf8").replace(/\0.*$/, "");
    else {
      const archivePath = checkedArchivePath(
        localPax.path ?? longName ?? headerName,
      );
      const parts = archivePath.split("/");
      rootPrefix ??= parts[0];
      if (parts[0] !== rootPrefix)
        throw new AppError("unsupported", "Archive has multiple root folders");
      const relative = parts.slice(1).join("/");
      localPax = {};
      longName = undefined;
      const rawLink = longLink ?? text(header, 157, 100);
      longLink = undefined;
      if (relative) {
        count += 1;
        if (count > 10_000)
          throw new AppError(
            "unsupported",
            "Archive contains too many entries",
          );
        if (retained.has(relative))
          throw new AppError("unsupported", "Archive contains duplicate paths");
        retained.add(relative);
        const target = containedPath(destination, relative);
        if (type === "5") mkdirSync(target, { recursive: true, mode: 0o700 });
        else if (type === "0" || type === "\0") {
          retainedBytes += size;
          if (retainedBytes > 100 * 1024 * 1024)
            throw new AppError(
              "unsupported",
              "Archive exceeds snapshot limits",
            );
          mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
          writeFileSync(target, body, { mode: 0o600, flag: "wx" });
        } else if (type === "2" || type === "1") {
          links.push({ path: relative, target: rawLink, hard: type === "1" });
        } else
          throw new AppError("unsupported", "Archive contains a special file");
      }
    }
    offset = bodyStart + Math.ceil(size / 512) * 512;
  }
  if (!rootPrefix) throw new AppError("unsupported", "GitHub archive is empty");

  for (const link of links) {
    if (
      !link.target ||
      isAbsolute(link.target) ||
      link.target.includes("\\") ||
      link.target.includes("\0")
    )
      throw new AppError("unsupported", "Archive link escapes the snapshot");
    if ([...retained].some((path) => path.startsWith(`${link.path}/`)))
      throw new AppError("unsupported", "Archive link masks retained contents");
    const destinationPath = containedPath(destination, link.path);
    mkdirSync(dirname(destinationPath), { recursive: true, mode: 0o700 });
    if (link.hard) {
      const normalizedTarget = checkedArchivePath(link.target);
      const targetParts = normalizedTarget.split("/");
      const relativeTarget =
        targetParts[0] === rootPrefix
          ? targetParts.slice(1).join("/")
          : normalizedTarget;
      const targetPath = containedPath(destination, relativeTarget);
      if (!existsSync(targetPath))
        throw new AppError(
          "unsupported",
          "Archive hard link target is missing",
        );
      linkSync(targetPath, destinationPath);
    } else {
      const resolved = resolve(dirname(destinationPath), link.target);
      if (!isWithin(resolve(destination), resolved))
        throw new AppError("unsupported", "Archive link escapes the snapshot");
      symlinkSync(link.target, destinationPath);
    }
  }
}

export async function snapshotGitHubRepository(
  registry: Registry,
  roots: AppRoots,
  clock: Clock,
  sourceId: string,
  request: GitHubRequest,
): Promise<SnapshotHandle> {
  const source = registry.getSource(sourceId);
  if (!source) throw new AppError("not_found", "Repository source not found");
  const sourceUrl = new URL(source.canonicalUrl);
  const [owner, repository] = sourceUrl.pathname.split("/").filter(Boolean);
  if (!owner || !repository)
    throw new AppError("invalid_input", "Repository source URL is invalid");
  const staging = join(roots.snapshots, `.staging-${randomUUID()}`);
  let finalized: string | undefined;
  let createdFinal = false;
  try {
    const commitResult = await request(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/commits/${encodeURIComponent(source.defaultBranch)}`,
    );
    const parsedCommit = commitResponse.safeParse(json(commitResult));
    if (!parsedCommit.success)
      throw new AppError("io_error", "GitHub returned invalid commit data");
    const commit = parsedCommit.data.sha;
    const id = `${sourceId}:${commit}`;
    const existing = registry.getRevision(id);
    if (existing) {
      const root = containedPath(roots.snapshots, existing.snapshotPath);
      if (fingerprint(root) !== existing.fingerprint)
        throw new AppError("conflict", "Stored snapshot changed unexpectedly");
      registry.saveSource({
        ...source,
        lastSuccessfulCheck: clock.now(),
        lastCommit: commit,
        lastError: null,
      });
      return { revision: existing, root, skillPath: "." };
    }
    const archive = await request(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repository)}/tarball/${commit}`,
      ["api.github.com", "codeload.github.com"],
      100 * 1024 * 1024,
    );
    const archiveUrl = new URL(archive.url);
    const archiveParts = archiveUrl.pathname
      .split("/")
      .filter(Boolean)
      .map(decodeURIComponent);
    if (
      archiveUrl.hostname === "codeload.github.com" &&
      (archiveParts[0]?.toLowerCase() !== owner.toLowerCase() ||
        archiveParts[1]?.toLowerCase() !== repository.toLowerCase() ||
        archiveParts.at(-1) !== commit)
    )
      throw new AppError(
        "unsupported",
        "GitHub archive redirect changed repository identity",
      );
    extractGitHubTarGzip(archive.body, staging);
    const snapshotPath = `${sourceId}/${commit}`;
    finalized = containedPath(roots.snapshots, snapshotPath);
    mkdirSync(dirname(finalized), { recursive: true, mode: 0o700 });
    if (existsSync(finalized))
      throw new AppError("conflict", "Snapshot destination already exists");
    renameSync(staging, finalized);
    createdFinal = true;
    const revision = {
      id,
      sourceId,
      origin: "source" as const,
      commit,
      snapshotPath,
      fingerprint: fingerprint(finalized),
      valid: true,
      createdAt: clock.now(),
    };
    registry.transaction(() => {
      registry.saveRevision(revision);
      registry.saveSource({
        ...source,
        lastSuccessfulCheck: clock.now(),
        lastCommit: commit,
        lastError: null,
      });
    });
    return { revision, root: finalized, skillPath: "." };
  } catch (error) {
    registry.saveSource({
      ...source,
      lastError: error instanceof Error ? error.message : "Snapshot failed",
    });
    if (createdFinal && finalized && existsSync(finalized))
      rmSync(finalized, { recursive: true, force: true });
    throw error;
  } finally {
    rmSync(staging, { recursive: true, force: true });
  }
}
