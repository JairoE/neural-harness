import { readFileSync } from "node:fs";
import { AppError, type SkillCatalog } from "../../shared/contracts";
import { fingerprint, snapshotFiles } from "../filesystem/fingerprints";
import { containedPath } from "../filesystem/paths";
import type { AppRoots } from "../filesystem/roots";
import type { Registry } from "../storage/registry";
import { indexSnapshot } from "./indexer";

function escape(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function text(buffer: Buffer) {
  return buffer.length <= 256 * 1024 && !buffer.includes(0)
    ? buffer.toString("utf8")
    : undefined;
}

export class CatalogService implements SkillCatalog {
  constructor(
    private registry: Registry,
    private roots: AppRoots,
  ) {}

  async index(snapshotId: string) {
    const revision = this.registry.getRevision(snapshotId);
    if (!revision || !revision.valid)
      throw new AppError("not_found", "Snapshot revision not found");
    const root = containedPath(this.roots.snapshots, revision.snapshotPath);
    if (fingerprint(root) !== revision.fingerprint)
      throw new AppError("conflict", "Stored snapshot changed unexpectedly");
    const indexed = indexSnapshot(root, revision.sourceId);
    const current = new Set(indexed.map((skill) => skill.key));
    const source = this.registry.getSource(revision.sourceId);
    this.registry.transaction(() => {
      for (const skill of this.registry
        .listSkills()
        .filter((item) => item.sourceId === revision.sourceId))
        if (!current.has(skill.key))
          this.registry.saveSkill({ ...skill, status: "removed" });
      indexed.forEach((skill) => this.registry.saveSkill(skill));
      if (source)
        this.registry.saveSource({ ...source, catalogBaseline: true });
    });
    return indexed;
  }

  list(filter = "") {
    const query = filter.trim().toLowerCase();
    return this.registry
      .listSkills()
      .filter((skill) =>
        query
          ? [skill.name, skill.description, skill.path]
              .join(" ")
              .toLowerCase()
              .includes(query)
          : true,
      )
      .sort((a, b) => a.path.localeCompare(b.path));
  }

  detail(skillKey: string) {
    const skill = this.registry.getSkill(skillKey);
    if (!skill) throw new AppError("not_found", "Skill not found");
    return skill;
  }

  async compareRevisions(skillKey: string, fromId: string, toId: string) {
    const skill = this.detail(skillKey);
    const from = this.registry.getRevision(fromId);
    const to = this.registry.getRevision(toId);
    if (
      !from ||
      !to ||
      from.sourceId !== skill.sourceId ||
      to.sourceId !== skill.sourceId
    )
      throw new AppError("not_found", "Comparable revisions not found");
    const fromRoot = containedPath(this.roots.snapshots, from.snapshotPath);
    const toRoot = containedPath(this.roots.snapshots, to.snapshotPath);
    if (
      fingerprint(fromRoot) !== from.fingerprint ||
      fingerprint(toRoot) !== to.fingerprint
    )
      throw new AppError("conflict", "Stored snapshot changed unexpectedly");
    const fromPaths = new Set(snapshotFiles(fromRoot));
    const toPaths = new Set(snapshotFiles(toRoot));
    const paths = [...new Set([...fromPaths, ...toPaths])].sort();
    const sections: string[] = [];
    let bytes = 0;
    for (const path of paths) {
      const oldBuffer = fromPaths.has(path)
        ? readFileSync(containedPath(fromRoot, path))
        : undefined;
      const newBuffer = toPaths.has(path)
        ? readFileSync(containedPath(toRoot, path))
        : undefined;
      if (oldBuffer && newBuffer && oldBuffer.equals(newBuffer)) continue;
      const oldText = oldBuffer ? text(oldBuffer) : "";
      const newText = newBuffer ? text(newBuffer) : "";
      let section = `--- a/${escape(path)}\n+++ b/${escape(path)}\n`;
      if (oldText === undefined || newText === undefined)
        section += "Binary or large file changed\n";
      else {
        if (oldText)
          section += oldText
            .split("\n")
            .map((line) => `-${escape(line)}`)
            .join("\n");
        if (oldText && newText) section += "\n";
        if (newText)
          section += newText
            .split("\n")
            .map((line) => `+${escape(line)}`)
            .join("\n");
        section += "\n";
      }
      bytes += Buffer.byteLength(section);
      if (bytes > 1024 * 1024)
        throw new AppError("unsupported", "Revision diff is too large");
      sections.push(section);
    }
    return sections.join("\n");
  }

  follow(sourceId: string, notifyNewSkills: boolean) {
    const source = this.registry.getSource(sourceId);
    if (!source) throw new AppError("not_found", "Repository source not found");
    this.registry.saveSource({ ...source, notifyNewSkills });
  }
}
