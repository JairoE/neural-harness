import { AppError, type AgentId } from "../shared/contracts";

interface ProjectInstructionInput {
  agentId: AgentId;
  repositoryId: string;
  commit: string | null;
  skillPath: string;
  skillName: string;
  sourceUrl: string;
  imported: boolean;
}

function quote(value: string) {
  return `'${value.replaceAll("'", `'"'"'`)}'`;
}

export function projectInstructions(input: ProjectInstructionInput) {
  if (input.imported || !input.commit)
    throw new AppError(
      "unsupported",
      "Portable project instructions are unavailable for an unresolved imported revision",
    );
  const agentRoot = input.agentId === "codex" ? ".agents/skills" : ".claude/skills";
  const copyRoot = `.agent-skill-sources/${input.repositoryId}/${input.commit}`;
  const target = input.skillPath === "." ? copyRoot : `${copyRoot}/${input.skillPath}`;
  const relativeTarget = `../../${target}`;
  return `# ${input.skillName} for ${input.agentId === "codex" ? "Codex" : "Claude Code"}

Source: ${input.sourceUrl}
Pinned revision: ${input.commit}

From the project root, copy the complete exported repository snapshot and then create a project-relative link:

mkdir -p ${quote(`.agent-skill-sources/${input.repositoryId}`)}
cp -R ${quote("<path-to-exported-pinned-snapshot>")} ${quote(copyRoot)}
mkdir -p ${quote(agentRoot)}
ln -s ${quote(relativeTarget)} ${quote(`${agentRoot}/${input.skillName}`)}

If the destination name already exists, inspect it and choose a different name or remove it yourself. The project copy is pinned and updates are manual; global Skill Manager updates do not change it.
`;
}
