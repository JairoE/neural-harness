import { useEffect, useState } from "react";
import type { DesktopClient } from "../shared/desktop";
import { useDesktop } from "./hooks/useDesktop";
import { Activity } from "./screens/Activity";
import { MySkills } from "./screens/MySkills";
import { Settings } from "./screens/Settings";
import { Setup } from "./screens/Setup";

type Page = "skills" | "discover" | "activity" | "settings";

export function App({ client = window.skillManager }: { client?: DesktopClient }) {
  const desktop = useDesktop(client);
  const [page, setPage] = useState<Page>("skills");
  useEffect(() => client.onNavigate?.((route) => setPage(route.kind === "activity" ? "activity" : "skills")), [client]);
  if (!desktop.snapshot) return <main className="center-state"><div className="brand-mark">S</div><p role="status">{desktop.error ?? "Loading Skill Manager…"}</p>{desktop.error && <button onClick={() => void desktop.load()}>Try again</button>}</main>;
  if (!desktop.snapshot.setupCompleted) return <><Setup snapshot={desktop.snapshot} client={client} pending={desktop.pending} run={desktop.run} />{desktop.error && <div className="toast" role="alert">{desktop.error}</div>}</>;
  const common = { snapshot: desktop.snapshot, client, pending: desktop.pending, run: desktop.run };
  return <div className="app-shell">
    <aside className="sidebar"><div className="brand"><span className="brand-mark">S</span><span>Skill Manager</span></div><nav aria-label="Main navigation">
      <button className={page === "skills" ? "active" : ""} onClick={() => setPage("skills")}>My Skills</button>
      <button className={page === "discover" ? "active" : ""} onClick={() => setPage("discover")}>Discover</button>
      <button className={page === "activity" ? "active" : ""} onClick={() => setPage("activity")}>Activity{desktop.snapshot.activity.some((event) => event.unread) && <span className="nav-dot" aria-hidden="true" />}</button>
    </nav><button className={`settings-link ${page === "settings" ? "active" : ""}`} onClick={() => setPage("settings")}>Settings</button></aside>
    <main className="content">
      {page === "skills" && <MySkills {...common} />}
      {page === "discover" && <section><header className="page-heading"><div><div className="eyebrow">Public GitHub skills</div><h1>Discover</h1></div></header><div className="empty-state"><h2>Discovery is next</h2><p>The catalog and repository services are ready. Search and previews arrive in the next product slice.</p></div></section>}
      {page === "activity" && <Activity {...common} />}
      {page === "settings" && <Settings {...common} />}
    </main>
    <div className="sr-status" role="status" aria-live="polite">{desktop.pending ? "Working…" : desktop.error ?? "Ready"}</div>
    {desktop.error && <div className="toast" role="alert">{desktop.error}</div>}
  </div>;
}
