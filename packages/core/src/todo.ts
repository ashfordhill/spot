import type { Run, RunState, Task } from "./schemas.ts";

/*
 * What needs me (unit S21; on two screens since S31): one rule, the todo set. The desk counts it
 * for the menu, and the screens draw it:
 *   In, "New" (what waits for me), in groups, in this order:
 *     Sent to you        tasks that wait with me, sent straight to me (from others or from myself).
 *     Forwarded to you   tasks that wait with me that reached me by a pass (`via` is not empty).
 *     Sent back to you   tasks I sent that their receiver sent back (status rejected).
 *   In, "Review" (unit S39; "To review" under New before): tasks I sent that others handed back
 *     for my sign-off (unit S22: in-review). A column of its own, beside New.
 *   The Dashboard, "Needs action" (unit S31): my runs that stopped (a question, a permission, an
 *     artifact, stopped by me, returned for changes by their sender), that failed, or that wait
 *     for my own look at the files my agent made (needs-look). The latest run of a task only, and
 *     only while the task is still with me. All of it is my own agent's (the owner: "Review is an
 *     action"): nothing there waits for someone else.
 * Anything else is in no group. Within a group, the one that has needed me longest comes first.
 * What I passed on and what I sent back are In's records (the desk's `Handled`): nothing waits for
 * me in them, and they are not here.
 */

/** Where a thing of In's is: one of New's groups (unit S31), or Review (unit S39). */
export type TodoGroup = "direct" | "forwarded" | "sent-back" | "review";

/**
 * New's groups in their order, with the names the screens give them (unit S39: "To review" is no
 * longer one of them; it is In's column "Review").
 */
export const TODO_GROUPS: readonly { group: Exclude<TodoGroup, "review">; name: string }[] = [
  { group: "direct", name: "Sent to you" },
  { group: "forwarded", name: "Forwarded to you" },
  { group: "sent-back", name: "Sent back to you" },
];

/** In's column of work handed back for my sign-off (unit S39): its name. */
export const REVIEW = "Review";

/** "New" with nothing in it says so in one dim line. */
export const NOTHING_NEW = "Nothing new.";

/** "Review" with nothing in it says so too (unit S39). */
export const NOTHING_TO_REVIEW = "Nothing to review.";

/** A thing of In's (New's groups, or Review), and since when it needs me. */
export type TodoItem =
  /** Waiting with me, sent straight to me; `since` is when it reached me. */
  | { group: "direct"; task: Task; since: string }
  /** Waiting with me, passed to me by someone it was sent to (unit S13); since it reached me. */
  | { group: "forwarded"; task: Task; since: string }
  /** `by` did the work, which came to me for review at `since` (unit S22). */
  | { group: "review"; task: Task; by: string; since: string }
  /** `by` sent it back to me, at `since`. */
  | { group: "sent-back"; task: Task; by: string; since: string };

/**
 * Why a run of mine needs action (unit S31), each the words of a chip: "Has a question", "Needs a
 * permission", "Needs an artifact", "Stopped by you", "Wants changes" (its sender returned it),
 * "Failed", and "look": my agent is done and made files, for me to look at.
 */
export type ActionWhy =
  | "question"
  | "permission"
  | "artifact"
  | "stopped"
  | "changes"
  | "failed"
  | "look";

/** The chip under a "Needs action" card's title, by why (none for a look: its files are its chips). */
export const ACTION_WORDS: Record<Exclude<ActionWhy, "look">, string> = {
  question: "Has a question",
  permission: "Needs a permission",
  artifact: "Needs an artifact",
  stopped: "Stopped by you",
  changes: "Wants changes",
  failed: "Failed",
};

/**
 * A run of mine in "Needs action": why, and since when (when the run came to its state); `task`
 * is null while the task is not known.
 */
export type ActionItem = { run: Run; task: Task | null; since: string; why: ActionWhy };

export type Todo = {
  direct: Extract<TodoItem, { group: "direct" }>[];
  forwarded: Extract<TodoItem, { group: "forwarded" }>[];
  "sent-back": Extract<TodoItem, { group: "sent-back" }>[];
  review: Extract<TodoItem, { group: "review" }>[];
  /** The Dashboard's "Needs action", oldest first. */
  action: ActionItem[];
};

/**
 * The run states that wait for me (unit S26; in "Needs action" since S31): a question (or a return
 * for changes), a permission, an artifact, stopped by me, and my own look at what my agent made.
 * A failed run is there too.
 */
