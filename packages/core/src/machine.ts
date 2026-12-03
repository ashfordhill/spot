import type {
  DefinitionOfDone,
  FileRef,
  Need,
  Outcome,
  Proof,
  Task,
  TaskEvent,
  TaskStatus,
} from "./schemas.ts";

/*
 * What may happen to a task (design section 4). `allowed` answers whether a person may make a
 * move; `apply` makes it. The hub is the only place that calls `apply` for real.
 */

export type Action = "send" | "revise" | "withdraw" | "reject" | "start" | "progress" | "finish";
export const actions: readonly Action[] = [
  "send",
  "revise",
  "withdraw",
  "reject",
  "start",
  "progress",
  "finish",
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
    summary: string;
    proofs: Proof[];
    costUsd: number | null;
    model: string | null;
  };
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
};

/** Thrown by `apply` on a move the table forbids. */
export class ForbiddenMove extends Error {
  constructor(action: Action, status: TaskStatus | "new") {
    super(`You cannot ${action} a task that is ${status}.`);
    this.name = "ForbiddenMove";
  }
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
      if (i.outcome === "done") {
        next.result = {
          summary: i.summary,
          proofs: i.proofs,
          costUsd: i.costUsd,
          model: i.model,
        };
      }
      next.events.push(event(i.outcome, i.outcome === "done" ? "" : i.summary));
      break;
    }
  }
  return next;
}
