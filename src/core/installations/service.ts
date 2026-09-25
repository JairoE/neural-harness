import { createHash, randomUUID } from "node:crypto";
import {
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative } from "node:path";
import {
  AppError,
  type AgentId,
  type Installation,
  type InstallationManager,
  type Operation,
  type Revision,
} from "../../shared/contracts";
import { fingerprint, snapshotFiles } from "../filesystem/fingerprints";
import {
  linkIdentity,
  MutationJournal,
  pathIdentity,
  type JournalHooks,
} from "../filesystem/journal";
import { containedPath } from "../filesystem/paths";
import type { AppRoots } from "../filesystem/roots";
import type { Registry } from "../storage/registry";
import { agentDestination } from "./adapters";
import { InstallationDetector, type ScannedEntry } from "./detection";
import { operationLock } from "./lock";

interface ResolvedEntry {
  entry: ScannedEntry;
  sourceId: string;
  skillPath: string;
}

interface ActiveVersion {
  revision: Revision;
  target: string;
  paused: boolean;
}

function keyHash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function installationId(skillKey: string, agentId: AgentId) {
  return `${skillKey}:${agentId}`;
}

export class InstallationService implements InstallationManager {
  private detector: InstallationDetector;
  private matches = new Map<string, { sourceId: string; skillPath: string }>();
  private journal: MutationJournal;
  private lock: ReturnType<typeof operationLock>;

  constructor(
    private registry: Registry,
    private roots: AppRoots,
    hooks: JournalHooks = {},
    private now: () => number = Date.now,
  ) {
    this.detector = new InstallationDetector(registry, roots);
    this.journal = new MutationJournal(registry, roots, hooks);
    this.lock = operationLock(registry);
  }

  scan() {
    return this.detector.scan();
  }

  private async resolvedEntry(entryId: string): Promise<ResolvedEntry> {
    const entry = (await this.detector.scanDetailed()).find(
      (candidate) => candidate.id === entryId,
    );
    if (!entry) throw new AppError("not_found", "Installation entry not found");
    const matched = this.matches.get(entryId);
    const sourceId = entry.sourceId ?? matched?.sourceId;
    const skillPath = entry.skillPath ?? matched?.skillPath;
    if (
      entry.ownership === "external" ||
      (!sourceId && entry.ownership === "unknown-origin") ||
      !sourceId ||
      !skillPath
    )
      throw new AppError(
        "not_owned",
        "Select and verify a repository source before adoption",
      );
    return { entry, sourceId, skillPath };
  }

  async matchSource(entryId: string, sourceId: string, skillPath: string) {
    const entry = (await this.detector.scanDetailed()).find(
      (candidate) => candidate.id === entryId,
    );
    const source = this.registry.getSource(sourceId);
    const skill = this.registry.getSkill(`${sourceId}:${skillPath}`);
    if (!entry || !source || !skill || skill.status !== "valid")
      throw new AppError("not_found", "Source skill match was not found");
    if (entry.ownership === "external")
      throw new AppError("not_owned", "External installation cannot be adopted");
    const localFingerprint = fingerprint(entry.path);
    const evidence = {
      sourceId,
      skillPath,
      localFingerprint,
      matchedRevision: this.matchingRevision(
        sourceId,
        skillPath,
        localFingerprint,
      )?.id ?? null,
    };
    this.matches.set(entryId, { sourceId, skillPath });
    return JSON.stringify(evidence);
  }

