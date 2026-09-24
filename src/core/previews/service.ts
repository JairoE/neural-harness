import { randomUUID } from "node:crypto";
import {
  AppError,
  type AgentId,
  type Clock,
  type PreviewRequest,
} from "../../shared/contracts";
import { previewRequestSchema } from "../../shared/validation";
import type { Registry } from "../storage/registry";
import { containedPath } from "../filesystem/paths";
import { preparePackage } from "./package";
import { cacheKey } from "./cache";
import {
  executionProfile,
  previewProtocolVersion,
  type PreviewRecord,
  type PreviewRunner,
  type InspectedPackage,
  type ArmResult,
} from "./types";
export class PreviewService {
  private busy = false;
  private active?: {
    id: string;
    controller: AbortController;
    done: Promise<PreviewRecord>;
  };
  constructor(
    private registry: Registry,
    private runners: Record<AgentId, PreviewRunner>,
    private clock: Clock,
    private deadlineMs = 300000,
  ) {}
  get(id: string) {
    return this.registry.getPreview(id);
  }
  async wait(id = this.active?.id): Promise<PreviewRecord> {
    if (!id) throw new AppError("not_found", "No comparison");
    if (this.active?.id === id) return this.active.done;
    const saved = this.get(id);
    if (!saved) throw new AppError("not_found", "Comparison not found");
    return saved;
  }
  cancel(id: string) {
    if (this.active?.id === id)
      this.active.controller.abort(
        new AppError("cancelled", "Comparison cancelled"),
      );
  }
  cancelPending() {
    if (this.active) this.cancel(this.active.id);
  }
  private inspect(request: PreviewRequest): InspectedPackage {
    const skill = this.registry.getSkill(request.skillKey),
      revision = this.registry.getRevision(request.revisionId);
    if (!skill || !revision || skill.sourceId !== revision.sourceId)
      throw new AppError("not_found", "Skill revision not found");
    if (!revision.valid || skill.status === "malformed")
      throw new AppError("unsupported", "Skill revision is unavailable");
    return preparePackage(this.registry.roots, {
      revision,
      root: containedPath(this.registry.roots.snapshots, revision.snapshotPath),
      skillPath: skill.path,
    });
  }
  private async probe(request: PreviewRequest) {
    const probe = await this.runners[request.agentId].probe(request.model);
    if (!probe.available || !probe.capabilities)
      throw new AppError(
        "unsupported",
        probe.reason ?? "Agent does not support isolated previews",
      );
    if (!probe.authenticated)
      throw new AppError(
        "auth_required",
        "Sign in with the selected agent first",
      );
    return probe;
  }
  async run(input: PreviewRequest): Promise<{ id: string; cached: boolean }> {
    const request = previewRequestSchema.parse(input);
    if (this.busy)
      throw new AppError("conflict", "A preview is already running");
    this.busy = true;
    try {
      const probe = await this.probe(request);
      const pkg = this.inspect(request);
      const key = this.key(
        request,
        pkg,
        probe.version,
        probe.resolvedModel ?? "unresolved",
      );
      if (probe.resolvedModel && !request.forceRerun) {
        const cached = this.registry.findPreview(key);
        if (cached) {
          this.busy = false;
          return { id: cached.id, cached: true };
        }
      }
      const record: PreviewRecord = {
        id: randomUUID(),
        request,
        cacheKey: key,
        status: "running",
        arms: {},
        actualModel: probe.resolvedModel,
        agentId: request.agentId,
        agentVersion: probe.version,
        fingerprint: pkg.fingerprint,
        profile: executionProfile,
        protocol: previewProtocolVersion,
        startedAt: this.clock.now(),
      };
      this.registry.savePreview(record);
      const controller = new AbortController();
      // Start on the next microtask so cancellation can always address a registered job.
      const done = Promise.resolve().then(() =>
        this.execute(record, pkg, controller),
      );
      this.active = { id: record.id, controller, done };
      return { id: record.id, cached: false };
    } catch (error) {
      this.busy = false;
      throw error;
    }
  }
  private key(
    request: PreviewRequest,
    pkg: InspectedPackage,
    version: string,
    model: string,
  ) {
    return cacheKey({
      skillKey: request.skillKey,
      fingerprint: pkg.fingerprint,
      skillPath: pkg.skillPath,
      agentId: request.agentId,
      agentVersion: version,
      model,
      taskText: request.taskText,
      settings: executionProfile,
      protocol: previewProtocolVersion,
    });
  }
  private async bounded<T>(
    controller: AbortController,
    fn: () => Promise<T>,
  ): Promise<T> {
    controller.signal.throwIfAborted();
    const timer = setTimeout(
      () =>
        controller.abort(new AppError("timeout", "Preview deadline exceeded")),
      this.deadlineMs,
    );
    try {
      return await fn();
    } finally {
      clearTimeout(timer);
    }
  }
  private async execute(
    record: PreviewRecord,
    pkg: InspectedPackage,
    controller: AbortController,
  ): Promise<PreviewRecord> {
    try {
      for (const arm of ["baseline", "treatment"] as const) {
        const result: ArmResult = await this.bounded(controller, () =>
          this.runners[record.agentId].runArm(
            {
              arm,
              taskText: record.request.taskText,
              model: record.actualModel ?? record.request.model,
              package: pkg,
              profile: executionProfile,
            },
            controller.signal,
          ),
        );
        record.arms[arm] = result;
        this.registry.savePreview(record);
        controller.signal.throwIfAborted();
        if (result.status !== "complete") {
          record.reason =
            result.status === "timeout" ||
            result.status === "cancelled" ||
            result.status === "unsupported"
              ? result.status
              : "arm_failed";
          break;
        }
        if (
          !result.actualModel ||
          (record.actualModel && result.actualModel !== record.actualModel)
        ) {
          record.reason = "model_mismatch";
          break;
        }
        if (result.agentVersion !== record.agentVersion) {
          record.reason = "agent_version_mismatch";
          break;
        }
        if (
          (arm === "baseline" && result.activationEvidence.length > 0) ||
          (arm === "treatment" && result.activationEvidence.length === 0)
        ) {
          record.reason = "activation_missing";
          break;
        }
        record.actualModel = result.actualModel;
      }
      record.status =
        !record.reason && record.arms.treatment?.status === "complete"
          ? "complete"
          : "incomplete";
      if (record.status === "complete")
        record.cacheKey = this.key(
          record.request,
          pkg,
          record.agentVersion,
          record.actualModel!,
        );
    } catch (error) {
      record.status = "incomplete";
      record.reason = error instanceof AppError ? error.code : "io_error";
    } finally {
      record.finishedAt = this.clock.now();
      this.registry.savePreview(record);
      this.busy = false;
    }
    return record;
  }
  async suggestPrompt(input: PreviewRequest): Promise<string> {
    const request = previewRequestSchema.parse(input);
    if (this.busy)
      throw new AppError("conflict", "A preview is already running");
    this.busy = true;
    try {
      const probe = await this.probe(request);
      const pkg = this.inspect(request);
      const controller = new AbortController();
      return await this.bounded(controller, () =>
        this.runners[request.agentId].suggestPrompt(
          { package: pkg, model: probe.resolvedModel ?? request.model },
          controller.signal,
        ),
      );
    } finally {
      this.busy = false;
    }
  }
}
