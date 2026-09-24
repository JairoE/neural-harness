import { useState } from "react";
import type { AgentId } from "../../shared/contracts";
import type { DashboardSnapshot, DesktopClient } from "../../shared/desktop";

interface Props {
  snapshot: DashboardSnapshot;
  client: DesktopClient;
  pending: string | null;
  run(name: string, work: () => Promise<DashboardSnapshot>): Promise<void>;
}

export function Setup({ snapshot, client, pending, run }: Props) {
  const [entries, setEntries] = useState<string[]>([]);
  const [agents, setAgents] = useState<AgentId[]>(["codex", "claude-code"]);
  const [startupEnabled, setStartupEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [mapping, setMapping] = useState<Record<string, { sourceId: string; skillPath: string }>>({});
  const busy = pending !== null;

  function toggle<T>(values: T[], value: T) {
    return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
  }

  return <main className="setup-shell">
    <section className="setup-intro">
      <div className="eyebrow">Private, local skill control</div>
      <h1>Set up Skill Manager</h1>
      <p>Choose the installations you want this app to manage. Nothing is selected until you check it.</p>
    </section>

    <section className="panel" aria-labelledby="found-title">
      <div className="section-heading">
        <div><span className="step">01</span><h2 id="found-title">Existing skills</h2></div>
        <button className="quiet" disabled={busy} onClick={() => void run("scan", async () => ({ ...snapshot, entries: await client.scan() }))}>Scan again</button>
      </div>
      {snapshot.entries.length === 0 ? <p className="empty">No global skill installations were found.</p> :
        <div className="entry-list">{snapshot.entries.map((entry) => {
          const blocked = entry.ownership === "external" || entry.ownership === "managed";
          const needsMapping = entry.ownership === "unknown-origin";
          return <article className="entry" key={entry.id}>
            <label className="check-row">
              <input type="checkbox" checked={entries.includes(entry.id)} disabled={blocked || needsMapping || busy}
                onChange={() => setEntries(toggle(entries, entry.id))} />
              <span><strong>{entry.label}</strong><small>{entry.agentId === "codex" ? "Codex" : "Claude Code"}</small></span>
            </label>
            <span className={`ownership ${entry.ownership}`}>{entry.ownership.replace("-", " ")}</span>
            {entry.ownership === "external" && <p className="entry-note">Managed elsewhere and left untouched.</p>}
            {needsMapping && <div className="mapping" aria-label={`Map source for ${entry.label}`}>
              <input aria-label={`Repository ID for ${entry.label}`} placeholder="Repository ID" value={mapping[entry.id]?.sourceId ?? ""}
                onChange={(event) => setMapping({ ...mapping, [entry.id]: { sourceId: event.target.value, skillPath: mapping[entry.id]?.skillPath ?? "" } })} />
              <input aria-label={`Skill path for ${entry.label}`} placeholder="Skill path" value={mapping[entry.id]?.skillPath ?? ""}
                onChange={(event) => setMapping({ ...mapping, [entry.id]: { sourceId: mapping[entry.id]?.sourceId ?? "", skillPath: event.target.value } })} />
              <button className="quiet" disabled={busy || !mapping[entry.id]?.sourceId || !mapping[entry.id]?.skillPath}
                onClick={() => void run(`map-${entry.id}`, () => client.mapSource({ entryId: entry.id, ...mapping[entry.id]! }))}>Verify source</button>
            </div>}
          </article>;
        })}</div>}
    </section>

    <section className="setup-grid">
      <div className="panel"><span className="step">02</span><h2>Install for</h2>
        <label className="toggle-row"><input aria-label="Codex" type="checkbox" checked={agents.includes("codex")} onChange={() => setAgents(toggle(agents, "codex"))} /> <span><strong>Codex</strong><small>Global agent skills</small></span></label>
        <label className="toggle-row"><input aria-label="Claude Code" type="checkbox" checked={agents.includes("claude-code")} onChange={() => setAgents(toggle(agents, "claude-code"))} /> <span><strong>Claude Code</strong><small>Global agent skills</small></span></label>
      </div>
      <div className="panel"><span className="step">03</span><h2>Keep it current</h2>
        <label className="toggle-row"><input aria-label="Launch at login" type="checkbox" checked={startupEnabled} onChange={(event) => setStartupEnabled(event.target.checked)} /> <span><strong>Launch at login</strong><small>Check sources in the background</small></span></label>
        <label className="toggle-row"><input aria-label="Notifications" type="checkbox" checked={notificationsEnabled} onChange={(event) => setNotificationsEnabled(event.target.checked)} /> <span><strong>Notifications</strong><small>Only new skill alerts</small></span></label>
      </div>
    </section>
    <div className="setup-action">
      <p>{entries.length} skill{entries.length === 1 ? "" : "s"} selected</p>
      <button className="primary" disabled={busy || agents.length === 0}
        onClick={() => void run("setup", () => client.completeSetup({ entryIds: entries, agents, startupEnabled, notificationsEnabled }))}>
        {pending === "setup" ? "Finishing…" : "Complete setup"}
      </button>
    </div>
  </main>;
}
