import { describe, expect, it } from "vitest";
import {
  actionTile,
  actionWords,
  binOf,
  boardClock,
  boardRunning,
  boardTile,
  dashboardLanes,
  NOTHING_NEEDS_ACTION,
  type Place,
  passedWay,
  placesOf,
  RECORD_LISTS,
  recordLists,
  recordWay,
  removedOf,
  restoreWords,
  runTile,
  sentLanes,
  sentTile,
  sentWords,
  TILE_NAMES,
  taskWay,
  todoTile,
  underReview,
  wayWords,
} from "./places.ts";
import { type Handled, noUsage, type Run, RunState, type Task, TaskStatus } from "./schemas.ts";
import { NEEDS_ACTION, newCount, newGroups, todo, todoItems } from "./todo.ts";

/*
 * One place for each task (unit S26; the table of unit S31): the table of the brief, line by line,
 * from both sides, and that no task is on two screens.
 */

const ME = "person-me";
const BOB = "person-bob";
const CLEO = "person-cleo";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 4, 9, minute)).toISOString();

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
    events: [{ at: at(1), by: BOB, kind: "sent", text: "" }],
    via: [],
    review: false,
    createdAt: at(1),
    updatedAt: at(1),
    ...more,
  };
};

let ran = 0;
const run = (of: Task, more: Partial<Run> = {}): Run => {
  ran += 1;
  return {
    id: `r-${ran}`,
    taskId: of.id,
    title: of.title,
    from: of.from,
    folder: "/work/shop-web",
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
    startedAt: at(2),
    endedAt: null,
    since: at(2),
    ...more,
  };
};

const handled = (of: Task, what: Handled["what"], more: Partial<Handled> = {}): Handled => ({
  taskId: of.id,
  title: of.title,
  from: of.from,
  what,
  to: what === "forwarded" ? CLEO : null,
  via: [],
  reason: what === "sent-back" ? "Which bucket?" : null,
  summary: what === "by-hand" ? "Merged it." : null,
  artifact:
    what === "by-hand" ? { kind: "link", value: "https://x.example.test/1", ok: true } : null,
  at: at(5),
  ...more,
});

type Seen = { me?: string; runs?: Run[]; handled?: Handled[]; tasks?: Task[] };

/** Where the task is for `me`, as "screen/where" strings. */
const where = (of: Task, input: Seen = {}): string[] => {
  const places = placesOf({
    me: input.me ?? ME,
    tasks: input.tasks ?? [of],
    runs: input.runs ?? [],
    handled: input.handled ?? [],
    complete: true,
  });
  return (places.get(of.id) ?? []).map((p: Place) => `${p.screen}/${p.where}`);
};

/** The Dashboard's card of the task, as `me` sees it: its lane, tile, chip of who signs it off. */
const card = (of: Task, input: Seen = {}) => {
  const tasks = Object.fromEntries((input.tasks ?? [of]).map((t) => [t.id, t]));
  for (const lane of dashboardLanes({
    runs: input.runs ?? [],
    handled: input.handled ?? [],
    tasks,
    me: input.me ?? ME,
    complete: true,
  })) {
    for (const item of lane.items) {
      const id = "run" in item ? item.run.taskId : item.handled.taskId;
      if (id !== of.id) continue;
      return {
        lane: lane.name,
        tile: boardTile(item),
        why: "run" in item ? (item.why ?? null) : null,
        review: underReview(item, tasks),
        clock: boardClock(item, tasks) !== null,
      };
    }
  }
  return null;
};

