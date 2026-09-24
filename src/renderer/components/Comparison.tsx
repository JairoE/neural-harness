import type { PreviewView } from "../../shared/desktop";

export function Comparison({ preview }: { preview: PreviewView }) {
  return <section className="comparison" aria-labelledby="comparison-title">
    <div className="comparison-heading"><div><span className={`state ${preview.status === "complete" ? "current" : "paused"}`}>{preview.status === "complete" ? preview.cached ? "Saved result" : "Complete" : "Incomplete comparison"}</span><h2 id="comparison-title">Same task, two responses</h2></div><small>{preview.actualModel ?? "Unknown model"} · {preview.agentVersion}</small></div>
    <p className="task-text">{preview.taskText}</p>
    {preview.reason && <p className="notice">{preview.reason.replaceAll("_", " ")}</p>}
    <div className="comparison-grid">
      <Output title="Without skill" output={preview.baseline?.output} status={preview.baseline?.status} />
      <Output title="With skill" output={preview.treatment?.output} status={preview.treatment?.status} />
    </div>
  </section>;
}

function Output({ title, output, status }: { title: string; output?: string; status?: string }) {
  return <article className="output-pane"><div><h3>{title}</h3><span>{status ?? "Not run"}</span></div><pre>{output || "No output was saved for this arm."}</pre></article>;
}
