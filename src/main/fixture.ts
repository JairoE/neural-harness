import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fingerprint } from "../core/filesystem/fingerprints";
import type { AppRoots } from "../core/filesystem/roots";
import type { Registry } from "../core/storage/registry";
import { AppError, type RepositoryProvider, type Source } from "../shared/contracts";

const source: Source = {
  id: "fixture-101",
  originalUrl: "https://github.com/fixture/skills",
  canonicalUrl: "https://github.com/fixture/skills",
  defaultBranch: "main",
  name: "skills",
  owner: "fixture",
  description: "Fixture repository for the desktop journey",
  topics: ["agents", "skills"],
  archived: false,
  notifyNewSkills: false,
  lastSuccessfulCheck: null,
  lastCommit: null,
  nextCheck: null,
  lastError: null,
};

export class FixtureRepositoryProvider implements RepositoryProvider {
  private generation = 0;
  constructor(private registry: Registry, private roots: AppRoots) {}
  async search(query: string) {
    if (!query.trim()) throw new AppError("invalid_input", "Enter a repository search");
    this.registry.saveSource(this.registry.getSource(source.id) ?? source);
    return { sources: [this.registry.getSource(source.id)!] };
  }
  async inspect(url: string) {
    if (url !== source.canonicalUrl) throw new AppError("not_found", "Fixture repository not found");
    this.registry.saveSource(this.registry.getSource(source.id) ?? source);
    return this.registry.getSource(source.id)!;
  }
  async snapshot(sourceId: string) {
    if (sourceId !== source.id) throw new AppError("not_found", "Fixture repository not found");
    const generation = this.generation++;
    const commit = (generation === 0 ? "a" : "b").repeat(40);
    const revisionId = `${source.id}:${commit}`;
    const snapshotPath = `fixture/${commit}`;
    const root = join(this.roots.snapshots, snapshotPath);
    if (!existsSync(root)) {
      const skill = join(root, "skills/format-answer");
      mkdirSync(join(skill, "references"), { recursive: true, mode: 0o700 });
      writeFileSync(join(skill, "SKILL.md"), `---\nname: format-answer\ndescription: Format answers with a consistent heading\n---\n\nUse the bundled style reference.${generation > 0 ? " Keep the result brief." : ""}\n`, { mode: 0o600 });
      writeFileSync(join(skill, "references/style.md"), "Use the heading: Result\n", { mode: 0o600 });
      if (generation > 0) {
        const added = join(root, "skills/new-helper");
        mkdirSync(added, { recursive: true, mode: 0o700 });
        writeFileSync(join(added, "SKILL.md"), "---\nname: new-helper\ndescription: A newly discovered fixture skill\n---\n", { mode: 0o600 });
      }
    }
    if (!this.registry.getRevision(revisionId)) this.registry.saveRevision({ id: revisionId, sourceId, origin: "source", commit, snapshotPath, fingerprint: fingerprint(root), valid: true, createdAt: Date.now() + generation });
    const current = this.registry.getSource(sourceId) ?? source;
    this.registry.saveSource({ ...current, lastCommit: commit });
    return { revision: this.registry.getRevision(revisionId)!, root, skillPath: "." };
  }
}
