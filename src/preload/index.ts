import { contextBridge, ipcRenderer } from "electron";
import type { DesktopClient, DesktopRoute } from "../shared/desktop";

const invoke = <T>(command: string, input?: unknown) => ipcRenderer.invoke("desktop:invoke", command, input) as Promise<T>;

const client: DesktopClient = {
  bootstrap: () => invoke("bootstrap"),
  scan: () => invoke("scan"),
  completeSetup: (input) => invoke("completeSetup", input),
  mapSource: (input) => invoke("mapSource", input),
  resume: (skillKey) => invoke("resume", { skillKey }),
  rollback: (skillKey, revisionId) => invoke("rollback", { skillKey, revisionId }),
  acceptUpstream: (skillKey, revisionId) => invoke("acceptUpstream", { skillKey, revisionId }),
  markActivityRead: (eventIds) => invoke("markActivityRead", { eventIds }),
  savePreferences: (input) => invoke("savePreferences", input),
  checkUpdates: () => invoke("checkUpdates"),
  searchRepositories: (query, cursor) => invoke("searchRepositories", { query, cursor }),
  inspectRepository: (url) => invoke("inspectRepository", { url }),
  getSkill: (skillKey) => invoke("getSkill", { skillKey }),
  followSource: (sourceId, notifyNewSkills) => invoke("followSource", { sourceId, notifyNewSkills }),
  installSkill: (skillKey, agents) => invoke("installSkill", { skillKey, agents }),
  removeSkill: (skillKey, agents) => invoke("removeSkill", { skillKey, agents }),
  runPreview: (input) => invoke("runPreview", input),
  waitPreview: (id) => invoke("waitPreview", { id }),
  cancelPreview: (id) => invoke("cancelPreview", { id }),
  suggestPrompt: (input) => invoke("suggestPrompt", input),
  revisionDiff: (skillKey, fromId, toId) => invoke("revisionDiff", { skillKey, fromId, toId }),
  projectInstructions: (skillKey, revisionId, agentId) => invoke("projectInstructions", { skillKey, revisionId, agentId }),
  onNavigate: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, route: DesktopRoute) => handler(route);
    ipcRenderer.on("desktop:navigate", listener);
    return () => ipcRenderer.removeListener("desktop:navigate", listener);
  },
};

contextBridge.exposeInMainWorld("skillManager", Object.freeze(client));
