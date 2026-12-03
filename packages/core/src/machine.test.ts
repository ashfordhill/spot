import { describe, expect, it } from "vitest";
import {
  type Action,
  type ActionInput,
  actions,
  allowed,
  apply,
  ForbiddenMove,
} from "./machine.ts";
import {
  TaskStatus as Statuses,
  type Task,
  type TaskEventKind,
  type TaskStatus,
} from "./schemas.ts";

const SENDER = "person-sender";
const RECEIVER = "person-receiver";
const STRANGER = "person-stranger";
const NOW = "2026-12-02T12:00:00.000Z";
const THEN = "2026-12-01T09:00:00.000Z";

const statuses = Statuses.options;
type Who = "sender" | "receiver";
const personFor = { sender: SENDER, receiver: RECEIVER } as const;

function taskIn(status: TaskStatus, overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    from: SENDER,
    to: RECEIVER,
    title: "Add rate limits",
    prompt: "Use the gateway limiter.",
    done: { text: "Every route answers 429 past 60 calls.", proofs: ["pr-open"] },
    files: [],
    status,
    needs: status === "running" ? "input" : null,
    runPrompt: null,
    result: null,
    costUsd: null,
    events: [{ at: THEN, by: SENDER, kind: "sent", text: "" }],
    createdAt: THEN,
    updatedAt: THEN,
    ...overrides,
  };
}

const inputs: { [A in Action]: ActionInput[A] } = {
  send: {
    id: "task-new",
    to: RECEIVER,
    title: "Fix the flaky test",
    prompt: "",
    done: { text: "It passes 50 runs in a row.", proofs: [] },
    files: [{ id: "file-1", name: "trace.txt", size: 3, mime: "text/plain" }],
  },
  revise: {
    title: "Add rate limits, take two",
    prompt: "Use the new limiter.",
    done: { text: "Every route answers 429.", proofs: ["link"] },
    files: [{ id: "file-2", name: "limits.md", size: 9, mime: "text/markdown" }],
  },
  withdraw: {},
  reject: { reason: "  Wrong repository.  " },
  start: { runPrompt: "Use the gateway limiter, and add tests." },
  progress: { needs: "permission", costUsd: 0.25 },
  finish: {
    outcome: "done",
    summary: "Added the limiter.",
    proofs: [{ kind: "pr-open", value: "https://example.com/pr/1", ok: true }],
    costUsd: 0.84,
    model: "opus",
  },
};

type Row = {
  action: Exclude<Action, "send">;
  who: Who;
  from: TaskStatus[];
  to: TaskStatus;
  event: TaskEventKind | null;
};

/** The table of design section 4, less `send` (tested on its own below). */
const table: Row[] = [
  {
    action: "revise",
    who: "sender",
    from: ["waiting", "rejected"],
    to: "waiting",
    event: "revised",
  },
  {
    action: "withdraw",
    who: "sender",
    from: ["waiting", "rejected"],
    to: "withdrawn",
    event: "withdrawn",
  },
  {
    action: "reject",
    who: "receiver",
    from: ["waiting", "failed", "stopped"],
    to: "rejected",
    event: "rejected",
  },
  {
    action: "start",
    who: "receiver",
    from: ["waiting", "failed", "stopped"],
    to: "running",
    event: "started",
  },
  { action: "progress", who: "receiver", from: ["running"], to: "running", event: null },
  { action: "finish", who: "receiver", from: ["running"], to: "done", event: "done" },
];

const cases = table.flatMap((row) => row.from.map((status) => ({ ...row, status })));