describe("one place for each task: a task that was sent to me (unit S31)", () => {
  it("waiting for me, sent straight to me: In, Sent to you", () => {
    expect(where(task())).toEqual(["inbox/Sent to you"]);
    // A task of my own too.
    expect(where(task({ from: ME }))).toEqual(["inbox/Sent to you"]);
  });

  it("waiting for me, reached me by a pass: In, Forwarded to you", () => {
    expect(where(task({ from: CLEO, via: [BOB] }))).toEqual(["inbox/Forwarded to you"]);
    expect(where(task({ from: CLEO, via: [BOB, CLEO] }))).toEqual(["inbox/Forwarded to you"]);
  });

  it("I passed it on: In, Forwarded, and it stays there", () => {
    const passed = task({ to: CLEO, via: [ME] });
    // No longer mine to read; the record says what I did.
    expect(where(passed, { tasks: [], handled: [handled(passed, "forwarded")] })).toEqual([
      "inbox/Forwarded",
    ]);
    // Still known here, with Cleo, running or done: still there.
    for (const status of ["waiting", "running", "done"] as const) {
      const now = { ...passed, status };
      expect(where(now, { handled: [handled(now, "forwarded")] })).toEqual(["inbox/Forwarded"]);
    }
    // Passed back to me: New, and the record is gone from its list.
    const passedBack = task({ to: ME, via: [ME, CLEO] });
    expect(where(passedBack, { handled: [handled(passedBack, "forwarded")] })).toEqual([
      "inbox/Forwarded to you",
    ]);
  });

  it("I sent it back: In, Sent back, and it stays there", () => {
    const back = task({ status: "rejected" });
    expect(where(back, { handled: [handled(back, "sent-back")] })).toEqual(["inbox/Sent back"]);
    // Sent back after its run failed: the run leaves; the record stays.
    const failedFirst = task({ status: "rejected" });
    expect(
      where(failedFirst, {
        runs: [run(failedFirst, { state: "failed" })],
        handled: [handled(failedFirst, "sent-back")],
      }),
    ).toEqual(["inbox/Sent back"]);
    // Sent again: New, and the record goes.
    const again = task({ status: "waiting" });
    expect(where(again, { handled: [handled(again, "sent-back")] })).toEqual(["inbox/Sent to you"]);
  });

  it("my run of it is running: Dashboard, Running, with the clock", () => {
    const mine = task({ status: "running" });
    expect(where(mine, { runs: [run(mine)] })).toEqual(["dashboard/Running"]);
    expect(card(mine, { runs: [run(mine)] })).toMatchObject({ tile: "running", clock: true });
  });

  it("my run stopped (every kind of stop) or failed: Dashboard, Needs action, Failed's tile, a chip that says why", () => {
    const kinds = [
      ["needs-input", "question"],
      ["needs-permission", "permission"],
      ["needs-proof", "artifact"],
    ] as const;
    for (const [state, why] of kinds) {
      const mine = task({ status: "running", needs: "input" });
      const runs = [run(mine, { state })];
      expect([state, where(mine, { runs })]).toEqual([state, ["dashboard/Needs action"]]);
      expect(card(mine, { runs })).toEqual({
        lane: "Needs action",
        tile: "stopped",
        why,
        review: null,
        clock: false,
      });
    }
    const stopped = task({ status: "stopped" });
    const halted = [run(stopped, { state: "stopped" })];
    expect(where(stopped, { runs: halted })).toEqual(["dashboard/Needs action"]);
    expect(card(stopped, { runs: halted })).toMatchObject({ tile: "stopped", why: "stopped" });
    const returned = task({
      status: "running",
      needs: "input",
      review: true,
      events: [
        { at: at(1), by: BOB, kind: "sent", text: "" },
        { at: at(4), by: BOB, kind: "returned", text: "Shorter, please." },
      ],
    });
    const asks = [run(returned, { state: "needs-input", question: "Bob wants changes: Shorter." })];
    expect(where(returned, { runs: asks })).toEqual(["dashboard/Needs action"]);
    expect(card(returned, { runs: asks })).toMatchObject({ tile: "stopped", why: "changes" });
    const failed = task({ status: "failed" });
    const broke = [run(failed, { state: "failed" })];
    expect(where(failed, { runs: broke })).toEqual(["dashboard/Needs action"]);
    expect(card(failed, { runs: broke })).toMatchObject({ tile: "failed", why: "failed" });
    // A stop and a failure look alike: the Failed tile, named "Stopped" or "Failed".
    expect([actionTile("question"), actionTile("failed"), actionTile("look")]).toEqual([
      "stopped",
      "failed",
      "review",
    ]);
    // Unit S38: no tile on a card; the lane's head has Failed's icon, and each card says why in
    // words, first: a look, "Review" (its tile's name), before its files; the rest, their why.
    expect(
      (["question", "permission", "artifact", "stopped", "changes", "failed", "look"] as const).map(
        actionWords,
      ),
    ).toEqual([
      "Has a question",
      "Needs a permission",
      "Needs an artifact",
      "Stopped by you",
      "Wants changes",
      "Failed",
      "Review",
    ]);
  });

  it("my agent is done and made a file: Dashboard, Needs action, the Review tile, and nowhere else (not In's Review, unit S39)", () => {
    const mine = task({ status: "running", review: true });
    const file = { kind: "file", value: "f-1", ok: true, ask: "file" as const, name: "a.md" };
    const runs = [run(mine, { state: "needs-look", proofs: [file] })];
    expect(where(mine, { runs })).toEqual(["dashboard/Needs action"]);
    expect(todo({ me: ME, tasks: [mine], runs }).review).toEqual([]);
    expect(card(mine, { runs })).toEqual({
      lane: "Needs action",
      tile: "review",
      why: "look",
      review: null,
      clock: false,
    });
  });

  it("done, waiting for its sender's sign-off: Dashboard, Done, with Under review and the sender", () => {
    const mine = task({ status: "in-review", review: true });
    const runs = [run(mine, { state: "done" })];
    expect(where(mine, { runs })).toEqual(["dashboard/Done"]);
    expect(card(mine, { runs })).toEqual({
      lane: "Done",
      tile: "done",
      why: null,
      review: BOB,
      clock: false,
    });
    // Done by hand, under review: the same.
    const byHand = task({ status: "in-review", review: true });
    const records = [handled(byHand, "by-hand")];
    expect(where(byHand, { handled: records })).toEqual(["dashboard/Done"]);
    expect(card(byHand, { handled: records })).toMatchObject({ review: BOB });
    // Signed off: the chip goes.
    const signed = { ...mine, status: "done" as const };
    expect(card(signed, { runs })).toMatchObject({ lane: "Done", review: null });
    // Returned for changes: Needs action.
    const back = {
      ...mine,
      status: "running" as const,
      needs: "input" as const,
      events: [...mine.events, { at: at(9), by: BOB, kind: "returned" as const, text: "No." }],
    };
    const asks = [{ ...runs[0], state: "needs-input" as const } as Run];
    expect(card(back, { runs: asks })).toMatchObject({ lane: "Needs action", why: "changes" });
  });

  it("done: Dashboard, Done", () => {
    const done = task({ status: "done" });
    expect(where(done, { runs: [run(done, { state: "done" })] })).toEqual(["dashboard/Done"]);
    const byHand = task({ status: "done" });
    expect(where(byHand, { handled: [handled(byHand, "by-hand")] })).toEqual(["dashboard/Done"]);
  });

  it("a task for myself is never under review", () => {
    const own = task({ from: ME, status: "done", review: true });
    expect(card(own, { runs: [run(own, { state: "done" })] })).toMatchObject({ review: null });
  });
});

