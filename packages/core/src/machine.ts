import type {
  DefinitionOfDone,
  FileRef,
  Input,
  Need,
  Outcome,
  Proof,
  Task,
  TaskEvent,
  TaskStatus,
  Usage,
} from "./schemas.ts";

/*
 * What may happen to a task (design section 4). `allowed` answers whether a person may make a
 * move; `apply` makes it. The hub is the only place that calls `apply` for real.
 */

export type Action =
  | "send"
  | "revise"
  | "withdraw"
  | "reject"
  | "start"
  | "progress"
  | "finish"
  | "note"
  | "pass";
export const actions: readonly Action[] = [
  "send",
  "revise",
  "withdraw",
  "reject",
  "start",
  "progress",
  "finish",
  "note",
  "pass",
];

export type ActionInput = {
  /** The new task's id is given, so `apply` stays pure. */
  send: {
    id: string;
    to: string;
    title: string;
    prompt: string;
    done: DefinitionOfDone;
    files: FileRef[];
  };
  revise: { title: string; prompt: string; done: DefinitionOfDone; files: FileRef[] };
  withdraw: Record<string, never>;
  reject: { reason: string };
  start: { runPrompt: string };
  progress: { needs: Need | null; costUsd: number | null };
  finish: {
    outcome: Outcome;
    /** The done summary, or the reason it failed (the event's text). */
    summary: string;
    proofs: Proof[];
    costUsd: number | null;
    model: string | null;
    usage: Usage;
    /** The agent's name as shown. */
    agent: string;
    /** null: when the task last started. */
    startedAt: string | null;
    /** null: now. */
    endedAt: string | null;
    /** What the receiver gave the agent during the run, in order (unit S17). */
    inputs: Input[];
    /** Some inputs were dropped, past 500. */
    inputsCut: boolean;
  };
  note: { note: string };
  /** The person it goes to now: on the hub, not the one passing it, not its sender. */
  pass: { to: string };
};

type Rule = { who: "sender" | "receiver"; from: readonly TaskStatus[] };

/** The table, less `send`, which only a task that does not exist yet allows. */
const rules: Record<Exclude<Action, "send">, Rule> = {
  revise: { who: "sender", from: ["waiting", "rejected"] },
  withdraw: { who: "sender", from: ["waiting", "rejected"] },
  reject: { who: "receiver", from: ["waiting", "failed", "stopped"] },
  start: { who: "receiver", from: ["waiting", "failed", "stopped"] },
  progress: { who: "receiver", from: ["running"] },
  finish: { who: "receiver", from: ["running"] },
  note: { who: "receiver", from: ["done", "failed", "stopped"] },
  pass: { who: "receiver", from: ["waiting"] },
};

/** Thrown by `apply` on a move the table forbids. */
export class ForbiddenMove extends Error {
  constructor(action: Action, status: TaskStatus | "new") {
    super(`You cannot ${action} a task that is ${status}.`);
    this.name = "ForbiddenMove";
  }
}

/**
 * Why a pass of the task by `personId` to `to` is refused, or null when it may go. Whether `to` is
 * on the hub is for the hub to say: the machine knows no people.
 */
export function passRefusal(task: Task, personId: string, to: string): string | null {
  if (to === personId) return "A task is passed on to someone else, not to yourself.";
  if (to === task.from) return "A task is not passed on to the person who sent it.";
  return null;
}

/**
 * May `personId` make this move? `task` is null for `send`: anyone may send a new task, and a
 * task that exists can never be sent again.
 */
export function allowed(task: Task | null, personId: string, action: Action): boolean {
  if (action === "send") return task === null;
  if (task === null) return false;
  const rule = rules[action];
  const person = rule.who === "sender" ? task.from : task.to;
  // A note is written on the result: a task ended before results were kept has none.
  if (action === "note" && task.result === null) return false;
  return person === personId && rule.from.includes(task.status);
}

/** Makes the move and returns the changed task (the one given is left alone). */
export function apply<A extends Action>(
  task: Task | null,
  personId: string,
  action: A,
  input: ActionInput[A],
  now: string,
): Task {
  if (!allowed(task, personId, action)) throw new ForbiddenMove(action, task?.status ?? "new");
  const event = (kind: TaskEvent["kind"], text = ""): TaskEvent => ({
    at: now,
    by: personId,
    kind,
    text,
  });

  if (action === "send" || task === null) {
    const i = input as ActionInput["send"];
    return {
      id: i.id,
      from: personId,
      to: i.to,
      title: i.title,
      prompt: i.prompt,
      done: i.done,
      files: i.files,
      status: "waiting",
      needs: null,
      runPrompt: null,
      result: null,
      costUsd: null,
      events: [event("sent")],
      via: [],
      createdAt: now,
      updatedAt: now,
    };
  }

  const next: Task = { ...task, events: [...task.events], updatedAt: now };
  switch (action) {
    case "revise": {
      const i = input as ActionInput["revise"];
      next.title = i.title;
      next.prompt = i.prompt;
      next.done = i.done;
      next.files = i.files;
      next.status = "waiting";
      next.events.push(event("revised"));
      break;
    }
    case "withdraw":
      next.status = "withdrawn";
      next.events.push(event("withdrawn"));
      break;
    case "reject": {
      const reason = (input as ActionInput["reject"]).reason.trim();
      if (reason === "") throw new Error("A task is sent back with a reason.");
      next.status = "rejected";
      next.needs = null;
      next.events.push(event("rejected", reason));
      break;
    }
    case "start":
      next.status = "running";
      next.needs = null;
      next.runPrompt = (input as ActionInput["start"]).runPrompt;
      next.events.push(event("started"));
      break;
    case "progress": {
      const i = input as ActionInput["progress"];
      next.needs = i.needs;
      next.costUsd = i.costUsd;
      break;
    }
    case "finish": {
      const i = input as ActionInput["finish"];
      next.status = i.outcome;
      next.needs = null;
      next.costUsd = i.costUsd;
      // Every ending has a result, so the sender sees what a failed or stopped run took too.
      next.result = {
        summary: i.outcome === "done" ? i.summary : "",
        proofs: i.proofs,
        costUsd: i.costUsd,
        model: i.model,
        usage: i.usage,
        agent: i.agent,
        startedAt: i.startedAt ?? lastStart(task),
        endedAt: i.endedAt ?? now,
        note: "",
        inputs: i.inputs,
        inputsCut: i.inputsCut,
      };
      next.events.push(event(i.outcome, i.outcome === "done" ? "" : i.summary));
      break;
    }
    case "note": {
      const { note } = input as ActionInput["note"];
      if (next.result) next.result = { ...next.result, note: note.trim() };
      break;
    }
    case "pass": {
      // Only who it is with changes: the task stays the sender's, and stays waiting.
      const { to } = input as ActionInput["pass"];
      const refused = passRefusal(task, personId, to);
      if (refused) throw new Error(refused);
      next.to = to;
      next.via = [...task.via, personId];
      // A run that went before (one that failed, then was sent back and revised) was the one who
      // passed it on's: its result (their note to the sender, the files they handed back, what
      // they gave their agent), the prompt they ran and its cost do not go to the next person.
      next.result = null;
      next.runPrompt = null;
      next.costUsd = null;
      next.events.push(event("passed", to));
      break;
    }
  }
  return next;
}

/** When the task last started running: its last `started` event, or when it was sent. */
export function lastStart(task: Task): string {
  return task.events.findLast((event) => event.kind === "started")?.at ?? task.createdAt;
}
