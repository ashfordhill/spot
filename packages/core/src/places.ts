import { kindLabel } from "./artifact.ts";
import { lastStart } from "./machine.ts";
import type { Handled, Need, Run, Task } from "./schemas.ts";
import { latestRuns, TODO_GROUPS, type TodoItem, todo } from "./todo.ts";

/*
 * Where each state shows (units S21, S22; one place for each task since S26; the owner's rules are
 * written out in docs/rules.md): the lanes of the Dashboard and of Sent, the tile, the outcome
 * badge and the one time a card shows. The screens draw what these say, and the demo's examples are
 * checked against them (unit S23), so the two cannot drift apart. The inbox is the todo set itself
 * (`todo` in todo.ts); a task is on one of the three screens at a time:
 *   Inbox      what needs me: New, Review, Sent back; Stopped, Failed.
 *   Dashboard  my work that does not need me now: Running, In review, Done.
 *   Sent       what I asked of others that does not need me now: Waiting, Running, Done; and on
 *              its bar the bin, the tasks I sent and withdrew (unit S30), in no lane.
 */

/** A lane of a board: its name and its items. */
export type Lane<T> = { name: string; items: T[] };

/**
 * The one time a card shows: while running, the clock since it started (unit S21: counting each
 * second); once done, how long the agent worked; done by hand, "by hand" in its place (no agent
 * worked on it). Any other card shows none.
 */
export type CardTime = { running: string } | { worked: number } | "by-hand" | null;

/** The outcome badge (unit S16): only in "Done" lanes, the "In review" lane and on receipts. */
export type BadgeKind = "done" | "sent-back" | "forwarded" | "in-review";

/**
 * The state a tile shows (unit S26: one icon for each state, and nothing else):
 *   new        the spot coming in            Inbox, New
 *   review     the eye with a check (sky)    Inbox, Review
 *   sent-back  the spot going back           Inbox, Sent back; Dashboard, Done (I sent it back)
 *   stopped    a filled square (yellow)      Inbox, Stopped: every kind of stop
 *   failed     the warning triangle (red)    Inbox, Failed; Sent, Waiting (their run failed)
 *   awaiting   the hourglass (lilac)         Sent, Waiting; Dashboard, In review
 *   running    the hopping dots (aqua)       Dashboard and Sent, Running
 *   done       the check (mint)              Dashboard and Sent, Done
 *   forwarded  the spot going on             Dashboard, Done (I passed it on)
 */
export type TileKind =
  | "new"
  | "review"
  | "sent-back"
  | "stopped"
  | "failed"
  | "awaiting"
  | "running"
  | "done"
  | "forwarded";

/** Each tile's name, as its `title` and `aria-label` say it. */
export const TILE_NAMES: Record<TileKind, string> = {
  new: "New",
  review: "Review",
  "sent-back": "Sent back",
  stopped: "Stopped",
  failed: "Failed",
  awaiting: "Awaiting",
  running: "Running",
  done: "Done",
  forwarded: "Forwarded",
};

/** A run's badge: Done when it was done; else none. */
export function runBadge(run: Pick<Run, "state">): BadgeKind | null {
  return run.state === "done" ? "done" : null;
}

/** A sent task's badge: Done when it was done; else none. */
export function taskBadge(task: Pick<Task, "status">): BadgeKind | null {
  return task.status === "done" ? "done" : null;
}

/** Does this task wait for its sender's review (unit S22)? */
const inReview = (tasks: Record<string, Task>, taskId: string): boolean =>
  tasks[taskId]?.status === "in-review";

/**
 * A run's tile, by its state: running, stopped (a question, a permission, an artifact, stopped),
 * failed, done; done and waiting for its sender's review (`task` in review), awaiting.
 */
export function runTile(
  run: Pick<Run, "state">,
  task: Pick<Task, "status"> | null = null,
): TileKind {
  switch (run.state) {
    case "running":
      return "running";
    case "failed":
      return "failed";
    case "done":
      return task?.status === "in-review" ? "awaiting" : "done";
    default:
      return "stopped";
  }
}

/** A tile of the inbox (the todo set): its group's. */
export function todoTile(item: TodoItem): TileKind {
  return item.group;
}

// ── the Dashboard ───────────────────────────────────────────────────────────

/** A card on the Dashboard: a run, or a task I handled. */
export type BoardItem = { run: Run } | { handled: Handled };