describe("the task state machine", () => {
  it("send: anyone may send a new task; it starts waiting with a sent event", () => {
    expect(allowed(null, SENDER, "send")).toBe(true);
    const task = apply(null, SENDER, "send", inputs.send, NOW);
    expect(task).toEqual({
      id: "task-new",
      from: SENDER,
      to: RECEIVER,
      title: "Fix the flaky test",
      prompt: "",
      done: { text: "It passes 50 runs in a row.", proofs: [] },
      files: inputs.send.files,
      status: "waiting",
      needs: null,
      runPrompt: null,
      result: null,
      costUsd: null,
      events: [{ at: NOW, by: SENDER, kind: "sent", text: "" }],
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it.each(cases)("$action by the $who from $status gives $to", (row) => {
    const before = taskIn(row.status);
    const person = personFor[row.who];
    expect(allowed(before, person, row.action)).toBe(true);
    const after = apply(before, person, row.action, inputs[row.action] as never, NOW);

    expect(after.status).toBe(row.to);
    expect(after.updatedAt).toBe(NOW);
    expect(before.status).toBe(row.status); // the task given is left alone
    expect(before.events).toHaveLength(1);
    if (row.event === null) {
      expect(after.events).toEqual(before.events);
    } else {
      expect(after.events).toHaveLength(2);
      expect(after.events.at(-1)).toMatchObject({ at: NOW, by: person, kind: row.event });
    }
  });

  it("each move changes what the table says it changes", () => {
    const revised = apply(taskIn("rejected"), SENDER, "revise", inputs.revise, NOW);
    expect(revised).toMatchObject({ ...inputs.revise, status: "waiting" });

    const rejected = apply(taskIn("waiting"), RECEIVER, "reject", inputs.reject, NOW);
    expect(rejected.events.at(-1)?.text).toBe("Wrong repository.");
    expect(() => apply(taskIn("waiting"), RECEIVER, "reject", { reason: "   " }, NOW)).toThrow();

    const started = apply(taskIn("failed"), RECEIVER, "start", inputs.start, NOW);
    expect(started).toMatchObject({ runPrompt: inputs.start.runPrompt, needs: null });

    const progressed = apply(taskIn("running"), RECEIVER, "progress", inputs.progress, NOW);
    expect(progressed).toMatchObject({ needs: "permission", costUsd: 0.25 });

    const done = apply(taskIn("running"), RECEIVER, "finish", inputs.finish, NOW);
    expect(done).toMatchObject({
      status: "done",
      needs: null,
      costUsd: 0.84,
      result: {
        summary: "Added the limiter.",
        proofs: inputs.finish.proofs,
        costUsd: 0.84,
        model: "opus",
      },
    });
    expect(done.events.at(-1)?.text).toBe("");

    for (const outcome of ["failed", "stopped"] as const) {
      const ended = apply(
        taskIn("running"),
        RECEIVER,
        "finish",
        { ...inputs.finish, outcome, summary: "The tests would not run." },
        NOW,
      );
      expect(ended).toMatchObject({ status: outcome, needs: null, result: null });
      expect(ended.events.at(-1)).toMatchObject({
        kind: outcome,
        text: "The tests would not run.",
      });
    }
  });

  describe("every move the table forbids", () => {
    const people = { sender: SENDER, receiver: RECEIVER, stranger: STRANGER } as const;
    const forbidden: { action: Action; status: TaskStatus; who: keyof typeof people }[] = [];
    for (const action of actions) {
      for (const status of statuses) {
        for (const who of ["sender", "receiver", "stranger"] as const) {
          const ok = cases.some(
            (row) => row.action === action && row.status === status && row.who === who,
          );
          if (!ok) forbidden.push({ action, status, who });
        }
      }
    }

    it("covers every status, action and person outside the table", () => {
      // 7 actions × 7 statuses × 3 people, less the 12 allowed rows.
      expect(forbidden).toHaveLength(7 * 7 * 3 - cases.length);
    });

    it.each(forbidden)("$action by the $who on a $status task is refused", (move) => {
      const task = taskIn(move.status);
      const person = people[move.who];
      expect(allowed(task, person, move.action)).toBe(false);
      expect(() => apply(task, person, move.action, inputs[move.action] as never, NOW)).toThrow(
        ForbiddenMove,
      );
    });

    it("no move but send is allowed on a task that does not exist", () => {
      for (const action of actions) {
        if (action === "send") continue;
        expect(allowed(null, SENDER, action)).toBe(false);
        expect(() => apply(null, SENDER, action, inputs[action] as never, NOW)).toThrow(
          ForbiddenMove,
        );
      }
    });
  });

  it("a task sent to oneself lets that person make both sides' moves", () => {
    const self = taskIn("waiting", { to: SENDER });
    expect(allowed(self, SENDER, "revise")).toBe(true);
    expect(allowed(self, SENDER, "start")).toBe(true);
    expect(allowed(self, RECEIVER, "start")).toBe(false);
  });
});
