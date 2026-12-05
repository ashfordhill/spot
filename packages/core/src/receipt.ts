import { z } from "zod";
import { askOf } from "./artifact.ts";
import {
  FileRef,
  Input,
  Outcome,
  Proof,
  ProofKind,
  type Task,
  type TaskEvent,
  type TaskResult,
  Usage,
} from "./schemas.ts";

/*
 * The receipt as data (unit S17): everything the receipt's pop-up shows, as one JSON document a
 * person can copy and another tool can fetch (`GET /tasks/:id/receipt` on the hub, `GET
 * /api/tasks/:id/receipt` on the desk). The hub builds it from the task and its result; the
 * receiver's desk builds the same from its own run when the hub cannot be reached.
 */

const id = z.string().min(1);
const time = z.string().min(1);

/** A prompt as it was given: by whom, when, and its words as written. */
export const GivenPrompt = z.object({ at: time, by: id, text: z.string() });
export type GivenPrompt = z.infer<typeof GivenPrompt>;

/**
 * What the run took, as the receipt says it (unit S30): the time worked and the tokens, both
 * numbers kept (on the screens one line, "Tokens", their sum). A run's turns are not on it: a
 * receipt kept before, with them, is read without them.
 */
export const ReceiptUsage = Usage.pick({ workMs: true, tokensIn: true, tokensOut: true });
export type ReceiptUsage = z.infer<typeof ReceiptUsage>;

export const Receipt = z.object({
  task: z.object({
    id,
    title: z.string(),
    from: id,
    to: id,
    via: z.array(id),
    done: z.object({
      text: z.string(),
      proofs: z.array(ProofKind),
      /** The label of each kind asked for (unit S27). */
      labels: z.record(z.string(), z.string()).optional(),
    }),
  }),
  /** How the run ended. */
  status: Outcome,
  startedAt: time,
  endedAt: time,
  prompts: z.object({
    /** The prompt as the sender last sent it: by the sender, at the last "sent" or "revised". */
    sent: GivenPrompt,
    /** The prompt the receiver ran: by the receiver, when it started. Null: done by hand, no run. */
    run: GivenPrompt.nullable(),
  }),
  /**
   * What the receiver gave the agent during the run, in order: the prompts they sent after the
   * first (what they said, their answers, the changes the sender asked for passed on), and the
   * permissions, acceptances and stops.
   */
  inputs: z.array(Input),
  /** More than 500 inputs: the rest were not kept. */
  inputsCut: z.boolean(),
  /** The agent's name as shown. */
  agent: z.string(),
  model: z.string().nullable(),
  usage: ReceiptUsage,
  costUsd: z.number().nonnegative().nullable(),
  proofs: z.array(Proof),
  /** The files handed back. */
  files: z.array(FileRef),
  summary: z.string(),
  /** The receiver's line to the sender. */
  note: z.string(),
  /** Finished by the receiver by hand (unit S19): no run, no agent. */
  byHand: z.boolean(),
  /** How many times the task was sent back (unit S19). */
  sentBack: z.number().int().nonnegative(),
  /** How many times its sender returned the work for changes (unit S22). */
  returned: z.number().int().nonnegative(),
  // S30: no `followUps` (the owner: "doesn't make sense"); a receipt kept with it reads without it.
});
export type Receipt = z.infer<typeof Receipt>;

const outcomes: readonly string[] = Outcome.options;

/** How the task's run last ended: its last done, failed or stopped event. */
export function outcomeOf(task: Task): Outcome {
  const ended = task.events.findLast((event) => outcomes.includes(event.kind));
  if (ended) return ended.kind as Outcome;
  return outcomes.includes(task.status) ? (task.status as Outcome) : "stopped";
}

/** How many times the task was sent back: its "rejected" events (unit S19). */
export const sentBackCount = (task: Pick<Task, "events">): number =>
  task.events.filter((event) => event.kind === "rejected").length;

