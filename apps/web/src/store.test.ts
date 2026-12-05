import type { AskLine, LogLine } from "@spot/core";
import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "./store.ts";
import { ash, bob, deskState, fakeDesk, lady, resetDesk, run, task } from "./testing.ts";

describe("the store", () => {
  beforeEach(() => resetDesk(ash));

  it("takes a state event in place of the state it had", () => {
    const next = deskState(ash, { signals: { inbox: 2, dashboard: 0 } });
    useDesk.getState().take("state", next);
    expect(useDesk.getState().state).toEqual(next);
  });

  it("puts a waiting task sent to me in the inbox, oldest first", () => {
    const first = task({ title: "First" });
    const second = task({ title: "Second", from: lady.id });
    useDesk.getState().take("task", second);
    useDesk.getState().take("task", first);
    expect(useDesk.getState().inbox.map((t) => t.title)).toEqual(["First", "Second"]);
    expect(useDesk.getState().sent).toEqual([]);
  });

  it("takes a task out of the inbox once it is no longer waiting", () => {
    const waiting = task();
    useDesk.getState().take("task", waiting);
    const running = {
      ...waiting,
      status: "running" as const,
      updatedAt: "2026-12-02T11:00:00.000Z",
    };
    useDesk.getState().take("task", running);
    expect(useDesk.getState().inbox).toEqual([]);
  });

  it("keeps my sent tasks newest first, with their latest status, and leaves withdrawn ones out", () => {
    const older = task({ from: ash.id, to: bob.id, title: "Older" });
    const newer = task({ from: ash.id, to: bob.id, title: "Newer" });
    useDesk.getState().take("task", older);
    useDesk.getState().take("task", newer);
    expect(useDesk.getState().sent.map((t) => t.title)).toEqual(["Newer", "Older"]);

    const later = "2026-12-02T12:00:00.000Z";
    useDesk.getState().take("task", { ...older, status: "rejected", updatedAt: later });
    expect(useDesk.getState().sent.map((t) => t.status)).toEqual(["waiting", "rejected"]);

    useDesk.getState().take("task", { ...newer, status: "withdrawn", updatedAt: later });
    expect(useDesk.getState().sent.map((t) => t.title)).toEqual(["Older"]);
  });

  it("puts a task of my own in my inbox, not on Sent (unit S19)", () => {
    const mine = task({ from: ash.id, to: ash.id });
    useDesk.getState().take("task", mine);
    expect(useDesk.getState().inbox).toEqual([mine]);
    expect(useDesk.getState().sent).toEqual([]);
    // Passed on, it is an ordinary task from me: on Sent, out of my inbox.
    const passed = { ...mine, to: bob.id, updatedAt: "2026-12-02T11:00:00.000Z" };
    useDesk.getState().take("task", passed);
    expect(useDesk.getState().inbox).toEqual([]);
    expect(useDesk.getState().sent).toEqual([passed]);
  });

  it("ignores an older copy of a task that arrives late", () => {
    const waiting = task();
    const running = {
      ...waiting,
      status: "running" as const,
      updatedAt: "2026-12-02T11:00:00.000Z",
    };
    useDesk.getState().take("task", running);
    useDesk.getState().take("task", waiting);
    expect(useDesk.getState().inbox).toEqual([]);
  });
});

describe("the store, when the desk's link with the hub comes back", () => {
  beforeEach(() => resetDesk(ash));

  it("reads the boxes again: a task passed on meanwhile is told by no event of its own", async () => {
    const left = task({ title: "Passed on while away" });
    useDesk.setState({ inbox: [left] });
    const calls = fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/extensions": [],
      "GET /api/artifact-kinds": [],
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
    });
    const lost = deskState(ash, { hub: { url: "http://127.0.0.1:4500", connected: false } });
    useDesk.getState().take("state", lost);
    expect(calls).toEqual([]);
    useDesk.getState().take("state", deskState(ash));
    await waitFor(() => expect(useDesk.getState().inbox).toEqual([]));
    expect(calls.map((call) => call.path)).toContain("/api/tasks?box=inbox");
  });

  it("does not read them again for a state that changes nothing of the link", () => {
    const calls = fakeDesk({});
    useDesk.getState().take("state", deskState(ash, { signals: { inbox: 1, dashboard: 0 } }));
    expect(calls).toEqual([]);
  });
});

