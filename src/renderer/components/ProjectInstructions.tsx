export function ProjectInstructions({ value, onClose }: { value: string; onClose(): void }) {
  return <section className="instructions panel" aria-labelledby="instructions-title"><div className="section-heading"><div><span className="step">PROJECT</span><h2 id="instructions-title">Project instructions</h2></div><button className="quiet" onClick={onClose}>Close</button></div><p>These steps make a pinned project copy. They do not change the project automatically.</p><pre>{value}</pre><button onClick={() => void navigator.clipboard?.writeText(value)}>Copy instructions</button></section>;
}