/** How many times the sender returned the work for changes: its "returned" events (unit S22). */
export const returnedCount = (task: Pick<Task, "events">): number =>
  task.events.filter((event) => event.kind === "returned").length;

/**
 * The sender's return for changes (unit S22) while it is the task's latest move: its text is what
 * they want changed. Null when the task has moved on since, or was never returned. A trip to the
 * bin and back (unit S36: withdrawn, then restored) is no move: the task is back as it was.
 */
export const lastReturn = (task: Pick<Task, "events">): TaskEvent | null => {
  let at = task.events.length - 1;
  while (task.events[at]?.kind === "restored" && task.events[at - 1]?.kind === "withdrawn") at -= 2;
  const last = task.events[at];
  return last?.kind === "returned" ? last : null;
};

/**
 * The prompts the receiver sent the agent after the first (unit S30): what they said while it
 * worked or to start it again, and their answers to its questions (a sender's return for changes,
 * passed on, among them), in order. The first prompt is `prompts.run`.
 */
export const laterPrompts = (inputs: readonly Input[]): Input[] =>
  inputs.filter((input) => input.kind === "message" || input.kind === "answer");

/** The ids of the files handed back, in the order of the result's proofs. */
export function handedBackIds(proofs: readonly Proof[]): string[] {
  const ids = proofs
    .filter((proof) => askOf(proof) === "file" && proof.ok && proof.value !== "")
    .map((proof) => proof.value);
  return [...new Set(ids)];
}

/** The "started" event of the run the result is of. */
function startedEvent(task: Task, result: TaskResult): TaskEvent | undefined {
  // This round with this receiver begins at the last send, revise or pass.
  const begun = task.events.findLastIndex(
    (event) => event.kind === "sent" || event.kind === "revised" || event.kind === "passed",
  );
  const starts = task.events.slice(begun + 1).filter((event) => event.kind === "started");
  // The run's own start (one started again after failing keeps its first); with the hub's clock
  // ahead of the desk's, the round's first.
  const ran = Date.parse(result.startedAt);
  return starts.findLast((event) => Date.parse(event.at) <= ran) ?? starts[0];
}

/**
 * The receipt of the task's result. `files` are the files handed back, as the hub keeps them;
 * `status` how the run ended (by default the task's last ending). `prompts.sent` is the task's
 * prompt at its last "sent" or "revised" event; `prompts.run` the prompt the receiver ran, at the
 * "started" event of the result's run, or null for a task done by hand. `sentBack` is the task's
 * count (unit S19), and `returned` (unit S22). The usage is the run's time and tokens (unit S30:
 * not its turns).
 */
export function receiptOf(
  task: Task,
  result: TaskResult,
  files: FileRef[],
  status: Outcome = outcomeOf(task),
): Receipt {
  const sent = task.events.findLast((event) => event.kind === "sent" || event.kind === "revised");
  const started = startedEvent(task, result);
  return {
    task: {
      id: task.id,
      title: task.title,
      from: task.from,
      to: task.to,
      via: task.via,
      done: {
        text: task.done.text,
        proofs: task.done.proofs,
        ...(task.done.labels ? { labels: task.done.labels } : {}),
      },
    },
    status,
    startedAt: result.startedAt,
    endedAt: result.endedAt,
    prompts: {
      sent: { at: sent?.at ?? task.createdAt, by: task.from, text: task.prompt },
      run: result.byHand
        ? null
        : {
            at: started?.at ?? result.startedAt,
            by: started?.by ?? task.to,
            text: task.runPrompt ?? task.prompt,
          },
    },
    inputs: result.inputs,
    inputsCut: result.inputsCut,
    agent: result.agent,
    model: result.model,
    usage: {
      workMs: result.usage.workMs,
      tokensIn: result.usage.tokensIn,
      tokensOut: result.usage.tokensOut,
    },
    costUsd: result.costUsd,
    proofs: result.proofs,
    files,
    summary: result.summary,
    note: result.note,
    byHand: result.byHand,
    sentBack: sentBackCount(task),
    returned: returnedCount(task),
  };
}
