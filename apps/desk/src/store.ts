import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  type AskLine,
  defaultSettings,
  type FileRef,
  Handled,
  type LogKind,
  type LogLine,
  type Pretend,
  type ProofKind,
  type ReportLine,
  Run,
  readOldKind,
  readOldNamed,
  Settings,
  type SettingsPatch,
} from "@spot/core";

/*
 * The desk's records (design section 6): `desk.db` in the home folder.
 *
 * - `runs`: one row a run; `body` is the whole `Run` as JSON, `session` the agent's session id,
 *   `memo` what the desk keeps to carry the run on (`RunMemo`, as JSON).
 * - `run_log`: a run's log lines, numbered from 1 by `seq`.
 * - `asks`: the "ask my agent" transcript of a task, numbered by `seq`; `session`, `agent` and
 *   `folder` are kept on the lines the agent wrote, so the next question carries the session on.
 * - `settings`: one row a key of `Settings`, the value as JSON.
 * - `handled` (unit S16): the tasks I sent back or passed on, and (unit S19) those I finished by
 *   hand, one row a task (`Handled`; `artifact` as JSON). A `desk.db` made before has none: the
 *   table is made empty when it opens, and one from before S19 is given its two new columns.
 */

const schema = `
  CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    state TEXT NOT NULL,
    session TEXT,
    body TEXT NOT NULL,
    memo TEXT NOT NULL DEFAULT '{}',
    started_at TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS runs_task ON runs (task_id);
  CREATE TABLE IF NOT EXISTS run_log (
    run_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    at TEXT NOT NULL,
    kind TEXT NOT NULL,
    text TEXT NOT NULL,
    PRIMARY KEY (run_id, seq)
  );
  CREATE TABLE IF NOT EXISTS asks (
    task_id TEXT NOT NULL,
    seq INTEGER NOT NULL,
    at TEXT NOT NULL,
    who TEXT NOT NULL,
    text TEXT NOT NULL,
    open INTEGER NOT NULL,
    session TEXT,
    agent TEXT,
    folder TEXT,
    PRIMARY KEY (task_id, seq)
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS handled (
    task_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    from_id TEXT NOT NULL,
    what TEXT NOT NULL,
    to_id TEXT,
    reason TEXT,
    at TEXT NOT NULL,
    summary TEXT,
    artifact TEXT,
    via TEXT
  );
`;

/** Columns added after a table was first made (a `desk.db` from an earlier version). */
const added: [table: string, column: string, definition: string][] = [
  ["runs", "memo", "TEXT NOT NULL DEFAULT '{}'"],
  ["asks", "agent", "TEXT"],
  ["asks", "folder", "TEXT"],
  ["handled", "summary", "TEXT"],
  ["handled", "artifact", "TEXT"],
  ["handled", "via", "TEXT"],
];

const keys = Object.keys(Settings.shape) as (keyof Settings)[];

/** What the desk keeps of a run besides the `Run`, to carry it on. */
export type RunMemo = {
  /** The prompt as the receiver left it (the task's `runPrompt`). */
  prompt: string;
  /** The first message the agent was given. */
  message: string;
  /** The model chosen (null: the agent's default); the `Run`'s is the one the agent named. */
  model: string | null;
  /** The proofs The Definition of Done asks for. */
  kinds: ProofKind[];
  /** Tools granted after refusals. */
  allow: string[];
  extraDirs: string[];
  /** The lines of the last `SPOT: done` that hand something back, for checking them again. */
  named: ReportLine[] | null;
  /** False while the hub has not been told the run's latest state. */
  synced: boolean;
  /** Inputs were dropped, past 500 (unit S17). */
  inputsCut: boolean;
  /** The files handed back, as the hub keeps them: for the receipt when the hub is away. */
  handed: FileRef[];
  /**
   * When the sender last returned the work for changes, as the hub's `returned` event has it (unit
   * S22): that return has reopened the run, and does not again. Null before any.
   */
  returnedAt: string | null;
  /**
   * Seed mode (unit S23): the run's own clock, kept for a run started with `x-spot-at` or pretend
   * figures. Left out otherwise, and on runs kept before.
   */
  seed?: SeedClock;
};

/** One turn of a seeded run, as its clock keeps it. */
export type SeedTurn = {
  /** When it began: the time its request gave, else the time it was begun. */
  at: string;
  /** Its first log line, and its last once it has ended (null while it goes). */
  from: number;
  to: number | null;
  /**
   * A pretend turn: begun by a seeded request on a run with pretend figures (or carrying one on).
   * Its lines are spread over its share of the pretend work. Others keep the times they had.
   */
  pretend: boolean;
  /** Stopped by the person at this time: it ends there. */
  stoppedAt: string | null;
  /** A turn that is not pretend: when it ended. */
  endedAt: string | null;
};

