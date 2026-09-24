export type AgentId = "codex" | "claude-code";
export type ErrorCode =
  | "invalid_input"
  | "not_found"
  | "rate_limited"
  | "offline"
  | "conflict"
  | "not_owned"
  | "unsupported"
  | "auth_required"
  | "timeout"
  | "cancelled"
  | "io_error";
export class AppError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public retryAt?: number,
  ) {
    super(message);
    this.name = "AppError";
  }
}
export type Result<T> =
  | { ok: true; value: T }
  | {
      ok: false;
      error: { code: ErrorCode; message: string; retryAt?: number };
    };
export interface Clock {
  now(): number;
}
export interface Source {
  id: string;
  originalUrl: string;
  canonicalUrl: string;
  defaultBranch: string;
  name?: string;
  owner?: string;
  description?: string | null;
  topics?: string[];
  archived?: boolean;
  notifyNewSkills: boolean;
  lastSuccessfulCheck: number | null;
  lastCommit: string | null;
  nextCheck: number | null;
  lastError: string | null;
  consecutiveFailures?: number;
  catalogBaseline?: boolean;
}
export interface Skill {
  key: string;
  sourceId: string;
  path: string;
  name: string;
  description: string;
  status: "valid" | "malformed" | "removed";
  reason?: string;
}
export interface Revision {
  id: string;
  sourceId: string;
  origin: "source" | "imported";
  commit: string | null;
  snapshotPath: string;
  fingerprint: string;
  valid: boolean;
  createdAt: number;
}
export interface SkillState {
  skillKey: string;
  activeRevision: string;
  paused: boolean;
  reason: string | null;
}
export interface Installation {
  id: string;
  skillKey: string;
  agentId: AgentId;
  destination: string;
  expectedTarget: string;
  ownershipFingerprint: string;
  originalBackup: string | null;
}
export interface Operation {
  id: string;
  kind: string;
  state: "pending" | "committed" | "recovered" | "needs-attention";
  changes: Array<{
    path: string;
    expected: string | null;
    target: string | null;
    backup: string | null;
  }>;
  createdAt: number;
}
export interface Activity {
  id: string;
  sourceId: string;
  skillKey: string | null;
  kind: string;
  changeIdentity: string;
  unread: boolean;
  timestamp: number;
  message: string;
}
export interface Settings {
  setupCompleted: boolean;
  startupEnabled: boolean;
  notificationsEnabled: boolean;
  executables: Partial<Record<AgentId, string>>;
  models: Partial<Record<AgentId, string>>;
}
export interface PreviewRequest {
  skillKey: string;
  revisionId: string;
  agentId: AgentId;
  model: string;
  taskText: string;
  forceRerun: boolean;
}
export interface SnapshotHandle {
  revision: Revision;
  root: string;
  skillPath: string;
}
export interface RepositoryProvider {
  search(
    query: string,
    cursor?: string,
  ): Promise<{ sources: Source[]; cursor?: string }>;
  inspect(url: string): Promise<Source>;
  snapshot(sourceId: string): Promise<SnapshotHandle>;
}
export interface SkillCatalog {
  index(snapshotId: string): Promise<Skill[]>;
  list(filter?: string): Skill[];
  detail(skillKey: string): Skill;
  compareRevisions(
    skillKey: string,
    fromId: string,
    toId: string,
  ): Promise<string>;
  follow(sourceId: string, notifyNewSkills: boolean): void;
}
export interface DetectedEntry {
  id: string;
  agentId: AgentId;
  path: string;
  ownership: "managed" | "standalone" | "unknown-origin" | "external";
  sourceId: string | null;
  skillPath: string | null;
}
export interface InstallationManager {
  scan(): Promise<DetectedEntry[]>;
  matchSource(
    entryId: string,
    sourceId: string,
    skillPath: string,
  ): Promise<string>;
  adopt(entryIds: string[], agents: AgentId[]): Promise<Operation>;
  install(skillKey: string, agents: AgentId[]): Promise<Operation>;
  remove(skillKey: string, agents: AgentId[]): Promise<Operation>;
  acceptUpstream(skillKey: string, revisionId: string): Promise<Operation>;
  rollback(skillKey: string, revisionId: string): Promise<Operation>;
}
export interface UpdateService {
  check(sourceIds?: string[]): Promise<string>;
  pause(skillKey: string): void;
  resume(skillKey: string): void;
  recover(): Promise<void>;
}
export interface ActivityService {
  list(cursor?: string): Activity[];
  markRead(eventIds: string[]): void;
  publish(event: Activity): void;
}
export interface StartupService {
  getStatus(): Promise<{
    enabled: boolean;
    registered: boolean;
    error?: string;
  }>;
  setEnabled(enabled: boolean): Promise<void>;
}
