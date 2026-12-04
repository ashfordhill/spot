import type { Run, RunState, Task } from "./schemas.ts";

/*
 * What needs me (unit S21; in two columns since S26): one rule, the todo set. The inbox is the
 * whole set and nothing else holds it (unit S26: a task is on one screen at a time); the desk counts
 * it for the Inbox's count in the menu. Its groups, in this order, in two columns:
 *   Requests
 *     New           tasks that wait with me: status waiting, to me (from others or from myself).
 *     Review        tasks I sent that wait for me to sign them off (unit S22: status in-review).
 *     Sent back     tasks I sent that were sent back to me (status rejected).
 *   Stopped or failed
 *     Stopped       my runs that wait for me or were stopped: needs-input (a question, or work its
 *                   sender returned for changes), needs-permission, needs-proof (an artifact),
 *                   stopped. The latest run of a task only, and only while the task is with me.
 *     Failed        my runs that failed, the same way.
 * Anything else is in no group. Within a group, the one that has needed me longest comes first.
 */

export type TodoGroup = "new" | "review" | "sent-back" | "stopped" | "failed";

/** The inbox's two columns (unit S26). */
export type TodoColumn = "requests" | "stopped";

/** The groups in their order, with the names the screens give them and the column each is in. */
export const TODO_GROUPS: readonly { group: TodoGroup; name: string; column: TodoColumn }[] = [
  { group: "new", name: "New", column: "requests" },
  { group: "review", name: "Review", column: "requests" },
  { group: "sent-back", name: "Sent back", column: "requests" },
  { group: "stopped", name: "Stopped", column: "stopped" },
  { group: "failed", name: "Failed", column: "stopped" },
];

/** The two columns in their order: the name at the head, and the one dim line when it is empty. */
export const TODO_COLUMNS: readonly { column: TodoColumn; name: string; none: string }[] = [
  {
    column: "requests",
    name: "Requests",
    none: "Nothing new, nothing to review, nothing sent back.",
  },
  { column: "stopped", name: "Stopped or failed", none: "None of your runs is stopped or failed." },
];

/** A thing that needs me, and since when. */
export type TodoItem =
  /** Waiting with me; `since` is when it reached me. */
  | { group: "new"; task: Task; since: string }
  /**
   * A run of mine that waits for me, was stopped, or failed; `since` is when the run came to its
   * state; `task` is null while the task is not known.
   */
  | { group: "stopped" | "failed"; run: Run; task: Task | null; since: string }
  /** `by` did the work, which came to me for review at `since` (unit S22). */
  | { group: "review"; task: Task; by: string; since: string }
  /** `by` sent it back to me, at `since`. */
  | { group: "sent-back"; task: Task; by: string; since: string };

/** An item of the right column: a run of mine. */
export type RunItem = Extract<TodoItem, { group: "stopped" | "failed" }>;

export type Todo = {
  new: Extract<TodoItem, { group: "new" }>[];
  review: Extract<TodoItem, { group: "review" }>[];
  "sent-back": Extract<TodoItem, { group: "sent-back" }>[];
  stopped: RunItem[];
  failed: RunItem[];
};

/**
 * The run states that wait for me (unit S26: all of them "Stopped", one icon): a question (or a
 * return for changes), a permission, an artifact, or stopped by me. A failed run is "Failed".
 */
export const STOPPED: readonly RunState[] = [
  "needs-input",
  "needs-permission",
  "needs-proof",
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

  const mine = latestRuns(runs).filter((run) =>
    stillWithMe(run, byId.get(run.taskId), me, gone, complete),
  );
  const runItem =
    (group: RunItem["group"]) =>
    (run: Run): RunItem => ({ group, run, task: byId.get(run.taskId) ?? null, since: run.since });
  const stopped = mine.filter((run) => STOPPED.includes(run.state)).map(runItem("stopped"));
  const failed = mine.filter((run) => run.state === "failed").map(runItem("failed"));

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
    review: oldestFirst(review),
    "sent-back": oldestFirst(back),
    stopped: oldestFirst(stopped),
    failed: oldestFirst(failed),
  };
}

/**
 * When the work came for review (unit S22): its last "done" event, when its run ended or it was
 * finished by hand.
 */
export function cameForReview(task: Task): string {
  return task.events.findLast((event) => event.kind === "done")?.at ?? task.updatedAt;
}

/** How many things need me: the size of the set (the Inbox's count in the menu, unit S26). */
export const todoCount = (set: Todo): number =>
  TODO_GROUPS.reduce((count, { group }) => count + set[group].length, 0);

/** The set's items, group after group, in order. */
export const todoItems = (set: Todo): TodoItem[] =>
  TODO_GROUPS.flatMap(({ group }): TodoItem[] => set[group]);

/** A column of the inbox as the screen shows it: its groups that hold anything, and its count. */
export type ShownColumn<T = TodoItem> = {
  column: TodoColumn;
  name: string;
  none: string;
  count: number;
  groups: { group: TodoGroup; name: string; items: T[] }[];
};

/** The inbox's two columns (unit S26): a group with nothing in it is left out. */
export function todoColumns(set: Todo): ShownColumn[] {
  return TODO_COLUMNS.map(({ column, name, none }) => {
    const groups = TODO_GROUPS.filter((g) => g.column === column)
      .map(({ group, name }) => ({ group, name, items: set[group] as TodoItem[] }))
      .filter((group) => group.items.length > 0);
    const count = groups.reduce((sum, group) => sum + group.items.length, 0);
    return { column, name, none, count, groups };
  });
}
