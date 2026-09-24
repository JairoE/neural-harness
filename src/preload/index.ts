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
  onNavigate: (handler) => {
    const listener = (_event: Electron.IpcRendererEvent, route: DesktopRoute) => handler(route);
    ipcRenderer.on("desktop:navigate", listener);
    return () => ipcRenderer.removeListener("desktop:navigate", listener);
  },
};

contextBridge.exposeInMainWorld("skillManager", Object.freeze(client));
