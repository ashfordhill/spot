import { describe, expect, it } from "vitest";
import { noUsage, Run, RunState, type Task, TaskStatus } from "./schemas.ts";
import {
  ACTION_WORDS,
  actionCount,
  actionWhy,
  cameForReview,
  inCount,
  latestRuns,
  NEEDS_ACTION,
  NOTHING_NEW,
  NOTHING_TO_REVIEW,
  newCount,
  newGroups,
  REVIEW,
  receivedAt,
  reviewCount,
  STOPPED,
  stillWithMe,
  TODO_GROUPS,
  type Todo,
  todo,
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

/** Where each task of In is (New's groups, or "review"), and "action" for each run that needs action. */
const groupsOf = (set: Todo): Record<string, string> => ({
  ...Object.fromEntries(todoItems(set).map((item) => [item.task.id, item.group])),
  ...Object.fromEntries(set.action.map((item) => [item.run.id, "action"])),
});

/** Everything in the set: In's "New" and "Review", and the Dashboard's "Needs action". */
const allCount = (set: Todo) => inCount(set) + actionCount(set);

/** The status a run in this state leaves its task in, while it is with me. */
const statusOf: Record<RunState, Task["status"]> = {
  running: "running",
  "needs-input": "running",
  "needs-permission": "running",
  "needs-proof": "running",
  "needs-look": "running",
  done: "done",
  failed: "failed",
  stopped: "stopped",
};

describe("the todo set (unit S21; In's New and the Dashboard's Needs action, unit S31)", () => {
  it("has New's groups in order: Sent to you, Forwarded to you, Sent back to you; Review is a column of its own (unit S39)", () => {
    expect(TODO_GROUPS).toEqual([
      { group: "direct", name: "Sent to you" },
      { group: "forwarded", name: "Forwarded to you" },
      { group: "sent-back", name: "Sent back to you" },
    ]);
    expect(REVIEW).toBe("Review");
    expect(NOTHING_NEW).toBe("Nothing new.");
    expect(NOTHING_TO_REVIEW).toBe("Nothing to review.");
    // "Paused", "Stopped" and "Failed" are not In's any more.
    for (const name of TODO_GROUPS.map((g) => g.name)) {
      expect(name).not.toMatch(/paused|todo|stopped|failed/i);
    }
  });

  it("shows only the groups that hold anything, with their counts; New counts them, not the runs", () => {
    const fresh = task();
    const passed = task({ via: [CLEO] });
    const back = task({ from: ME, to: BOB, status: "rejected" });
    const failing = task({ status: "failed" });
    const broke = run({ taskId: failing.id, state: "failed" });
    const asking = task({ status: "running", needs: "input" });
    const asks = run({ taskId: asking.id, state: "needs-input" });
    const set = todo({
      me: ME,
      tasks: [fresh, passed, back, failing, asking],
      runs: [broke, asks],
    });
    expect(newGroups(set).map((g) => [g.name, g.items.map((item) => item.task.id)])).toEqual([
      ["Sent to you", [fresh.id]],
      ["Forwarded to you", [passed.id]],
      ["Sent back to you", [back.id]],
    ]);
    expect(newCount(set)).toBe(3);
    expect(actionCount(set)).toBe(2);
    const empty = todo({ me: ME, tasks: [], runs: [] });
    expect([newGroups(empty), newCount(empty), actionCount(empty)]).toEqual([[], 0, 0]);
  });

  it("puts a task sent to me in Sent to you while it waits, or Forwarded to you when it came by a pass, and in no group in any other status", () => {
    for (const status of TaskStatus.options) {
      for (const via of [[], [CLEO], [CLEO, BOB]]) {
        const mine = task({ status, via, needs: status === "running" ? "input" : null });
        const set = todo({ me: ME, tasks: [mine], runs: [] });
        const group = status !== "waiting" ? null : via.length > 0 ? "forwarded" : "direct";
        expect([status, via, groupsOf(set)[mine.id] ?? null]).toEqual([status, via, group]);
      }
    }
  });

  it("puts a task of my own in Sent to you while it waits; it is never sent back nor to review", () => {
    for (const status of TaskStatus.options) {
      const own = task({ from: ME, to: ME, status, review: true });
      const group = groupsOf(todo({ me: ME, tasks: [own], runs: [] }))[own.id] ?? null;
      expect([status, group]).toEqual([status, status === "waiting" ? "direct" : null]);
    }
  });

  it("puts a task I sent in Sent back to you once it is sent back, in Review while it is in review, and in no group otherwise", () => {
    const groupOf: Partial<Record<Task["status"], string>> = {
      rejected: "sent-back",
      "in-review": "review",
    };
    for (const status of TaskStatus.options) {
      for (const via of [[], [CLEO]]) {
        const sent = task({ from: ME, to: BOB, status, review: true, via });
        const group = groupsOf(todo({ me: ME, tasks: [sent], runs: [] }))[sent.id] ?? null;
        expect([status, group]).toEqual([status, groupOf[status] ?? null]);
      }
    }
  });

  it("knows nothing of a task between two others", () => {
    for (const status of TaskStatus.options) {
      const theirs = task({ from: BOB, to: CLEO, status });
      expect(allCount(todo({ me: ME, tasks: [theirs], runs: [] }))).toBe(0);
    }
  });

  it("puts my run in Needs action in each state that stopped, failed or waits for my look, while its task is with me, and says why", () => {
    const whyOf: Partial<Record<RunState, string>> = {
      "needs-input": "question",
      "needs-permission": "permission",
      "needs-proof": "artifact",
      "needs-look": "look",
      stopped: "stopped",
      failed: "failed",
    };
    for (const state of RunState.options) {
      const mine = task({ status: statusOf[state] });
      const one = run({ taskId: mine.id, state });
      const set = todo({ me: ME, tasks: [mine], runs: [one] });
      const why = whyOf[state] ?? null;
      expect([state, set.action.map((item) => item.why)[0] ?? null]).toEqual([state, why]);
      // The task itself is in no group of In: its run speaks for it.
      expect(groupsOf(set)[mine.id]).toBeUndefined();
      expect([state, actionCount(set), inCount(set)]).toEqual([state, why ? 1 : 0, 0]);
    }
    expect([...STOPPED]).toEqual(["needs-input", "needs-permission", "needs-proof", "stopped"]);
    expect([...NEEDS_ACTION]).toEqual([...STOPPED, "needs-look", "failed"]);
  });

  it("says why in a chip's words; a run whose sender returned it wants changes", () => {
    expect(ACTION_WORDS).toEqual({
      question: "Has a question",
      permission: "Needs a permission",
      artifact: "Needs an artifact",
      stopped: "Stopped by you",
      changes: "Wants changes",
      failed: "Failed",
    });
    const returned = task({
      status: "running",
      needs: "input",
      events: [{ at: at(4), by: BOB, kind: "returned", text: "Use the other bucket." }],
    });
    const asks = run({ taskId: returned.id, state: "needs-input" });
    expect(todo({ me: ME, tasks: [returned], runs: [asks] }).action.map((a) => a.why)).toEqual([
      "changes",
    ]);
    expect(actionWhy({ state: "needs-input" }, null)).toBe("question");
    expect(actionWhy({ state: "needs-look" }, returned)).toBe("look");
  });

  it("lets a run go once its task has moved on: sent back, revised, withdrawn, passed on, done", () => {
    for (const state of NEEDS_ACTION) {
      for (const status of TaskStatus.options) {
        const moved = task({ status });
        const one = run({ taskId: moved.id, state });
        const set = todo({ me: ME, tasks: [moved], runs: [one] });
        const expected = ["running", "failed", "stopped"].includes(status);
        expect([state, status, actionCount(set) > 0]).toEqual([state, status, expected]);
        // Back with me (revised), it is In's: its old run is not counted twice.
        if (status === "waiting") expect(groupsOf(set)).toEqual({ [moved.id]: "direct" });
      }
      // Passed on to someone else: not with me.
      const passed = task({ status: "failed", to: CLEO });
      const set = todo({ me: ME, tasks: [passed], runs: [run({ taskId: passed.id, state })] });
      expect(allCount(set)).toBe(0);
    }
  });

  it("counts the latest run of a task only", () => {
    const mine = task({ status: "running" });
    const first = run({ taskId: mine.id, state: "failed", startedAt: at(1) });
    const again = run({ taskId: mine.id, state: "running", startedAt: at(5) });
    expect(actionCount(todo({ me: ME, tasks: [mine], runs: [first, again] }))).toBe(0);
    const asks = { ...again, state: "needs-input" as const };
    expect(groupsOf(todo({ me: ME, tasks: [mine], runs: [first, asks] }))).toEqual({
      [asks.id]: "action",
    });
    expect(latestRuns([first, again]).map((r) => r.id)).toEqual([again.id]);
  });

  it("counts a run whose task is not known yet, but not one I handled, nor once the hub's list is complete", () => {
    const one = run({ state: "failed" });
    expect(actionCount(todo({ me: ME, tasks: [], runs: [one] }))).toBe(1);
    expect(actionCount(todo({ me: ME, tasks: [], runs: [one], handled: [one.taskId] }))).toBe(0);
    expect(actionCount(todo({ me: ME, tasks: [], runs: [one], complete: true }))).toBe(0);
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
      via: [BOB],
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
    const one = run({ taskId: failed.id, state: "failed", endedAt: at(8), since: at(8) });
    const set = todo({ me: ME, tasks: [sent, passed, back, failed], runs: [one] });
    expect(set.direct.map((item) => [item.task.id, item.since])).toEqual([[sent.id, at(9)]]);
    expect(set.forwarded.map((item) => [item.task.id, item.since])).toEqual([[passed.id, at(7)]]);
    expect(set.action).toEqual([{ run: one, task: failed, since: at(8), why: "failed" }]);
    expect(set["sent-back"]).toEqual([{ group: "sent-back", task: back, by: BOB, since: at(6) }]);
    expect(receivedAt(task({ createdAt: at(1) }), ME)).toBe(at(1));
    // Restored from its sender's bin (unit S36): it came to me again.
    const restored = task({
      events: [
        { at: at(1), by: BOB, kind: "sent", text: "" },
        { at: at(2), by: BOB, kind: "withdrawn", text: "" },
        { at: at(5), by: BOB, kind: "restored", text: "" },
      ],
    });
    expect(receivedAt(restored, ME)).toBe(at(5));
  });

  it("Review (unit S22; a column of In since S39): who did the work and when it came; returned work is received again", () => {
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
    // Bob's side: work under review is in none of his groups.
    expect(allCount(todo({ me: BOB, tasks: [review], runs: [] }))).toBe(0);
    // Work finished by hand and returned waits in Bob's New, received when it was returned.
    const returned = {
      ...review,
      status: "waiting" as const,
      events: [...review.events, { at: at(8), by: ME, kind: "returned" as const, text: "Again." }],
    };
    const bobs = todo({ me: BOB, tasks: [returned], runs: [] });
    expect(bobs.direct.map((item) => item.since)).toEqual([at(8)]);
    // A returned run's task is running with Bob: his run that asks needs action, for changes.
    const running = { ...returned, status: "running" as const, needs: "input" as const };
    const asks = run({ taskId: running.id, state: "needs-input", from: ME });
    expect(todo({ me: BOB, tasks: [running], runs: [asks] }).action.map((a) => a.why)).toEqual([
      "changes",
    ]);
  });

  it("orders each group oldest first, New group after group, then Review", () => {
    const later = task({ events: [{ at: at(30), by: BOB, kind: "sent", text: "" }] });
    const sooner = task({ events: [{ at: at(10), by: BOB, kind: "sent", text: "" }] });
    const passed = task({
      via: [CLEO],
      events: [{ at: at(2), by: CLEO, kind: "passed", text: ME }],
    });
    const late = task({ status: "stopped" });
    const early = task({ status: "failed" });
    const a = run({ taskId: late.id, state: "stopped", since: at(20) });
    const b = run({ taskId: early.id, state: "failed", since: at(5) });
    const back = task({ from: ME, to: BOB, status: "rejected", updatedAt: at(1) });
    const review = task({ from: ME, to: BOB, status: "in-review", updatedAt: at(40) });
    const set = todo({
      me: ME,
      tasks: [later, back, review, passed, sooner, late, early],
      runs: [a, b],
    });
    expect(todoItems(set).map((item) => item.task.id)).toEqual([
      sooner.id,
      later.id,
      passed.id,
      back.id,
      review.id,
    ]);
    expect(set.action.map((item) => item.run.id)).toEqual([b.id, a.id]);
    expect([newCount(set), reviewCount(set), inCount(set), actionCount(set)]).toEqual([4, 1, 5, 2]);
    expect(newGroups(set).map((group) => group.name)).toEqual([
      "Sent to you",
      "Forwarded to you",
      "Sent back to you",
    ]);
  });
});

describe("the tally on In (unit S39: New and Review together)", () => {
  const fresh = () => task();
  const signed = () => task({ from: ME, to: BOB, status: "in-review", review: true });

  it("counts what is in New alone", () => {
    const set = todo({ me: ME, tasks: [fresh(), fresh()], runs: [] });
    expect([newCount(set), reviewCount(set), inCount(set)]).toEqual([2, 0, 2]);
  });

  it("counts what is in Review alone", () => {
    const set = todo({ me: ME, tasks: [signed()], runs: [] });
    expect([newCount(set), reviewCount(set), inCount(set)]).toEqual([0, 1, 1]);
  });

  it("counts New and Review together when both hold something", () => {
    const back = task({ from: ME, to: BOB, status: "rejected" });
    const set = todo({ me: ME, tasks: [fresh(), back, signed(), signed()], runs: [] });
    expect([newCount(set), reviewCount(set), inCount(set)]).toEqual([2, 2, 4]);
  });

  it("is nothing when neither holds anything, and never counts the Dashboard's Needs action", () => {
    const failing = task({ status: "failed" });
    const looking = task({ status: "running", needs: "look" });
    const set = todo({
      me: ME,
      tasks: [failing, looking],
      runs: [
        run({ taskId: failing.id, state: "failed" }),
        run({ taskId: looking.id, state: "needs-look" }),
      ],
    });
    expect([newCount(set), reviewCount(set), inCount(set), actionCount(set)]).toEqual([0, 0, 0, 2]);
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
