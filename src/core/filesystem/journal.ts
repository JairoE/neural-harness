import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { dirname, resolve } from "node:path";
import { AppError, type Operation } from "../../shared/contracts";
import type { Registry } from "../storage/registry";
import { fingerprint } from "./fingerprints";
import { isWithin } from "./paths";
import type { AppRoots } from "./roots";

type Identity =
  | { kind: "link"; value: string }
  | { kind: "directory"; value: string }
  | { kind: "file"; value: string };

export type JournalCheckpoint =
  | "before-backup"
  | "after-backup"
  | "after-link"
  | "before-database-commit";

export interface JournalHooks {
  checkpoint?(point: JournalCheckpoint, path?: string): void;
}

export function pathIdentity(path: string): string | null {
  if (!existsSync(path)) {
    try {
      if (!lstatSync(path).isSymbolicLink()) return null;
    } catch {
      return null;
    }
  }
  const stat = lstatSync(path);
  let identity: Identity;
  if (stat.isSymbolicLink())
    identity = { kind: "link", value: readlinkSync(path) };
  else if (stat.isDirectory())
    identity = { kind: "directory", value: fingerprint(path) };
  else if (stat.isFile())
    identity = {
      kind: "file",
      value: createHash("sha256").update(readFileSync(path)).digest("hex"),
    };
  else throw new AppError("unsupported", "Installation path is unsupported");
  return JSON.stringify(identity);
}

export function linkIdentity(target: string) {
  return JSON.stringify({ kind: "link", value: target } satisfies Identity);
}

function atomicLink(path: string, target: string) {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  symlinkSync(target, path, "dir");
}

function atomicReplaceLink(path: string, target: string, expected: string) {
  const temporary = `${path}.skill-manager-${randomUUID()}`;
  try {
    symlinkSync(target, temporary, "dir");
    if (pathIdentity(path) !== expected)
      throw new AppError("conflict", `Installation changed: ${path}`);
    renameSync(temporary, path);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function parsedIdentity(value: string): Identity | undefined {
  try {
    const parsed = JSON.parse(value) as Partial<Identity>;
    if (parsed.kind === "link" && typeof parsed.value === "string")
      return parsed as Identity;
  } catch {
    // Recovery only reconstructs links created and recorded by this app.
  }
  return undefined;
}

export class MutationJournal {
  constructor(
    private registry: Registry,
    private roots: AppRoots,
    private hooks: JournalHooks = {},
  ) {}

  private validateBounds(change: Operation["changes"][number]) {
    const path = resolve(change.path);
    if (!isWithin(resolve(this.roots.home), path))
      throw new AppError("invalid_input", "Mutation path is outside home");
    if (
      change.backup &&
      !isWithin(resolve(this.roots.backups), resolve(change.backup))
    )
      throw new AppError("invalid_input", "Backup path is outside storage");
    if (
      change.target &&
      !isWithin(realpathSync(this.roots.data), realpathSync(change.target))
    )
      throw new AppError("invalid_input", "Link target is outside storage");
  }

  private validate(operation: Operation) {
    for (const change of operation.changes) {
      this.validateBounds(change);
      const path = resolve(change.path);
      if (pathIdentity(path) !== change.expected)
        throw new AppError("conflict", `Installation changed: ${path}`);
      if (change.backup && pathIdentity(change.backup) !== null)
        throw new AppError("conflict", "Backup destination already exists");
    }
  }

  apply(operation: Operation, commit: () => void): Operation {
    this.validate(operation);
    this.registry.saveOperation(operation);
    for (const change of operation.changes) {
      this.hooks.checkpoint?.("before-backup", change.path);
      if (pathIdentity(change.path) !== change.expected)
        throw new AppError("conflict", `Installation changed: ${change.path}`);
      if (
        change.expected !== null &&
        !change.backup &&
        change.target !== null
      ) {
        this.hooks.checkpoint?.("after-backup", change.path);
        atomicReplaceLink(change.path, change.target, change.expected);
        this.hooks.checkpoint?.("after-link", change.path);
        continue;
      }
      if (change.expected !== null) {
        if (change.backup) {
          mkdirSync(dirname(change.backup), { recursive: true, mode: 0o700 });
          renameSync(change.path, change.backup);
        } else rmSync(change.path, { recursive: true, force: false });
      }
      this.hooks.checkpoint?.("after-backup", change.path);
      if (change.target) atomicLink(change.path, change.target);
      this.hooks.checkpoint?.("after-link", change.path);
    }
    this.hooks.checkpoint?.("before-database-commit");
    const committed = { ...operation, state: "committed" as const };
    this.registry.transaction(() => {
      commit();
      this.registry.saveOperation(committed);
    });
    return committed;
  }

  recoverPending() {
    const pending = this.registry
      .listOperations()
      .filter((operation) => operation.state === "pending");
    for (const operation of pending) {
      let attention = false;
      for (const change of [...operation.changes].reverse()) {
        try {
          this.validateBounds(change);
          const current = pathIdentity(change.path);
          if (current === change.expected) continue;
          const intended = change.target ? linkIdentity(change.target) : null;
          const isIntermediate = change.backup && current === null;
          if (current !== intended && !isIntermediate) {
            attention = true;
            continue;
          }
          if (change.backup) {
            if (pathIdentity(change.backup) !== change.expected) {
              attention = true;
              continue;
            }
            if (current !== null) {
              if (pathIdentity(change.path) !== intended) {
                attention = true;
                continue;
              }
              rmSync(change.path, { recursive: true, force: false });
            }
            if (pathIdentity(change.path) !== null) {
              attention = true;
              continue;
            }
            renameSync(change.backup, change.path);
          } else {
            const identity = change.expected
              ? parsedIdentity(change.expected)
              : undefined;
            if (
              current !== null &&
              identity?.kind === "link" &&
              intended !== null
            ) {
              atomicReplaceLink(change.path, identity.value, intended);
              continue;
            }
            if (current !== null) {
              if (pathIdentity(change.path) !== intended) {
                attention = true;
                continue;
              }
              rmSync(change.path, { recursive: true, force: false });
            }
            if (change.expected) {
              if (!identity || identity.kind !== "link") {
                attention = true;
                continue;
              }
              atomicLink(change.path, identity.value);
            }
          }
        } catch {
          attention = true;
        }
      }
      this.registry.saveOperation({
        ...operation,
        state: attention ? "needs-attention" : "recovered",
      });
    }
  }
}
