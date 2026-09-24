import { useState } from "react";
import type { DesktopClient, DiscoveredSkillView, RepositoryDetailView, RepositoryView } from "../../shared/desktop";

interface Props { client: DesktopClient; onOpen(skill: DiscoveredSkillView, detail: RepositoryDetailView): void; }

export function Discover({ client, onOpen }: Props) {
  const [query, setQuery] = useState("");
  const [url, setUrl] = useState("");
  const [repositories, setRepositories] = useState<RepositoryView[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [detail, setDetail] = useState<RepositoryDetailView | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function action(work: () => Promise<void>) {
    setPending(true); setError(null);
    try { await work(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Repository request failed"); }
    finally { setPending(false); }
  }

  async function search(next?: string) {
    await action(async () => {
      const result = await client.searchRepositories(query, next);
      setRepositories(next ? [...repositories, ...result.repositories] : result.repositories);
      setCursor(result.cursor);
      setDetail(null);
    });
  }

  async function inspect(repositoryUrl: string) {
    await action(async () => { setDetail(await client.inspectRepository(repositoryUrl)); });
  }

  return <section aria-labelledby="discover-title">
    <header className="page-heading"><div><div className="eyebrow">Public GitHub skills</div><h1 id="discover-title">Discover</h1></div></header>
    <div className="search-stack">
      <form className="search-bar" onSubmit={(event) => { event.preventDefault(); void search(); }}>
        <input type="search" aria-label="Search repositories" placeholder="Search by repository, author, or topic" value={query} onChange={(event) => setQuery(event.target.value)} />
        <button className="primary" disabled={pending || !query.trim()}>Search</button>
      </form>
      <form className="search-bar secondary" onSubmit={(event) => { event.preventDefault(); void inspect(url); }}>
        <input type="url" aria-label="GitHub repository URL" placeholder="Or paste a GitHub repository URL" value={url} onChange={(event) => setUrl(event.target.value)} />
        <button disabled={pending || !url.trim()}>Inspect URL</button>
      </form>
    </div>
    <div className="live-line" role="status" aria-live="polite">{pending ? "Checking GitHub…" : error ?? ""}</div>

    {detail ? <RepositoryDetail detail={detail} pending={pending} onBack={() => setDetail(null)} onOpen={onOpen} onFollow={() => void action(async () => setDetail(await client.followSource(detail.repository.id, !detail.repository.followed)))} /> :
      repositories.length > 0 ? <div className="repository-list">{repositories.map((repository) => <article className="repository-card" key={repository.id}>
        <div><span className="repo-owner">{repository.owner}</span><h2>{repository.name}</h2><p>{repository.description || "No description provided."}</p></div>
        <button aria-label={`Inspect ${repository.owner}/${repository.name}`} disabled={pending} onClick={() => void inspect(repository.url)}>Inspect</button>
      </article>)}{cursor && <button className="quiet load-more" disabled={pending} onClick={() => void search(cursor)}>Load more</button>}</div> :
      <div className="empty-state"><h2>Find skills at their source</h2><p>Search public GitHub repositories. A repository is inspected before any skill is offered.</p></div>}
  </section>;
}

function RepositoryDetail({ detail, pending, onBack, onOpen, onFollow }: { detail: RepositoryDetailView; pending: boolean; onBack(): void; onOpen(skill: DiscoveredSkillView, detail: RepositoryDetailView): void; onFollow(): void }) {
  return <div className="repository-detail">
    <div className="repo-header"><div><button className="text-button" onClick={onBack} aria-label="Back to repository results">← Results</button><h2>{detail.repository.owner}/{detail.repository.name}</h2><p>{detail.repository.description}</p></div><button disabled={pending} onClick={onFollow}>{detail.repository.followed ? "Stop new skill alerts" : "Follow new skills"}</button></div>
    <div className="catalog-list">{detail.skills.map((skill) => <article key={skill.key} className={`catalog-row ${skill.status}`}><div><h3>{skill.name}</h3><p>{skill.status === "valid" ? skill.description : skill.reason}</p><small>{skill.path}</small></div>{skill.status === "valid" ? <button aria-label={`Open ${skill.name}`} onClick={() => onOpen(skill, detail)}>Open</button> : <span className="state paused">Malformed</span>}</article>)}</div>
  </div>;
}