/** The clock of a seeded run (unit S23). */
export type SeedClock = {
  /** The pretend figures it was started with, or null (its times alone are seeded). */
  pretend: Pretend | null;
  turns: SeedTurn[];
  /** The messages said while a turn worked: the input's place in the run's inputs, its line's seq. */
  said: { input: number; seq: number }[];
  /** What turns that are not pretend measured (ms): added to the pretend work. */
  realMs: number;
  /** The agent's own totals when the last pretend turn ended: what it reports after is added. */
  base: { tokensIn: number; tokensOut: number; costUsd: number };
};

export type RunRecord = { run: Run; session: string | null; memo: RunMemo };

/** Where an ask's session is, to carry it on. */
export type AskSession = { session: string; agent: string; folder: string };

const nowIso = () => new Date().toISOString();

export class Store {
  readonly db: DatabaseSync;

  constructor(home: string) {
    mkdirSync(home, { recursive: true });
    this.db = new DatabaseSync(join(home, "desk.db"));
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(schema);
    for (const [table, column, definition] of added) {
      const columns = this.db.prepare(`PRAGMA table_info(${table})`).all();
      if (!columns.some((row) => row.name === column)) {
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
      }
    }
  }

  close(): void {
    if (this.db.isOpen) this.db.close();
  }

  // ── settings ──────────────────────────────────────────────────────────────

  /** The settings: what was saved, and the defaults of section 6 for the rest. */
  settings(): Settings {
    const settings = defaultSettings();
    const rows = this.db.prepare("SELECT key, value FROM settings").all();
    for (const row of rows) {
      const key = String(row.key) as keyof Settings;
      if (!keys.includes(key)) continue;
      // A value that no longer fits (say, written by another version) falls back to the default.
      const value = Settings.shape[key].safeParse(JSON.parse(String(row.value)));
      if (value.success) Object.assign(settings, { [key]: value.data });
    }
    return settings;
  }

  /** Saves the keys given; the patch has been checked already. */
  patchSettings(patch: SettingsPatch): Settings {
    const put = this.db.prepare(
      "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
    );
    for (const key of keys) {
      const value = patch[key];
      if (value !== undefined) put.run(key, JSON.stringify(value));
    }
    return this.settings();
  }

  // ── runs ──────────────────────────────────────────────────────────────────

  putRun(record: RunRecord): void {
    const { run, session, memo } = record;
    this.db
      .prepare(
        `INSERT INTO runs (id, task_id, state, session, body, memo, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (id) DO UPDATE SET state = excluded.state, session = excluded.session,
           body = excluded.body, memo = excluded.memo`,
      )
      .run(
        run.id,
        run.taskId,
        run.state,
        session,
        JSON.stringify(run),
        JSON.stringify(memo),
        run.startedAt,
      );
  }

  run(id: string): RunRecord | null {
    const row = this.db.prepare("SELECT * FROM runs WHERE id = ?").get(id);
    return row ? toRecord(row) : null;
  }

  /** Every run, newest first. */
  runs(): RunRecord[] {
    return this.db
      .prepare("SELECT * FROM runs ORDER BY started_at DESC, rowid DESC")
      .all()
      .map(toRecord);
  }

  /** The seq of a run's last log line; 0 before any. */
  lastSeq(runId: string): number {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM run_log WHERE run_id = ?")
      .get(runId);
    return Number(row?.seq ?? 0);
  }

  /** Adds a line to a run's log, numbered after the last; `at` is now unless given. */
  addLog(runId: string, kind: LogKind, text: string, at: string = nowIso()): LogLine {
    const line: LogLine = { seq: this.lastSeq(runId) + 1, at, kind, text };
    this.db
      .prepare("INSERT INTO run_log (run_id, seq, at, kind, text) VALUES (?, ?, ?, ?, ?)")
      .run(runId, line.seq, line.at, line.kind, line.text);
    return line;
  }

  /** Gives lines of a run's log new times (seed mode, unit S23: spread over a pretend turn). */
  retimeLog(runId: string, times: { seq: number; at: string }[]): void {
    const update = this.db.prepare("UPDATE run_log SET at = ? WHERE run_id = ? AND seq = ?");
    for (const { seq, at } of times) update.run(at, runId, seq);
  }

  /** A run's log lines after `after`, in order. */
  log(runId: string, after = 0): LogLine[] {
    return this.db
      .prepare("SELECT seq, at, kind, text FROM run_log WHERE run_id = ? AND seq > ? ORDER BY seq")
      .all(runId, after)
      .map((row) => ({
        seq: Number(row.seq),
        at: String(row.at),
        kind: String(row.kind) as LogKind,
        text: String(row.text),
      }));
  }

  // ── asks ──────────────────────────────────────────────────────────────────

  /** A task's ask transcript, in order. */
  asks(taskId: string): AskLine[] {
    return this.db
      .prepare("SELECT seq, at, who, text, open FROM asks WHERE task_id = ? ORDER BY seq")
      .all(taskId)
      .map((row) => ({
        seq: Number(row.seq),
        at: String(row.at),
        who: String(row.who) === "agent" ? "agent" : "me",
        text: String(row.text),
        open: Number(row.open) === 1,
      }));
  }

