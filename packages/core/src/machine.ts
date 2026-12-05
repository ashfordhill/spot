import { ARTIFACT_MISSING, anyArtifact } from "./artifact.ts";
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
import { noUsage } from "./schemas.ts";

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
  | "pass"
  | "done-by-hand"
  | "sign-off"
  | "return"
  | "restore";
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
  "done-by-hand",
  "sign-off",
  "return",
  "restore",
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
    /** Review before done (unit S22); never kept on a task to myself. */
    review?: boolean;
  };
  /** `review` left out keeps the task's own (unit S22). */
  revise: {
    title: string;
    prompt: string;
    done: DefinitionOfDone;
    files: FileRef[];
    review?: boolean;
  };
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
  /**
   * Finished by the person, not by an agent (unit S19): what they did ("" allowed) and the
   * artifact that shows it, a link or a file, as held.
   */
  "done-by-hand": { summary: string; artifact: Proof };
  /** The sender signs the work off (unit S22): the task is done. */
  "sign-off": Record<string, never>;
  /** The sender sends the work back for changes (unit S22): what should change, 1..2000. */
  return: { reason: string };
  /** The sender takes a withdrawn task out of the bin, back to where it was (unit S36). */
  restore: Record<string, never>;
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
  "done-by-hand": { who: "receiver", from: ["waiting"] },
  // Unit S22: while a task is in review, only its sender moves it, and only these two ways.
  "sign-off": { who: "sender", from: ["in-review"] },
  return: { who: "sender", from: ["in-review"] },
  // Unit S36: whatever is in a bin can be put back, by the one who put it there.
  restore: { who: "sender", from: ["withdrawn"] },
};

/** Each move as the screens say it, with the task in it (unit S25). */
const moveWords: Record<Action, string> = {
  send: "send this Spot",
  revise: "change this Spot",
  withdraw: "withdraw this Spot",
  reject: "send this Spot back",
  start: "run this Spot",
  progress: "report on this Spot",
  finish: "finish this Spot",
  note: "write a note on this Spot",
  pass: "pass this Spot on",
  "done-by-hand": "finish this Spot by hand",
  "sign-off": "sign this Spot off",
  return: "send this Spot back for changes",
  restore: "restore this Spot",
};

/**
 * Where a task is, as the screens say it (unit S25): "it has been sent back", never the table's
 * "rejected" or "in-review".
 */
export function statusWords(status: TaskStatus | "new"): string {
  switch (status) {
    case "rejected":
      return "it has been sent back";
    case "withdrawn":
      return "it has been withdrawn";
    case "in-review":
      return "it is in review";
    case "failed":
      return "its run failed";
    case "stopped":
      return "its run was stopped";
    case "new":
      return "it has not been sent";
    default:
      return `it is ${status}`;
  }
}

/** Why a move the table forbids is refused, in the screens' words (unit S25). */
export function moveRefusal(action: Action, status: TaskStatus | "new"): string {
  return `You cannot ${moveWords[action]} now: ${statusWords(status)}.`;
}

/** Thrown by `apply` on a move the table forbids. */
export class ForbiddenMove extends Error {
  constructor(action: Action, status: TaskStatus | "new") {
    super(moveRefusal(action, status));
    this.name = "ForbiddenMove";
  }
}

/**
 * Why a pass of the task by `personId` to `to` is refused, or null when it may go. Whether `to` is
 * on the hub is for the hub to say: the machine knows no people.
 */
export function passRefusal(task: Task, personId: string, to: string): string | null {
  if (to === personId) return "A Spot is passed on to someone else, not to yourself.";
  if (to === task.from) return "A Spot is not passed on to the person who sent it.";
  return null;
}

/** A task of my own (unit S19): I sent it to myself. */
export const ownTask = (task: Pick<Task, "from" | "to">): boolean => task.from === task.to;

/** Is The Definition of Done still to be written? Only a task of my own may wait so (unit S19). */
export const doneMissing = (task: Pick<Task, "done">): boolean => task.done.text.trim() === "";

/** Why a start or a pass is refused while The Definition of Done is empty. */
export const DONE_MISSING =
  "Write The Definition of Done first: a Spot is run or passed on only with one.";

/** Why a task for someone else is refused without The Definition of Done. */
export const DONE_REQUIRED = "The Definition of Done is required for a Spot sent to someone else.";

/**
 * May `personId` make this move? `task` is null for `send`: anyone may send a new task, and a
 * task that exists can never be sent again. A task of my own is never sent back (unit S19): I
 * remove it (withdraw) instead.
 */
export function allowed(task: Task | null, personId: string, action: Action): boolean {
  if (action === "send") return task === null;
  if (task === null) return false;
  const rule = rules[action];
  const person = rule.who === "sender" ? task.from : task.to;
  // A note is written on the result: a task ended before results were kept has none.
  if (action === "note" && task.result === null) return false;
  if (action === "reject" && ownTask(task)) return false;
  return person === personId && rule.from.includes(task.status);
}

