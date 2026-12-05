import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { type Avatar, askOf, type FileRef, lastStart, type Person, Task } from "@spot/core";

/*
 * The hub's records (design section 5): `hub.db` in the home folder, file bytes at `files/<id>`.
 * A task is kept whole as JSON in `body`; the other columns are there to find it.
 */

const schema = `
  CREATE TABLE IF NOT EXISTS people (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    name_key TEXT NOT NULL UNIQUE,
    avatar TEXT NOT NULL,
    token_hash TEXT NOT NULL UNIQUE,
    joined_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY,
    from_id TEXT NOT NULL,
    to_id TEXT NOT NULL,
    status TEXT NOT NULL,
    body TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS tasks_from ON tasks (from_id);
  CREATE INDEX IF NOT EXISTS tasks_to ON tasks (to_id);
  CREATE TABLE IF NOT EXISTS files (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    size INTEGER NOT NULL,
    mime TEXT NOT NULL,
    by_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  );
`;

/** Names are unique on a hub without regard to case. */
export const nameKey = (name: string): string => name.normalize("NFC").toLowerCase();

type Row = Record<string, unknown>;

const toPerson = (row: Row): Person => ({
  id: String(row.id),
  name: String(row.name),
  avatar: JSON.parse(String(row.avatar)) as Avatar,
  joinedAt: String(row.joined_at),
});

/**
 * A task as kept. One kept before unit S12 has no usage, agent or note in its result (the schema's
 * defaults fill them) and no times: those are its last start and its last change. One that does not
 * fit the schema at all is given as it was kept.
 */
export function readTask(body: string): Task {
  const kept = JSON.parse(body) as Task;
  const result = kept.result as Partial<NonNullable<Task["result"]>> | null;
  const filled =
    result && (result.startedAt === undefined || result.endedAt === undefined)
      ? {
          ...kept,
          result: {
            ...result,
            startedAt: result.startedAt ?? lastStart(kept),
            endedAt: result.endedAt ?? kept.updatedAt,
          },
        }
      : kept;
  const parsed = Task.safeParse(filled);
  return parsed.success ? parsed.data : kept;
}

const toTask = (row: Row): Task => readTask(String(row.body));

const toFile = (row: Row): FileRef => ({
  id: String(row.id),
  name: String(row.name),
  size: Number(row.size),
  mime: String(row.mime),
});

export class Store {
  readonly db: DatabaseSync;
  readonly filesDir: string;

  constructor(home: string) {
    this.filesDir = join(home, "files");
    mkdirSync(this.filesDir, { recursive: true });
    this.db = new DatabaseSync(join(home, "hub.db"));
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(schema);
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }

  // ── people ────────────────────────────────────────────────────────────────

  addPerson(person: Person, tokenHash: string): void {
    this.db
      .prepare(
        "INSERT INTO people (id, name, name_key, avatar, token_hash, joined_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(
        person.id,
        person.name,
        nameKey(person.name),
        JSON.stringify(person.avatar),
        tokenHash,
        person.joinedAt,
      );
  }

  updatePerson(person: Person): void {
    this.db
      .prepare("UPDATE people SET name = ?, name_key = ?, avatar = ? WHERE id = ?")
      .run(person.name, nameKey(person.name), JSON.stringify(person.avatar), person.id);
  }

  /** The id of whoever holds this name, in any case, or null. */
  nameHolder(name: string): string | null {
    const row = this.db.prepare("SELECT id FROM people WHERE name_key = ?").get(nameKey(name));
    return row ? String(row.id) : null;
  }

  person(id: string): Person | null {
    const row = this.db.prepare("SELECT * FROM people WHERE id = ?").get(id);
    return row ? toPerson(row) : null;
  }

  personByTokenHash(tokenHash: string): Person | null {
    const row = this.db.prepare("SELECT * FROM people WHERE token_hash = ?").get(tokenHash);
    return row ? toPerson(row) : null;
  }

  people(): Person[] {
    return this.db.prepare("SELECT * FROM people ORDER BY joined_at, rowid").all().map(toPerson);
  }

  // ── tasks ─────────────────────────────────────────────────────────────────

  /** Adds the task, or replaces the one with its id (who it is with too: a task may be passed on). */
  saveTask(task: Task): void {
    this.db
      .prepare(
        `INSERT INTO tasks (id, from_id, to_id, status, body, updated_at) VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET to_id = excluded.to_id, status = excluded.status,
           body = excluded.body, updated_at = excluded.updated_at`,
      )
      .run(task.id, task.from, task.to, task.status, JSON.stringify(task), task.updatedAt);
  }

  task(id: string): Task | null {
    const row = this.db.prepare("SELECT body FROM tasks WHERE id = ?").get(id);
    return row ? toTask(row) : null;
  }

  /** Every task the person sent or received, newest first. */
  tasksOf(personId: string): Task[] {
    return this.db
      .prepare(
        `SELECT body FROM tasks WHERE from_id = ? OR to_id = ?
         ORDER BY json_extract(body, '$.createdAt') DESC, rowid DESC`,
      )
      .all(personId, personId)
      .map(toTask);
  }

  /** Every task on the hub, for the counts of Prompt metrics (unit S35). */
  allTasks(): Task[] {
    return this.db.prepare("SELECT body FROM tasks ORDER BY rowid").all().map(toTask);
  }

  // ── files ─────────────────────────────────────────────────────────────────

  filePath(id: string): string {
    return join(this.filesDir, id);
  }

  addFile(file: FileRef, bytes: Buffer, byId: string, createdAt: string): void {
    writeFileSync(this.filePath(file.id), bytes);
    this.db
      .prepare(
        "INSERT INTO files (id, name, size, mime, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .run(file.id, file.name, file.size, file.mime, byId, createdAt);
  }

  /** The file, who uploaded it and when (unit S31), or null. */
  file(id: string): { file: FileRef; byId: string; at: string } | null {
    const row = this.db.prepare("SELECT * FROM files WHERE id = ?").get(id);
    return row ? { file: toFile(row), byId: String(row.by_id), at: String(row.created_at) } : null;
  }

  readFile(id: string): Buffer {
    return readFileSync(this.filePath(id));
  }

  /**
   * May the person read the file? The uploader may, and so may both people of any task that
   * lists it in `files` or in `result.proofs`.
   */
  canRead(fileId: string, personId: string): boolean {
    const found = this.file(fileId);
    if (!found) return false;
    if (found.byId === personId) return true;
    const rows = this.db
      .prepare("SELECT body FROM tasks WHERE (from_id = ? OR to_id = ?) AND instr(body, ?) > 0")
      .all(personId, personId, fileId);
    return rows
      .map(toTask)
      .some(
        (task) =>
          task.files.some((file) => file.id === fileId) ||
          (task.result?.proofs ?? []).some(
            (proof) => askOf(proof) === "file" && proof.value === fileId,
          ),
      );
  }
}