describe("one place for each task: a task that I sent (unit S31)", () => {
  const sent = (more: Partial<Task> = {}) => task({ from: ME, to: BOB, ...more });

  it("its receiver has not started it: Out, Waiting, the hourglass", () => {
    expect(where(sent())).toEqual(["sent/Waiting"]);
    expect(sentTile(sent())).toBe("awaiting");
    // Unit S38: its lane's head has the hourglass; the card says nothing of its state.
    expect(sentWords(sent())).toBeNull();
  });

  it("started and not finished, whatever its run does: Out, Waiting, In progress", () => {
    const states = [
      { status: "running" },
      { status: "running", needs: "input" },
      { status: "running", needs: "permission" },
      { status: "running", needs: "proof" },
      { status: "running", needs: "look" },
      { status: "stopped" },
      { status: "failed" },
    ] as const;
    for (const more of states) {
      const one = sent(more);
      expect([more, where(one), sentTile(one)]).toEqual([more, ["sent/Waiting"], "in-progress"]);
      // Unit S38: no tile on the card: the chip "In progress", the tile's name, says it.
      expect(sentWords(one)).toBe("In progress");
    }
    // Returned for changes: the same.
    const returned = sent({
      status: "running",
      needs: "input",
      events: [
        { at: at(1), by: ME, kind: "sent", text: "" },
        { at: at(6), by: ME, kind: "returned", text: "Wrong page." },
      ],
    });
    expect([where(returned), sentTile(returned)]).toEqual([["sent/Waiting"], "in-progress"]);
  });

  it("its receiver passed it on, not finished: Out, Waiting, as any other (unit S40); done, Out, Done", () => {
    for (const status of ["waiting", "running", "stopped", "failed"] as const) {
      const passed = sent({ to: CLEO, via: [BOB], status });
      const tile = status === "waiting" ? "awaiting" : "in-progress";
      expect([status, where(passed), sentTile(passed)]).toEqual([status, ["sent/Waiting"], tile]);
      // Started by whoever has it now: "In progress", as any other; not started, nothing.
      expect(sentWords(passed)).toBe(status === "waiting" ? null : "In progress");
    }
    expect(sentWords(sent({ status: "done" }))).toBeNull();
    expect(where(sent({ to: CLEO, via: [BOB], status: "done" }))).toEqual(["sent/Done"]);
    // No lane of Out is "Forwarded" (the owner: "this is covered by the In page already").
    const lanes = sentLanes([sent({ to: CLEO, via: [BOB] }), sent({ status: "done" })]);
    expect(lanes.map((lane) => [lane.name, lane.items.length])).toEqual([
      ["Waiting", 1],
      ["Done", 1],
    ]);
  });

  it('handed back for my sign-off: In, Review (unit S39; under New, "To review", before), and nowhere else', () => {
    expect(where(sent({ status: "in-review", review: true }))).toEqual(["inbox/Review"]);
    expect(where(sent({ status: "in-review", review: true, via: [BOB], to: CLEO }))).toEqual([
      "inbox/Review",
    ]);
    // Not in New, not on the Dashboard's Needs action: it waits for my sign-off, not for my agent.
    const one = sent({ status: "in-review", review: true });
    const set = todo({ me: ME, tasks: [one], runs: [] });
    expect(newGroups(set)).toEqual([]);
    expect([set.review.map((item) => item.task.id), set.action]).toEqual([[one.id], []]);
  });

  it("sent back to me: In, Sent back to you", () => {
    expect(where(sent({ status: "rejected" }))).toEqual(["inbox/Sent back to you"]);
  });

  it("done: Out, Done", () => {
    expect(where(sent({ status: "done" }))).toEqual(["sent/Done"]);
  });

  it("withdrawn: Out's bin, and nowhere for the one it was sent to", () => {
    expect(where(sent({ status: "withdrawn" }))).toEqual(["sent/The bin"]);
    expect(where(sent({ status: "withdrawn" }), { me: BOB })).toEqual([]);
    // A task of my own I removed is not in Out's bin: it was never sent. It is In's (unit S36).
    expect(where(task({ from: ME, to: ME, status: "withdrawn" }))).toEqual(["inbox/The bin"]);
  });

  it("keeps the rules the table does not name: one finished by hand and returned waits with them", () => {
    const returned = sent({
      status: "waiting",
      events: [
        { at: at(1), by: ME, kind: "sent", text: "" },
        { at: at(6), by: ME, kind: "returned", text: "Wrong page." },
      ],
    });
    expect(where(returned)).toEqual(["sent/Waiting"]);
    expect(where(returned, { me: BOB })).toEqual(["inbox/Sent to you"]);
  });

  it("a task for myself is never on Out; a task I passed on is never on Out", () => {
    for (const status of TaskStatus.options) {
      const own = task({ from: ME, to: ME, status, review: true });
      expect(where(own).filter((place) => place.startsWith("sent"))).toEqual([]);
      const passed = task({ to: CLEO, via: [ME], status });
      const mine = where(passed, { handled: [handled(passed, "forwarded")] });
      expect([status, mine.filter((place) => place.startsWith("sent"))]).toEqual([status, []]);
    }
  });
});

