import { execFile } from "node:child_process";
import { basename } from "node:path";
import { promisify } from "node:util";
import { ActivityService } from "../core/activity/service";
import { CatalogService } from "../core/catalog/service";
import type { AppRoots } from "../core/filesystem/roots";
import { InstallationService } from "../core/installations/service";
import { projectInstructions as createProjectInstructions } from "../core/instructions";
import { PreviewService } from "../core/previews/service";
import type { PreviewRecord, PreviewRunner } from "../core/previews/types";
import { Registry } from "../core/storage/registry";
import { GitHubRepositoryProvider, fetchTransport } from "../core/repositories/github";
import { UpdateScheduler } from "../core/updates/scheduler";
import { UpdateService } from "../core/updates/service";
import { AppError, type AgentId, type DetectedEntry, type RepositoryProvider, type Settings } from "../shared/contracts";
import type { DashboardSnapshot, PreviewView, RepositoryDetailView, RepositoryView, SetupEntryView, SetupSelection } from "../shared/desktop";
import { StartupService, type StartupPlatform } from "./startup";
import { NotificationService, type NotificationPlatform, type NotificationRoute } from "./notifications";
import type { DesktopCommandServices } from "./ipc";

const exec = promisify(execFile);
const defaults: Settings = {
  setupCompleted: false,
  startupEnabled: false,
  notificationsEnabled: false,
  executables: {},
  models: {},
};

export class LaunchctlPlatform implements StartupPlatform {
  private domain() { return `gui/${process.getuid?.() ?? 0}`; }
  async register(path: string) { await exec("/bin/launchctl", ["bootstrap", this.domain(), path]); }
  async unregister(label: string) { await exec("/bin/launchctl", ["bootout", `${this.domain()}/${label}`]); }
  async isRegistered(label: string) {
    try { await exec("/bin/launchctl", ["print", `${this.domain()}/${label}`]); return true; }
    catch { return false; }
  }
}

export class MemoryStartupPlatform implements StartupPlatform {
  registered = false;
  async register() { this.registered = true; }
  async unregister() { this.registered = false; }
  async isRegistered() { return this.registered; }
}

function entryView(entry: DetectedEntry): SetupEntryView {
  return {
    id: entry.id,
    agentId: entry.agentId,
    label: basename(entry.path),
    ownership: entry.ownership,
    sourceId: entry.sourceId,
    skillPath: entry.skillPath,
  };
}

export class DesktopServices implements DesktopCommandServices {
  readonly registry: Registry;
  readonly installations: InstallationService;
  readonly activity: ActivityService;
  readonly startup: StartupService;
  readonly scheduler: UpdateScheduler;
  readonly previews: PreviewService;
  readonly provider: RepositoryProvider;
  readonly catalog: CatalogService;
  readonly updates: UpdateService;
  private mapped = new Map<string, { sourceId: string; skillPath: string }>();
  private startupError?: string;
  private cachedPreviews = new Set<string>();

  constructor(
    roots: AppRoots,
    executable: string,
    platform: StartupPlatform,
    notificationPlatform?: NotificationPlatform,
    navigate: (route: NotificationRoute) => void = () => undefined,
    previewRunners?: Record<AgentId, PreviewRunner>,
    providerFactory?: (registry: Registry) => RepositoryProvider,
    previewRunnerFactory?: (registry: Registry) => Record<AgentId, PreviewRunner>,
  ) {
    this.registry = new Registry(roots);
    this.installations = new InstallationService(this.registry, roots);
    const notifications = notificationPlatform
      ? new NotificationService(notificationPlatform, navigate)
      : undefined;
    this.activity = new ActivityService(this.registry, notifications);
    this.startup = new StartupService(this.registry, roots, executable, platform);
    if (!this.registry.getSettings()) this.registry.saveSettings(defaults);
    const clock = { now: Date.now };
    this.provider = providerFactory?.(this.registry) ?? new GitHubRepositoryProvider(this.registry, roots, fetchTransport, clock);
    this.catalog = new CatalogService(this.registry, roots);
    this.previews = new PreviewService(this.registry, previewRunners ?? previewRunnerFactory?.(this.registry) ?? {
      codex: unavailableRunner("Codex preview executable is not configured"),
      "claude-code": unavailableRunner("Claude Code preview executable is not configured"),
    }, clock);
    this.updates = new UpdateService(this.registry, this.provider, this.catalog, this.installations, clock, this.activity);
    this.scheduler = new UpdateScheduler(this.registry, this.updates, clock);
  }

