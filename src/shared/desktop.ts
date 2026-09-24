import type { Activity, AgentId, DetectedEntry } from "./contracts";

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
  onNavigate?(handler: (route: DesktopRoute) => void): () => void;
}
