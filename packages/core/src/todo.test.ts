import { describe, expect, it } from "vitest";
import { noUsage, Run, RunState, type Task, TaskStatus } from "./schemas.ts";
import {
  cameForReview,
  latestRuns,
  receivedAt,
  STOPPED,
  stillWithMe,
  TODO_COLUMNS,
  TODO_GROUPS,
  type Todo,
  todo,
  todoColumns,
  todoCount,
  todoItems,
} from "./todo.ts";

const ME = "person-me";
const BOB = "person-bob";
const CLEO = "person-cleo";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 12, minute)).toISOString();

let made = 0;
const task = (more: Partial<Task> = {}): Task => {
  made += 1;
  return {
    id: `t-${made}`,
    from: BOB,
    to: ME,
    title: `Task ${made}`,
    prompt: "",
    done: { text: "It is done.", proofs: [] },
    files: [],
    status: "waiting",
    needs: null,
    runPrompt: null,
    result: null,
    costUsd: null,
    events: [],
    via: [],
    review: false,
    createdAt: at(made % 50),
    updatedAt: at(made % 50),
    ...more,
  };
};

let runs = 0;
const run = (more: Partial<Run> = {}): Run => {
  runs += 1;
  return {
    id: `r-${runs}`,
    taskId: `t-of-r-${runs}`,
    title: `Run ${runs}`,
    from: BOB,
    folder: "/work",
    agent: "fake",
    model: null,
    permission: "edits",
    state: "running",
    question: null,
    denied: [],
    proofs: [],
    summary: null,
    error: null,
    costUsd: null,
    usage: noUsage(),
    inputs: [],
    startedAt: at(1),
    endedAt: null,
    since: at(1),
    ...more,
  };
};

/** The group each thing is in, or null for none. */
const groupsOf = (set: Todo): Record<string, string> =>
  Object.fromEntries(
    todoItems(set).map((item) => ["run" in item ? item.run.id : item.task.id, item.group]),
  );

/** The status a run in this state leaves its task in, while it is with me. */
const statusOf: Record<RunState, Task["status"]> = {
  running: "running",
  "needs-input": "running",
  "needs-permission": "running",
  "needs-proof": "running",
  done: "done",
  failed: "failed",
  stopped: "stopped",
};