describe("the bin (unit S30)", () => {
  const sent = (more: Partial<Task> = {}) => task({ from: ME, to: BOB, ...more });
  const withdrawn = (minute: number, more: Partial<Task> = {}) =>
    sent({
      status: "withdrawn",
      events: [
        { at: at(0), by: ME, kind: "sent", text: "" },
        { at: at(minute), by: ME, kind: "withdrawn", text: "" },
      ],
      updatedAt: at(minute),
      ...more,
    });

  it("holds the tasks I sent and withdrew, newest first by when, and nothing else", () => {
    const early = withdrawn(3);
    const late = withdrawn(9);
    const waiting = sent();
    const mine = task({ from: ME, to: ME, status: "withdrawn" });
    const theirs = task({ status: "withdrawn" });
    const bin = binOf([early, waiting, late, mine, theirs], ME);
    expect(bin.map((item) => item.task.id)).toEqual([late.id, early.id]);
    expect(bin.map((item) => item.at)).toEqual([at(9), at(3)]);
    // In no lane of Out.
    for (const lane of sentLanes([early, late])) expect(lane.items).toEqual([]);
  });

  it("says when a task was withdrawn: its last withdrawn event, else its last change", () => {
    const old = withdrawn(4, { events: [], updatedAt: at(7) });
    expect(binOf([old], ME)[0]?.at).toBe(at(7));
  });
});

