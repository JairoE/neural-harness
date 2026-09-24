// @vitest-environment jsdom
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../../src/renderer/App";
import type { DashboardSnapshot, DesktopClient } from "../../src/shared/desktop";

const setup: DashboardSnapshot = {
  setupCompleted: false,
  entries: [
    { id: "standalone", agentId: "codex", label: "format-answer", ownership: "standalone", sourceId: "repo:1", skillPath: "skills/format-answer" },
    { id: "unknown", agentId: "claude-code", label: "local-helper", ownership: "unknown-origin", sourceId: null, skillPath: null },
    { id: "external", agentId: "codex", label: "plugin-owned", ownership: "external", sourceId: null, skillPath: null },
  ],
  skills: [],
  activity: [],
  startup: { enabled: false, registered: false },
  notificationsEnabled: false,
};

const library: DashboardSnapshot = {
  ...setup,
  setupCompleted: true,
  entries: [],
  skills: [{
    key: "repo:1:skills/format-answer",
    name: "format-answer",
    description: "<img src=x onerror=alert(1)> Formats concise answers",
    source: "owner/repository",
    agents: ["codex", "claude-code"],
    activeRevision: "imported:1",
    paused: true,
    reason: "review-upstream",
    imported: true,
    revisions: [{ id: "source:previous", label: "Previous" }],
    upstreamRevision: "source:current",
  }],
  activity: [{ id: "event-1", sourceId: "repo:1", skillKey: null, kind: "new-skill", changeIdentity: "change-1", unread: true, timestamp: 1, message: "New skill available" }],
  startup: { enabled: true, registered: false, error: "Login item needs attention" },
  notificationsEnabled: true,
};

function client() {
  return {
    bootstrap: vi.fn(async () => setup),
    scan: vi.fn(async () => setup.entries),
    completeSetup: vi.fn(async () => library),
    mapSource: vi.fn(async () => setup),
    resume: vi.fn(async () => ({ ...library, skills: [{ ...library.skills[0]!, paused: false }] })),
    rollback: vi.fn(async () => library),
    acceptUpstream: vi.fn(async () => library),
    markActivityRead: vi.fn(async () => ({ ...library, activity: [{ ...library.activity[0]!, unread: false }] })),
    savePreferences: vi.fn(async () => library),
    checkUpdates: vi.fn(async () => library),
    searchRepositories: vi.fn(async () => ({ repositories: [] })),
    inspectRepository: vi.fn(async () => ({ repository: { id: "1", name: "repo", owner: "owner", description: null, url: "https://github.com/owner/repo", topics: [], archived: false, followed: false }, skills: [] })),
    getSkill: vi.fn(async () => ({ repository: { id: "1", name: "repo", owner: "owner", description: null, url: "https://github.com/owner/repo", topics: [], archived: false, followed: false }, skills: [] })),
    followSource: vi.fn(async () => ({ repository: { id: "1", name: "repo", owner: "owner", description: null, url: "https://github.com/owner/repo", topics: [], archived: false, followed: true }, skills: [] })),
    installSkill: vi.fn(async () => library),
    removeSkill: vi.fn(async () => library),
    runPreview: vi.fn(async () => ({ id: "preview-1", cached: false })),
    waitPreview: vi.fn(async () => ({ id: "preview-1", status: "complete" as const, cached: false, agentId: "codex" as const, actualModel: "model", agentVersion: "1", taskText: "task", baseline: null, treatment: null, reason: null })),
    cancelPreview: vi.fn(async () => undefined),
    suggestPrompt: vi.fn(async () => "prompt"),
    revisionDiff: vi.fn(async () => "diff"),
    projectInstructions: vi.fn(async () => "instructions"),
  } satisfies DesktopClient;
}

describe("setup and managed library", () => {
  it("adopts only checked entries and exposes recovery, activity, and preferences", async () => {
    const desktop = client();
    const user = userEvent.setup();
    render(<App client={desktop} />);

    expect(screen.getByRole("status")).toHaveTextContent("Loading");
    expect(await screen.findByRole("heading", { name: "Set up Skill Manager" })).toBeVisible();
    expect(screen.getByRole("checkbox", { name: /plugin-owned/ })).toBeDisabled();
    expect(screen.getByRole("checkbox", { name: /format-answer/ })).not.toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Codex" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Claude Code" })).toBeChecked();

    await user.click(screen.getByRole("checkbox", { name: /format-answer/ }));
    await user.click(screen.getByRole("button", { name: "Complete setup" }));
    expect(desktop.completeSetup).toHaveBeenCalledWith({
      entryIds: ["standalone"],
      agents: ["codex", "claude-code"],
      startupEnabled: true,
      notificationsEnabled: true,
    });

    expect(await screen.findByRole("heading", { name: "My Skills" })).toBeVisible();
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(screen.getByText(/<img src=x/)).toBeVisible();
    expect(screen.getByText("Review upstream before updates resume")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Review upstream" }));
    await user.click(await screen.findByRole("button", { name: "Accept upstream" }));
    expect(desktop.acceptUpstream).toHaveBeenCalledWith("repo:1:skills/format-answer", "source:current");
    await user.click(screen.getByRole("button", { name: "Rollback to Previous" }));
    expect(desktop.rollback).toHaveBeenCalledWith("repo:1:skills/format-answer", "source:previous");

    await user.click(screen.getByRole("button", { name: "Activity" }));
    await user.click(screen.getByRole("button", { name: "Mark all read" }));
    expect(desktop.markActivityRead).toHaveBeenCalledWith(["event-1"]);

    await user.click(screen.getByRole("button", { name: "Settings" }));
    expect(screen.getByText("Login item needs attention")).toBeVisible();
    await user.click(screen.getByRole("checkbox", { name: "Launch at login" }));
    await waitFor(() => expect(desktop.savePreferences).toHaveBeenCalledWith({
      startupEnabled: false,
      notificationsEnabled: true,
    }));
  });
});
