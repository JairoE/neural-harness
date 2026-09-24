import { describe, expect, it, vi } from "vitest";
import { createDispatcher, type DesktopCommandServices } from "../src/main/ipc";

function fixture() {
  const snapshot = {
    setupCompleted: false,
    entries: [],
    skills: [],
    activity: [],
    startup: { enabled: false, registered: false },
    notificationsEnabled: false,
  };
  const services = {
    bootstrap: vi.fn(async () => snapshot),
    scan: vi.fn(async () => []),
    completeSetup: vi.fn(async () => snapshot),
    mapSource: vi.fn(async () => snapshot),
    resume: vi.fn(async () => snapshot),
    rollback: vi.fn(async () => snapshot),
    acceptUpstream: vi.fn(async () => snapshot),
    markActivityRead: vi.fn(async () => snapshot),
    savePreferences: vi.fn(async () => snapshot),
    checkUpdates: vi.fn(async () => snapshot),
    searchRepositories: vi.fn(async () => ({ repositories: [] })),
    inspectRepository: vi.fn(async () => ({})),
    getSkill: vi.fn(async () => ({})),
    followSource: vi.fn(async () => ({})),
    installSkill: vi.fn(async () => snapshot),
    removeSkill: vi.fn(async () => snapshot),
    runPreview: vi.fn(async () => ({ id: "preview-1", cached: false })),
    waitPreview: vi.fn(async () => ({})),
    cancelPreview: vi.fn(async () => undefined),
    suggestPrompt: vi.fn(async () => "prompt"),
    revisionDiff: vi.fn(async () => "diff"),
    projectInstructions: vi.fn(async () => "instructions"),
  } satisfies DesktopCommandServices;
  return {
    services,
    dispatch: createDispatcher(services, (url) => url === "app://skill-manager"),
  };
}

describe("desktop IPC authorization", () => {
  it("rejects unknown commands, untrusted senders, raw paths, and malformed IDs", async () => {
    const f = fixture();
    await expect(f.dispatch("unknown", {}, "app://skill-manager")).rejects.toMatchObject({ code: "invalid_input" });
    await expect(f.dispatch("bootstrap", undefined, "https://evil.test")).rejects.toMatchObject({ code: "not_owned" });
    await expect(
      f.dispatch("completeSetup", {
        entryIds: ["safe"], agents: ["codex"], startupEnabled: true,
        notificationsEnabled: true, path: "/tmp/replace-me",
      }, "app://skill-manager"),
    ).rejects.toMatchObject({ code: "invalid_input" });
    await expect(
      f.dispatch("resume", { skillKey: "../../escape" }, "app://skill-manager"),
    ).rejects.toMatchObject({ code: "invalid_input" });
    expect(f.services.completeSetup).not.toHaveBeenCalled();
  });

  it("accepts only stored IDs and supported agents", async () => {
    const f = fixture();
    await f.dispatch("completeSetup", {
      entryIds: ["entry-1"], agents: ["codex", "claude-code"],
      startupEnabled: true, notificationsEnabled: false,
    }, "app://skill-manager");
    expect(f.services.completeSetup).toHaveBeenCalledWith({
      entryIds: ["entry-1"], agents: ["codex", "claude-code"],
      startupEnabled: true, notificationsEnabled: false,
    });
  });
});
