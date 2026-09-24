import type { DashboardSnapshot, DesktopClient } from "../../shared/desktop";

interface Props { snapshot: DashboardSnapshot; client: DesktopClient; pending: string | null; run(name: string, work: () => Promise<DashboardSnapshot>): Promise<void>; }

export function Activity({ snapshot, client, pending, run }: Props) {
  const unread = snapshot.activity.filter((event) => event.unread);
  return <section aria-labelledby="activity-title">
    <header className="page-heading"><div><div className="eyebrow">Changes and alerts</div><h1 id="activity-title">Activity</h1></div>{unread.length > 0 && <button className="quiet" disabled={pending !== null} onClick={() => void run("read", () => client.markActivityRead(unread.map((event) => event.id)))}>Mark all read</button>}</header>
    {snapshot.activity.length === 0 ? <div className="empty-state"><h2>Nothing new</h2><p>Source changes and actions will appear here.</p></div> : <ol className="activity-list">{snapshot.activity.map((event) => <li key={event.id} className={event.unread ? "unread" : ""}><span className="activity-dot" /><div><strong>{event.message}</strong><small>{new Date(event.timestamp).toLocaleString()}</small></div></li>)}</ol>}
  </section>;
}
