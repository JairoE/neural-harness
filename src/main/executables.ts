import { accessSync, constants } from "node:fs";
import { join } from "node:path";
import type { AgentId } from "../shared/contracts";

function executable(path: string | undefined) {
  if (!path) return false;
  try { accessSync(path, constants.X_OK); return true; }
  catch { return false; }
}

export function resolveAgentExecutable(input: {
  agentId: AgentId;
  home: string;
  saved?: string;
  override?: string;
  extraCandidates?: string[];
}) {
  const name = input.agentId === "codex" ? "codex" : "claude";
  const candidates = [
    input.override,
    input.saved,
    ...(input.extraCandidates ?? []),
    join(input.home, ".local/bin", name),
    join(input.home, ".npm-global/bin", name),
    `/opt/homebrew/bin/${name}`,
    `/usr/local/bin/${name}`,
  ];
  return candidates.find(executable) ?? join(input.home, ".skill-manager-missing", name);
}
