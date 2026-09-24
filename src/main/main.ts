import { app, BrowserWindow, ipcMain, Notification } from "electron";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { appRoots, ensureRoots } from "../core/filesystem/roots";
import { ClaudePreviewRunner } from "../core/agents/claude";
import { CodexPreviewRunner } from "../core/agents/codex";
import type { PreviewRunner } from "../core/previews/types";
import type { AgentId } from "../shared/contracts";
import { createDispatcher, registerIpc } from "./ipc";
import { DesktopServices, LaunchctlPlatform, MemoryStartupPlatform } from "./services";
import { createWindow, trustedRenderer } from "./window";
import { FixtureRepositoryProvider } from "./fixture";
import { resolveAgentExecutable } from "./executables";

let window: BrowserWindow | null = null;
let services: DesktopServices | null = null;
let quitting = false;

function fixtureRunner(agentId: AgentId): PreviewRunner {
  return {
    probe: async (model = "default") => ({ available: true, version: "fixture-1", authenticated: true, resolvedModel: model === "default" ? "fixture-model" : model, capabilities: true }),
    runArm: async (request) => ({
      status: "complete",
      output: request.arm === "baseline" ? "Fixture response without the selected skill." : "Fixture response using the selected skill.",
      actualModel: request.model,
      agentVersion: "fixture-1",
      activationEvidence: request.arm === "treatment" ? [`native:${request.package.name}`] : [],
      referenceReads: request.arm === "treatment" ? ["references/style.md"] : [],
    }),
    suggestPrompt: async () => `Show how this skill improves a ${agentId} response.`,
  };
}

app.whenReady().then(() => {
  const fixtureHome = process.env.SKILL_MANAGER_FIXTURE_HOME;
  const home = fixtureHome ? resolve(fixtureHome) : homedir();
  const roots = appRoots(home);
  ensureRoots(roots);
  const fixtureAgentMode = process.env.SKILL_MANAGER_FIXTURE_AGENT_MODE ?? "fake";
  const runners: Record<AgentId, PreviewRunner> | undefined = fixtureHome && fixtureAgentMode !== "real"
    ? fixtureAgentMode === "missing"
      ? { codex: new CodexPreviewRunner("/missing/codex", roots), "claude-code": new ClaudePreviewRunner("/missing/claude", roots) }
      : { codex: fixtureRunner("codex"), "claude-code": fixtureRunner("claude-code") }
    : undefined;
  services = new DesktopServices(
    roots,
    process.execPath,
    fixtureHome ? new MemoryStartupPlatform() : new LaunchctlPlatform(),
    {
      permission: () => !fixtureHome && services?.registry.getSettings()?.notificationsEnabled && Notification.isSupported() ? "granted" : "denied",
      show: ({ title, body, click }) => {
        const notification = new Notification({ title, body });
        notification.on("click", click);
        notification.show();
      },
    },
    (route) => { window?.show(); window?.webContents.send("desktop:navigate", route); },
    runners,
    fixtureHome ? (registry) => new FixtureRepositoryProvider(registry, roots) : undefined,
    !fixtureHome || fixtureAgentMode === "real" ? (registry) => {
      const settings = registry.getSettings()!;
      const codex = resolveAgentExecutable({ agentId: "codex", home, saved: settings.executables.codex, override: process.env.SKILL_MANAGER_CODEX_PATH });
      const claude = resolveAgentExecutable({ agentId: "claude-code", home, saved: settings.executables["claude-code"], override: process.env.SKILL_MANAGER_CLAUDE_PATH });
      registry.saveSettings({ ...settings, executables: { ...settings.executables, codex, "claude-code": claude } });
      return { codex: new CodexPreviewRunner(codex, roots), "claude-code": new ClaudePreviewRunner(claude, roots) };
    } : undefined,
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

app.on("before-quit", () => { quitting = true; services?.previews.cancelPending(); services?.close(); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
