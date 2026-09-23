import type { AgentId } from "../../shared/contracts";
import { runProcess } from "./process";

export interface AgentDetection {
  agentId: AgentId;
  executable: string;
  available: boolean;
  version: string | null;
  reason?: string;
}

export async function detectAgent(
  agentId: AgentId,
  executable: string,
  signal: AbortSignal,
): Promise<AgentDetection> {
  try {
    const result = await runProcess(executable, ["--version"], { signal });
    const version = result.stdout
      .trim()
      .match(/\d+\.\d+\.\d+(?:[-+][\w.-]+)?/)?.[0];
    if (result.code !== 0 || !version) {
      return {
        agentId,
        executable,
        available: false,
        version: null,
        reason: "The executable did not report a supported version",
      };
    }
    return { agentId, executable, available: true, version };
  } catch {
    return {
      agentId,
      executable,
      available: false,
      version: null,
      reason: "The executable could not be started",
    };
  }
}
