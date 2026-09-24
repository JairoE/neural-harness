import type { DashboardSnapshot, DesktopClient } from "../../shared/desktop";

interface Props { snapshot: DashboardSnapshot; client: DesktopClient; pending: string | null; run(name: string, work: () => Promise<DashboardSnapshot>): Promise<void>; }

export function Settings({ snapshot, client, pending, run }: Props) {
  const save = (next: { startupEnabled: boolean; notificationsEnabled: boolean }) => run("preferences", () => client.savePreferences(next));
  return <section aria-labelledby="settings-title">
    <header className="page-heading"><div><div className="eyebrow">Preferences</div><h1 id="settings-title">Settings</h1></div></header>
    <div className="settings-stack">
      <section className="panel"><h2>Background</h2>
        <label className="toggle-row"><input aria-label="Launch at login" type="checkbox" checked={snapshot.startup.enabled} disabled={pending !== null} onChange={(event) => void save({ startupEnabled: event.target.checked, notificationsEnabled: snapshot.notificationsEnabled })} /><span><strong>Launch at login</strong><small>{snapshot.startup.registered ? "Registered with macOS" : "Not registered with macOS"}</small></span></label>
        {snapshot.startup.error && <p className="notice" role="status">{snapshot.startup.error}</p>}
        <label className="toggle-row"><input aria-label="New skill notifications" type="checkbox" checked={snapshot.notificationsEnabled} disabled={pending !== null} onChange={(event) => void save({ startupEnabled: snapshot.startup.enabled, notificationsEnabled: event.target.checked })} /><span><strong>New skill notifications</strong><small>Routine updates stay quiet</small></span></label>
      </section>
      <section className="panel"><h2>Local data</h2><p>Skill Manager keeps sources, comparisons, activity, and recovery history on this Mac.</p><div className="actions"><button className="quiet" disabled={pending !== null} onClick={() => void run("scan", async () => ({ ...snapshot, entries: await client.scan() }))}>Scan global skills</button><button disabled={pending !== null} onClick={() => void run("updates", () => client.checkUpdates())}>Check for updates</button></div></section>
    </div>
  </section>;
}
