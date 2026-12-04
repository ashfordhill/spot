import { lastStart } from "./machine.ts";
import type { Handled, Run, Task } from "./schemas.ts";
import { latestRuns, TODO_GROUPS, type Todo, type TodoItem, todo } from "./todo.ts";

/*
 * Where each state shows (units S21, S22; the owner's rules are written out in docs/rules.md): the
 * lanes of the Dashboard and of Sent, the outcome badge and the one time a card shows. The screens
 * draw what these say, and the demo's examples are checked against them (unit S23), so the two
 * cannot drift apart. The inbox is the todo set itself (`todo` in todo.ts).
 */

/** A lane of a board: its name, the orange spot before it while it holds anything, its items. */
export type Lane<T> = {
  name: string;
  /** The orange spot before the name while the lane holds anything: it needs me. */
  spot: boolean;
  items: T[];
  /** The groups of a "Todo" lane, in order: each shows under its head line while it holds any. */
  groups?: { name: string; items: T[] }[];
};

/**
 * The one time a card shows: while running, the clock since it started (unit S21: counting each
 * second); once done, how long the agent worked; done by hand, "by hand" in its place (no agent
 * worked on it). Any other card shows none.
 */
export type CardTime = { running: string } | { worked: number } | "by-hand" | null;

/** The outcome badge (unit S16): only in "Done" lanes, the "In review" lane and on receipts. */
export type BadgeKind = "done" | "sent-back" | "forwarded" | "in-review";

/** A run's badge: Done when it was done; else none. */
export function runBadge(run: Pick<Run, "state">): BadgeKind | null {
  return run.state === "done" ? "done" : null;
}

/** A sent task's badge: Done when it was done; else none. */
export function taskBadge(task: Pick<Task, "status">): BadgeKind | null {
  return task.status === "done" ? "done" : null;
}

// ── the Dashboard ───────────────────────────────────────────────────────────

/** A card on the Dashboard: something that needs me, a run, or a task I handled. */
export type BoardItem = { todo: TodoItem } | { run: Run } | { handled: Handled };

const endOf = (item: { run: Run } | { handled: Handled }): string =>
  "run" in item ? (item.run.endedAt ?? item.run.startedAt) : item.handled.at;

type BoardInput = {
  /** My todo set. */
  set: Todo;
  runs: Run[];
  /** The tasks I sent back, passed on or did by hand. */
  handled?: Handled[];
  /** The tasks as the desk has them, by id: those in review go to "In review" (unit S22). */
  tasks?: Record<string, Task>;
};

/** Does this card's task wait for its sender's review (unit S22)? */
const inReview = (tasks: Record<string, Task>, taskId: string): boolean =>
  tasks[taskId]?.status === "in-review";

/**
 * The Dashboard's four lanes (units S21, S22):
 *   "Todo":      the whole todo set, under the head line of each group that holds something.
 *   "Running":   my running runs (the latest of each task), with the clock.
 *   "In review": work I did that waits for its sender's sign-off: no clock, the "In review" badge.
 *   "Done":      my done runs, and the tasks I finished by hand, sent back or passed on, newest
 *                first by when each ended or was handled. A stopped run is not here: it is in
 *                "Todo".
 * Only the latest run of a task is on the board. A run whose task has moved on since it ended
 * (back in my inbox, withdrawn, sent back or passed on) leaves it.
 */
export function dashboardLanes({
  set,
  runs,
  handled = [],
  tasks = {},
}: BoardInput): Lane<BoardItem>[] {
  const groups = TODO_GROUPS.map(({ group, name }) => ({
    name,
    items: (set[group] as TodoItem[]).map((item): BoardItem => ({ todo: item })),
  }));
  const mine = new Set(handled.map((record) => record.taskId));
  const latest = latestRuns(runs).filter((run) => !mine.has(run.taskId));
  const ended = [
    ...latest.filter((run) => run.state === "done").map((run) => ({ run })),
    ...handled.map((record) => ({ handled: record })),
  ].sort((a, b) => (endOf(a) < endOf(b) ? 1 : endOf(a) > endOf(b) ? -1 : 0));
  const taskOf = (item: (typeof ended)[number]) =>
    "run" in item ? item.run.taskId : item.handled.taskId;
  return [
    { name: "Todo", spot: true, items: groups.flatMap((g) => g.items), groups },
    {
      name: "Running",
      spot: false,
      items: latest.filter((run) => run.state === "running").map((run) => ({ run })),
    },
    {
      name: "In review",
      spot: false,
      items: ended.filter((item) => inReview(tasks, taskOf(item))),
    },
    { name: "Done", spot: false, items: ended.filter((item) => !inReview(tasks, taskOf(item))) },
  ];
}

