import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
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

export class MutationJournal {
  constructor(
    private registry: Registry,
    private roots: AppRoots,
    private hooks: JournalHooks = {},
  ) {}

  private validate(operation: Operation) {
    for (const change of operation.changes) {
      const path = resolve(change.path);
      if (!isWithin(resolve(this.roots.home), path))
        throw new AppError("invalid_input", "Mutation path is outside home");
      if (
        change.backup &&
        !isWithin(resolve(this.roots.backups), resolve(change.backup))
      )
        throw new AppError("invalid_input", "Backup path is outside storage");
      if (pathIdentity(path) !== change.expected)
        throw new AppError("conflict", `Installation changed: ${path}`);
      if (change.backup && existsSync(change.backup))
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
}