  private revisions(sourceId: string) {
    return this.registry
      .listRevisions()
      .filter(
        (revision) =>
          revision.sourceId === sourceId &&
          revision.origin === "source" &&
          revision.valid,
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  }

  private skillRoot(revision: Revision, skillPath: string) {
    const root = containedPath(this.roots.snapshots, revision.snapshotPath);
    if (fingerprint(root) !== revision.fingerprint)
      throw new AppError("conflict", "Stored snapshot changed unexpectedly");
    return containedPath(root, skillPath);
  }

  // Installed skills resolve into their active revision's snapshot, so a local
  // edit changes that snapshot. Returns the skill's destinations when it has,
  // including when local content (a dangling link, say) cannot be hashed.
  locallyEditedDestinations(skillKey: string): string[] {
    const state = this.registry.getSkillState(skillKey);
    const revision = state && this.registry.getRevision(state.activeRevision);
    if (!revision) return [];
    try {
      const root = containedPath(this.roots.snapshots, revision.snapshotPath);
      if (fingerprint(root) === revision.fingerprint) return [];
    } catch {
      // Content that cannot be hashed counts as a local edit.
    }
    return this.registry
      .listInstallations()
      .filter((installation) => installation.skillKey === skillKey)
      .map((installation) => installation.destination);
  }

  private matchingRevision(
    sourceId: string,
    skillPath: string,
    localFingerprint: string,
  ) {
    return this.revisions(sourceId).find(
      (revision) =>
        fingerprint(this.skillRoot(revision, skillPath)) === localFingerprint,
    );
  }

  private importRevision(entry: ScannedEntry, sourceId: string, skillPath: string) {
    const nonce = randomUUID();
    const snapshotPath = `imported/${nonce}`;
    const staging = join(this.roots.snapshots, `.staging-import-${nonce}`);
    const finalRoot = containedPath(this.roots.snapshots, snapshotPath);
    mkdirSync(staging, { recursive: true, mode: 0o700 });
    const target = containedPath(staging, skillPath);
    mkdirSync(target, { recursive: true, mode: 0o700 });
    try {
      for (const path of snapshotFiles(entry.path)) {
        const destination = containedPath(target, path);
        mkdirSync(dirname(destination), { recursive: true, mode: 0o700 });
        writeFileSync(destination, readFileSync(containedPath(entry.path, path)), {
          mode: 0o600,
          flag: "wx",
        });
      }
      mkdirSync(dirname(finalRoot), { recursive: true, mode: 0o700 });
      renameSync(staging, finalRoot);
    } catch (error) {
      rmSync(staging, { recursive: true, force: true });
      throw error;
    }
    const revision: Revision = {
      id: `imported:${nonce}`,
      sourceId,
      origin: "imported",
      commit: null,
      snapshotPath,
      fingerprint: fingerprint(finalRoot),
      valid: true,
      createdAt: this.now(),
    };
    this.registry.saveRevision(revision);
    return revision;
  }

  private activeVersion(resolved: ResolvedEntry): ActiveVersion {
    const local = fingerprint(resolved.entry.path);
    const skillKey = `${resolved.sourceId}:${resolved.skillPath}`;
    const state = this.registry.getSkillState(skillKey);
    const active = state
      ? this.registry.getRevision(state.activeRevision)
      : undefined;
    if (active && active.sourceId === resolved.sourceId) {
      const target = this.skillRoot(active, resolved.skillPath);
      if (fingerprint(target) === local)
        return {
          revision: active,
          target,
          paused: state!.paused,
        };
    }
    const upstream = this.matchingRevision(
      resolved.sourceId,
      resolved.skillPath,
      local,
    );
    const revision =
      upstream ??
      this.importRevision(
        resolved.entry,
        resolved.sourceId,
        resolved.skillPath,
      );
    return {
      revision,
      target: this.skillRoot(revision, resolved.skillPath),
      paused: !upstream,
    };
  }

  private pointer(skillKey: string) {
    return join(this.roots.data, "managed", keyHash(skillKey), "active");
  }

  private ensurePointer(skillKey: string, target: string) {
    const pointer = this.pointer(skillKey);
    const identity = pathIdentity(pointer);
    if (identity === linkIdentity(target)) return pointer;
    if (identity !== null)
      throw new AppError("conflict", "Active version pointer is not owned");
    mkdirSync(dirname(pointer), { recursive: true, mode: 0o700 });
    symlinkSync(target, pointer, "dir");
    return pointer;
  }

  private preflightDestinations(
    items: Array<{ path: string; allowed: boolean }>,
  ) {
    const seen = new Set<string>();
    for (const item of items) {
      if (seen.has(item.path)) {
        throw new AppError(
          "conflict",
          `Multiple skills selected the same destination: ${item.path}`,
        );
      }
      seen.add(item.path);
      if (pathIdentity(item.path) !== null && !item.allowed)
        throw new AppError(
          "conflict",
          `Installation destination is already occupied: ${item.path}`,
        );
    }
  }

  serialize<T>(work: () => Promise<T>) {
    return this.lock.run(work);
  }

  adopt(entryIds: string[], agents: AgentId[]) {
    return this.serialize(() => this.adoptUnlocked(entryIds, agents));
  }

  private async adoptUnlocked(entryIds: string[], agents: AgentId[]) {
    if (!entryIds.length || !agents.length)
      throw new AppError("invalid_input", "Select skills and agents to adopt");
    const resolved = await Promise.all(
      [...new Set(entryIds)].map((id) => this.resolvedEntry(id)),
    );
    const operationId = randomUUID();
    const versions = new Map<string, ActiveVersion>();
    const pointers = new Map<string, string>();
    const selectedPaths = new Set(resolved.map(({ entry }) => entry.path));
    const uniqueAgents = [...new Set(agents)];
    const destinationPlanMap = new Map<
      string,
      {
        item: ResolvedEntry;
        skillKey: string;
        agentId: AgentId;
        path: string;
      }
    >();
    for (const item of resolved) {
      const skillKey = `${item.sourceId}:${item.skillPath}`;
      const skill = this.registry.getSkill(skillKey);
      if (!skill || skill.status !== "valid")
        throw new AppError("not_found", "Matched source skill is unavailable");
      // A selected entry keeps a managed link in its own agent even when
      // that agent was not requested; adoption never removes it silently.
      for (const agentId of new Set([...uniqueAgents, item.entry.agentId]))
        destinationPlanMap.set(`${skillKey}:${agentId}`, {
          item,
          skillKey,
          agentId,
          path: agentDestination(this.roots, agentId, skill.name),
        });
    }
    const destinationPlans = [...destinationPlanMap.values()];
    this.preflightDestinations(
      destinationPlans.map((plan) => ({
        path: plan.path,
        allowed: selectedPaths.has(plan.path),
      })),
    );

    for (const item of resolved) {
      const skillKey = `${item.sourceId}:${item.skillPath}`;
      const existing = versions.get(skillKey);
      if (existing) {
        if (fingerprint(item.entry.path) !== fingerprint(existing.target))
          throw new AppError(
            "conflict",
            "Selected duplicate installations contain different versions",
          );
        continue;
      }
      const version = this.activeVersion(item);
      versions.set(skillKey, version);
      pointers.set(skillKey, this.ensurePointer(skillKey, version.target));
    }

    const changes: Operation["changes"] = [];
    const backupByEntry = new Map<string, string>();
    for (const item of resolved) {
      const backup = join(
        this.roots.backups,
        operationId,
        `${changes.length}-${item.entry.name}`,
      );
      backupByEntry.set(item.entry.id, backup);
      const plan = destinationPlans.find((candidate) => candidate.path === item.entry.path);
      changes.push({
        path: item.entry.path,
        expected: pathIdentity(item.entry.path),
        target: plan ? pointers.get(plan.skillKey)! : null,
        backup,
      });
    }
    for (const plan of destinationPlans) {
      if (selectedPaths.has(plan.path)) continue;
      changes.push({
        path: plan.path,
        expected: null,
        target: pointers.get(plan.skillKey)!,
        backup: null,
      });
    }
    const operation: Operation = {
      id: operationId,
      kind: "adopt",
      state: "pending",
      changes,
      createdAt: this.now(),
    };
    return this.journal.apply(operation, () => {
      for (const [skillKey, version] of versions)
        this.registry.saveSkillState({
          skillKey,
          activeRevision: version.revision.id,
          paused: version.paused,
          reason: version.paused ? "review-upstream" : null,
        });
      for (const plan of destinationPlans) {
        const selected = resolved.find(
          ({ entry, sourceId, skillPath }) =>
            sourceId === plan.item.sourceId &&
            skillPath === plan.item.skillPath &&
            entry.agentId === plan.agentId &&
            entry.path === plan.path,
        ) ?? resolved.find(
          ({ entry, sourceId, skillPath }) =>
            sourceId === plan.item.sourceId &&
            skillPath === plan.item.skillPath &&
            entry.agentId === plan.agentId,
        );
        const selectedBackup = selected
          ? backupByEntry.get(selected.entry.id)
          : undefined;
        const installation: Installation = {
          id: installationId(plan.skillKey, plan.agentId),
          skillKey: plan.skillKey,
          agentId: plan.agentId,
          destination: plan.path,
          expectedTarget: pointers.get(plan.skillKey)!,
          ownershipFingerprint: linkIdentity(pointers.get(plan.skillKey)!),
          originalBackup: selectedBackup
            ? relative(this.roots.backups, selectedBackup)
            : null,
        };
        this.registry.saveInstallation(installation);
      }
    });
  }

  install(skillKey: string, agents: AgentId[]) {
    return this.serialize(() => this.installUnlocked(skillKey, agents));
  }

  private async installUnlocked(skillKey: string, agents: AgentId[]) {
    const skill = this.registry.getSkill(skillKey);
    const revision = skill ? this.revisions(skill.sourceId)[0] : undefined;
    if (!skill || skill.status !== "valid" || !revision)
      throw new AppError("not_found", "Installable skill version not found");
    if (!agents.length) throw new AppError("invalid_input", "Select an agent");
    const plans = [...new Set(agents)].map((agentId) => ({
      agentId,
      path: agentDestination(this.roots, agentId, skill.name),
    }));
    this.preflightDestinations(
      plans.map((plan) => ({ path: plan.path, allowed: false })),
    );
    const target = this.skillRoot(revision, skill.path);
    const pointer = this.ensurePointer(skillKey, target);
    const operation: Operation = {
      id: randomUUID(),
      kind: "install",
      state: "pending",
      changes: plans.map((plan) => ({
        path: plan.path,
        expected: null,
        target: pointer,
        backup: null,
      })),
      createdAt: this.now(),
    };
    return this.journal.apply(operation, () => {
      this.registry.saveSkillState({
        skillKey,
        activeRevision: revision.id,
        paused: false,
        reason: null,
      });
      for (const plan of plans)
        this.registry.saveInstallation({
          id: installationId(skillKey, plan.agentId),
          skillKey,
          agentId: plan.agentId,
          destination: plan.path,
          expectedTarget: pointer,
          ownershipFingerprint: linkIdentity(pointer),
          originalBackup: null,
        });
    });
  }

  remove(skillKey: string, agents: AgentId[]) {
    return this.serialize(() => this.removeUnlocked(skillKey, agents));
  }

  private async removeUnlocked(skillKey: string, agents: AgentId[]) {
    const installations = this.registry
      .listInstallations()
      .filter(
        (installation) =>
          installation.skillKey === skillKey &&
          agents.includes(installation.agentId),
      );
    if (!installations.length)
      throw new AppError("not_found", "Managed installation not found");
    for (const installation of installations)
      if (pathIdentity(installation.destination) !== installation.ownershipFingerprint)
        throw new AppError(
          "not_owned",
          `Installation is no longer owned: ${installation.destination}`,
        );
    const operation: Operation = {
      id: randomUUID(),
      kind: "remove",
      state: "pending",
      changes: installations.map((installation) => ({
        path: installation.destination,
        expected: installation.ownershipFingerprint,
        target: null,
        backup: null,
      })),
      createdAt: this.now(),
    };
    return this.journal.apply(operation, () => {
      installations.forEach((installation) =>
        this.registry.deleteInstallation(installation.id),
      );
    });
  }

  async acceptUpstream(
    skillKey: string,
    revisionId: string,
  ): Promise<Operation> {
    return this.serialize(() =>
      this.switchRevision(skillKey, revisionId, false, "accept-upstream"),
    );
  }

  async rollback(skillKey: string, revisionId: string): Promise<Operation> {
    return this.serialize(() =>
      this.switchRevision(skillKey, revisionId, true, "rollback"),
    );
  }

  async update(skillKey: string, revisionId: string): Promise<Operation> {
    return this.serialize(() => this.updateWithinLock(skillKey, revisionId));
  }

  updateWithinLock(skillKey: string, revisionId: string): Promise<Operation> {
    return this.switchRevision(skillKey, revisionId, false, "update");
  }

  private async switchRevision(
    skillKey: string,
    revisionId: string,
    paused: boolean,
    kind: "accept-upstream" | "rollback" | "update",
  ) {
    const skill = this.registry.getSkill(skillKey);
    const state = this.registry.getSkillState(skillKey);
    const current = state
      ? this.registry.getRevision(state.activeRevision)
      : undefined;
    const candidate = this.registry.getRevision(revisionId);
    if (
      !skill ||
      !state ||
      !current ||
      !candidate ||
      candidate.sourceId !== skill.sourceId ||
      !candidate.valid
    )
      throw new AppError("not_found", "Managed revision was not found");
    const currentTarget = this.skillRoot(current, skill.path);
    const candidateTarget = this.skillRoot(candidate, skill.path);
    const pointer = this.pointer(skillKey);
    if (pathIdentity(pointer) !== linkIdentity(currentTarget))
      throw new AppError("conflict", "Active version pointer changed");
    const installations = this.registry
      .listInstallations()
      .filter((installation) => installation.skillKey === skillKey);
    if (
      installations.some(
        (installation) =>
          pathIdentity(installation.destination) !==
          installation.ownershipFingerprint,
      )
    )
      throw new AppError("not_owned", "A managed destination was replaced");
    const operation: Operation = {
      id: randomUUID(),
      kind,
      state: "pending",
      changes: [
        {
          path: pointer,
          expected: linkIdentity(currentTarget),
          target: candidateTarget,
          backup: null,
        },
      ],
      createdAt: this.now(),
    };
    return this.journal.apply(operation, () => {
      this.registry.saveSkillState({
        skillKey,
        activeRevision: revisionId,
        paused,
        reason: paused ? "rollback-selected" : null,
      });
    });
  }

  async recover() {
    await this.serialize(async () => {
      this.journal.recoverPending();
    });
  }
}