export const STOPPED: readonly RunState[] = [
  "needs-input",
  "needs-permission",
  "needs-proof",
  "stopped",
];

/** The states of a run of mine that need action: those above, my look, and failed. */
export const NEEDS_ACTION: readonly RunState[] = [...STOPPED, "needs-look", "failed"];

/** The task statuses a run of mine can leave it in while it is still with me. */
const WITH_ME: readonly Task["status"][] = ["running", "failed", "stopped"];

/**
 * When the task reached me: when it was sent or sent again (revised), when it was passed to me,
 * when its sender returned work of mine for changes (unit S22), or when its sender took it out of
 * the bin (unit S36: it came to me again); the latest of those.
 */
export function receivedAt(task: Task, me: string): string {
  const reached = task.events.findLast(
    (event) =>
      event.kind === "sent" ||
      event.kind === "revised" ||
      event.kind === "returned" ||
      event.kind === "restored" ||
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

/** Did the task's sender just return the work for changes (its last move, unit S22)? */
export const returnedNow = (task: Pick<Task, "events"> | null): boolean =>
  task?.events.at(-1)?.kind === "returned";

/** Why a run of mine needs action, by its state (and, for a question, whether it was returned). */
export function actionWhy(run: Pick<Run, "state">, task: Pick<Task, "events"> | null): ActionWhy {
  switch (run.state) {
    case "needs-input":
      return returnedNow(task) ? "changes" : "question";
    case "needs-permission":
      return "permission";
    case "needs-proof":
      return "artifact";
    case "needs-look":
      return "look";
    case "failed":
      return "failed";
    default:
      return "stopped";
  }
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

  const waiting = all.filter((task) => task.to === me && task.status === "waiting");
  const direct = waiting
    .filter((task) => task.via.length === 0)
    .map((task) => ({ group: "direct" as const, task, since: receivedAt(task, me) }));
  const forwarded = waiting
    .filter((task) => task.via.length > 0)
    .map((task) => ({ group: "forwarded" as const, task, since: receivedAt(task, me) }));

  const action = latestRuns(runs)
    .filter((run) => NEEDS_ACTION.includes(run.state))
    .filter((run) => stillWithMe(run, byId.get(run.taskId), me, gone, complete))
    .map((run): ActionItem => {
      const task = byId.get(run.taskId) ?? null;
      return { run, task, since: run.since, why: actionWhy(run, task) };
    });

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
    direct: oldestFirst(direct),
    forwarded: oldestFirst(forwarded),
    "sent-back": oldestFirst(back),
    review: oldestFirst(review),
    action: oldestFirst(action),
  };
}

/**
 * When the work came for review (unit S22): its last "done" event, when its run ended or it was
 * finished by hand.
 */
export function cameForReview(task: Task): string {
  return task.events.findLast((event) => event.kind === "done")?.at ?? task.updatedAt;
}

/** How much waits for me in In's "New" (the count on New's head). */
export const newCount = (set: Todo): number =>
  TODO_GROUPS.reduce((count, { group }) => count + set[group].length, 0);

/** How much waits for my sign-off in In's "Review" (unit S39; the count on Review's head). */
export const reviewCount = (set: Todo): number => set.review.length;

/**
 * The count on In in the menu (unit S39; the owner: "the tally for 'In' should include all stuff
 * under New plus all stuff under Review"): New's and Review's together.
 */
export const inCount = (set: Todo): number => newCount(set) + reviewCount(set);

/** How many runs of mine need action (the count beside "Dashboard" in the menu, unit S31). */
export const actionCount = (set: Todo): number => set.action.length;

/** What In counts, in order: New's groups, group after group, then Review (unit S39). */
export const todoItems = (set: Todo): TodoItem[] => [
  ...TODO_GROUPS.flatMap(({ group }): TodoItem[] => set[group]),
  ...set.review,
];

/** A group of "New" as the screen shows it: its name, its items. */
export type ShownGroup = { group: TodoGroup; name: string; items: TodoItem[] };

/** In's "New" as the screen shows it (unit S31): a group with nothing in it is left out. */
export function newGroups(set: Todo): ShownGroup[] {
  return TODO_GROUPS.map(({ group, name }) => ({
    group,
    name,
    items: set[group] as TodoItem[],
  })).filter((group) => group.items.length > 0);
}
