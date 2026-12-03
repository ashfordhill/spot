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
    });
  });
});
