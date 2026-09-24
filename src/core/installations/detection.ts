import { createHash } from "node:crypto";
import {
  existsSync,
  lstatSync,
  readdirSync,
  readlinkSync,
  realpathSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import type { DetectedEntry } from "../../shared/contracts";
import { isWithin } from "../filesystem/paths";
import type { AppRoots } from "../filesystem/roots";
import type { Registry } from "../storage/registry";
import { agentSkillRoots } from "./adapters";
import { readLockProvenance, type Provenance } from "./provenance";

export interface ScannedEntry extends DetectedEntry {
  name: string;
  legacy: boolean;
  provenance: Provenance | null;
}

function id(path: string) {
  return createHash("sha256").update(path).digest("hex").slice(0, 24);
}

function sameTarget(path: string, expected: string) {
  try {
    return resolve(join(path, ".."), readlinkSync(path)) === resolve(expected);
  } catch {
    return false;
  }
}

function adoptableLink(path: string, roots: AppRoots, proven: boolean) {
  if (!proven) return false;
  try {
    const target = realpathSync(path);
    const pluginCache = join(realpathSync(roots.home), ".codex/plugins/cache");
    return !isWithin(pluginCache, target) && lstatSync(target).isDirectory();
  } catch {
    return false;
  }
}

export class InstallationDetector {
  constructor(
    private registry: Registry,
    private roots: AppRoots,
  ) {}

  async scanDetailed(): Promise<ScannedEntry[]> {
    const lock = readLockProvenance(this.roots, this.registry);
    const installations = this.registry.listInstallations();
    const entries: ScannedEntry[] = [];
    for (const root of agentSkillRoots(this.roots)) {
      if (!existsSync(root.path)) continue;
      for (const item of readdirSync(root.path, { withFileTypes: true })) {
        if (item.name === ".system") continue;
        const path = join(root.path, item.name);
        const installed = installations.find(
          (candidate) => candidate.destination === path,
        );
        const stat = lstatSync(path);
        const managed =
          installed &&
          stat.isSymbolicLink() &&
          sameTarget(path, installed.expectedTarget);
        const provenance = lock.get(item.name) ?? null;
        let ownership: DetectedEntry["ownership"];
        if (managed) ownership = "managed";
        else if (installed) ownership = "external";
        else if (stat.isSymbolicLink())
          ownership = adoptableLink(path, this.roots, provenance !== null)
            ? "standalone"
            : "external";
        else if (stat.isDirectory() && provenance) ownership = "standalone";
        else ownership = "unknown-origin";
        entries.push({
          id: id(path),
          agentId: root.agentId,
          path,
          name: basename(path),
          legacy: root.legacy,
          ownership,
          sourceId: managed
            ? this.registry.getSkill(installed.skillKey)?.sourceId ?? null
            : ownership === "standalone"
              ? provenance?.sourceId ?? null
              : null,
          skillPath: managed
            ? this.registry.getSkill(installed.skillKey)?.path ?? null
            : ownership === "standalone"
              ? provenance?.skillPath ?? null
              : null,
          provenance: ownership === "standalone" ? provenance : null,
        });
      }
    }
    return entries.sort((a, b) => a.path.localeCompare(b.path));
  }

  async scan(): Promise<DetectedEntry[]> {
    return this.scanDetailed();
  }
}
