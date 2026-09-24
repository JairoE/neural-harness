import { execFile } from "node:child_process";
import { basename } from "node:path";
import { promisify } from "node:util";
import { ActivityService } from "../core/activity/service";
import { CatalogService } from "../core/catalog/service";
import type { AppRoots } from "../core/filesystem/roots";
import { InstallationService } from "../core/installations/service";
import { Registry } from "../core/storage/registry";
import { GitHubRepositoryProvider, fetchTransport } from "../core/repositories/github";
import { UpdateScheduler } from "../core/updates/scheduler";
import { UpdateService } from "../core/updates/service";
import { AppError, type AgentId, type DetectedEntry, type Settings } from "../shared/contracts";
import type { DashboardSnapshot, SetupEntryView, SetupSelection } from "../shared/desktop";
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
  private mapped = new Map<string, { sourceId: string; skillPath: string }>();
  private startupError?: string;

  constructor(
    roots: AppRoots,
    executable: string,
    platform: StartupPlatform,
    notificationPlatform?: NotificationPlatform,
    navigate: (route: NotificationRoute) => void = () => undefined,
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
    const provider = new GitHubRepositoryProvider(this.registry, roots, fetchTransport, clock);
    const catalog = new CatalogService(this.registry, roots);
    const updates = new UpdateService(this.registry, provider, catalog, this.installations, clock, this.activity);
    this.scheduler = new UpdateScheduler(this.registry, updates, clock);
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

  async start() { await this.installations.recover(); return this.scheduler.startup(); }
  wake() { return this.scheduler.wake(); }
  close() { this.scheduler.stop(); this.registry.close(); }
}
