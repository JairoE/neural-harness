import { randomUUID } from "node:crypto";
import {
  AppError,
  type Activity,
  type Clock,
  type RepositoryProvider,
  type SkillCatalog,
  type UpdateService as UpdateServiceContract,
} from "../../shared/contracts";
import type { ActivityService } from "../activity/service";
import type { InstallationService } from "../installations/service";
import type { Registry } from "../storage/registry";

const week = 7 * 24 * 60 * 60 * 1000;
const retries = [1, 6, 24].map((hours) => hours * 60 * 60 * 1000);

export class UpdateService implements UpdateServiceContract {
  private running?: { id: string; ids: Set<string>; promise: Promise<void> };

  constructor(
    private registry: Registry,
    private provider: RepositoryProvider,
    private catalog: SkillCatalog,
    private installations: InstallationService,
    private clock: Clock,
    private activity?: ActivityService,
  ) {}

  async check(sourceIds?: string[]) {
    let ids = sourceIds?.length
      ? [...new Set(sourceIds)]
      : this.registry.listSources().map((source) => source.id);
    // Join a running job only when it covers every requested source;
    // otherwise wait for it and then check the sources it did not cover.
    while (this.running) {
      const running = this.running;
      if (ids.every((sourceId) => running.ids.has(sourceId))) {
        await running.promise;
        return running.id;
      }
      await running.promise.catch(() => undefined);
      ids = ids.filter((sourceId) => !running.ids.has(sourceId));
    }
    const id = randomUUID();
    const promise = this.run(ids);
    this.running = { id, ids: new Set(ids), promise };
    try {
      await promise;
      return id;
    } finally {
      if (this.running?.id === id) this.running = undefined;
    }
  }

  private async run(sourceIds: string[]) {
    const events: Activity[] = [];
    for (const sourceId of sourceIds)
      events.push(...(await this.checkSource(sourceId)));
    this.publish(events);
  }

  private async checkSource(sourceId: string) {
    return this.installations.serialize(() =>
      this.checkSourceWithinLock(sourceId),
    );
  }

  private async checkSourceWithinLock(sourceId: string) {
    const before = this.registry.getSource(sourceId);
    if (!before) return [];
    const edited = this.pauseLocalEdits(sourceId);
    const previouslyValid = new Set(
      this.registry
        .listSkills()
        .filter(
          (skill) => skill.sourceId === sourceId && skill.status === "valid",
        )
        .map((skill) => skill.key),
    );
    try {
      const snapshot = await this.provider.snapshot(sourceId);
      const indexed = await this.catalog.index(snapshot.revision.id);
      const successful = this.registry.getSource(sourceId) ?? before;
      this.registry.saveSource({
        ...successful,
        lastSuccessfulCheck: this.clock.now(),
        lastCommit: snapshot.revision.commit,
        nextCheck: this.clock.now() + week,
        lastError: null,
        consecutiveFailures: 0,
        catalogBaseline: true,
      });
      const events: Activity[] = [...edited.events];
      if (before.catalogBaseline) {
        for (const skill of indexed)
          if (
            skill.status === "valid" &&
            !previouslyValid.has(skill.key) &&
            successful.notifyNewSkills
          )
            events.push({
              id: randomUUID(),
              sourceId,
              skillKey: skill.key,
              kind: "new-skill",
              changeIdentity: `${sourceId}:new-skill:${skill.path}:${snapshot.revision.id}`,
              unread: true,
              timestamp: this.clock.now(),
              message: `${skill.name} is now available`,
            });
      }
      events.push(
        ...(await this.updateInstallations(sourceId, snapshot.revision.id)),
      );
      return events;
    } catch (error) {
      const current = this.registry.getSource(sourceId) ?? before;
      // An unchanged commit whose stored snapshot was edited locally is not a
      // failed check: the affected skills are already paused above.
      if (
        error instanceof AppError &&
        error.code === "conflict" &&
        error.message === "Stored snapshot changed unexpectedly" &&
        before.lastCommit !== null &&
        edited.commits.has(before.lastCommit)
      ) {
        this.registry.saveSource({
          ...current,
          lastSuccessfulCheck: this.clock.now(),
          nextCheck: this.clock.now() + week,
          lastError: null,
          consecutiveFailures: 0,
        });
        return edited.events;
      }
      const failures = (current.consecutiveFailures ?? 0) + 1;
      const delay = retries[Math.min(failures - 1, retries.length - 1)]!;
      const retryAt =
        error instanceof AppError && error.retryAt
          ? Math.max(this.clock.now() + delay, error.retryAt)
          : this.clock.now() + delay;
      this.registry.saveSource({
        ...current,
        lastSuccessfulCheck: before.lastSuccessfulCheck,
        lastCommit: before.lastCommit,
        nextCheck: retryAt,
        lastError: error instanceof Error ? error.message : "Update failed",
        consecutiveFailures: failures,
      });
      return [
        ...edited.events,
        {
          id: randomUUID(),
          sourceId,
          skillKey: null,
          kind: "source-failed",
          changeIdentity: `${sourceId}:source-failed:${before.lastCommit}:${error instanceof Error ? error.message : "failed"}`,
          unread: true,
          timestamp: this.clock.now(),
          message: error instanceof Error ? error.message : "Update failed",
        },
      ];
    }
  }

