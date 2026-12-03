import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { defaultSettings, Settings, type SettingsPatch } from "@spot/core";

/*
 * The desk's records (design section 6): `desk.db` in the home folder.
 *
 * - `runs`: one row a run; `body` is the whole `Run` as JSON, `session` the agent's session id.
 * - `run_log`: a run's log lines, numbered from 1 by `seq`.
 * - `asks`: the "ask my agent" transcript of a task, numbered by `seq`; `session` is the agent's
 *   session id, kept on the lines the agent wrote.
 * - `settings`: one row a key of `Settings`, the value as JSON.
 *
 * Runs, log lines and asks are used from unit S3 on.
 */

const schema = `
  CREATE TABLE IF NOT EXISTS runs (
    id TEXT PRIMARY KEY,
    task_id TEXT NOT NULL,
    state TEXT NOT NULL,
    session TEXT,
    body TEXT NOT NULL,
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
    PRIMARY KEY (task_id, seq)
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

const keys = Object.keys(Settings.shape) as (keyof Settings)[];

export class Store {
  readonly db: DatabaseSync;

  constructor(home: string) {
    mkdirSync(home, { recursive: true });
    this.db = new DatabaseSync(join(home, "desk.db"));
    this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
    this.db.exec(schema);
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
}