  private async entries() {
    return (await this.installations.scan()).map((entry) => {
      const view = entryView(entry);
      const mapped = this.mapped.get(entry.id);
      return mapped ? { ...view, ownership: "standalone" as const, ...mapped } : view;
    });
  }

  private skills() {
    const installations = this.registry.listInstallations();
    return this.registry.listSkills().flatMap((skill) => {
      const state = this.registry.getSkillState(skill.key);
      const agents = installations.filter((item) => item.skillKey === skill.key).map((item) => item.agentId);
      if (!state || agents.length === 0) return [];
      const active = this.registry.getRevision(state.activeRevision);
      const revisions = this.registry.listRevisions().filter((revision) => revision.sourceId === skill.sourceId && revision.valid).sort((a, b) => b.createdAt - a.createdAt);
      const source = this.registry.getSource(skill.sourceId);
      return [{
        key: skill.key,
        name: skill.name,
        description: skill.description,
        source: source ? [source.owner, source.name].filter(Boolean).join("/") || source.canonicalUrl : skill.sourceId,
        agents: [...new Set(agents)] as AgentId[],
        activeRevision: state.activeRevision,
        paused: state.paused,
        reason: state.reason,
        imported: active?.origin === "imported",
        revisions: revisions.map((revision) => ({ id: revision.id, label: revision.origin === "imported" ? "Imported copy" : revision.commit?.slice(0, 8) ?? "Saved version" })),
        upstreamRevision: active?.origin === "imported" ? revisions.find((revision) => revision.origin === "source")?.id ?? null : null,
      }];
    });
  }

  async bootstrap(): Promise<DashboardSnapshot> {
    const settings = this.registry.getSettings() ?? defaults;
    const status = await this.startup.getStatus();
    return {
      setupCompleted: settings.setupCompleted,
      entries: await this.entries(),
      skills: this.skills(),
      activity: this.activity.list(),
      startup: this.startupError ? { ...status, error: this.startupError } : status,
      notificationsEnabled: settings.notificationsEnabled,
    };
  }

  scan() { return this.entries(); }

  async mapSource(input: { entryId: string; sourceId: string; skillPath: string }) {
    await this.installations.matchSource(input.entryId, input.sourceId, input.skillPath);
    this.mapped.set(input.entryId, { sourceId: input.sourceId, skillPath: input.skillPath });
    return this.bootstrap();
  }

  async completeSetup(input: SetupSelection) {
    if (input.entryIds.length) await this.installations.adopt(input.entryIds, input.agents);
    const current = this.registry.getSettings() ?? defaults;
    this.registry.saveSettings({ ...current, setupCompleted: true, notificationsEnabled: input.notificationsEnabled, startupEnabled: false });
    await this.setStartup(input.startupEnabled);
    return this.bootstrap();
  }

  async resume(skillKey: string) {
    const state = this.registry.getSkillState(skillKey);
    if (!state) throw new AppError("not_found", "Managed skill not found");
    this.registry.saveSkillState({ ...state, paused: false, reason: null });
    return this.bootstrap();
  }

  async rollback(skillKey: string, revisionId: string) { await this.installations.rollback(skillKey, revisionId); return this.bootstrap(); }
  async acceptUpstream(skillKey: string, revisionId: string) { await this.installations.acceptUpstream(skillKey, revisionId); return this.bootstrap(); }
  async markActivityRead(eventIds: string[]) { this.activity.markRead(eventIds); return this.bootstrap(); }

  private async setStartup(enabled: boolean) {
    this.startupError = undefined;
    try { await this.startup.setEnabled(enabled); }
    catch (cause) { this.startupError = cause instanceof Error ? cause.message : "Login startup could not be changed"; }
  }

  async savePreferences(input: { startupEnabled: boolean; notificationsEnabled: boolean }) {
    const current = this.registry.getSettings() ?? defaults;
    this.registry.saveSettings({ ...current, notificationsEnabled: input.notificationsEnabled });
    await this.setStartup(input.startupEnabled);
    return this.bootstrap();
  }
  async checkUpdates() { await this.updates.check(); return this.bootstrap(); }

  private repository(sourceId: string): RepositoryView {
    const source = this.registry.getSource(sourceId);
    if (!source) throw new AppError("not_found", "Repository source not found");
    return {
      id: source.id,
      name: source.name ?? source.canonicalUrl.split("/").at(-1) ?? source.id,
      owner: source.owner ?? source.canonicalUrl.split("/").at(-2) ?? "",
      description: source.description ?? null,
      url: source.canonicalUrl,
      topics: source.topics ?? [],
      archived: source.archived ?? false,
      followed: source.notifyNewSkills,
    };
  }

