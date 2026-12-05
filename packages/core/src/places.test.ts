import { describe, expect, it } from "vitest";
import {
  awaitingThem,
  binOf,
  boardTile,
  dashboardLanes,
  type Place,
  placesOf,
  runLine,
  runTile,
  sentLanes,
  sentLine,
  sentTile,
  TILE_NAMES,
} from "./places.ts";
import { type Handled, noUsage, type Run, RunState, type Task, TaskStatus } from "./schemas.ts";
import { todo, todoItems } from "./todo.ts";

/*
 * One place for each task (unit S26): the table of the brief, line by line, from both sides, and
 * that no task is on two screens.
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

const handled = (of: Task, what: Handled["what"]): Handled => ({
  taskId: of.id,
  title: of.title,
  from: of.from,
  what,
  to: what === "forwarded" ? CLEO : null,
  reason: what === "sent-back" ? "Which bucket?" : null,
  summary: what === "by-hand" ? "Merged it." : null,
  artifact:
    what === "by-hand" ? { kind: "link", value: "https://x.example.test/1", ok: true } : null,
  at: at(5),
});

/** Where the task is for `me`, as "screen/where" strings. */
const where = (
  of: Task,
  input: { me?: string; runs?: Run[]; handled?: Handled[]; tasks?: Task[] } = {},
): string[] => {
  const places = placesOf({
    me: input.me ?? ME,
    tasks: input.tasks ?? [of],
    runs: input.runs ?? [],
    handled: input.handled ?? [],
    complete: true,
  });
  return (places.get(of.id) ?? []).map((p: Place) => `${p.screen}/${p.where}`);
};

describe("one place for each task: as the one doing the work (unit S26)", () => {
  it("not started: Inbox, New", () => {
    expect(where(task())).toEqual(["inbox/New"]);
    // A task of my own too.
    expect(where(task({ from: ME }))).toEqual(["inbox/New"]);
  });

  it("an agent is working: Dashboard, Running", () => {
    const mine = task({ status: "running" });
    expect(where(mine, { runs: [run(mine)] })).toEqual(["dashboard/Running"]);
  });

  it("my run waits or was stopped (a question, a permission, an artifact, stopped by me, returned for changes): Inbox, Stopped", () => {
    for (const state of ["needs-input", "needs-permission", "needs-proof"] as const) {
      const mine = task({ status: "running", needs: "input" });
      expect([state, where(mine, { runs: [run(mine, { state })] })]).toEqual([
        state,
        ["inbox/Stopped"],
      ]);
    }
    const stopped = task({ status: "stopped" });
    expect(where(stopped, { runs: [run(stopped, { state: "stopped" })] })).toEqual([
      "inbox/Stopped",
    ]);
    const returned = task({
      status: "running",
      needs: "input",
      review: true,
      events: [
        { at: at(1), by: BOB, kind: "sent", text: "" },
        { at: at(4), by: BOB, kind: "returned", text: "Shorter, please." },
      ],
    });
    const asks = run(returned, { state: "needs-input", question: "Bob wants changes: Shorter." });
    expect(where(returned, { runs: [asks] })).toEqual(["inbox/Stopped"]);
  });

  it("my run failed: Inbox, Failed", () => {
    const mine = task({ status: "failed" });
    expect(where(mine, { runs: [run(mine, { state: "failed" })] })).toEqual(["inbox/Failed"]);
  });

  it("waits for its sender's sign-off: Dashboard, In review", () => {
    const mine = task({ status: "in-review", review: true });
    expect(where(mine, { runs: [run(mine, { state: "done" })] })).toEqual(["dashboard/In review"]);
    // Done by hand, in review: the same.
    const byHand = task({ status: "in-review", review: true });
    expect(where(byHand, { handled: [handled(byHand, "by-hand")] })).toEqual([
      "dashboard/In review",
    ]);
  });

  it("done; sent back by me; passed on by me: Dashboard, Done", () => {
    const done = task({ status: "done" });
    expect(where(done, { runs: [run(done, { state: "done" })] })).toEqual(["dashboard/Done"]);
    const byHand = task({ status: "done" });
    expect(where(byHand, { handled: [handled(byHand, "by-hand")] })).toEqual(["dashboard/Done"]);
    const back = task({ status: "rejected" });
    expect(where(back, { handled: [handled(back, "sent-back")] })).toEqual(["dashboard/Done"]);
    // Sent back after its run failed: the run leaves; the record stays.
    const failedFirst = task({ status: "rejected" });
    expect(
      where(failedFirst, {
        runs: [run(failedFirst, { state: "failed" })],
        handled: [handled(failedFirst, "sent-back")],
      }),
    ).toEqual(["dashboard/Done"]);
    // Passed on: no longer mine to read; the record says what I did.
    const passed = task({ to: CLEO, via: [ME] });
    expect(where(passed, { tasks: [], handled: [handled(passed, "forwarded")] })).toEqual([
      "dashboard/Done",
    ]);
    // Still known here, waiting with Cleo: still Done for me (the e2e found it gone, unit S26).
    expect(where(passed, { handled: [handled(passed, "forwarded")] })).toEqual(["dashboard/Done"]);
    // Passed back to me: New, and the record is not on the board while the desk still has it.
    const passedBack = task({ to: ME, via: [ME, CLEO] });
    expect(where(passedBack, { handled: [handled(passedBack, "forwarded")] })).toEqual([
      "inbox/New",
    ]);
  });
});

