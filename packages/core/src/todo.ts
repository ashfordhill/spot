import type { Run, RunState, Task } from "./schemas.ts";

/*
 * What needs me (unit S21): one rule, the todo set. The screens read it (the inbox is the whole
 * set; the Dashboard's "Todo" lane holds it too; Sent's "Todo" lane its "Sent back"), and the desk
 * counts it for the rail's one spot, on Inbox. Its groups, in this order:
 *   New               tasks that wait with me: status waiting, to me (from others or from myself).
 *   Paused or failed  my runs that cannot go on without me: needs-input, needs-permission,
 *                     needs-proof, failed, stopped. The latest run of a task only, and only while
 *                     the task is still with me.
 *   To review         tasks I sent that wait for me to sign them off (unit S22: status in-review).
 *   Sent back         tasks I sent that were sent back to me (status rejected).
 * Anything else is in no group. Within a group, the one that has needed me longest comes first.
 */

export type TodoGroup = "new" | "paused" | "review" | "sent-back";

/** The groups in their order, with the names the screens give them. */
export const TODO_GROUPS: readonly { group: TodoGroup; name: string }[] = [
  { group: "new", name: "New" },
  { group: "paused", name: "Paused or failed" },
  { group: "review", name: "To review" },
  { group: "sent-back", name: "Sent back" },
];

/** A thing that needs me, and since when. */
export type TodoItem =
  /** Waiting with me; `since` is when it reached me. */
  | { group: "new"; task: Task; since: string }
  /** `since` is when the run came to its state; `task` is null while the task is not known. */
  | { group: "paused"; run: Run; task: Task | null; since: string }
  /** `by` did the work, which came to me for review at `since` (unit S22). */
  | { group: "review"; task: Task; by: string; since: string }
  /** `by` sent it back to me, at `since`. */
  | { group: "sent-back"; task: Task; by: string; since: string };

export type Todo = {
  new: Extract<TodoItem, { group: "new" }>[];
  paused: Extract<TodoItem, { group: "paused" }>[];
  review: Extract<TodoItem, { group: "review" }>[];
  "sent-back": Extract<TodoItem, { group: "sent-back" }>[];
};

/** The run states that cannot go on without me. */
export const PAUSED: readonly RunState[] = [
  "needs-input",
  "needs-permission",
  "needs-proof",
  "failed",
  "stopped",
];

/** The task statuses a run of mine can leave it in while it is still with me. */
const WITH_ME: readonly Task["status"][] = ["running", "failed", "stopped"];

/**
 * When the task reached me: when it was sent or sent again (revised), when it was passed to me, or
 * when its sender returned work of mine for changes (unit S22); the latest of those.
 */
export function receivedAt(task: Task, me: string): string {
  const reached = task.events.findLast(
    (event) =>
      event.kind === "sent" ||
      event.kind === "revised" ||
      event.kind === "returned" ||
      (event.kind === "passed" && event.text === me),
  );
  return reached?.at ?? task.createdAt;
}

/** The latest run of each task (by when it started), newest first. */
export function latestRuns(runs: readonly Run[]): Run[] {
  const seen = new Set<string>();
  return [...runs]
    .sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0))
    .filter((run) => {
      if (seen.has(run.taskId)) return false;
      seen.add(run.taskId);
      return true;
    });
}

/**
 * Is the run's task still with me, as the run left it? A known task: sent to me and running,
 * failed or stopped. One not known: not when the tasks known are the hub's whole list (`complete`),
 * nor when it is one I sent back, passed on or did by hand (`handled`), which I no longer read;
 * otherwise (the hub not heard yet) yes.
 */
export function stillWithMe(
  run: Run,
  task: Task | undefined,
  me: string,
  handled: ReadonlySet<string>,
  complete = false,
): boolean {
  if (!task) return !complete && !handled.has(run.taskId);
  return task.to === me && WITH_ME.includes(task.status);
}

type TodoInput = {
  me: string;
  /** Every task I sent or received that is known. */
  tasks: Iterable<Task>;
  /** My runs. */
  runs: readonly Run[];
  /** The tasks I sent back, passed on or did by hand (the desk's records), by id. */
  handled?: Iterable<string>;
  /** The tasks known are the hub's whole list of mine (the desk is linked to it). */
  complete?: boolean;
};

const oldestFirst = <T extends { since: string }>(items: T[]): T[] =>
  items.sort((a, b) => (a.since < b.since ? -1 : a.since > b.since ? 1 : 0));

/** My todo set, each group oldest first. */
export function todo({ me, tasks, runs, handled = [], complete = false }: TodoInput): Todo {
  const byId = new Map<string, Task>();
  for (const task of tasks) byId.set(task.id, task);
  const gone = new Set(handled);
  const all = [...byId.values()];

  const waiting = all
    .filter((task) => task.to === me && task.status === "waiting")
    .map((task) => ({
      group: "new" as const,
      task,
      since: receivedAt(task, me),
    }));

  const paused = latestRuns(runs)
    .filter(
      (run) =>
        PAUSED.includes(run.state) && stillWithMe(run, byId.get(run.taskId), me, gone, complete),
    )
    .map((run) => ({
      group: "paused" as const,
      run,
      task: byId.get(run.taskId) ?? null,
      since: run.since,
    }));

  const review = all
    // A task of my own is never in review (unit S22).
    .filter((task) => task.from === me && task.to !== me && task.status === "in-review")
    .map((task) => ({
      group: "review" as const,
      task,
      by: task.to,
      since: cameForReview(task),
    }));

  const back = all
    // A task of my own is never sent back (unit S19).
    .filter((task) => task.from === me && task.to !== me && task.status === "rejected")
    .map((task) => {
      const event = task.events.findLast((e) => e.kind === "rejected");
      return {
        group: "sent-back" as const,
        task,
        by: event?.by ?? task.to,
        since: event?.at ?? task.updatedAt,
      };
    });

  return {
    new: oldestFirst(waiting),
    paused: oldestFirst(paused),
    review: oldestFirst(review),
    "sent-back": oldestFirst(back),
  };
}

/**
 * When the work came for review (unit S22): its last "done" event, when its run ended or it was
 * finished by hand.
 */
export function cameForReview(task: Task): string {
  return task.events.findLast((event) => event.kind === "done")?.at ?? task.updatedAt;
}

/** How many things need me: the size of the set (the rail's spot shows on Inbox above 0). */
export const todoCount = (set: Todo): number =>
  TODO_GROUPS.reduce((count, { group }) => count + set[group].length, 0);

/** The set's items, group after group, in order. */
export const todoItems = (set: Todo): TodoItem[] =>
  TODO_GROUPS.flatMap(({ group }): TodoItem[] => set[group]);