  async searchRepositories(input: { query: string; cursor?: string }) {
    const result = await this.provider.search(input.query, input.cursor);
    return { repositories: result.sources.map((source) => this.repository(source.id)), cursor: result.cursor };
  }

  private repositoryDetail(sourceId: string, revisionId?: string): RepositoryDetailView {
    const revision = revisionId
      ? this.registry.getRevision(revisionId)
      : this.registry.listRevisions().filter((item) => item.sourceId === sourceId && item.origin === "source" && item.valid).sort((a, b) => b.createdAt - a.createdAt)[0];
    if (!revision) throw new AppError("not_found", "Repository snapshot not found");
    const installations = this.registry.listInstallations();
    return {
      repository: this.repository(sourceId),
      skills: this.registry.listSkills().filter((skill) => skill.sourceId === sourceId).map((skill) => ({
        key: skill.key,
        sourceId,
        name: skill.name,
        description: skill.description,
        path: skill.path,
        status: skill.status,
        reason: skill.reason ?? null,
        revisionId: revision.id,
        commit: revision.commit,
        installedAgents: installations.filter((item) => item.skillKey === skill.key).map((item) => item.agentId),
      })),
    };
  }

  async inspectRepository(url: string) {
    const source = await this.provider.inspect(url);
    const snapshot = await this.provider.snapshot(source.id);
    await this.catalog.index(snapshot.revision.id);
    return this.repositoryDetail(source.id, snapshot.revision.id);
  }

  async getSkill(skillKey: string) {
    const skill = this.registry.getSkill(skillKey);
    if (!skill) throw new AppError("not_found", "Skill not found");
    return this.repositoryDetail(skill.sourceId);
  }

  async followSource(sourceId: string, notifyNewSkills: boolean) {
    this.catalog.follow(sourceId, notifyNewSkills);
    return this.repositoryDetail(sourceId);
  }

  async installSkill(skillKey: string, agents: AgentId[]) { await this.installations.install(skillKey, agents); return this.bootstrap(); }
  async removeSkill(skillKey: string, agents: AgentId[]) { await this.installations.remove(skillKey, agents); return this.bootstrap(); }

  async runPreview(input: { skillKey: string; revisionId: string; agentId: AgentId; model: string; taskText: string; forceRerun: boolean }) {
    const result = await this.previews.run(input);
    if (result.cached) this.cachedPreviews.add(result.id);
    return result;
  }

  private previewView(record: PreviewRecord): PreviewView {
    return {
      id: record.id,
      status: record.status,
      cached: this.cachedPreviews.has(record.id),
      agentId: record.agentId,
      actualModel: record.actualModel,
      agentVersion: record.agentVersion,
      taskText: record.request.taskText,
      baseline: record.arms.baseline ?? null,
      treatment: record.arms.treatment ?? null,
      reason: record.reason ?? null,
    };
  }

  async waitPreview(id: string) { return this.previewView(await this.previews.wait(id)); }
  async cancelPreview(id: string) { this.previews.cancel(id); }
  suggestPrompt(input: { skillKey: string; revisionId: string; agentId: AgentId; model: string }) {
    return this.previews.suggestPrompt({ ...input, taskText: "Suggest a representative task for this skill", forceRerun: false });
  }
  revisionDiff(skillKey: string, fromId: string, toId: string) { return this.catalog.compareRevisions(skillKey, fromId, toId); }
  projectInstructions(skillKey: string, revisionId: string, agentId: AgentId) {
    const skill = this.registry.getSkill(skillKey);
    const revision = this.registry.getRevision(revisionId);
    const source = skill ? this.registry.getSource(skill.sourceId) : undefined;
    if (!skill || !revision || !source || revision.sourceId !== source.id)
      throw new AppError("not_found", "Skill revision not found");
    return Promise.resolve(createProjectInstructions({
      agentId,
      repositoryId: source.id,
      commit: revision.commit,
      skillPath: skill.path,
      skillName: skill.name,
      sourceUrl: source.canonicalUrl,
      imported: revision.origin === "imported",
    }));
  }

  async start() { await this.installations.recover(); return this.scheduler.startup(); }
  wake() { return this.scheduler.wake(); }
  close() { this.scheduler.stop(); this.registry.close(); }
}

function unavailableRunner(reason: string): PreviewRunner {
  return {
    probe: async () => ({ available: false, version: "", authenticated: false, resolvedModel: null, capabilities: false, reason }),
    runArm: async () => { throw new AppError("unsupported", reason); },
    suggestPrompt: async () => { throw new AppError("unsupported", reason); },
  };
}