/**
 * Why the move cannot be made while The Definition of Done is empty, or null when it can (unit
 * S19): a start and a pass need it; a send or a revise needs it unless the task is my own; done
 * by hand needs it unless the task is my own. `to` is the receiver (for a send, the one it goes to).
 */
export function doneRefusal(
  done: Pick<Task, "done">,
  action: Action,
  from: string,
  to: string,
): string | null {
  if (!doneMissing(done)) return null;
  if (action === "start" || action === "pass") return DONE_MISSING;
  if ((action === "send" || action === "revise" || action === "done-by-hand") && from !== to) {
    return DONE_REQUIRED;
  }
  return null;
}

/**
 * Where a withdrawn task goes back to when it is restored (unit S36): where it was when it was
 * withdrawn. A task is withdrawn only while it waits or was sent back (the table), so the last
 * move before it that is not a withdraw or a restore says which: a send-back leaves it sent back
 * to its sender; anything else (sent, sent again, passed on, returned after it was done by hand,
 * restored) leaves it waiting with whoever has it.
 */
export function restoresTo(task: Pick<Task, "events">): "waiting" | "rejected" {
  const before = task.events.findLast(
    (event) => event.kind !== "withdrawn" && event.kind !== "restored",
  );
  return before?.kind === "rejected" ? "rejected" : "waiting";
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
    const refused = doneRefusal(i, "send", personId, i.to);
    if (refused) throw new Error(refused);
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
      // I do not review my own work (unit S22).
      review: (i.review ?? false) && i.to !== personId,
      createdAt: now,
      updatedAt: now,
    };
  }

  const refused = doneRefusal(
    action === "revise" ? (input as ActionInput["revise"]) : task,
    action,
    task.from,
    task.to,
  );
  if (refused) throw new Error(refused);
  const next: Task = { ...task, events: [...task.events], updatedAt: now };
  switch (action) {
    case "revise": {
      const i = input as ActionInput["revise"];
      next.title = i.title;
      next.prompt = i.prompt;
      next.done = i.done;
      next.files = i.files;
      next.status = "waiting";
      next.review = (i.review ?? task.review) && !ownTask(task);
      next.events.push(event("revised"));
      break;
    }
    case "withdraw":
      next.status = "withdrawn";
      next.events.push(event("withdrawn"));
      break;
    case "reject": {
      const reason = (input as ActionInput["reject"]).reason.trim();
      if (reason === "") throw new Error("A Spot is sent back with a reason.");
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
      // An artifact always (unit S22): nothing is done, or goes to review, without one that holds.
      if (i.outcome === "done" && !anyArtifact(i.proofs)) throw new Error(ARTIFACT_MISSING);
      // With review before done, the work waits for its sender to sign it off (unit S22).
      next.status = i.outcome === "done" && task.review ? "in-review" : i.outcome;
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
        byHand: false,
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
      // A task of my own passed on becomes an ordinary task from me (unit S19): I am its sender,
      // not someone it went through.
      next.via = ownTask(task) ? task.via : [...task.via, personId];
      // A run that went before (one that failed, then was sent back and revised) was the one who
      // passed it on's: its result (their note to the sender, the files they handed back, what
      // they gave their agent), the prompt they ran and its cost do not go to the next person.
      next.result = null;
      next.runPrompt = null;
      next.costUsd = null;
      next.events.push(event("passed", to));
      break;
    }
    case "done-by-hand": {
      // No run: no usage, no cost, no agent; the artifact given is the result's one proof.
      const i = input as ActionInput["done-by-hand"];
      if (!anyArtifact([i.artifact])) throw new Error(ARTIFACT_MISSING);
      next.status = task.review ? "in-review" : "done";
      next.needs = null;
      next.costUsd = null;
      next.result = {
        summary: i.summary.trim(),
        proofs: [i.artifact],
        costUsd: null,
        model: null,
        usage: noUsage(),
        agent: "",
        startedAt: now,
        endedAt: now,
        note: "",
        inputs: [],
        inputsCut: false,
        byHand: true,
      };
      next.events.push(event("done"));
      break;
    }
    case "sign-off":
      next.status = "done";
      next.needs = null;
      next.events.push(event("signed-off"));
      break;
    case "return": {
      // Unit S22: back to the person who did it. A run carries on, waiting for them (their desk
      // asks them with what should change); work finished by hand waits in their inbox again.
      const reason = (input as ActionInput["return"]).reason.trim();
      if (reason === "") throw new Error("Work is sent back with what should change.");
      if (task.result?.byHand) {
        next.status = "waiting";
        next.needs = null;
      } else {
        next.status = "running";
        next.needs = "input";
      }
      next.events.push(event("returned", reason));
      break;
    }
    case "restore":
      // Unit S36: back where it was, and nothing else of it changes: its words, files, review,
      // who has it and the way it came are as they were when it was withdrawn.
      next.status = restoresTo(task);
      next.needs = null;
      next.events.push(event("restored"));
      break;
  }
  return next;
}

/** When the task last started running: its last `started` event, or when it was sent. */
export function lastStart(task: Task): string {
  return task.events.findLast((event) => event.kind === "started")?.at ?? task.createdAt;
}
