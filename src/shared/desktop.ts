import type { Activity, AgentId, DetectedEntry } from "./contracts";
import type { ArmResult } from "../core/previews/types";

export interface SetupEntryView {
  id: string;
  agentId: AgentId;
  label: string;
  ownership: DetectedEntry["ownership"];
  sourceId: string | null;
  skillPath: string | null;
}

export interface ManagedSkillView {
  key: string;
  name: string;
  description: string;
  source: string;
  agents: AgentId[];
  activeRevision: string;
  paused: boolean;
  reason: string | null;
  imported: boolean;
  revisions: Array<{ id: string; label: string }>;
  upstreamRevision: string | null;
}

export interface DashboardSnapshot {
  setupCompleted: boolean;
  entries: SetupEntryView[];
  skills: ManagedSkillView[];
  activity: Activity[];
  startup: { enabled: boolean; registered: boolean; error?: string };
  notificationsEnabled: boolean;
}

export interface SetupSelection {
  entryIds: string[];
  agents: AgentId[];
  startupEnabled: boolean;
  notificationsEnabled: boolean;
}

export type DesktopRoute =
  | { kind: "skill"; skillKey: string; eventId: string }
  | { kind: "activity"; eventIds: string[] };

export interface RepositoryView {
  id: string;
  name: string;
  owner: string;
  description: string | null;
  url: string;
  topics: string[];
  archived: boolean;
  followed: boolean;
}

export interface DiscoveredSkillView {
  key: string;
  sourceId: string;
  name: string;
  description: string;
  path: string;
  status: "valid" | "malformed" | "removed";
  reason: string | null;
  revisionId: string;
  commit: string | null;
  installedAgents: AgentId[];
}

export interface RepositoryDetailView {
  repository: RepositoryView;
  skills: DiscoveredSkillView[];
}

export interface PreviewView {
  id: string;
  status: "running" | "complete" | "incomplete";
  cached: boolean;
  agentId: AgentId;
  actualModel: string | null;
  agentVersion: string;
  taskText: string;
  baseline: ArmResult | null;
  treatment: ArmResult | null;
  reason: string | null;
}

export interface DesktopClient {
  bootstrap(): Promise<DashboardSnapshot>;
  scan(): Promise<SetupEntryView[]>;
  completeSetup(selection: SetupSelection): Promise<DashboardSnapshot>;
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
  searchRepositories(query: string, cursor?: string): Promise<{ repositories: RepositoryView[]; cursor?: string }>;
  inspectRepository(url: string): Promise<RepositoryDetailView>;
  getSkill(skillKey: string): Promise<RepositoryDetailView>;
  followSource(sourceId: string, notifyNewSkills: boolean): Promise<RepositoryDetailView>;
  installSkill(skillKey: string, agents: AgentId[]): Promise<DashboardSnapshot>;
  removeSkill(skillKey: string, agents: AgentId[]): Promise<DashboardSnapshot>;
  runPreview(input: { skillKey: string; revisionId: string; agentId: AgentId; model: string; taskText: string; forceRerun: boolean }): Promise<{ id: string; cached: boolean }>;
  waitPreview(id: string): Promise<PreviewView>;
  cancelPreview(id: string): Promise<void>;
  suggestPrompt(input: { skillKey: string; revisionId: string; agentId: AgentId; model: string }): Promise<string>;
  revisionDiff(skillKey: string, fromId: string, toId: string): Promise<string>;
  projectInstructions(skillKey: string, revisionId: string, agentId: AgentId): Promise<string>;
  onNavigate?(handler: (route: DesktopRoute) => void): () => void;
}
