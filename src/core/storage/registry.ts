import type { PreviewRecord } from "../previews/types";
import type {
  Source,
  Skill,
  Revision,
  SkillState,
  Installation,
  Operation,
  Activity,
  Settings,
} from "../../shared/contracts";
import type { AppRoots } from "../filesystem/roots";
import { openDatabase } from "./database";
import { containedEntryPath, containedPath } from "../filesystem/paths";
import { isAbsolute, join, relative } from "node:path";
import { realpathSync } from "node:fs";
type Table =
  | "sources"
  | "skills"
  | "revisions"
  | "skill_state"
  | "installations"
  | "operations"
  | "previews"
  | "activity"
  | "settings";
export class Registry {
  readonly db;
  constructor(readonly roots: AppRoots) {
    this.db = openDatabase(roots);
  }
  close() {
    this.db.close();
  }
  schemaVersion() {
    return this.db.pragma("user_version", { simple: true });
  }
  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }
  private one<T>(
    table: Table,
    column: string,
    id: string | number,
  ): T | undefined {
    const row = this.db
      .prepare(`SELECT data FROM ${table} WHERE ${column} = ?`)
      .get(id) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as T) : undefined;
  }
  private all<T>(table: Table): T[] {
    return (
      this.db.prepare(`SELECT data FROM ${table}`).all() as { data: string }[]
    ).map((row) => JSON.parse(row.data) as T);
  }
  saveSource(v: Source) {
    this.db
      .prepare(
        "INSERT INTO sources VALUES (?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      )
      .run(v.id, JSON.stringify(v));
  }
  getSource(id: string) {
    return this.one<Source>("sources", "id", id);
  }
  listSources() {
    return this.all<Source>("sources");
  }
  saveRepositorySearch(
    query: string,
    page: number,
    value: { sources: Source[]; cursor?: string },
  ) {
    this.db
      .prepare(
        "INSERT INTO repository_search_cache VALUES (?,?,?) ON CONFLICT(query,page) DO UPDATE SET data=excluded.data",
      )
      .run(query, page, JSON.stringify(value));
  }
  getRepositorySearch(query: string, page: number) {
    const row = this.db
      .prepare(
        "SELECT data FROM repository_search_cache WHERE query=? AND page=?",
      )
      .get(query, page) as { data: string } | undefined;
    return row
      ? (JSON.parse(row.data) as { sources: Source[]; cursor?: string })
      : undefined;
  }
  saveSkill(v: Skill) {
    this.db
      .prepare(
        "INSERT INTO skills VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET source_id=excluded.source_id,path=excluded.path,data=excluded.data",
      )
      .run(v.key, v.sourceId, v.path, JSON.stringify(v));
  }
  getSkill(id: string) {
    return this.one<Skill>("skills", "key", id);
  }
  listSkills() {
    return this.all<Skill>("skills");
  }
  private ownedEntry(root: string, path: string, message: string) {
    if (!path || containedPath(root, path) === realpathSync(root))
      throw new Error(message);
  }
  saveRevision(v: Revision) {
    this.ownedEntry(
      this.roots.snapshots,
      v.snapshotPath,
      "Snapshot path must name a directory inside snapshot storage",
    );
    this.db
      .prepare("INSERT INTO revisions VALUES (?,?,?)")
      .run(v.id, v.sourceId, JSON.stringify(v));
  }
  getRevision(id: string) {
    return this.one<Revision>("revisions", "id", id);
  }
  listRevisions() {
    return this.all<Revision>("revisions");
  }
  saveSkillState(v: SkillState) {
    const skill = this.getSkill(v.skillKey),
      revision = this.getRevision(v.activeRevision);
    if (!skill || !revision || skill.sourceId !== revision.sourceId)
      throw new Error("Skill and revision must belong to the same source");
    this.db
      .prepare(
        "INSERT INTO skill_state VALUES (?,?,?) ON CONFLICT(skill_key) DO UPDATE SET active_revision=excluded.active_revision,data=excluded.data",
      )
      .run(v.skillKey, v.activeRevision, JSON.stringify(v));
  }
  getSkillState(id: string) {
    return this.one<SkillState>("skill_state", "skill_key", id);
  }
  saveInstallation(v: Installation) {
    if (v.originalBackup !== null) {
      if (v.originalBackup === ".")
        throw new Error("Original backup must name a file inside backup storage");
      containedEntryPath(this.roots.backups, v.originalBackup);
    }
    this.db
      .prepare(
        "INSERT INTO installations VALUES (?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET skill_key=excluded.skill_key,agent_id=excluded.agent_id,destination=excluded.destination,data=excluded.data",
      )
      .run(v.id, v.skillKey, v.agentId, v.destination, JSON.stringify(v));
  }
  listInstallations() {
    return this.all<Installation>("installations");
  }
  getInstallation(id: string) {
    return this.one<Installation>("installations", "id", id);
  }
  deleteInstallation(id: string) {
    this.db.prepare("DELETE FROM installations WHERE id=?").run(id);
  }
  saveOperation(v: Operation) {
    const stored = {
      ...v,
      changes: v.changes.map((change) => {
        if (change.backup === null) return change;
        const backup = isAbsolute(change.backup)
          ? relative(this.roots.backups, change.backup)
          : change.backup;
        if (!backup || backup === ".")
          throw new Error("Operation backup must name a path inside backup storage");
        containedEntryPath(this.roots.backups, backup);
        return { ...change, backup };
      }),
    };
    this.db
      .prepare(
        "INSERT INTO operations VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET state=excluded.state,data=excluded.data",
      )
      .run(v.id, v.state, JSON.stringify(stored));
  }
  listOperations() {
    return this.all<Operation>("operations").map((operation) => ({
      ...operation,
      changes: operation.changes.map((change) => {
        if (change.backup === null) return change;
        const backup = isAbsolute(change.backup)
          ? relative(this.roots.backups, change.backup)
          : change.backup;
        containedEntryPath(this.roots.backups, backup);
        return { ...change, backup: join(this.roots.backups, backup) };
      }),
    }));
  }
  getOperation(id: string) {
    return this.one<Operation>("operations", "id", id);
  }
  saveActivity(v: Activity) {
    return this.db
      .prepare(
        "INSERT INTO activity VALUES (?,?,?,?,?) ON CONFLICT(change_identity) DO NOTHING",
      )
      .run(v.id, v.sourceId, v.skillKey, v.changeIdentity, JSON.stringify(v))
      .changes > 0;
  }
  listActivity() {
    return this.all<Activity>("activity");
  }
  updateActivity(v: Activity) {
    this.db
      .prepare("UPDATE activity SET data=? WHERE id=?")
      .run(JSON.stringify(v), v.id);
  }
  savePreview(v: PreviewRecord) {
    this.db
      .prepare(
        "INSERT INTO previews VALUES (?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET cache_key=excluded.cache_key,complete=excluded.complete,data=excluded.data",
      )
      .run(
        v.id,
        v.request.skillKey,
        v.request.revisionId,
        v.cacheKey,
        Number(v.status === "complete"),
        JSON.stringify(v),
      );
  }
  getPreview(id: string) {
    return this.one<PreviewRecord>("previews", "id", id);
  }
  findPreview(key: string) {
    const row = this.db
      .prepare(
        "SELECT data FROM previews WHERE cache_key=? AND complete=1 ORDER BY rowid DESC LIMIT 1",
      )
      .get(key) as { data: string } | undefined;
    return row ? (JSON.parse(row.data) as PreviewRecord) : undefined;
  }
  saveSettings(v: Settings) {
    this.db
      .prepare(
        "INSERT INTO settings VALUES (1,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data",
      )
      .run(JSON.stringify(v));
  }
  getSettings() {
    return this.one<Settings>("settings", "id", 1);
  }
}