describe("the bins give back (unit S36)", () => {
  const binnedAt = (minute: number, more: Partial<Task> = {}) =>
    task({
      status: "withdrawn",
      events: [
        { at: at(0), by: ME, kind: "sent", text: "" },
        { at: at(minute), by: ME, kind: "withdrawn", text: "" },
      ],
      updatedAt: at(minute),
      ...more,
    });
  const name = (id: string) => ({ [BOB]: "Bob", [CLEO]: "Cleo" })[id] ?? "";

  it("In's bin: the Spots of my own that I removed, newest first by when, and nothing else", () => {
    const early = binnedAt(2, { from: ME, to: ME });
    const late = binnedAt(8, { from: ME, to: ME });
    const sentAway = binnedAt(5, { from: ME, to: BOB });
    const theirs = binnedAt(6, { from: BOB, to: BOB });
    const toMe = binnedAt(7, { from: BOB, to: ME });
    const waiting = task({ from: ME, to: ME });
    const all = [early, sentAway, late, theirs, toMe, waiting];
    const removed = removedOf(all, ME);
    expect(removed.map((item) => item.task.id)).toEqual([late.id, early.id]);
    expect(removed.map((item) => item.at)).toEqual([at(8), at(2)]);
    // The two bins hold nothing in common: Out's has what I sent away.
    expect(binOf(all, ME).map((item) => item.task.id)).toEqual([sentAway.id]);
    // In no group of In's New.
    expect(newCount(todo({ me: ME, tasks: all, runs: [] }))).toBe(1);
  });

  it("a Spot restored is out of its bin and back where it was", () => {
    const own = binnedAt(3, { from: ME, to: ME });
    expect(where(own)).toEqual(["inbox/The bin"]);
    const ownBack = { ...own, status: "waiting" as const };
    expect(where(ownBack)).toEqual(["inbox/Sent to you"]);
    expect(removedOf([ownBack], ME)).toEqual([]);

    const sentAway = binnedAt(3, { from: ME, to: BOB });
    expect(where(sentAway)).toEqual(["sent/The bin"]);
    const waiting = { ...sentAway, status: "waiting" as const };
    expect(where(waiting)).toEqual(["sent/Waiting"]);
    expect(where(waiting, { me: BOB })).toEqual(["inbox/Sent to you"]);
    const sentBack = { ...sentAway, status: "rejected" as const };
    expect(where(sentBack)).toEqual(["inbox/Sent back to you"]);
    expect(binOf([waiting, sentBack], ME)).toEqual([]);
  });

  it("Restore says where it goes", () => {
    const toBob = binnedAt(3, { from: ME, to: BOB });
    expect(restoreWords(toBob, name)).toBe("Restore: sends it to Bob again");
    // Passed on to Cleo before it was withdrawn: back to Cleo, who had it.
    expect(restoreWords({ ...toBob, to: CLEO, via: [BOB] }, name)).toBe(
      "Restore: sends it to Cleo again",
    );
    const sentBack = binnedAt(5, {
      from: ME,
      to: BOB,
      events: [
        { at: at(0), by: ME, kind: "sent", text: "" },
        { at: at(2), by: BOB, kind: "rejected", text: "Not mine." },
        { at: at(5), by: ME, kind: "withdrawn", text: "" },
      ],
    });
    expect(restoreWords(sentBack, name)).toBe("Restore: back to your In, to change and send again");
    expect(restoreWords(binnedAt(3, { from: ME, to: ME }), name)).toBe("Restore: back to your In");
  });
});

