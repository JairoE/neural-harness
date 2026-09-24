// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../src/renderer/App";
import type { DashboardSnapshot, DesktopClient, RepositoryDetailView } from "../../src/shared/desktop";

const snapshot: DashboardSnapshot = {
  setupCompleted: true,
  entries: [],
  skills: [],
  activity: [],
  startup: { enabled: false, registered: false },
  notificationsEnabled: true,
};

const detail: RepositoryDetailView = {
  repository: { id: "101", name: "skills", owner: "octo", description: "Useful agent skills", url: "https://github.com/octo/skills", topics: ["agents"], archived: false, followed: false },
  skills: [
    { key: "101:skills/format-answer", sourceId: "101", name: "format-answer", description: "Format an answer", path: "skills/format-answer", status: "valid", reason: null, revisionId: "revision-1", commit: "abc123", installedAgents: [] },
    { key: "101:skills/broken", sourceId: "101", name: "broken", description: "", path: "skills/broken", status: "malformed", reason: "Skill metadata is missing", revisionId: "revision-1", commit: "abc123", installedAgents: [] },
  ],
};

function client() {
  let navigate: ((route: { kind: "skill"; skillKey: string; eventId: string } | { kind: "activity"; eventIds: string[] }) => void) | undefined;
  return {
    bootstrap: vi.fn(async () => snapshot), scan: vi.fn(async () => []), completeSetup: vi.fn(async () => snapshot), mapSource: vi.fn(async () => snapshot),
    resume: vi.fn(async () => snapshot), rollback: vi.fn(async () => snapshot), acceptUpstream: vi.fn(async () => snapshot), markActivityRead: vi.fn(async () => snapshot), savePreferences: vi.fn(async () => snapshot),
    checkUpdates: vi.fn(async () => snapshot),
    searchRepositories: vi.fn(async () => ({ repositories: [detail.repository] })),
    inspectRepository: vi.fn(async () => detail), getSkill: vi.fn(async () => detail), followSource: vi.fn(async () => ({ ...detail, repository: { ...detail.repository, followed: true } })),
    installSkill: vi.fn(async () => snapshot), removeSkill: vi.fn(async () => snapshot),
    runPreview: vi.fn(async () => ({ id: "preview-1", cached: true })),
    waitPreview: vi.fn(async () => ({
      id: "preview-1", status: "complete" as const, cached: true, agentId: "codex" as const, actualModel: "gpt-test", agentVersion: "1.0", taskText: "Explain this", reason: null,
      baseline: { status: "complete" as const, output: "<script>alert(1)</script> baseline", actualModel: "gpt-test", agentVersion: "1.0", activationEvidence: [], referenceReads: [] },
      treatment: { status: "complete" as const, output: "# Better answer", actualModel: "gpt-test", agentVersion: "1.0", activationEvidence: ["native:format-answer"], referenceReads: ["references/style.md"] },
    })),
    cancelPreview: vi.fn(async () => undefined), suggestPrompt: vi.fn(async () => "Explain this"), revisionDiff: vi.fn(async () => "diff"), projectInstructions: vi.fn(async () => "project instructions"),
    onNavigate: (handler) => { navigate = handler; return () => { navigate = undefined; }; },
    navigate: (route: Parameters<NonNullable<typeof navigate>>[0]) => navigate?.(route),
  } satisfies DesktopClient & { navigate(route: { kind: "skill"; skillKey: string; eventId: string } | { kind: "activity"; eventIds: string[] }): void };
}

describe("discovery and previews", () => {
  it("keeps model use explicit and renders saved output as text", async () => {
    const desktop = client();
    const user = userEvent.setup();
    render(<App client={desktop} />);
    await screen.findByRole("heading", { name: "My Skills" });
    await user.click(screen.getByRole("button", { name: "Discover" }));
    expect(desktop.runPreview).not.toHaveBeenCalled();
    expect(desktop.suggestPrompt).not.toHaveBeenCalled();

    await user.type(screen.getByRole("searchbox", { name: "Search repositories" }), "format skills");
    await user.click(screen.getByRole("button", { name: "Search" }));
    await user.click(await screen.findByRole("button", { name: "Inspect octo/skills" }));
    expect(await screen.findByText("Skill metadata is missing")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Open format-answer" }));
    expect(desktop.runPreview).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Suggest prompt" }));
    expect(desktop.suggestPrompt).toHaveBeenCalledTimes(1);
    const prompt = screen.getByRole("textbox", { name: "Task for both responses" });
    await waitFor(() => expect(prompt).toHaveValue("Explain this"));
    await user.click(screen.getByRole("button", { name: "Run comparison" }));
    expect(desktop.runPreview).toHaveBeenCalledWith(expect.objectContaining({ taskText: "Explain this", agentId: "codex", forceRerun: false }));
    expect(await screen.findByText("Saved result")).toBeVisible();
    expect(screen.getByText("<script>alert(1)</script> baseline")).toBeVisible();
    expect(document.querySelector("script")).toBeNull();
    expect(screen.getByText("gpt-test · 1.0")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Install" }));
    expect(desktop.installSkill).toHaveBeenCalledWith("101:skills/format-answer", ["codex", "claude-code"]);
    await user.click(screen.getByRole("button", { name: "Project instructions" }));
    expect(desktop.projectInstructions).toHaveBeenCalledWith("101:skills/format-answer", "revision-1", "codex");
    expect(await screen.findByText("project instructions")).toBeVisible();
  });

  it("opens a stored notification route without starting a model", async () => {
    const desktop = client();
    render(<App client={desktop} />);
    await screen.findByRole("heading", { name: "My Skills" });
    desktop.navigate({ kind: "skill", skillKey: "101:skills/format-answer", eventId: "event-1" });
    expect(await screen.findByRole("heading", { name: "format-answer" })).toBeVisible();
    expect(desktop.getSkill).toHaveBeenCalledWith("101:skills/format-answer");
    expect(desktop.runPreview).not.toHaveBeenCalled();
  });
});