  // Pauses installed skills of this source whose active snapshot was edited,
  // naming the affected destinations, and returns the edited commits and the
  // conflict events for newly paused skills.
  private pauseLocalEdits(sourceId: string) {
    const commits = new Set<string>();
    const events: Activity[] = [];
    const keys = new Set(
      this.registry
        .listInstallations()
        .map((installation) => installation.skillKey),
    );
    for (const skillKey of keys) {
      const skill = this.registry.getSkill(skillKey);
      const state = this.registry.getSkillState(skillKey);
      if (!skill || skill.sourceId !== sourceId || !state) continue;
      const destinations =
        this.installations.locallyEditedDestinations(skillKey);
      if (!destinations.length) continue;
      const revision = this.registry.getRevision(state.activeRevision);
      if (revision?.commit) commits.add(revision.commit);
      if (state.paused) continue;
      const message = `Local edits in ${destinations.join(", ")}`;
      this.pause(skillKey, message);
      events.push({
        id: randomUUID(),
        sourceId,
        skillKey,
        kind: "skill-conflict",
        changeIdentity: `${sourceId}:conflict:${skillKey}:${state.activeRevision}:local-edit`,
        unread: true,
        timestamp: this.clock.now(),
        message,
      });
    }
    return { commits, events };
  }

  private async updateInstallations(sourceId: string, revisionId: string) {
    const events: Activity[] = [];
    const keys = new Set(
      this.registry
        .listInstallations()
        .map((installation) => installation.skillKey),
    );
    for (const skillKey of keys) {
      const skill = this.registry.getSkill(skillKey);
      const state = this.registry.getSkillState(skillKey);
      if (!skill || skill.sourceId !== sourceId || !state) continue;
      if (skill.status !== "valid") {
        this.pause(skillKey, `${skill.status}-upstream`);
        events.push({
          id: randomUUID(),
          sourceId,
          skillKey,
          kind: "skill-blocked",
          changeIdentity: `${sourceId}:blocked:${skillKey}:${revisionId}:${skill.status}`,
          unread: true,
          timestamp: this.clock.now(),
          message: `${skill.name} is ${skill.status} upstream`,
        });
        continue;
      }
      if (state.paused || state.activeRevision === revisionId) continue;
      try {
        await this.installations.updateWithinLock(skillKey, revisionId);
        events.push({
          id: randomUUID(),
          sourceId,
          skillKey,
          kind: "skill-updated",
          changeIdentity: `${sourceId}:updated:${skillKey}:${revisionId}`,
          unread: true,
          timestamp: this.clock.now(),
          message: `${skill.name} was updated`,
        });
      } catch (error) {
        this.pause(
          skillKey,
          error instanceof Error ? error.message : "Update conflict",
        );
        const message =
          error instanceof Error ? error.message : "Update conflict";
        events.push({
          id: randomUUID(),
          sourceId,
          skillKey,
          kind: "skill-conflict",
          changeIdentity: `${sourceId}:conflict:${skillKey}:${revisionId}:${message}`,
          unread: true,
          timestamp: this.clock.now(),
          message,
        });
      }
    }
    return events;
  }

  private publish(events: Activity[]) {
    if (!events.length) return;
    if (this.activity) this.activity.publishMany(events);
    else events.forEach((event) => this.registry.saveActivity(event));
  }

  pause(skillKey: string, reason = "paused") {
    const state = this.registry.getSkillState(skillKey);
    if (!state) throw new AppError("not_found", "Managed skill not found");
    this.registry.saveSkillState({ ...state, paused: true, reason });
  }

  resume(skillKey: string) {
    const state = this.registry.getSkillState(skillKey);
    if (!state) throw new AppError("not_found", "Managed skill not found");
    this.registry.saveSkillState({ ...state, paused: false, reason: null });
  }

  async recover() {
    await this.installations.recover();
  }
}