describe("the store: runs, logs and asking", () => {
  beforeEach(() => resetDesk(ash));

  const line = (seq: number, text = `line ${seq}`): LogLine => ({
    seq,
    at: "2026-12-02T12:00:00.000Z",
    kind: "agent",
    text,
  });
  const frame = () => new Promise((resolve) => setTimeout(resolve, 40));

  it("keeps my runs newest first, each in its latest state", () => {
    const older = run({ startedAt: "2026-12-02T10:00:00.000Z" });
    const newer = run({ startedAt: "2026-12-02T11:00:00.000Z" });
    useDesk.getState().take("run", older);
    useDesk.getState().take("run", newer);
    expect(useDesk.getState().runs.map((r) => r.id)).toEqual([newer.id, older.id]);
    useDesk.getState().take("run", { ...older, state: "done" });
    expect(useDesk.getState().runs.map((r) => r.state)).toEqual(["running", "done"]);
  });

  it("remembers every task heard of, for the run screen", () => {
    const running = task({ status: "running" });
    useDesk.getState().take("task", running);
    expect(useDesk.getState().tasks[running.id]).toEqual(running);
  });

  it("adds log lines only to a log that was opened, each line once and in order", async () => {
    useDesk.getState().take("log", { runId: "r1", line: line(1) });
    await frame();
    expect(useDesk.getState().logs.r1).toBeUndefined();

    // Lines arriving while the log is read are kept, and the read fills in the rest.
    fakeDesk({ "GET /api/runs/r1/log?after=0": [line(1), line(2), line(3)] });
    const loading = useDesk.getState().loadLog("r1");
    useDesk.getState().take("log", { runId: "r1", line: line(3) });
    useDesk.getState().take("log", { runId: "r1", line: line(4) });
    await frame();
    await loading;
    expect(useDesk.getState().logs.r1?.map((l) => l.seq)).toEqual([1, 2, 3, 4]);

    // Opened again (or the stream is back): only the lines after the last one are read.
    const calls = fakeDesk({ "GET /api/runs/r1/log?after=4": [line(5)] });
    await useDesk.getState().loadLog("r1");
    expect(calls.map((c) => c.path)).toEqual(["/api/runs/r1/log?after=4"]);
    expect(useDesk.getState().logs.r1?.map((l) => l.seq)).toEqual([1, 2, 3, 4, 5]);
  });

  it("adds a burst of log lines at once", async () => {
    fakeDesk({ "GET /api/runs/r1/log?after=0": [] });
    await useDesk.getState().loadLog("r1");
    let drawn = 0;
    const stop = useDesk.subscribe((desk, before) => {
      if (desk.logs !== before.logs) drawn += 1;
    });
    for (let seq = 1; seq <= 500; seq++)
      useDesk.getState().take("log", { runId: "r1", line: line(seq) });
    await frame();
    stop();
    expect(useDesk.getState().logs.r1).toHaveLength(500);
    expect(drawn).toBe(1);
  });

  it("keeps an ask transcript current: a line grows, then closes", async () => {
    const said = (text: string, open: boolean): AskLine => ({
      seq: 2,
      at: "2026-12-02T12:00:00.000Z",
      who: "agent",
      text,
      open,
    });
    useDesk.getState().take("ask", { taskId: "t1", line: said("Ignored", true) });
    expect(useDesk.getState().asks.t1).toBeUndefined();

    fakeDesk({ "GET /api/tasks/t1/ask": [said("In gate", true)] });
    const loading = useDesk.getState().loadAsks("t1");
    useDesk.getState().take("ask", { taskId: "t1", line: said("In gateway/limit.ts.", false) });
    await loading;
    // The read was older than the event: the closed line stays.
    expect(useDesk.getState().asks.t1).toEqual([said("In gateway/limit.ts.", false)]);
  });
});