describe("no task is on two screens (unit S26, S31)", () => {
  it("for every status and every state of my run, from both sides", () => {
    for (const status of TaskStatus.options) {
      for (const state of [null, ...RunState.options]) {
        for (const needs of [null, "input"] as const) {
          for (const via of [[], [CLEO]]) {
            const one = task({
              status,
              needs: status === "running" ? needs : null,
              review: true,
              via,
            });
            const runs = state ? [run(one, { state })] : [];
            const mine = where(one, { runs });
            expect([status, state, needs, mine.length <= 1]).toEqual([status, state, needs, true]);
            const theirs = where(one, { me: BOB });
            expect([status, needs, theirs.length <= 1]).toEqual([status, needs, true]);
          }
        }
      }
    }
  });

  it("keeps the Dashboard's Needs action to my own agent's work: nothing there waits for someone else (unit S39)", () => {
    for (const status of TaskStatus.options) {
      for (const state of NEEDS_ACTION) {
        // A Spot I sent waits for its receiver, or for my sign-off: never in my Needs action, even
        // with a run of mine on it (one of my own I ran and then passed on, say).
        const sentOne = task({ from: ME, to: BOB, status, review: true });
        const mine = todo({ me: ME, tasks: [sentOne], runs: [run(sentOne, { state })] });
        expect([status, state, mine.action]).toEqual([status, state, []]);
        // A Spot sent to me is there only while my own run of it waits for me.
        const toMe = task({ status, review: true });
        const action = todo({ me: ME, tasks: [toMe], runs: [run(toMe, { state })] }).action;
        const withMe = ["running", "failed", "stopped"].includes(status);
        expect([status, state, action.length]).toEqual([status, state, withMe ? 1 : 0]);
      }
    }
  });

  it("for every status of a task I handled (a record is kept only once it has no run going), from both sides", () => {
    for (const what of ["sent-back", "by-hand", "forwarded"] as const) {
      for (const status of TaskStatus.options) {
        const one = task({ status, review: true });
        const mine = where(one, { handled: [handled(one, what)] });
        expect([what, status, mine.length <= 1]).toEqual([what, status, true]);
        // Back with me (sent again, or returned by hand), it is in New alone.
        if (status === "waiting") expect([what, mine]).toEqual([what, ["inbox/Sent to you"]]);
        expect(where(one, { me: BOB }).length <= 1).toBe(true);
      }
    }
  });

  it("holds nothing on Out that needs me, and on the Dashboard only Needs action", () => {
    const failing = task({ status: "failed" });
    const asking = task({ status: "running", needs: "input" });
    const back = task({ from: ME, to: BOB, status: "rejected" });
    const review = task({ from: ME, to: BOB, status: "in-review", review: true });
    const runs = [run(failing, { state: "failed" }), run(asking, { state: "needs-input" })];
    const tasks = [failing, asking, back, review];
    const lanes = [
      ...dashboardLanes({ runs, tasks: Object.fromEntries(tasks.map((t) => [t.id, t])), me: ME }),
      ...sentLanes([back, review]),
    ];
    expect(lanes.map((lane) => [lane.name, lane.items.length])).toEqual([
      ["Running", 0],
      ["Needs action", 2],
      ["Done", 0],
      ["Waiting", 0],
      ["Done", 0],
    ]);
    expect(todoItems(todo({ me: ME, tasks, runs }))).toHaveLength(2);
  });

  it("says a run of mine is running exactly when the Dashboard's Running holds a card (unit S32: the menu's icon moves)", () => {
    const going = task({ status: "running" });
    const again = task({ status: "running" });
    const asking = task({ status: "running", needs: "input" });
    const moved = task({ status: "waiting" });
    const passed = task({ status: "waiting", to: CLEO, via: [ME] });
    const byId = (list: Task[]) => Object.fromEntries(list.map((t) => [t.id, t]));
    const runs = [
      run(going),
      // The latest run of a task is the one that counts: an older one that ran does not.
      run(again, { startedAt: at(1), state: "running" }),
      run(again, { startedAt: at(3), state: "stopped", endedAt: at(4) }),
      run(asking, { state: "needs-input" }),
      // A run whose task has moved on (back in my In), or that I passed on, is not on the board.
      run(moved, { state: "running" }),
      run(passed, { state: "running" }),
    ];
    const tasks = byId([going, again, asking, moved, passed]);
    const handledOnes = [handled(passed, "forwarded")];
    const input = { runs, tasks, handled: handledOnes, me: ME };
    const running = boardRunning(input);
    expect(running.map((r) => r.taskId)).toEqual([going.id]);
    expect(running).toEqual(
      dashboardLanes(input)[0]?.items.map((item) => "run" in item && item.run),
    );
    // Nothing running: an empty lane, and the icon still.
    const quiet = { ...input, runs: runs.filter((r) => r.taskId !== going.id) };
    expect(boardRunning(quiet)).toEqual([]);
    expect(dashboardLanes(quiet)[0]?.items).toEqual([]);
  });

  it("names three lanes on the Dashboard and two on Out (unit S40)", () => {
    expect(dashboardLanes({ runs: [] }).map((lane) => lane.name)).toEqual([
      "Running",
      "Needs action",
      "Done",
    ]);
    expect(sentLanes([]).map((lane) => lane.name)).toEqual(["Waiting", "Done"]);
    expect(NOTHING_NEEDS_ACTION).toBe("Nothing needs action.");
  });
});

