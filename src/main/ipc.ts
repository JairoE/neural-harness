import type { IpcMain } from "electron";
import { z } from "zod";
import { AppError } from "../shared/contracts";
import { agentSchema } from "../shared/validation";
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
    }
  };
}

export function registerIpc(ipcMain: IpcMain, dispatch: ReturnType<typeof createDispatcher>) {
  ipcMain.handle("desktop:invoke", (event, command: string, input: unknown) =>
    dispatch(command, input, event.senderFrame?.url ?? ""),
  );
}
