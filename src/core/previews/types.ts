import type {
  AgentId,
  ErrorCode,
  PreviewRequest,
} from "../../shared/contracts";
export const previewProtocolVersion = 1;
export const executionProfile =
  "text-code;bundled-read-only;no-personal-config;sequential;300s";
export interface Probe {
  available: boolean;
  version: string;
  authenticated: boolean;
  resolvedModel: string | null;
  capabilities: boolean;
  reason?: string;
}
export interface InspectedPackage {
  root: string;
  skillPath: string;
  name: string;
  description: string;
  fingerprint: string;
  files: string[];
}
export interface ArmRequest {
  arm: "baseline" | "treatment";
  taskText: string;
  model: string;
  package: InspectedPackage;
  profile: string;
}
export interface ArmResult {
  status: "complete" | "failed" | "cancelled" | "timeout" | "unsupported";
  output: string;
  actualModel: string | null;
  agentVersion: string;
  activationEvidence: string[];
  referenceReads: string[];
  reason?: string;
}
export interface SuggestRequest {
  package: InspectedPackage;
  model: string;
}
export interface PreviewRunner {
  probe(model?: string): Promise<Probe>;
  runArm(request: ArmRequest, signal: AbortSignal): Promise<ArmResult>;
  suggestPrompt(request: SuggestRequest, signal: AbortSignal): Promise<string>;
}
export interface PreviewRecord {
  id: string;
  request: PreviewRequest;
  cacheKey: string;
  status: "running" | "complete" | "incomplete";
  arms: Partial<Record<"baseline" | "treatment", ArmResult>>;
  actualModel: string | null;
  agentId: AgentId;
  agentVersion: string;
  fingerprint: string;
  profile: string;
  protocol: number;
  startedAt: number;
  finishedAt?: number;
  reason?:
    | ErrorCode
    | "activation_missing"
    | "model_mismatch"
    | "agent_version_mismatch"
    | "arm_failed";
}