describe("In's records (unit S31)", () => {
  it("lists what I passed on and what I sent back, newest first, each in its own list", () => {
    const a = task({ to: CLEO, via: [ME] });
    const b = task({ status: "rejected" });
    const c = task({ to: CLEO, via: [ME] });
    const records = [
      handled(a, "forwarded", { at: at(3) }),
      handled(b, "sent-back", { at: at(4) }),
      handled(c, "forwarded", { at: at(8) }),
      handled(task({ status: "done" }), "by-hand"),
    ];
    const lists = recordLists(records, {}, ME);
    expect(lists.map((list) => [list.name, list.items.map((r) => r.taskId)])).toEqual([
      ["Forwarded", [c.id, a.id]],
      ["Sent back", [b.id]],
    ]);
    expect(RECORD_LISTS.map((list) => [list.name, list.none])).toEqual([
      ["Forwarded", "Nothing forwarded."],
      ["Sent back", "Nothing sent back."],
    ]);
    // A task that comes back to me leaves its list, and is New.
    const back = { ...b, status: "waiting" as const };
    expect(recordLists(records, { [b.id]: back }, ME)[1]?.items).toEqual([]);
    expect(newCount(todo({ me: ME, tasks: [back], runs: [] }))).toBe(1);
  });

  it("gives the way in faces and words: the sender, me, the one I passed it to", () => {
    const names: Record<string, string> = { [BOB]: "Bob", [CLEO]: "Cleo", "person-mo": "Mo" };
    const name = (id: string) => names[id] ?? "";
    const passed = task({ to: CLEO, via: [ME] });
    expect(passedWay(handled(passed, "forwarded"), ME, name)).toEqual({
      faces: [BOB, ME, CLEO],
      words: "Bob sent it to you. You passed it to Cleo.",
    });
    // Mo had passed it to me first: the whole way, four faces (unit S40).
    const record = handled(passed, "forwarded", { via: ["person-mo"] });
    expect(passedWay(record, ME, name)).toEqual({
      faces: [BOB, "person-mo", ME, CLEO],
      words: "Bob sent it to Mo. Mo passed it to you. You passed it to Cleo.",
    });
    expect(recordWay(record, ME, name)).toEqual(passedWay(record, ME, name));
    // One I sent back, which had reached me by a pass: its way ends with me.
    const back = handled(task({ status: "rejected" }), "sent-back", { via: ["person-mo"] });
    expect(recordWay(back, ME, name)).toEqual({
      faces: [BOB, "person-mo", ME],
      words: "Bob sent it to Mo. Mo passed it to you.",
    });
    expect(recordWay(handled(task({ status: "rejected" }), "sent-back"), ME, name)).toBeNull();
  });

  it("gives a task's whole way (unit S40): me first on one I sent, me last on one passed to me", () => {
    const names: Record<string, string> = { [BOB]: "Bob", [CLEO]: "Priya", "person-mo": "Mo" };
    const name = (id: string) => names[id] ?? "";
    // Sent by me, passed on once: three faces, me first.
    const once = task({ from: ME, to: CLEO, via: [BOB] });
    expect(taskWay(once, ME, name)).toEqual({
      faces: [ME, BOB, CLEO],
      words: "You sent it to Bob. Bob passed it to Priya.",
    });
    // Passed on twice: four faces, two Forwarded marks between them.
    const twice = task({ from: ME, to: CLEO, via: [BOB, "person-mo"] });
    expect(taskWay(twice, ME, name)).toEqual({
      faces: [ME, BOB, "person-mo", CLEO],
      words: "You sent it to Bob. Bob passed it to Mo. Mo passed it to Priya.",
    });
    // Mo sent it to Priya, who passed it to me: me last.
    const tome = task({ from: "person-mo", to: ME, via: [CLEO] });
    expect(taskWay(tome, ME, name)).toEqual({
      faces: ["person-mo", CLEO, ME],
      words: "Mo sent it to Priya. Priya passed it to you.",
    });
    // Nobody passed it on: no way.
    expect(taskWay(task({ from: ME, to: BOB }), ME, name)).toBeNull();
    expect(wayWords([ME, BOB], ME, name)).toBe("You sent it to Bob.");
  });
});