/**
 * Where a running run's clock counts from: the task's last start, as the sender's does (unit S25).
 * A run that failed or was stopped and is told something goes again, and its clock starts over; an
 * answer, a permission or an artifact does not start it over. While the task kept here has not yet
 * heard that the run went again (it still reads failed or stopped), from when the run went back to
 * running. Without the task, from the run's start.
 */
export function runClock(run: Run, task: Task | null = null): string {
  if (!task) return run.startedAt;
  if (task.status !== "running") return run.since;
  const last = lastStart(task);
  return last > run.startedAt ? last : run.startedAt;
}

/** A run card's time: running, the clock (`runClock`); done, how long the agent worked. */
export function runTime(run: Run, task: Task | null = null): CardTime {
  if (run.state === "running") return { running: runClock(run, task) };
  if (run.state === "done") return { worked: run.usage.workMs };
  return null;
}

/**
 * A Dashboard card's outcome badge: none on anything that needs me; "In review" on work of mine
 * that waits for its sender (unit S22); on a run, Done when it was done; on a task I handled, what I
 * did with it.
 */
export function boardBadge(item: BoardItem, tasks: Record<string, Task> = {}): BadgeKind | null {
  if ("todo" in item) return item.todo.group === "paused" ? runBadge(item.todo.run) : null;
  if ("run" in item) {
    if (item.run.state === "done" && inReview(tasks, item.run.taskId)) return "in-review";
    return runBadge(item.run);
  }
  const { handled } = item;
  if (handled.what === "by-hand") return inReview(tasks, handled.taskId) ? "in-review" : "done";
  return handled.what;
}

/**
 * A Dashboard card's time: a running run's clock; how long the agent worked on a done one; "by
 * hand" on one I finished by hand; none on anything else (in review, anything that needs me).
 */
export function boardTime(item: BoardItem, tasks: Record<string, Task> = {}): CardTime {
  if ("todo" in item) return item.todo.group === "paused" ? runTime(item.todo.run) : null;
  if ("run" in item) {
    if (item.run.state === "done" && inReview(tasks, item.run.taskId)) return null;
    return runTime(item.run, tasks[item.run.taskId] ?? null);
  }
  const { handled } = item;
  if (handled.what !== "by-hand" || inReview(tasks, handled.taskId)) return null;
  return "by-hand";
}

// ── Sent ────────────────────────────────────────────────────────────────────

const ended = (task: Task) => task.result?.endedAt ?? task.updatedAt;

/**
 * Sent's four lanes (unit S21), each keeping the order of `sent` (newest first) but Todo (the
 * set's) and Done:
 *   "Todo":    the tasks I sent that came back to me: under "To review" the work that waits for my
 *              sign-off (unit S22), under "Sent back" those sent back.
 *   "Waiting": tasks that wait with their receiver, and those whose run failed or was stopped over
 *              there: they are with the receiver, who must act.
 *   "Running": running, with the clock since its last start.
 *   "Done":    done only, newest first by when each ended, with the Done badge.
 * A task of my own is never here (unit S19): `sent` holds none.
 */
export function sentLanes(sent: Task[], me: string): Lane<Task>[] {
  const having = (...statuses: Task["status"][]) =>
    sent.filter((task) => statuses.includes(task.status));
  const done = having("done").sort((a, b) =>
    ended(a) < ended(b) ? 1 : ended(a) > ended(b) ? -1 : 0,
  );
  const set = todo({ me, tasks: sent, runs: [] });
  const review = set.review.map((item) => item.task);
  const back = set["sent-back"].map((item) => item.task);
  return [
    {
      name: "Todo",
      spot: true,
      items: [...review, ...back],
      groups: [
        { name: "To review", items: review },
        { name: "Sent back", items: back },
      ],
    },
    {
      name: "Waiting",
      spot: false,
      items: having("waiting", "failed", "stopped"),
    },
    { name: "Running", spot: false, items: having("running") },
    { name: "Done", spot: false, items: done },
  ];
}

/**
 * A sent card's time: running, the clock since its last start; done, how long the agent worked.
 * Done by hand (unit S19), none: no agent worked on it. A run that waits for its receiver (an
 * answer, a permission, an artifact; or a change I asked for, unit S22) is not running: no clock
 * (unit S21: it stops counting the moment the run stops running).
 */
export function sentTime(task: Task): CardTime {
  if (task.status === "running") return task.needs ? null : { running: lastStart(task) };
  if (task.result?.byHand) return null;
  if (task.status === "done") return { worked: task.result?.usage.workMs ?? 0 };
  return null;
}
