import { app, BrowserWindow, ipcMain, Notification } from "electron";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { appRoots, ensureRoots } from "../core/filesystem/roots";
import { createDispatcher, registerIpc } from "./ipc";
import { DesktopServices, LaunchctlPlatform, MemoryStartupPlatform } from "./services";
import { createWindow, trustedRenderer } from "./window";

let window: BrowserWindow | null = null;
let services: DesktopServices | null = null;
let quitting = false;

app.whenReady().then(() => {
  const fixtureHome = process.env.SKILL_MANAGER_FIXTURE_HOME;
  const home = fixtureHome ? resolve(fixtureHome) : homedir();
  const roots = appRoots(home);
  ensureRoots(roots);
  services = new DesktopServices(
    roots,
    process.execPath,
    fixtureHome ? new MemoryStartupPlatform() : new LaunchctlPlatform(),
    {
      permission: () => services?.registry.getSettings()?.notificationsEnabled && Notification.isSupported() ? "granted" : "denied",
      show: ({ title, body, click }) => {
        const notification = new Notification({ title, body });
        notification.on("click", click);
        notification.show();
      },
    },
    (route) => { window?.show(); window?.webContents.send("desktop:navigate", route); },
  );
  registerIpc(ipcMain, createDispatcher(services, trustedRenderer));
  window = createWindow();
  window.on("close", (event) => {
    if (!quitting) { event.preventDefault(); window?.hide(); }
  });
  if (process.argv.includes("--background")) window.hide();
  void services.start();
});

app.on("activate", () => {
  if (window) { window.show(); void services?.wake(); }
  else if (app.isReady()) window = createWindow();
});

app.on("before-quit", () => { quitting = true; services?.close(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