describe("the todo set (unit S21; two columns, unit S26)", () => {
  it("has its groups in order, in two columns: Requests (New, Review, Sent back), then Stopped or failed (Stopped, Failed)", () => {
    expect(TODO_GROUPS.map((g) => [g.name, g.column])).toEqual([
      ["New", "requests"],
      ["Review", "requests"],
      ["Sent back", "requests"],
      ["Stopped", "stopped"],
      ["Failed", "stopped"],
    ]);
    expect(TODO_GROUPS.map((g) => g.group)).toEqual([
      "new",
      "review",
      "sent-back",
      "stopped",
      "failed",
    ]);
    expect(TODO_COLUMNS).toEqual([
      {
        column: "requests",
        name: "Requests",
        none: "Nothing new, nothing to review, nothing sent back.",
      },
      {
        column: "stopped",
        name: "Stopped or failed",
        none: "None of your runs is stopped or failed.",
      },
    ]);
    // "Paused" is gone from every name.
    for (const name of [...TODO_GROUPS, ...TODO_COLUMNS].map((g) => g.name)) {
      expect(name).not.toMatch(/paused|todo/i);
    }
  });

  it("gives each column its groups that hold anything and its count; an empty one keeps its line", () => {
    const fresh = task();
    const back = task({ from: ME, to: BOB, status: "rejected" });
    const failing = task({ status: "failed" });
    const broke = run({ taskId: failing.id, state: "failed" });
    const asking = task({ status: "running", needs: "input" });
    const asks = run({ taskId: asking.id, state: "needs-input" });
    const both = todoColumns(
      todo({ me: ME, tasks: [fresh, back, failing, asking], runs: [broke, asks] }),
    );
    expect(
      both.map((c) => [c.name, c.count, c.groups.map((g) => [g.name, g.items.length])]),
    ).toEqual([
      [
        "Requests",
        2,
        [
          ["New", 1],
          ["Sent back", 1],
        ],
      ],
      [
        "Stopped or failed",
        2,
        [
          ["Stopped", 1],
          ["Failed", 1],
        ],
      ],
    ]);
    const empty = todoColumns(todo({ me: ME, tasks: [], runs: [] }));
    expect(empty.map((c) => [c.count, c.groups, c.none])).toEqual([
      [0, [], "Nothing new, nothing to review, nothing sent back."],
      [0, [], "None of your runs is stopped or failed."],
    ]);
  });

  it("puts a task sent to me in New while it waits, and in no group in any other status", () => {
    for (const status of TaskStatus.options) {
      const mine = task({
        status,
        needs: status === "running" ? "input" : null,
      });
      const set = todo({ me: ME, tasks: [mine], runs: [] });
      expect([status, groupsOf(set)[mine.id] ?? null]).toEqual([
        status,
        status === "waiting" ? "new" : null,
      ]);
    }
  });

  it("puts a task of my own in New while it waits; it is never sent back", () => {
    for (const status of TaskStatus.options) {
      const own = task({ from: ME, to: ME, status });
      const group = groupsOf(todo({ me: ME, tasks: [own], runs: [] }))[own.id] ?? null;
      expect([status, group]).toEqual([status, status === "waiting" ? "new" : null]);
    }
  });

  it("puts a task I sent in Sent back once it is sent back, in To review while it is in review, and in no group otherwise", () => {
    const groupOf: Partial<Record<Task["status"], string>> = {
      rejected: "sent-back",
      "in-review": "review",
    };
    for (const status of TaskStatus.options) {
      const sent = task({ from: ME, to: BOB, status, review: true });
      const group = groupsOf(todo({ me: ME, tasks: [sent], runs: [] }))[sent.id] ?? null;
      expect([status, group]).toEqual([status, groupOf[status] ?? null]);
    }
  });

  it("knows nothing of a task between two others", () => {
    for (const status of TaskStatus.options) {
      const theirs = task({ from: BOB, to: CLEO, status });
      expect(todoCount(todo({ me: ME, tasks: [theirs], runs: [] }))).toBe(0);
    }
  });

  it("puts my run in Stopped in each state that waits for me or was stopped, in Failed once failed, while its task is with me", () => {
    const groupOf: Partial<Record<RunState, string>> = {
      "needs-input": "stopped",
      "needs-permission": "stopped",
      "needs-proof": "stopped",
      stopped: "stopped",
      failed: "failed",
    };
    for (const state of RunState.options) {
      const mine = task({ status: statusOf[state] });
      const one = run({ taskId: mine.id, state });
      const set = todo({ me: ME, tasks: [mine], runs: [one] });
      const group = groupOf[state] ?? null;
      expect([state, groupsOf(set)[one.id] ?? null]).toEqual([state, group]);
      // The task itself is in no group: its run speaks for it.
      expect(groupsOf(set)[mine.id]).toBeUndefined();
      expect(todoCount(set)).toBe(group ? 1 : 0);
    }
    expect([...STOPPED]).toEqual(["needs-input", "needs-permission", "needs-proof", "stopped"]);
  });

  it("lets a stopped or failed run go once its task has moved on: sent back, revised, withdrawn, passed on, done", () => {
    for (const state of [...STOPPED, "failed" as const]) {
      for (const status of TaskStatus.options) {
        const moved = task({ status });
        const one = run({ taskId: moved.id, state });
        const inSet = todoCount(todo({ me: ME, tasks: [moved], runs: [one] })) > 0;
        // Back in my inbox (revised), it is New: its old run is not counted twice.
        const expected = ["running", "failed", "stopped"].includes(status) || status === "waiting";
        expect([state, status, inSet]).toEqual([state, status, expected]);
        if (status === "waiting") {
          expect(groupsOf(todo({ me: ME, tasks: [moved], runs: [one] }))).toEqual({
            [moved.id]: "new",
          });
        }
      }
      // Passed on to someone else: not with me.
      const passed = task({ status: "failed", to: CLEO });
      expect(
        todoCount(
          todo({
            me: ME,
            tasks: [passed],
            runs: [run({ taskId: passed.id, state })],
          }),
        ),
      ).toBe(0);
    }
  });

  it("counts the latest run of a task only", () => {
    const mine = task({ status: "running" });
    const first = run({ taskId: mine.id, state: "failed", startedAt: at(1) });
    const again = run({ taskId: mine.id, state: "running", startedAt: at(5) });
    expect(todoCount(todo({ me: ME, tasks: [mine], runs: [first, again] }))).toBe(0);
    const asks = { ...again, state: "needs-input" as const };
    expect(groupsOf(todo({ me: ME, tasks: [mine], runs: [first, asks] }))).toEqual({
      [asks.id]: "stopped",
    });
    expect(latestRuns([first, again]).map((r) => r.id)).toEqual([again.id]);
  });

  it("counts a run whose task is not known yet, but not one I handled, nor once the hub's list is complete", () => {
    const one = run({ state: "failed" });
    expect(todoCount(todo({ me: ME, tasks: [], runs: [one] }))).toBe(1);
    expect(todoCount(todo({ me: ME, tasks: [], runs: [one], handled: [one.taskId] }))).toBe(0);
    expect(todoCount(todo({ me: ME, tasks: [], runs: [one], complete: true }))).toBe(0);
    const handled = new Set([one.taskId]);
    expect(stillWithMe(one, undefined, ME, new Set())).toBe(true);
    expect(stillWithMe(one, undefined, ME, handled)).toBe(false);
  });

  it("says since when each needs me, and who sent a task back", () => {
    const sent = task({
      events: [
        { at: at(2), by: BOB, kind: "sent", text: "" },
        { at: at(9), by: BOB, kind: "revised", text: "" },
      ],
    });
    const passed = task({
      from: CLEO,
      events: [
        { at: at(3), by: CLEO, kind: "sent", text: "" },
        { at: at(7), by: BOB, kind: "passed", text: ME },
      ],
    });
    const back = task({
      from: ME,
      to: BOB,
      status: "rejected",
      events: [
        { at: at(4), by: ME, kind: "sent", text: "" },
        { at: at(6), by: BOB, kind: "rejected", text: "Which bucket?" },
      ],
    });
    const failed = task({ status: "failed" });
    const one = run({
      taskId: failed.id,
      state: "failed",
      endedAt: at(8),
      since: at(8),
    });
    const set = todo({
      me: ME,
      tasks: [sent, passed, back, failed],
      runs: [one],
    });
    expect(set.new.map((item) => [item.task.id, item.since])).toEqual([
      [passed.id, at(7)],
      [sent.id, at(9)],
    ]);
    expect(set.failed).toEqual([{ group: "failed", run: one, task: failed, since: at(8) }]);
    expect(set["sent-back"]).toEqual([{ group: "sent-back", task: back, by: BOB, since: at(6) }]);
    expect(receivedAt(task({ createdAt: at(1) }), ME)).toBe(at(1));
  });

  it("Review (unit S22): who did the work and when it came; returned work is received again", () => {
    const review = task({
      from: ME,
      to: BOB,
      status: "in-review",
      review: true,
      events: [
        { at: at(2), by: ME, kind: "sent", text: "" },
        { at: at(3), by: BOB, kind: "started", text: "" },
        { at: at(5), by: BOB, kind: "done", text: "" },
      ],
    });
    const set = todo({ me: ME, tasks: [review], runs: [] });
    expect(set.review).toEqual([{ group: "review", task: review, by: BOB, since: at(5) }]);
    expect(cameForReview(review)).toBe(at(5));
    // Bob's side: work in review is in none of his groups.
    expect(todoCount(todo({ me: BOB, tasks: [review], runs: [] }))).toBe(0);
    // Work finished by hand and returned waits in Bob's New, received when it was returned.
    const returned = {
      ...review,
      status: "waiting" as const,
      events: [...review.events, { at: at(8), by: ME, kind: "returned" as const, text: "Again." }],
    };
    const bobs = todo({ me: BOB, tasks: [returned], runs: [] });
    expect(bobs.new.map((item) => item.since)).toEqual([at(8)]);
    // A returned run's task is running with Bob: his run that asks is in Stopped.
    const running = { ...returned, status: "running" as const, needs: "input" as const };
    const asks = run({ taskId: running.id, state: "needs-input", from: ME });
    expect(todo({ me: BOB, tasks: [running], runs: [asks] }).stopped).toHaveLength(1);
  });

  it("orders each group oldest first, and the set group after group, column after column", () => {
    const later = task({
      events: [{ at: at(30), by: BOB, kind: "sent", text: "" }],
    });
    const sooner = task({
      events: [{ at: at(10), by: BOB, kind: "sent", text: "" }],
    });
    const late = task({ status: "stopped" });
    const early = task({ status: "failed" });
    const a = run({ taskId: late.id, state: "stopped", since: at(20) });
    const b = run({ taskId: early.id, state: "failed", since: at(5) });
    const back = task({
      from: ME,
      to: BOB,
      status: "rejected",
      updatedAt: at(1),
    });
    const review = task({ from: ME, to: BOB, status: "in-review", updatedAt: at(40) });
    const set = todo({
      me: ME,
      tasks: [later, back, review, sooner, late, early],
      runs: [a, b],
    });
    expect(todoItems(set).map((item) => ("run" in item ? item.run.id : item.task.id))).toEqual([
      sooner.id,
      later.id,
      review.id,
      back.id,
      a.id,
      b.id,
    ]);
    expect(todoCount(set)).toBe(6);
  });
});

describe("a run's since (unit S21)", () => {
  it("is read from a run kept before it as its end, or its start", () => {
    const { since: _since, ...old } = run({
      startedAt: at(1),
      endedAt: at(4),
      state: "failed",
    });
    expect(Run.parse(old).since).toBe(at(4));
    expect(Run.parse({ ...old, endedAt: null, state: "needs-input" }).since).toBe(at(1));
    expect(Run.parse({ ...old, since: at(3) }).since).toBe(at(3));
  });
});
