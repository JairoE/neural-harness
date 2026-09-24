import { useState } from "react";
import type { DashboardSnapshot, DesktopClient } from "../../shared/desktop";

interface Props { snapshot: DashboardSnapshot; client: DesktopClient; pending: string | null; run(name: string, work: () => Promise<DashboardSnapshot>): Promise<void>; onOpen?(skillKey: string): void; }

export function MySkills({ snapshot, client, pending, run, onOpen }: Props) {
  const [reviews, setReviews] = useState<Record<string, string>>({});
  return <section aria-labelledby="skills-title">
    <header className="page-heading"><div><div className="eyebrow">Managed library</div><h1 id="skills-title">My Skills</h1></div><span className="count">{snapshot.skills.length}</span></header>
    {snapshot.skills.length === 0 ? <div className="empty-state"><h2>Your library is ready</h2><p>Use Discover to find a public GitHub skill, or scan again from Settings.</p></div> :
      <div className="skill-grid">{snapshot.skills.map((skill) => <article className="skill-card" key={skill.key}>
        <div className="skill-top"><div><h2>{skill.name}</h2><p>{skill.description}</p></div><span className={skill.paused ? "state paused" : "state current"}>{skill.paused ? "Paused" : "Current"}</span></div>
        <dl><div><dt>Source</dt><dd>{skill.source}</dd></div><div><dt>Agents</dt><dd>{skill.agents.map((agent) => agent === "codex" ? "Codex" : "Claude Code").join(" · ")}</dd></div><div><dt>Revision</dt><dd>{skill.activeRevision}</dd></div></dl>
        {skill.imported && <p className="notice">Review upstream before updates resume</p>}
        {skill.reason && !skill.imported && <p className="notice">{skill.reason}</p>}
        <div className="actions">
          {onOpen && <button onClick={() => onOpen(skill.key)}>Open</button>}
          {skill.paused && !skill.imported && <button disabled={pending !== null} onClick={() => void run(`resume-${skill.key}`, () => client.resume(skill.key))}>Resume updates</button>}
          {skill.upstreamRevision && !reviews[skill.key] && <button disabled={pending !== null} onClick={() => void client.revisionDiff(skill.key, skill.activeRevision, skill.upstreamRevision!).then((diff) => setReviews((value) => ({ ...value, [skill.key]: diff })))}>Review upstream</button>}
          {skill.upstreamRevision && reviews[skill.key] && <button disabled={pending !== null} onClick={() => void run(`accept-${skill.key}`, () => client.acceptUpstream(skill.key, skill.upstreamRevision!))}>Accept upstream</button>}
          {skill.revisions.filter((revision) => revision.id !== skill.activeRevision).map((revision) => <button className="quiet" key={revision.id} disabled={pending !== null} onClick={() => void run(`rollback-${skill.key}`, () => client.rollback(skill.key, revision.id))}>Rollback to {revision.label}</button>)}
          <button className="quiet danger" disabled={pending !== null} onClick={() => void run(`remove-${skill.key}`, () => client.removeSkill(skill.key, skill.agents))}>Remove</button>
        </div>
        {reviews[skill.key] && <pre className="revision-diff">{reviews[skill.key]}</pre>}
      </article>)}</div>}
  </section>;
}
