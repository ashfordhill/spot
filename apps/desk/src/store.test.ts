import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Store } from "./store.ts";

/* desk.db as an earlier version of the desk left it. */

let home: string;
beforeEach(() => {
  home = mkdtempSync(join(tmpdir(), "spot-store-test-"));
});
afterEach(() => rmSync(home, { recursive: true, force: true }));

describe("a run kept before unit S12", () => {
  it("still loads, with no usage", () => {
    new Store(home).close();
    const old = {
      id: "run-old",
      taskId: "task-old",
      title: "Add the health endpoint",
      from: "bob",
      folder: "/work",
      agent: "claude-code",
      model: "claude-haiku-5-5",
      permission: "edits",
      state: "done",
      question: null,
      denied: [],
      proofs: [{ kind: "file", value: "file-1", ok: true }],
      summary: "Added it.",
      error: null,
      costUsd: 0.06,
      startedAt: "2026-12-02T10:01:00.000Z",
      endedAt: "2026-12-02T10:15:00.000Z",
    };
    const db = new DatabaseSync(join(home, "desk.db"));
    db.prepare(
      "INSERT INTO runs (id, task_id, state, session, body, memo, started_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
    ).run(old.id, old.taskId, old.state, "s-1", JSON.stringify(old), "{}", old.startedAt);
    db.close();

    const store = new Store(home);
    const record = store.run("run-old");
    store.close();
    expect(record?.run).toEqual({
      ...old,
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      // Kept before inputs were (unit S17): none, and none cut.
      inputs: [],
      // Kept before unit S21: it came to its state when it ended.
      since: "2026-12-02T10:15:00.000Z",
      // Kept before unit S27: a file was handed back as a file, and was checked.
      proofs: [{ kind: "file", value: "file-1", ok: true, ask: "file", checked: true }],
    });
    expect(record?.memo).toMatchObject({ inputsCut: false, handed: [] });
  });
});

describe("handled: the tasks I sent back or passed on (unit S16)", () => {
  it("a desk.db made before has none, and keeps them once it has", () => {
    // The tables as they were before unit S16: no `handled`.
    const db = new DatabaseSync(join(home, "desk.db"));
    db.exec(`
      CREATE TABLE runs (id TEXT PRIMARY KEY, task_id TEXT NOT NULL, state TEXT NOT NULL,
        session TEXT, body TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '{}', started_at TEXT NOT NULL);
      CREATE TABLE run_log (run_id TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL,
        kind TEXT NOT NULL, text TEXT NOT NULL, PRIMARY KEY (run_id, seq));
      CREATE TABLE asks (task_id TEXT NOT NULL, seq INTEGER NOT NULL, at TEXT NOT NULL,
        who TEXT NOT NULL, text TEXT NOT NULL, open INTEGER NOT NULL, session TEXT, agent TEXT,
        folder TEXT, PRIMARY KEY (task_id, seq));
      CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    `);
    db.close();

    const store = new Store(home);
    expect(store.handled()).toEqual([]);
    const back = {
      taskId: "t-1",
      title: "Clean up the old feature flags",
      from: "bob",
      what: "sent-back" as const,
      to: null,
      via: [],
      reason: "Which flags? Name them.",
      summary: null,
      artifact: null,
      at: "2026-12-03T14:05:00.000Z",
    };
    const passed = {
      taskId: "t-2",
      title: "Bump the SDK to 4.2",
      from: "mo",
      what: "forwarded" as const,
      to: "priya",
      via: ["bob"],
      reason: null,
      summary: null,
      artifact: null,
      at: "2026-12-03T15:00:00.000Z",
    };
    store.putHandled(back);
    store.putHandled(passed);
    store.close();

    // Kept: newest first.
    const again = new Store(home);
    expect(again.handled()).toEqual([passed, back]);
    // Done again: the later record takes the place of the first.
    again.putHandled({
      ...back,
      what: "forwarded",
      to: "mo",
      via: [],
      reason: null,
      at: "2026-12-03T16:00:00.000Z",
    });
    expect(again.handled().map((h) => [h.taskId, h.what])).toEqual([
      ["t-1", "forwarded"],
      ["t-2", "forwarded"],
    ]);
    expect(again.dropHandled("t-1")).toBe(true);
    expect(again.dropHandled("t-1")).toBe(false);
    expect(again.handled()).toEqual([passed]);
    again.close();
  });
});

describe("handled: a task I finished by hand (unit S19)", () => {
  it("a desk.db from unit S16 gets the two new columns; its records read with none", () => {
    const db = new DatabaseSync(join(home, "desk.db"));
    db.exec(`
      CREATE TABLE handled (task_id TEXT PRIMARY KEY, title TEXT NOT NULL, from_id TEXT NOT NULL,
        what TEXT NOT NULL, to_id TEXT, reason TEXT, at TEXT NOT NULL);
      INSERT INTO handled VALUES ('t-1', 'Clean up the flags', 'bob', 'sent-back', NULL,
        'Which flags?', '2026-12-03T14:05:00.000Z');
    `);
    db.close();

    const store = new Store(home);
    expect(store.handled()).toEqual([
      {
        taskId: "t-1",
        title: "Clean up the flags",
        from: "bob",
        what: "sent-back",
        to: null,
        // Kept before unit S31: nobody it went through before me.
        via: [],
        reason: "Which flags?",
        summary: null,
        artifact: null,
        at: "2026-12-03T14:05:00.000Z",
      },
    ]);
    const byHand = {
      taskId: "t-2",
      title: "Merge the hotfix branch",
      from: "ash",
      what: "by-hand" as const,
      to: null,
      via: [],
      reason: null,
      summary: "Merged after the checks passed.",
      artifact: {
        kind: "link",
        value: "https://git.example.test/pull/482",
        ok: true,
        ask: "link" as const,
        label: "Link",
        checked: true,
      },
      at: "2026-12-03T16:00:00.000Z",
    };
    store.putHandled(byHand);
    store.close();
    const again = new Store(home);
    expect(again.handled()[0]).toEqual(byHand);
    again.close();
  });
});