const endOf = (item: BoardItem): string =>
  "run" in item ? (item.run.endedAt ?? item.run.startedAt) : item.handled.at;

type BoardInput = {
  runs: Run[];
  /** The tasks I sent back, passed on or did by hand. */
  handled?: Handled[];
  /** The tasks as the desk has them, by id: those in review go to "In review" (unit S22). */
  tasks?: Record<string, Task>;
  /** Who I am: a record whose task waits with me again is the inbox's, not the board's. */
  me?: string;
};

/**
 * The Dashboard's three lanes (unit S26: my work that does not need me now; what does is in the
 * inbox, and only there):
 *   "Running":   my running runs (the latest of each task), with the clock.
 *   "In review": work I did that waits for its sender's sign-off: no clock, the "In review" badge.
 *   "Done":      my done runs, and the tasks I finished by hand, sent back or passed on, newest
 *                first by when each ended or was handled.
 * Only the latest run of a task is on the board. A run whose task has moved on since it ended
 * (back in my inbox, withdrawn, sent back or passed on) leaves it; one that waits for me, was
 * stopped or failed is in the inbox.
 */
export function dashboardLanes({
  runs,
  handled = [],
  tasks = {},
  me,
}: BoardInput): Lane<BoardItem>[] {
  // A record goes once its task is back in my inbox (the desk drops it then; until it has, the
  // task is in New alone). One passed on waits with someone else: it stays.
  const withMe = (record: Handled) => {
    const task = tasks[record.taskId];
    return me !== undefined && task?.status === "waiting" && task.to === me;
  };
  const kept = handled.filter((record) => !withMe(record));
  const mine = new Set(handled.map((record) => record.taskId));
  // A run whose task is known to have moved on (back in my inbox, sent back, withdrawn) is not on
  // the board: the task is where its status puts it.
  const movedOn = (run: Run) =>
    ["waiting", "rejected", "withdrawn"].includes(tasks[run.taskId]?.status ?? "");
  const latest = latestRuns(runs).filter((run) => !mine.has(run.taskId) && !movedOn(run));
  const ended: BoardItem[] = [
    ...latest.filter((run) => run.state === "done").map((run) => ({ run })),
    ...kept.map((record) => ({ handled: record })),
  ].sort((a, b) => (endOf(a) < endOf(b) ? 1 : endOf(a) > endOf(b) ? -1 : 0));
  const taskOf = (item: BoardItem) => ("run" in item ? item.run.taskId : item.handled.taskId);
  return [
    {
      name: "Running",
      items: latest.filter((run) => run.state === "running").map((run) => ({ run })),
    },
    { name: "In review", items: ended.filter((item) => inReview(tasks, taskOf(item))) },
    { name: "Done", items: ended.filter((item) => !inReview(tasks, taskOf(item))) },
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
 * A Dashboard card's outcome badge: "In review" on work of mine that waits for its sender (unit
 * S22); on a run, Done when it was done; on a task I handled, what I did with it.
 */
export function boardBadge(item: BoardItem, tasks: Record<string, Task> = {}): BadgeKind | null {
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
 * hand" on one I finished by hand; none on anything else (in review).
 */
export function boardTime(item: BoardItem, tasks: Record<string, Task> = {}): CardTime {
  if ("run" in item) {
    if (item.run.state === "done" && inReview(tasks, item.run.taskId)) return null;
    return runTime(item.run, tasks[item.run.taskId] ?? null);
  }
  const { handled } = item;
  if (handled.what !== "by-hand" || inReview(tasks, handled.taskId)) return null;
  return "by-hand";
}

/**
 * A Dashboard card's tile: a run's (running, done; awaiting while in review); a task I handled,
 * the spot going back or on, or done by hand (awaiting while in review).
 */
export function boardTile(item: BoardItem, tasks: Record<string, Task> = {}): TileKind {
  if ("run" in item) return runTile(item.run, tasks[item.run.taskId] ?? null);
  const { handled } = item;
  if (handled.what === "sent-back") return "sent-back";
  if (handled.what === "forwarded") return "forwarded";
  return inReview(tasks, handled.taskId) ? "awaiting" : "done";
}

// ── Sent ────────────────────────────────────────────────────────────────────

const ended = (task: Task) => task.result?.endedAt ?? task.updatedAt;

/**
 * Is a task I sent with the other person while no agent works on it (unit S26)? Not started yet
 * (or back with them, returned by hand), their run stopped or failed, or their run waiting for
 * them (a question, a permission, an artifact; or the changes I asked for).
 */
export function awaitingThem(task: Pick<Task, "status" | "needs">): boolean {
  if (task.status === "running") return task.needs !== null;
  return task.status === "waiting" || task.status === "failed" || task.status === "stopped";
}

/**
 * Sent's three lanes (unit S26: what I asked of others that does not need me now), each keeping
 * the order of `sent` (newest first) but Done:
 *   "Waiting": the other person has it and no agent is working: not started, or their run waits
 *              for them, was stopped or failed.
 *   "Running": their agent is working, with the clock since its last start.
 *   "Done":    done only, newest first by when each ended, with the Done badge.
 * Work that came for my review, and a task sent back to me, need me: they are in the inbox (Review,
 * Sent back), not here. A task of my own is never here (unit S19): `sent` holds none.
 */
export function sentLanes(sent: Task[]): Lane<Task>[] {
  const done = sent
    .filter((task) => task.status === "done")
    .sort((a, b) => (ended(a) < ended(b) ? 1 : ended(a) > ended(b) ? -1 : 0));
  return [
    { name: "Waiting", items: sent.filter(awaitingThem) },
    {
      name: "Running",
      items: sent.filter((task) => task.status === "running" && task.needs === null),
    },
    { name: "Done", items: done },
  ];
}

/**
 * A sent card's tile: awaiting while it is with the other person, but failed when their run
 * failed; running; done. (In review and sent back are the inbox's: review and sent-back.)
 */
export function sentTile(task: Pick<Task, "status" | "needs">): TileKind {
  if (task.status === "failed") return "failed";
  if (awaitingThem(task)) return "awaiting";
  if (task.status === "running") return "running";
  if (task.status === "in-review") return "review";
  if (task.status === "rejected") return "sent-back";
  return "done";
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

/** A task in the bin: a task I sent and withdrew (unit S30), and when I withdrew it. */
export type Binned = { task: Task; at: string };

/** When a withdrawn task was withdrawn: its last `withdrawn` event, else its last change. */
export const withdrawnAt = (task: Pick<Task, "events" | "updatedAt">): string =>
  task.events.findLast((event) => event.kind === "withdrawn")?.at ?? task.updatedAt;

/**
 * The bin (unit S30): the tasks I sent to someone else and withdrew, newest first by when each was
 * withdrawn. They are in no lane and on no other screen; the bin is on Sent's bar. A task of my
 * own that I removed is not here: it was never sent (and is never on Sent).
 */
export function binOf(tasks: Iterable<Task>, me: string): Binned[] {
  return [...tasks]
    .filter((task) => task.from === me && task.to !== me && task.status === "withdrawn")
    .map((task) => ({ task, at: withdrawnAt(task) }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}

/** Why a task I sent back is back with me: my reason, as the last send-back says it. */
export const reasonOf = (task: Pick<Task, "events">): string =>
  task.events.findLast((event) => event.kind === "rejected")?.text ?? "";

/** What I asked to be changed, when the task's last move was my return of the work (unit S22). */
const myReturn = (task: Pick<Task, "events">): string | null => {
  const last = task.events.at(-1);
  return last?.kind === "returned" ? last.text : null;
};

const needWords: Record<Need, string> = {
  input: "has a question",
  permission: "needs a permission",
  proof: "needs an artifact",
};

/**
 * A sent card's second line: what matters about the task in its status. While it waits with the
 * other person because of their run, why, in their name (unit S26): "Bob's run has a question",
 * "Bob's run failed: <the reason>"; work I returned, what I asked for. Done, the summary; waiting
 * to start, The Definition of Done.
 */
export function sentLine(task: Task, name: string): string {
  const returned = myReturn(task);
  if (returned !== null && awaitingThem(task)) return `You asked ${name} for changes: ${returned}`;
  switch (task.status) {
    case "rejected":
      return reasonOf(task);
    case "done":
    case "in-review":
      return task.result?.summary ?? "";
    case "failed": {
      const why = task.events.findLast((event) => event.kind === "failed")?.text ?? "";
      return why ? `${name}'s run failed: ${why}` : `${name}'s run failed`;
    }
    case "stopped":
      return `${name}'s run was stopped`;
    case "running":
      return task.needs ? `${name}'s run ${needWords[task.needs]}` : task.done.text;
    default:
      return task.done.text;
  }
}

// ── the inbox's right column ────────────────────────────────────────────────

/** "a", "a and b", "a, b and c". */
const listed = (words: string[]): string =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`;

/**
 * A run's second line: what matters about it in its state. A run that waits for me says which
 * kind of stop it is, in words (unit S26): "Has a question: …", "Needs a permission before it can
 * go on.", "Needs an artifact: File.", "Stopped by you.", or the sender's "<name> wants changes:
 * …" for work returned (`task`'s last move was the return). Running, the last name of its folder;
 * done, the summary; failed, the error.
 */
export function runLine(
  run: Run,
  task: (Pick<Task, "events"> & { done?: Task["done"] }) | null = null,
): string {
  switch (run.state) {
    case "needs-input": {
      const question = run.question ?? "";
      if (task && myReturn(task) !== null) return question;
      return question ? `Has a question: ${question}` : "Has a question.";
    }
    case "needs-permission":
      return "Needs a permission before it can go on.";
    case "needs-proof": {
      // Each kind that does not hold, by its label (unit S27: Spot names no kind).
      const missing = [
        ...new Set(
          run.proofs
            .filter((proof) => !proof.ok)
            .map((proof) => kindLabel(proof.kind, proof.label, task?.done?.labels?.[proof.kind])),
        ),
      ];
      return missing.length > 0 ? `Needs an artifact: ${listed(missing)}.` : "Needs an artifact.";
    }
    case "stopped":
      return "Stopped by you.";
    case "running":
      return run.folder.split("/").filter(Boolean).at(-1) ?? run.folder;
    case "done":
      return run.summary ?? "";
    case "failed":
      return run.error ?? "";
  }
}

// ── one place for each task ─────────────────────────────────────────────────

/** The three screens (unit S26). */
export type Screen = "inbox" | "dashboard" | "sent";

/** Where a task shows: the screen, and the inbox's group, the board's lane or Sent's bin. */
export type Place = { screen: Screen; where: string };

type PlacesInput = {
  me: string;
  /** Every task I sent or received that is known. */
  tasks: Iterable<Task>;
  /** My runs. */
  runs: readonly Run[];
  /** The tasks I sent back, passed on or did by hand (the desk's records). */
  handled?: Handled[];
  /** The tasks known are the hub's whole list of mine. */
  complete?: boolean;
};

/**
 * Where each task is, by its id (unit S26): on one of the three screens, or none (a task between
 * others, a task of my own I removed). The inbox is the todo set; the Dashboard holds my runs and
 * what I handled; Sent holds the tasks I sent to someone else (never a task of my own) in its
 * lanes, and those I withdrew in its bin ("The bin", unit S30). The screens draw the same
 * functions this reads, so a test can see that no task is on two.
 */
export function placesOf({
  me,
  tasks,
  runs,
  handled = [],
  complete = false,
}: PlacesInput): Map<string, Place[]> {
  const all = [...tasks];
  const byId = Object.fromEntries(all.map((task) => [task.id, task]));
  const places = new Map<string, Place[]>();
  const put = (taskId: string, place: Place) =>
    places.set(taskId, [...(places.get(taskId) ?? []), place]);
  const set = todo({
    me,
    tasks: all,
    runs,
    handled: handled.map((record) => record.taskId),
    complete,
  });
  for (const { group, name } of TODO_GROUPS) {
    for (const item of set[group] as TodoItem[]) {
      put("run" in item ? item.run.taskId : item.task.id, { screen: "inbox", where: name });
    }
  }
  for (const lane of dashboardLanes({ runs: [...runs], handled, tasks: byId, me })) {
    for (const item of lane.items) {
      const taskId = "run" in item ? item.run.taskId : item.handled.taskId;
      put(taskId, { screen: "dashboard", where: lane.name });
    }
  }
  const sent = all.filter(
    (task) => task.from === me && task.to !== me && task.status !== "withdrawn",
  );
  for (const lane of sentLanes(sent)) {
    for (const task of lane.items) put(task.id, { screen: "sent", where: lane.name });
  }
  for (const { task } of binOf(all, me)) put(task.id, { screen: "sent", where: "The bin" });
  return places;
}
