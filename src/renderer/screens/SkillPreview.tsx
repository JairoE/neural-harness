import { useState } from "react";
import type { AgentId } from "../../shared/contracts";
import type { DesktopClient, DiscoveredSkillView, PreviewView, RepositoryDetailView } from "../../shared/desktop";
import { Comparison } from "../components/Comparison";
import { ProjectInstructions } from "../components/ProjectInstructions";

interface Props { client: DesktopClient; detail: RepositoryDetailView; skill: DiscoveredSkillView; onBack(): void; }

export function SkillPreview({ client, detail, skill, onBack }: Props) {
  const [agentId, setAgentId] = useState<AgentId>("codex");
  const [model, setModel] = useState("default");
  const [taskText, setTaskText] = useState("");
  const [installAgents, setInstallAgents] = useState<AgentId[]>(
    (["codex", "claude-code"] as AgentId[]).filter((agent) => !skill.installedAgents.includes(agent)),
  );
  const [preview, setPreview] = useState<PreviewView | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [instructions, setInstructions] = useState<string | null>(null);

  async function action<T>(name: string, work: () => Promise<T>) {
    setPending(name); setError(null);
    try { return await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "The action could not be completed"); return undefined; }
    finally { setPending(null); }
  }
  function toggle(value: AgentId) { setInstallAgents((items) => items.includes(value) ? items.filter((item) => item !== value) : [...items, value]); }
  async function run(forceRerun: boolean) {
    const started = await action("preview", () => client.runPreview({ skillKey: skill.key, revisionId: skill.revisionId, agentId, model, taskText, forceRerun }));
    if (!started) return;
    setJobId(started.id);
    const result = await action("preview", () => client.waitPreview(started.id));
    setJobId(null);
    if (result) setPreview({ ...result, cached: started.cached || result.cached });
  }

  return <section aria-labelledby="skill-title">
    <button className="text-button" onClick={onBack}>← {detail.repository.owner}/{detail.repository.name}</button>
    <header className="skill-heading"><div><div className="eyebrow">Skill preview · {skill.path}</div><h1 id="skill-title">{skill.name}</h1><p>{skill.description}</p></div><span className="commit">{skill.commit?.slice(0, 8) ?? "imported"}</span></header>
    <div className="preview-layout"><div className="preview-main">
      <section className="panel preview-controls"><div className="section-heading"><div><span className="step">COMPARE</span><h2>Run a real agent comparison</h2></div></div><p>One fresh response runs without the skill, then one with it. Opening this page never uses a model.</p>
        <div className="field-grid"><label>Agent<select value={agentId} onChange={(event) => setAgentId(event.target.value as AgentId)}><option value="codex">Codex</option><option value="claude-code">Claude Code</option></select></label><label>Model<input aria-label="Model" value={model} onChange={(event) => setModel(event.target.value)} /></label></div>
        <label className="prompt-field">Task for both responses<textarea aria-label="Task for both responses" rows={5} value={taskText} onChange={(event) => setTaskText(event.target.value)} /></label>
        <div className="actions"><button disabled={pending !== null} onClick={() => void action("suggest", async () => setTaskText(await client.suggestPrompt({ skillKey: skill.key, revisionId: skill.revisionId, agentId, model })))}>Suggest prompt</button><button className="primary" disabled={pending !== null || !taskText.trim()} onClick={() => void run(Boolean(preview))}>{preview ? "Rerun comparison" : "Run comparison"}</button>{jobId && <button onClick={() => void client.cancelPreview(jobId)}>Cancel</button>}</div>
        <div className="live-line" role="status" aria-live="polite">{pending === "preview" ? "Comparison running…" : pending === "suggest" ? "Suggesting a prompt…" : error ?? ""}</div>
      </section>
      {preview && <Comparison preview={preview} />}
      {instructions && <ProjectInstructions value={instructions} onClose={() => setInstructions(null)} />}
    </div><aside className="install-panel panel"><span className="step">USE IT</span><h2>Install globally</h2><p>Choose either agent or both. Existing destinations remain protected.</p>
      <label className="toggle-row"><input aria-label="Install for Codex" type="checkbox" checked={installAgents.includes("codex")} disabled={skill.installedAgents.includes("codex")} onChange={() => toggle("codex")} /><span><strong>Codex</strong><small>{skill.installedAgents.includes("codex") ? "Installed" : "Global"}</small></span></label>
      <label className="toggle-row"><input aria-label="Install for Claude Code" type="checkbox" checked={installAgents.includes("claude-code")} disabled={skill.installedAgents.includes("claude-code")} onChange={() => toggle("claude-code")} /><span><strong>Claude Code</strong><small>{skill.installedAgents.includes("claude-code") ? "Installed" : "Global"}</small></span></label>
      <button className="primary full" disabled={pending !== null || installAgents.length === 0} onClick={() => void action("install", () => client.installSkill(skill.key, installAgents))}>Install</button>
      <hr /><h2>Use in a project</h2><label>Instructions for<select aria-label="Project instructions agent" value={agentId} onChange={(event) => setAgentId(event.target.value as AgentId)}><option value="codex">Codex</option><option value="claude-code">Claude Code</option></select></label><button className="quiet full" disabled={pending !== null || !skill.commit} onClick={() => void action("instructions", async () => setInstructions(await client.projectInstructions(skill.key, skill.revisionId, agentId)))}>Project instructions</button>
    </aside></div>
  </section>;
}
