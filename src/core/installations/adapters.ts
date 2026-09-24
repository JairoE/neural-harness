import { join } from "node:path";
import type { AgentId } from "../../shared/contracts";
import type { AppRoots } from "../filesystem/roots";

export interface AgentSkillRoot {
  agentId: AgentId;
  path: string;
  legacy: boolean;
}

export function agentSkillRoots(roots: AppRoots): AgentSkillRoot[] {
  return [
    {
      agentId: "codex",
      path: join(roots.home, ".agents/skills"),
      legacy: false,
    },
    {
      agentId: "claude-code",
      path: join(roots.home, ".claude/skills"),
      legacy: false,
    },
    {
      agentId: "codex",
      path: join(roots.home, ".codex/skills"),
      legacy: true,
    },
  ];
}

export function agentDestination(
  roots: AppRoots,
  agentId: AgentId,
  name: string,
) {
  const root = agentSkillRoots(roots).find(
    (candidate) => candidate.agentId === agentId && !candidate.legacy,
  );
  if (!root) throw new Error(`Unsupported agent: ${agentId}`);
  return join(root.path, name);
}
