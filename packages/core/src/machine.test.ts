import { describe, expect, it } from "vitest";
import {
  type Action,
  type ActionInput,
  actions,
  allowed,
  apply,
  ForbiddenMove,
  passRefusal,
} from "./machine.ts";
import {
  TaskStatus as Statuses,
  type Task,
  type TaskEventKind,
  Task as TaskSchema,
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

/** The result an ended task holds. */
const ENDED: Task["result"] = {
  summary: "",
  proofs: [],
  costUsd: 0.1,
  model: "opus",
  usage: { workMs: 1000, turns: 1, tokensIn: 10, tokensOut: 2 },
  agent: "Claude Code",
  startedAt: THEN,
  endedAt: THEN,
  note: "",
  inputs: [],
  inputsCut: false,
};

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
    result: status === "done" || status === "failed" || status === "stopped" ? ENDED : null,
    costUsd: null,
    events: [{ at: THEN, by: SENDER, kind: "sent", text: "" }],
    via: [],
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
    usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
    agent: "Claude Code",
    startedAt: "2026-12-02T11:51:00.000Z",
    endedAt: "2026-12-02T11:59:30.000Z",
    inputs: [
      {
        at: "2026-12-02T11:55:00.000Z",
        by: RECEIVER,
        kind: "message",
        text: "Add tests.",
        about: null,
      },
    ],
    inputsCut: false,
  },
  note: { note: "  Notes are in the file.  " },
  pass: { to: STRANGER },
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
  { action: "note", who: "receiver", from: ["done", "failed", "stopped"], to: "done", event: null },
  { action: "pass", who: "receiver", from: ["waiting"], to: "waiting", event: "passed" },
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
      via: [],
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it.each(cases)("$action by the $who from $status gives $to", (row) => {
    const before = taskIn(row.status);
    const person = personFor[row.who];
    expect(allowed(before, person, row.action)).toBe(true);
    const after = apply(before, person, row.action, inputs[row.action] as never, NOW);

    // A note leaves the status as it was.
    expect(after.status).toBe(row.action === "note" ? row.status : row.to);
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
        usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
        agent: "Claude Code",
        startedAt: "2026-12-02T11:51:00.000Z",
        endedAt: "2026-12-02T11:59:30.000Z",
        note: "",
        inputs: inputs.finish.inputs,
        inputsCut: false,
      },
    });
    expect(done.events.at(-1)?.text).toBe("");
  });

  it("a failed and a stopped task get a result too: no summary, the proofs, the numbers", () => {
    const checked = [{ kind: "file" as const, value: "file-9", ok: true, name: "notes.md" }];
    for (const outcome of ["failed", "stopped"] as const) {
      const ended = apply(
        taskIn("running"),
        RECEIVER,
        "finish",
        { ...inputs.finish, outcome, summary: "The tests would not run.", proofs: checked },
        NOW,
      );
      expect(ended).toMatchObject({ status: outcome, needs: null, costUsd: 0.84 });
      expect(ended.result).toEqual({
        summary: "",
        proofs: checked,
        costUsd: 0.84,
        model: "opus",
        usage: inputs.finish.usage,
        agent: "Claude Code",
        startedAt: "2026-12-02T11:51:00.000Z",
        endedAt: "2026-12-02T11:59:30.000Z",
        note: "",
        inputs: inputs.finish.inputs,
        inputsCut: false,
      });
      // The reason stays the event's text.
      expect(ended.events.at(-1)).toMatchObject({
        kind: outcome,
        text: "The tests would not run.",
      });
    }
  });

  it("times left out of a finish are the task's last start and now", () => {
    const started = taskIn("running", {
      events: [
        { at: THEN, by: SENDER, kind: "sent", text: "" },
        { at: "2026-12-01T10:00:00.000Z", by: RECEIVER, kind: "started", text: "" },
        { at: "2026-12-01T11:00:00.000Z", by: RECEIVER, kind: "failed", text: "No." },
        { at: "2026-12-02T11:00:00.000Z", by: RECEIVER, kind: "started", text: "" },
      ],
    });
    const ended = apply(
      started,
      RECEIVER,
      "finish",
      { ...inputs.finish, startedAt: null, endedAt: null },
      NOW,
    );
    expect(ended.result).toMatchObject({ startedAt: "2026-12-02T11:00:00.000Z", endedAt: NOW });
  });

  it("note: the receiver writes one line on the result of an ended task; nothing else changes", () => {
    const ended = apply(taskIn("running"), RECEIVER, "finish", inputs.finish, THEN);
    const noted = apply(ended, RECEIVER, "note", inputs.note, NOW);
    expect(noted.result).toEqual({ ...ended.result, note: "Notes are in the file." });
    expect(noted).toMatchObject({ status: "done", updatedAt: NOW });
    expect(noted.events).toEqual(ended.events);
    // Written again, it is replaced; "" takes it away.
    expect(apply(noted, RECEIVER, "note", { note: "" }, NOW).result?.note).toBe("");
    // Not by the sender, and not on a task ended before results were kept.
    expect(allowed(noted, SENDER, "note")).toBe(false);
    const old = taskIn("failed", { result: null });
    expect(allowed(old, RECEIVER, "note")).toBe(false);
    expect(() => apply(old, RECEIVER, "note", inputs.note, NOW)).toThrow(ForbiddenMove);
  });

  describe("pass: the receiver hands a waiting task to someone else", () => {
    const NEXT = "person-next";

    it("changes who it is with, keeps it waiting, and says who passed it to whom", () => {
      const before = taskIn("waiting");
      const after = apply(before, RECEIVER, "pass", { to: NEXT }, NOW);
      expect(after).toEqual({
        ...before,
        to: NEXT,
        status: "waiting",
        via: [RECEIVER],
        events: [...before.events, { at: NOW, by: RECEIVER, kind: "passed", text: NEXT }],
        updatedAt: NOW,
      });
      // The task stays the sender's: the sender may still revise and withdraw it.
      expect(after.from).toBe(SENDER);
      expect(allowed(after, SENDER, "withdraw")).toBe(true);
      // The new receiver has the receiver's moves; the one who passed it has none left.
      expect(allowed(after, NEXT, "start")).toBe(true);
      expect(allowed(after, NEXT, "pass")).toBe(true);
      expect(allowed(after, RECEIVER, "start")).toBe(false);
      expect(allowed(after, RECEIVER, "pass")).toBe(false);
    });

    it("not to yourself", () => {
      const task = taskIn("waiting");
      expect(passRefusal(task, RECEIVER, RECEIVER)).toMatch(/not to yourself/);
      expect(() => apply(task, RECEIVER, "pass", { to: RECEIVER }, NOW)).toThrow(/yourself/);
    });

    it("not to the task's sender", () => {
      const task = taskIn("waiting");
      expect(passRefusal(task, RECEIVER, SENDER)).toMatch(/sent it/);
      expect(() => apply(task, RECEIVER, "pass", { to: SENDER }, NOW)).toThrow(/sent it/);
      expect(passRefusal(task, RECEIVER, NEXT)).toBeNull();
    });

    it("only while waiting, and only by the receiver", () => {
      for (const status of statuses) {
        const task = taskIn(status);
        expect(allowed(task, RECEIVER, "pass")).toBe(status === "waiting");
        expect(allowed(task, SENDER, "pass")).toBe(false);
        expect(allowed(task, NEXT, "pass")).toBe(false);
        if (status !== "waiting") {
          expect(() => apply(task, RECEIVER, "pass", { to: NEXT }, NOW)).toThrow(ForbiddenMove);
        }
      }
    });

    it("may go round: the same person may get it again later", () => {
      const once = apply(taskIn("waiting"), RECEIVER, "pass", { to: NEXT }, NOW);
      const back = apply(once, NEXT, "pass", { to: RECEIVER }, NOW);
      expect(back).toMatchObject({ to: RECEIVER, via: [RECEIVER, NEXT], status: "waiting" });
      const again = apply(back, RECEIVER, "pass", { to: NEXT }, NOW);
      expect(again).toMatchObject({ to: NEXT, via: [RECEIVER, NEXT, RECEIVER] });
      expect(again.events.map((event) => event.kind)).toEqual([
        "sent",
        "passed",
        "passed",
        "passed",
      ]);
    });

    it("a revise after a send-back leaves who it is with and who passed it as they are", () => {
      const passed = apply(taskIn("waiting"), RECEIVER, "pass", { to: NEXT }, NOW);
      const back = apply(passed, NEXT, "reject", { reason: "Not mine either." }, NOW);
      const revised = apply(back, SENDER, "revise", inputs.revise, NOW);
      expect(revised).toMatchObject({ status: "waiting", to: NEXT, via: [RECEIVER] });
    });

    it("leaves the run that went before with the one who passed it on", () => {
      // The receiver's run failed; they sent it back with a note to the sender; it was revised.
      const before = taskIn("waiting", {
        runPrompt: "My own prompt.",
        costUsd: 0.4,
        result: {
          summary: "",
          proofs: [{ kind: "file", value: "file-mine", ok: true, name: "notes.txt" }],
          costUsd: 0.4,
          model: "haiku",
          usage: { workMs: 1000, turns: 1, tokensIn: 10, tokensOut: 2 },
          agent: "Claude Code",
          startedAt: NOW,
          endedAt: NOW,
          note: "For the sender only.",
          inputs: [{ at: NOW, by: RECEIVER, kind: "stop", text: "", about: null }],
          inputsCut: false,
        },
      });
      const after = apply(before, RECEIVER, "pass", { to: NEXT }, NOW);
      expect(after).toMatchObject({ to: NEXT, result: null, runPrompt: null, costUsd: null });
      // What was asked stays as the sender wrote it.
      expect(after).toMatchObject({
        title: before.title,
        prompt: before.prompt,
        done: before.done,
      });
    });

    it("a task kept before passing existed reads with nobody in via", () => {
      const { via: _left, ...old } = taskIn("waiting");
      expect(TaskSchema.parse(old).via).toEqual([]);
    });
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
      // 9 actions × 7 statuses × 3 people, less the 16 allowed rows.
      expect(cases).toHaveLength(16);
      expect(forbidden).toHaveLength(9 * 7 * 3 - cases.length);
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
