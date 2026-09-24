import type { IpcMain } from "electron";
import { z } from "zod";
import { AppError } from "../shared/contracts";
import { agentSchema } from "../shared/validation";
import { previewRequestSchema, repositoryUrlSchema } from "../shared/validation";
import type { DashboardSnapshot, SetupSelection } from "../shared/desktop";

const id = z
  .string()
  .min(1)
  .max(256)
  .regex(/^[a-zA-Z0-9:._/-]+$/)
  .refine(
    (value) => !value.startsWith("/") && !value.split("/").includes(".."),
    "Unsafe ID",
  );
const commands = {
  bootstrap: z.undefined(),
  scan: z.undefined(),
  completeSetup: z
    .object({
      entryIds: z.array(id).max(100),
      agents: z.array(agentSchema).min(1).max(2),
      startupEnabled: z.boolean(),
      notificationsEnabled: z.boolean(),
    })
    .strict(),
  mapSource: z
    .object({ entryId: id, sourceId: id, skillPath: id })
    .strict(),
  resume: z.object({ skillKey: id }).strict(),
  rollback: z.object({ skillKey: id, revisionId: id }).strict(),
  acceptUpstream: z.object({ skillKey: id, revisionId: id }).strict(),
  markActivityRead: z.object({ eventIds: z.array(id).max(100) }).strict(),
  savePreferences: z
    .object({ startupEnabled: z.boolean(), notificationsEnabled: z.boolean() })
    .strict(),
  checkUpdates: z.undefined(),
  searchRepositories: z.object({ query: z.string().trim().min(1).max(256), cursor: z.string().regex(/^[1-9]\d{0,3}$/).optional() }).strict(),
  inspectRepository: z.object({ url: repositoryUrlSchema }).strict(),
  getSkill: z.object({ skillKey: id }).strict(),
  followSource: z.object({ sourceId: id, notifyNewSkills: z.boolean() }).strict(),
  installSkill: z.object({ skillKey: id, agents: z.array(agentSchema).min(1).max(2) }).strict(),
  removeSkill: z.object({ skillKey: id, agents: z.array(agentSchema).min(1).max(2) }).strict(),
  runPreview: previewRequestSchema,
  waitPreview: z.object({ id }).strict(),
  cancelPreview: z.object({ id }).strict(),
  suggestPrompt: z.object({ skillKey: id, revisionId: id, agentId: agentSchema, model: z.string().trim().min(1).max(200) }).strict(),
  revisionDiff: z.object({ skillKey: id, fromId: id, toId: id }).strict(),
  projectInstructions: z.object({ skillKey: id, revisionId: id, agentId: agentSchema }).strict(),
} as const;

export type DesktopCommand = keyof typeof commands;

export interface DesktopCommandServices {
  bootstrap(): Promise<DashboardSnapshot>;
  scan(): Promise<unknown>;
  completeSetup(input: SetupSelection): Promise<DashboardSnapshot>;
  mapSource(input: {
    entryId: string;
    sourceId: string;
    skillPath: string;
  }): Promise<DashboardSnapshot>;
  resume(skillKey: string): Promise<DashboardSnapshot>;
  rollback(skillKey: string, revisionId: string): Promise<DashboardSnapshot>;
  acceptUpstream(skillKey: string, revisionId: string): Promise<DashboardSnapshot>;
  markActivityRead(eventIds: string[]): Promise<DashboardSnapshot>;
  savePreferences(input: {
    startupEnabled: boolean;
    notificationsEnabled: boolean;
  }): Promise<DashboardSnapshot>;
  checkUpdates(): Promise<DashboardSnapshot>;
  searchRepositories(input: { query: string; cursor?: string }): Promise<unknown>;
  inspectRepository(url: string): Promise<unknown>;
  getSkill(skillKey: string): Promise<unknown>;
  followSource(sourceId: string, notifyNewSkills: boolean): Promise<unknown>;
  installSkill(skillKey: string, agents: Array<"codex" | "claude-code">): Promise<DashboardSnapshot>;
  removeSkill(skillKey: string, agents: Array<"codex" | "claude-code">): Promise<DashboardSnapshot>;
  runPreview(input: z.infer<typeof previewRequestSchema>): Promise<unknown>;
  waitPreview(id: string): Promise<unknown>;
  cancelPreview(id: string): Promise<void>;
  suggestPrompt(input: { skillKey: string; revisionId: string; agentId: "codex" | "claude-code"; model: string }): Promise<string>;
  revisionDiff(skillKey: string, fromId: string, toId: string): Promise<string>;
  projectInstructions(skillKey: string, revisionId: string, agentId: "codex" | "claude-code"): Promise<string>;
}