describe("one icon for each state (unit S26, S31)", () => {
  it("names each tile", () => {
    expect(TILE_NAMES).toEqual({
      new: "New",
      review: "Review",
      "sent-back": "Sent back",
      stopped: "Stopped",
      failed: "Failed",
      awaiting: "Awaiting",
      running: "Running",
      "in-progress": "In progress",
      done: "Done",
      forwarded: "Forwarded",
    });
  });

  it("gives a run of mine running, stopped for every kind of stop, failed, review while it waits for my look, done", () => {
    const tiles = Object.fromEntries(RunState.options.map((state) => [state, runTile({ state })]));
    expect(tiles).toEqual({
      running: "running",
      "needs-input": "stopped",
      "needs-permission": "stopped",
      "needs-proof": "stopped",
      "needs-look": "review",
      done: "done",
      failed: "failed",
      stopped: "stopped",
    });
  });

  it("gives In's groups their tiles", () => {
    const set = todo({
      me: ME,
      tasks: [
        task(),
        task({ via: [CLEO] }),
        task({ from: ME, to: BOB, status: "rejected" }),
        task({ from: ME, to: BOB, status: "in-review", review: true }),
      ],
      runs: [],
    });
    expect(todoItems(set).map(todoTile)).toEqual(["new", "forwarded", "sent-back", "review"]);
  });

  it("gives what I did by hand done", () => {
    const one = task({ status: "done" });
    expect(boardTile({ handled: handled(one, "by-hand") })).toBe("done");
  });
});