  /** Adds a line to a task's transcript, numbered after the last. */
  addAsk(taskId: string, who: AskLine["who"], text: string, open: boolean): AskLine {
    const row = this.db
      .prepare("SELECT COALESCE(MAX(seq), 0) AS seq FROM asks WHERE task_id = ?")
      .get(taskId);
    const line: AskLine = { seq: Number(row?.seq ?? 0) + 1, at: nowIso(), who, text, open };
    this.db
      .prepare("INSERT INTO asks (task_id, seq, at, who, text, open) VALUES (?, ?, ?, ?, ?, ?)")
      .run(taskId, line.seq, line.at, line.who, line.text, open ? 1 : 0);
    return line;
  }

  /** Changes a line's text and whether it is still being written; keeps the agent's session. */
  updateAsk(taskId: string, line: AskLine, session: AskSession | null): void {
    this.db
      .prepare(
        `UPDATE asks SET text = ?, open = ?, session = COALESCE(?, session),
           agent = COALESCE(?, agent), folder = COALESCE(?, folder) WHERE task_id = ? AND seq = ?`,
      )
      .run(
        line.text,
        line.open ? 1 : 0,
        session?.session ?? null,
        session?.agent ?? null,
        session?.folder ?? null,
        taskId,
        line.seq,
      );
  }

  /** The session of the agent's last answer about the task, if it gave one. */
  askSession(taskId: string): AskSession | null {
    const row = this.db
      .prepare(
        "SELECT session, agent, folder FROM asks WHERE task_id = ? AND session IS NOT NULL ORDER BY seq DESC LIMIT 1",
      )
      .get(taskId);
    if (!row) return null;
    return { session: String(row.session), agent: String(row.agent), folder: String(row.folder) };
  }

  // ── handled: the tasks I sent back or passed on ──────────────────────────

  /** Keeps what I did with a task, in place of what I did with it before. */
  putHandled(record: Handled): void {
    this.db
      .prepare(
        `INSERT INTO handled (task_id, title, from_id, what, to_id, reason, at, summary, artifact, via)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT (task_id) DO UPDATE SET title = excluded.title, from_id = excluded.from_id,
           what = excluded.what, to_id = excluded.to_id, reason = excluded.reason, at = excluded.at,
           summary = excluded.summary, artifact = excluded.artifact, via = excluded.via`,
      )
      .run(
        record.taskId,
        record.title,
        record.from,
        record.what,
        record.to,
        record.reason,
        record.at,
        record.summary,
        record.artifact === null ? null : JSON.stringify(record.artifact),
        JSON.stringify(record.via),
      );
  }

  /**
   * Every task I sent back, passed on or finished by hand, newest first. A row that no longer reads
   * is left out.
   */
  handled(): Handled[] {
    return this.db
      .prepare("SELECT * FROM handled ORDER BY at DESC, rowid DESC")
      .all()
      .flatMap((row) => {
        const record = Handled.safeParse({
          taskId: row.task_id,
          title: row.title,
          from: row.from_id,
          what: row.what,
          to: row.to_id ?? null,
          reason: row.reason ?? null,
          summary: row.summary ?? null,
          artifact: typeof row.artifact === "string" ? readJson(row.artifact) : null,
          // Kept before unit S31: none.
          via: typeof row.via === "string" ? (readJson(row.via) ?? []) : [],
          at: row.at,
        });
        return record.success ? [record.data] : [];
      });
  }

  /** Lets the record of a task go (it is live with me again). Returns whether there was one. */
  dropHandled(taskId: string): boolean {
    return this.db.prepare("DELETE FROM handled WHERE task_id = ?").run(taskId).changes > 0;
  }

  /** Lines left open when the desk last stopped are closed: nobody is writing them now. */
  closeOpenAsks(): void {
    this.db.exec("UPDATE asks SET open = 0 WHERE open = 1");
  }
}

/** JSON kept in a column, or null when it no longer reads. */
function readJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function toRecord(row: Record<string, unknown>): RunRecord {
  const memo = JSON.parse(String(row.memo ?? "{}")) as Partial<RunMemo>;
  return {
    run: Run.parse(JSON.parse(String(row.body))),
    session: row.session === null || row.session === undefined ? null : String(row.session),
    memo: {
      prompt: memo.prompt ?? "",
      message: memo.message ?? "",
      model: memo.model ?? null,
      // Kinds and lines kept before unit S27 read as they are named now (old-kinds.ts).
      kinds: (memo.kinds ?? []).map((kind) => String(readOldKind(kind))),
      allow: memo.allow ?? [],
      extraDirs: memo.extraDirs ?? [],
      named: readOldNamed(memo.named ?? null),
      synced: memo.synced ?? true,
      inputsCut: memo.inputsCut ?? false,
      handed: memo.handed ?? [],
      returnedAt: memo.returnedAt ?? null,
      ...(memo.seed ? { seed: memo.seed } : {}),
    },
  };
}