export function createDispatcher(
  services: DesktopCommandServices,
  trustedSender: (url: string) => boolean,
) {
  return async (command: string, input: unknown, senderUrl: string) => {
    if (!trustedSender(senderUrl))
      throw new AppError("not_owned", "Untrusted desktop sender");
    if (!(command in commands))
      throw new AppError("invalid_input", "Unknown desktop command");
    const name = command as DesktopCommand;
    const checked = commands[name].safeParse(input);
    if (!checked.success)
      throw new AppError("invalid_input", "Invalid desktop request");
    switch (name) {
      case "bootstrap": return services.bootstrap();
      case "scan": return services.scan();
      case "completeSetup": return services.completeSetup(checked.data as SetupSelection);
      case "mapSource": return services.mapSource(checked.data as {
        entryId: string;
        sourceId: string;
        skillPath: string;
      });
      case "resume": return services.resume((checked.data as { skillKey: string }).skillKey);
      case "rollback": {
        const value = checked.data as { skillKey: string; revisionId: string };
        return services.rollback(value.skillKey, value.revisionId);
      }
      case "acceptUpstream": {
        const value = checked.data as { skillKey: string; revisionId: string };
        return services.acceptUpstream(value.skillKey, value.revisionId);
      }
      case "markActivityRead": return services.markActivityRead((checked.data as { eventIds: string[] }).eventIds);
      case "savePreferences": return services.savePreferences(checked.data as { startupEnabled: boolean; notificationsEnabled: boolean });
      case "checkUpdates": return services.checkUpdates();
      case "searchRepositories": return services.searchRepositories(checked.data as { query: string; cursor?: string });
      case "inspectRepository": return services.inspectRepository((checked.data as { url: string }).url);
      case "getSkill": return services.getSkill((checked.data as { skillKey: string }).skillKey);
      case "followSource": {
        const value = checked.data as { sourceId: string; notifyNewSkills: boolean };
        return services.followSource(value.sourceId, value.notifyNewSkills);
      }
      case "installSkill": {
        const value = checked.data as { skillKey: string; agents: Array<"codex" | "claude-code"> };
        return services.installSkill(value.skillKey, value.agents);
      }
      case "removeSkill": {
        const value = checked.data as { skillKey: string; agents: Array<"codex" | "claude-code"> };
        return services.removeSkill(value.skillKey, value.agents);
      }
      case "runPreview": return services.runPreview(checked.data as z.infer<typeof previewRequestSchema>);
      case "waitPreview": return services.waitPreview((checked.data as { id: string }).id);
      case "cancelPreview": return services.cancelPreview((checked.data as { id: string }).id);
      case "suggestPrompt": return services.suggestPrompt(checked.data as { skillKey: string; revisionId: string; agentId: "codex" | "claude-code"; model: string });
      case "revisionDiff": {
        const value = checked.data as { skillKey: string; fromId: string; toId: string };
        return services.revisionDiff(value.skillKey, value.fromId, value.toId);
      }
      case "projectInstructions": {
        const value = checked.data as { skillKey: string; revisionId: string; agentId: "codex" | "claude-code" };
        return services.projectInstructions(value.skillKey, value.revisionId, value.agentId);
      }
    }
  };
}

export function registerIpc(ipcMain: IpcMain, dispatch: ReturnType<typeof createDispatcher>) {
  ipcMain.handle("desktop:invoke", (event, command: string, input: unknown) =>
    dispatch(command, input, event.senderFrame?.url ?? ""),
  );
}