describe("one place for each task: as the sender (unit S26)", () => {
  const sent = (more: Partial<Task> = {}) => task({ from: ME, to: BOB, ...more });

  it("the other person has it and no agent is working (not started, or their run waits, was stopped or failed): Sent, Waiting", () => {
    expect(where(sent())).toEqual(["sent/Waiting"]);
    expect(where(sent({ status: "stopped" }))).toEqual(["sent/Waiting"]);
    expect(where(sent({ status: "failed" }))).toEqual(["sent/Waiting"]);
    for (const needs of ["input", "permission", "proof"] as const) {
      expect([needs, where(sent({ status: "running", needs }))]).toEqual([needs, ["sent/Waiting"]]);
    }
  });

  it("their agent is working: Sent, Running", () => {
    expect(where(sent({ status: "running" }))).toEqual(["sent/Running"]);
  });

  it("done: Sent, Done", () => {
    expect(where(sent({ status: "done" }))).toEqual(["sent/Done"]);
  });

  it("came for my review: Inbox, Review, not on Sent", () => {
    expect(where(sent({ status: "in-review", review: true }))).toEqual(["inbox/Review"]);
  });

  it("was sent back to me: Inbox, Sent back, not on Sent", () => {
    expect(where(sent({ status: "rejected" }))).toEqual(["inbox/Sent back"]);
  });

  it("keeps the rules the table does not name: one finished by hand and returned waits with them; withdrawn is in the bin alone; a task of my own is never on Sent", () => {
    const returned = sent({
      status: "waiting",
      events: [
        { at: at(1), by: ME, kind: "sent", text: "" },
        { at: at(6), by: ME, kind: "returned", text: "Wrong page." },
      ],
    });
    expect(where(returned)).toEqual(["sent/Waiting"]);
    expect(where(returned, { me: BOB })).toEqual(["inbox/New"]);
    // Withdrawn (unit S30): in Sent's bin, in no lane; nowhere for the one it was sent to.
    expect(where(sent({ status: "withdrawn" }))).toEqual(["sent/The bin"]);
    expect(where(sent({ status: "withdrawn" }), { me: BOB })).toEqual([]);
    // A task of my own I removed is not in the bin: it was never sent.
    expect(where(task({ from: ME, to: ME, status: "withdrawn" }))).toEqual([]);
    for (const status of TaskStatus.options) {
      const own = task({ from: ME, to: ME, status });
      expect(where(own).filter((place) => place.startsWith("sent"))).toEqual([]);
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
    // In no lane of Sent.
    for (const lane of sentLanes([early, late])) expect(lane.items).toEqual([]);
  });

  it("says when a task was withdrawn: its last withdrawn event, else its last change", () => {
    const old = withdrawn(4, { events: [], updatedAt: at(7) });
    expect(binOf([old], ME)[0]?.at).toBe(at(7));
  });
});

describe("no task is on two screens (unit S26)", () => {
  it("for every status and every state of my run, from both sides", () => {
    for (const status of TaskStatus.options) {
      for (const state of [null, ...RunState.options]) {
        for (const needs of [null, "input"] as const) {
          const one = task({ status, needs: status === "running" ? needs : null, review: true });
          const runs = state ? [run(one, { state })] : [];
          const mine = where(one, { runs });
          expect([status, state, needs, mine.length <= 1]).toEqual([status, state, needs, true]);
          const theirs = where(one, { me: BOB });
          expect([status, needs, theirs.length <= 1]).toEqual([status, needs, true]);
        }
      }
    }
  });

  it("for every status of a task I handled (a record is kept only once it has no run going), from both sides", () => {
    for (const what of ["sent-back", "by-hand", "forwarded"] as const) {
      for (const status of TaskStatus.options) {
        const one = task({ status, review: true });
        const mine = where(one, { handled: [handled(one, what)] });
        expect([what, status, mine.length <= 1]).toEqual([what, status, true]);
        // Back in my inbox (sent again, or returned by hand), it is in New alone.
        if (status === "waiting") expect([what, mine]).toEqual([what, ["inbox/New"]]);
        expect(where(one, { me: BOB }).length <= 1).toBe(true);
      }
    }
  });

  it("holds nothing on the Dashboard or Sent that needs me", () => {
    const failing = task({ status: "failed" });
    const asking = task({ status: "running", needs: "input" });
    const back = task({ from: ME, to: BOB, status: "rejected" });
    const review = task({ from: ME, to: BOB, status: "in-review", review: true });
    const runs = [run(failing, { state: "failed" }), run(asking, { state: "needs-input" })];
    const tasks = [failing, asking, back, review];
    const lanes = [
      ...dashboardLanes({ runs, tasks: Object.fromEntries(tasks.map((t) => [t.id, t])) }),
      ...sentLanes([back, review]),
    ];
    expect(lanes.map((lane) => lane.items.length)).toEqual([0, 0, 0, 0, 0, 0]);
    expect(todoItems(todo({ me: ME, tasks, runs }))).toHaveLength(4);
  });

  it("names three lanes on each board, and no Todo", () => {
    expect(dashboardLanes({ runs: [] }).map((lane) => lane.name)).toEqual([
      "Running",
      "In review",
      "Done",
    ]);
    expect(sentLanes([]).map((lane) => lane.name)).toEqual(["Waiting", "Running", "Done"]);
  });
});

describe("one icon for each state (unit S26)", () => {
  it("names each tile", () => {
    expect(Object.values(TILE_NAMES)).toEqual([
      "New",
      "Review",
      "Sent back",
      "Stopped",
      "Failed",
      "Awaiting",
      "Running",
      "Done",
      "Forwarded",
    ]);
  });

  it("gives a run of mine running, stopped for every kind of stop, failed, done, and awaiting while in review", () => {
    const tiles = Object.fromEntries(RunState.options.map((state) => [state, runTile({ state })]));
    expect(tiles).toEqual({
      running: "running",
      "needs-input": "stopped",
      "needs-permission": "stopped",
      "needs-proof": "stopped",
      done: "done",
      failed: "failed",
      stopped: "stopped",
    });
    expect(runTile({ state: "done" }, { status: "in-review" })).toBe("awaiting");
  });

  it("gives a sent task awaiting while it is with the other person, failed when their run failed, running, done", () => {
    expect(sentTile({ status: "waiting", needs: null })).toBe("awaiting");
    expect(sentTile({ status: "stopped", needs: null })).toBe("awaiting");
    expect(sentTile({ status: "running", needs: "permission" })).toBe("awaiting");
    expect(sentTile({ status: "failed", needs: null })).toBe("failed");
    expect(sentTile({ status: "running", needs: null })).toBe("running");
    expect(sentTile({ status: "done", needs: null })).toBe("done");
    expect(awaitingThem({ status: "done", needs: null })).toBe(false);
  });

  it("gives what I handled the spot going back or on, or done; awaiting while in review", () => {
    const one = task({ status: "done" });
    expect(boardTile({ handled: handled(one, "sent-back") })).toBe("sent-back");
    expect(boardTile({ handled: handled(one, "forwarded") })).toBe("forwarded");
    expect(boardTile({ handled: handled(one, "by-hand") })).toBe("done");
    const review = { ...one, status: "in-review" as const };
    expect(boardTile({ handled: handled(review, "by-hand") }, { [one.id]: review })).toBe(
      "awaiting",
    );
  });
});

describe("what a row or card says (unit S26)", () => {
  it("says which kind of stop it is, in words", () => {
    const of = task({ status: "running", needs: "input" });
    expect(runLine(run(of, { state: "needs-input", question: "Which branch?" }), of)).toBe(
      "Has a question: Which branch?",
    );
    expect(
      runLine(run(of, { state: "needs-permission", denied: [{ tool: "Bash", input: "x" }] })),
    ).toBe("Needs a permission before it can go on.");
    expect(
      runLine(
        run(of, {
          state: "needs-proof",
          proofs: [{ kind: "file", value: "", ok: false, label: "File" }],
        }),
      ),
    ).toBe("Needs an artifact: File.");
    // Each by its label: the artifact's, else the task's, else its id (unit S27).
    const asked = task({
      status: "running",
      needs: "proof",
      done: { text: "x", proofs: ["github:pr-open", "email"], labels: { "github:pr-open": "PR" } },
    });
    expect(
      runLine(
        run(asked, {
          state: "needs-proof",
          proofs: [
            { kind: "github:pr-open", value: "", ok: false },
            { kind: "email", value: "", ok: false, label: "Email" },
            { kind: "x:y", value: "", ok: false },
          ],
        }),
        asked,
      ),
    ).toBe("Needs an artifact: PR, Email and x:y.");
    expect(runLine(run(of, { state: "needs-proof" }))).toBe("Needs an artifact.");
    expect(runLine(run(of, { state: "stopped" }))).toBe("Stopped by you.");
    const returned = task({
      status: "running",
      needs: "input",
      events: [{ at: at(4), by: BOB, kind: "returned", text: "Shorter." }],
    });
    expect(
      runLine(
        run(returned, { state: "needs-input", question: "Bob wants changes: Shorter." }),
        returned,
      ),
    ).toBe("Bob wants changes: Shorter.");
    expect(runLine(run(of, { state: "failed", error: "The tests fail." }))).toBe("The tests fail.");
    expect(runLine(run(of, { state: "running" }))).toBe("shop-web");
  });

  it("says on Sent why a task waits with the other person, in their name", () => {
    const of = (more: Partial<Task>) => task({ from: ME, to: BOB, ...more });
    expect(sentLine(of({ status: "running", needs: "input" }), "Bob")).toBe(
      "Bob's run has a question",
    );
    expect(sentLine(of({ status: "running", needs: "permission" }), "Bob")).toBe(
      "Bob's run needs a permission",
    );
    expect(sentLine(of({ status: "running", needs: "proof" }), "Bob")).toBe(
      "Bob's run needs an artifact",
    );
    expect(sentLine(of({ status: "stopped" }), "Bob")).toBe("Bob's run was stopped");
    const failed = of({
      status: "failed",
      events: [{ at: at(3), by: BOB, kind: "failed", text: "The build fails." }],
    });
    expect(sentLine(failed, "Bob")).toBe("Bob's run failed: The build fails.");
    const returned = of({
      status: "running",
      needs: "input",
      events: [{ at: at(4), by: ME, kind: "returned", text: "Shorter." }],
    });
    expect(sentLine(returned, "Bob")).toBe("You asked Bob for changes: Shorter.");
    expect(sentLine(of({}), "Bob")).toBe("It is done.");
    expect(sentLine(of({ status: "running" }), "Bob")).toBe("It is done.");
  });
});
