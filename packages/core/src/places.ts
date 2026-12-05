import { lastStart, ownTask, restoresTo } from "./machine.ts";
import type { Handled, Run, Task } from "./schemas.ts";
import {
  ACTION_WORDS,
  type ActionItem,
  type ActionWhy,
  latestRuns,
  REVIEW,
  TODO_GROUPS,
  type TodoGroup,
  type TodoItem,
  todo,
} from "./todo.ts";

/*
 * Where each state shows (units S21, S22; one place for each task since S26; the table of places
 * of unit S31; the owner's rules are written out in docs/rules.md): In's groups and lists, the
 * lanes of the Dashboard and of Out, the tile, the chip and the one time a card shows. The screens
 * draw what these say, and the demo's examples are checked against them (unit S23), so the two
 * cannot drift apart. A task is on one of the three screens at a time (their code names are still
 * inbox, dashboard and sent):
 *   In         what came to me: "New" (Sent to you, Forwarded to you, Sent back to you: the todo
 *              set's groups, todo.ts), "Review" (unit S39: what others handed back for my
 *              sign-off; "To review" under New before), and the records of what I passed on
 *              ("Forwarded") and sent back ("Sent back").
 *   Dashboard  my own work: Running, Needs action (stopped, failed, waiting for my look), Done
 *              (with "Under review" while its sender signs it off).
 *   Out        what I asked of others: Waiting and Done (unit S40: no lane "Forwarded"; a task its
 *              receiver passed on waits in Waiting, its way in faces); and on its bar the bin, the
 *              tasks I sent and withdrew (unit S30), in no lane.
 * In has a bin on its bar too (unit S36): the tasks of my own that I removed. Whatever is in a bin
 * can be restored from it, to where it was.
 */

/** A lane of a board: its name and its items. */
export type Lane<T> = { name: string; items: T[] };

/**
 * The outcome badge (unit S16): since unit S31 on no row and no card (the tile says it); on the
 * receipt ("Done"; "Under review" for work that waits for its sender's sign-off) and in the small
 * box of a task I handled.
 */
export type BadgeKind = "done" | "sent-back" | "forwarded" | "in-review";

/**
 * The state a tile shows (unit S26: one icon for each state, and nothing else; unit S32: each drawn
 * on the orange dot, the task itself, on one plain tile; apps/web/src/parts/StateTile.tsx):
 *   new          the spot coming into the tray    In, Sent to you
 *   review       under the glass                  In, Review; Dashboard, Needs action (my look)
 *   sent-back    the round hook back              In, Sent back to you; In, Sent back
 *   stopped      drawn as Failed (unit S31)       Dashboard, Needs action: every kind of stop
 *   failed       the big dot with the ! on it     Dashboard, Needs action: a failed run
 *   awaiting     the hourglass, the dot on top    Out, Waiting: not started
 *   running      the dot riding a turning ring    Dashboard, Running
 *   in-progress  drawn as Running (unit S31)      Out, Waiting: started and not finished
 *   done         the big dot with the check       Dashboard and Out, Done
 *   forwarded    the round hook on                In, Forwarded to you; In, Forwarded
 */
export type TileKind =
  | "new"
  | "review"
  | "sent-back"
  | "stopped"
  | "failed"
  | "awaiting"
  | "running"
  | "in-progress"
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
  "in-progress": "In progress",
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

/** The tile of a "Needs action" card: my look, the Review tile; any stop or a failure, Failed's. */
export const actionTile = (why: ActionWhy): TileKind =>
  why === "look" ? "review" : why === "failed" ? "failed" : "stopped";

/**
 * A run's tile, by its state: running; stopped (a question, a permission, an artifact, stopped)
 * or failed; waiting for my look, review; done (in review or not).
 */
export function runTile(run: Pick<Run, "state">): TileKind {
  switch (run.state) {
    case "running":
      return "running";
    case "failed":
      return "failed";
    case "needs-look":
      return "review";
    case "done":
      return "done";
    default:
      return "stopped";
  }
}

/** The tile of each group of In's "New" (unit S31). */
export const GROUP_TILES: Record<TodoGroup, TileKind> = {
  direct: "new",
  forwarded: "forwarded",
  "sent-back": "sent-back",
  review: "review",
};

/** A tile of In's "New": its group's. */
export function todoTile(item: TodoItem): TileKind {
  return GROUP_TILES[item.group];
}

// ── In's two lists of records ───────────────────────────────────────────────

/** The two lists at In's right (unit S31), in their order: their names and their empty lines. */
export const RECORD_LISTS: readonly {
  what: "forwarded" | "sent-back";
  name: string;
  line: string;
  none: string;
}[] = [
  {
    what: "forwarded",
    name: "Forwarded",
    line: "You passed these on",
    none: "Nothing forwarded.",
  },
  { what: "sent-back", name: "Sent back", line: "You sent these back", none: "Nothing sent back." },
];

/**
 * Is a record's task back with me (waiting with me again)? Then it is In's "New" alone: the desk
 * lets the record go, and until it has, the record is shown nowhere.
 */
const backWithMe = (record: Handled, tasks: Record<string, Task>, me: string | undefined) => {
  const task = tasks[record.taskId];
  return me !== undefined && task?.status === "waiting" && task.to === me;
};

/**
 * In's lists of records (unit S31): the tasks that came to me and that I passed on ("Forwarded")
 * or sent back ("Sent back"), newest first. Nothing in them waits for me; a task that comes back
 * to me is in "New" again and its record goes.
 */
export function recordLists(
  handled: readonly Handled[],
  tasks: Record<string, Task> = {},
  me?: string,
): Lane<Handled>[] {
  const kept = handled
    .filter((record) => !backWithMe(record, tasks, me))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
  return RECORD_LISTS.map(({ what, name }) => ({
    name,
    items: kept.filter((record) => record.what === what),
  }));
}

// ── the way a task went, in faces and words ─────────────────────────────────

/**
 * The way a task went (unit S31; its whole way since unit S40): every face in one line, in the
 * order it went: the sender, the arrow carrying the dot, the first receiver, then for each time it
 * was passed on the Forwarded mark and the one who got it. The last face is the one who has it
 * now. The whole way in words is the title and label of the faces together; each face is told
 * apart by its place, not by a title of its own.
 */
export type Way = { faces: string[]; words: string };

/** What a screen calls the desk's own person (unit S37). */
export const YOU = "You";

/**
 * The name a screen gives a person (unit S19; everywhere since unit S37): the desk's own person
 * is "You", "you" inside a sentence (`inSentence`), with their face; anyone else their name.
 * Their own name stays where it is theirs to read and change (Settings' name field), in what
 * another desk shows of them, and in what is written to an agent or the hub.
 */
export function called(
  person: { id: string; name: string } | null | undefined,
  me: string | null | undefined,
  inSentence = false,
): string {
  if (!person) return "";
  if (me && person.id === me) return inSentence ? YOU.toLowerCase() : YOU;
  return person.name;
}

/**
 * The whole way in words: "You sent it to Bob. Bob passed it to Mo. Mo passed it to Priya." `chain`
 * is everyone it went through, in order, the sender first; I am "You".
 */
export function wayWords(chain: readonly string[], me: string, name: (id: string) => string) {
  const named = (id: string, start: boolean) =>
    called({ id, name: name(id) || "someone" }, me, !start);
  return chain
    .slice(1)
    .map((id, at) => {
      const from = chain[at] ?? "";
      const verb = at === 0 ? "sent it to" : "passed it to";
      return `${named(from, true)} ${verb} ${named(id, false)}.`;
    })
    .join(" ");
}

/**
 * The way of a task that was passed on (unit S40: wherever the app says so): its sender, everyone
 * who passed it on (`via`, oldest first), and the one who has it now. A task I sent that its
 * receiver passed on starts with me; one passed to me ends with me. Null for a task nobody passed
 * on: it has no way to draw.
 */
export function taskWay(
  task: Pick<Task, "from" | "to" | "via">,
  me: string,
  name: (id: string) => string,
): Way | null {
  if (task.via.length === 0) return null;
  const chain = [task.from, ...task.via, task.to];
  return { faces: chain, words: wayWords(chain, me, name) };
}

/**
 * The way of a task that came to me and that I passed on (In, Forwarded): who sent it, those who
 * passed it on before me, me, the one I passed it to.
 */
export function passedWay(record: Handled, me: string, name: (id: string) => string): Way {
  const to = record.to ?? "";
  const chain = [record.from, ...record.via, me, to];
  return { faces: chain, words: wayWords(chain, me, name) };
}

/**
 * The way of a task I handled, as its record keeps it (unit S40, the small box of a record): one I
 * passed on, as `passedWay`; one I sent back or did by hand that had reached me by a pass, from its
 * sender through those who passed it to me. Null when nobody passed it on.
 */
export function recordWay(record: Handled, me: string, name: (id: string) => string): Way | null {
  if (record.what === "forwarded") return passedWay(record, me, name);
  if (record.via.length === 0) return null;
  const chain = [record.from, ...record.via, me];
  return { faces: chain, words: wayWords(chain, me, name) };
}

// ── the Dashboard ───────────────────────────────────────────────────────────

/**
 * A card on the Dashboard: a run (with why it needs action, in "Needs action"), or a task I did by
 * hand.
 */
export type BoardItem = { run: Run; why?: ActionWhy } | { handled: Handled };

const endOf = (item: BoardItem): string =>
  "run" in item ? (item.run.endedAt ?? item.run.startedAt) : item.handled.at;

type BoardInput = {
  runs: Run[];
  /** The desk's records: the tasks I sent back, passed on or did by hand. */
  handled?: Handled[];
  /** The tasks as the desk has them, by id. */
  tasks?: Record<string, Task>;
  /** Who I am: a record whose task waits with me again is In's, not the board's. */
  me?: string;
  /** The tasks known are the hub's whole list of mine. */
  complete?: boolean;
};

/**
 * The runs on the Dashboard: the latest run of each task, but for one whose task has moved on
 * since it ended (back in my In, sent back, withdrawn) or that I handled (sent back, passed on,
 * did by hand): the task is where its status or my record puts it.
 */
function boardRuns({ runs, handled = [], tasks = {} }: BoardInput): Run[] {
  const handledIds = new Set(handled.map((record) => record.taskId));
  const movedOn = (run: Run) =>
    ["waiting", "rejected", "withdrawn"].includes(tasks[run.taskId]?.status ?? "");
  return latestRuns(runs).filter((run) => !handledIds.has(run.taskId) && !movedOn(run));
}

/**
 * The Dashboard's "Running": my running runs, the latest of each task. While it holds anything,
 * the menu's Dashboard icon moves (unit S32).
 */
export const boardRunning = (input: BoardInput): Run[] =>
  boardRuns(input).filter((run) => run.state === "running");

/**
 * The Dashboard's three lanes (unit S31: my own work, and nothing else):
 *   "Running":      my running runs (the latest of each task), with the clock.
 *   "Needs action": my runs that stopped (every kind of stop), failed, or wait for my own look at
 *                   the files my agent made, oldest first (the todo set's `action`).
 *   "Done":         my done runs, in review or not ("Under review" while their sender signs them
 *                   off), and the tasks I finished by hand, newest first by when each ended.
 * Only the latest run of a task is on the board. A run whose task has moved on since it ended
 * (back in my In, withdrawn, sent back or passed on) leaves it. What I passed on and what I sent
 * back are In's records.
 */
export function dashboardLanes({
  runs,
  handled = [],
  tasks = {},
  me,
  complete = false,
}: BoardInput): Lane<BoardItem>[] {
  const handledIds = new Set(handled.map((record) => record.taskId));
  const latest = boardRuns({ runs, handled, tasks });
  const byHand = handled.filter(
    (record) => record.what === "by-hand" && !backWithMe(record, tasks, me),
  );
  const done: BoardItem[] = [
    ...latest.filter((run) => run.state === "done").map((run) => ({ run })),
    ...byHand.map((record) => ({ handled: record })),
  ].sort((a, b) => (endOf(a) < endOf(b) ? 1 : endOf(a) > endOf(b) ? -1 : 0));
  const action =
    me === undefined
      ? []
      : todo({
          me,
          tasks: Object.values(tasks),
          runs,
          handled: [...handledIds],
          complete,
        }).action;
  return [
    {
      name: "Running",
      items: boardRunning({ runs, handled, tasks }).map((run) => ({ run })),
    },
    { name: "Needs action", items: action.map(({ run, why }: ActionItem) => ({ run, why })) },
    { name: "Done", items: done },
  ];
}

/** "Needs action" with nothing in it says so. */
export const NOTHING_NEEDS_ACTION = "Nothing needs action.";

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

/**
 * The one time a Dashboard card shows (unit S31): a running run's clock, from when it counts; no
 * other card shows a time.
 */
export function boardClock(item: BoardItem, tasks: Record<string, Task> = {}): string | null {
  if (!("run" in item) || item.run.state !== "running") return null;
  return runClock(item.run, tasks[item.run.taskId] ?? null);
}

/**
 * A Dashboard card's tile: a run's (running; a stop or a failure, Failed's; my look, Review;
 * done); a task I finished by hand, done.
 */
export function boardTile(item: BoardItem): TileKind {
  if ("run" in item) return item.why ? actionTile(item.why) : runTile(item.run);
  return "done";
}

/**
 * Work of mine in "Done" that waits for its sender's sign-off (unit S31: "Under review", a chip
 * with the sender's face): that sender's id; null otherwise.
 */
export function underReview(item: BoardItem, tasks: Record<string, Task> = {}): string | null {
  const taskId = "run" in item ? item.run.taskId : item.handled.taskId;
  if ("run" in item && item.run.state !== "done") return null;
  if (!inReview(tasks, taskId)) return null;
  return "run" in item ? item.run.from : item.handled.from;
}

// ── Out ─────────────────────────────────────────────────────────────────────

const ended = (task: Task) => task.result?.endedAt ?? task.updatedAt;

/** A task I sent that is with its receiver, not finished: not started, or started (unit S31). */
const notFinished = (task: Pick<Task, "status">): boolean =>
  ["waiting", "running", "failed", "stopped"].includes(task.status);

/**
 * Out's two lanes (unit S31: what I asked of others; unit S40, the owner: "rm the 'forwarded'
 * section from Out. this is covered by the In page already"), each keeping the order of `sent`
 * (newest first) but Done:
 *   "Waiting":   someone has it, not finished: not started, or started (whatever their run does:
 *                running, stopped, failed, waiting for their look; or the changes I asked for).
 *                A task its receiver passed on (`via` not empty) waits here too, with whoever has
 *                it now: I still wait for it. Its card shows its way in faces.
 *   "Done":      done only, newest first by when each ended.
 * Work that came for my review, and a task sent back to me, need me: they are in In ("Review",
 * unit S39; "Sent back to you"), not here. A task of my own is never here (unit S19): `sent` holds none; one
 * passed on is an ordinary task from me, `via` empty. In's "Forwarded" is another list: the tasks
 * that came to me and that I passed on.
 */
export function sentLanes(sent: Task[]): Lane<Task>[] {
  const done = sent
    .filter((task) => task.status === "done")
    .sort((a, b) => (ended(a) < ended(b) ? 1 : ended(a) > ended(b) ? -1 : 0));
  return [
    { name: "Waiting", items: sent.filter(notFinished) },
    { name: "Done", items: done },
  ];
}

/**
 * Has the receiver started it (unit S31)? Only then does Out's card say "In progress"; nothing
 * else of their work shows (the owner: "that way it'll seem less like surveillance software").
 */
export const started = (task: Pick<Task, "status">): boolean =>
  task.status === "running" || task.status === "failed" || task.status === "stopped";

/**
 * A card's tile on Out: the hourglass while not started, "In progress" (the Running tile) once
 * started, by whoever has it (unit S40: one passed on too); done. (In review and sent back are
 * In's: review and sent-back.)
 */
export function sentTile(task: Pick<Task, "status">): TileKind {
  if (task.status === "done") return "done";
  if (task.status === "in-review") return "review";
  if (task.status === "rejected") return "sent-back";
  return started(task) ? "in-progress" : "awaiting";
}

/**
 * The words a card of Out says for its state (unit S38: no tile on a card; its lane's head has the
 * icon): "In progress" on a card of Waiting whose receiver has started it, as its tile was named;
 * none on one not started, or in any other lane, whose state is its lane's.
 */
export function sentWords(task: Pick<Task, "status">): string | null {
  return sentTile(task) === "in-progress" ? TILE_NAMES["in-progress"] : null;
}

/**
 * The words a card of the Dashboard's "Needs action" says first (unit S38), its tile's in words: a
 * run waiting for my look, "Review", before its files; every other card's why ("Has a question",
 * "Failed", `ACTION_WORDS`). The other lanes' cards are their lane's state and say none.
 */
export function actionWords(why: ActionWhy): string {
  return why === "look" ? TILE_NAMES.review : ACTION_WORDS[why];
}

// ── Out's row of faces (unit S34) ───────────────────────────────────────────

/*
 * Each lane of Out may be filtered by teammate (the owner's way A, "faces alone"): between its
 * head and its cards a row holds "All", then one face for each person who has a card in the lane,
 * most cards first, then by name. Pressing a face shows only that person's cards; pressing "All",
 * or the chosen face again, brings everyone back; one person at a time, each lane by itself. A lane
 * whose cards are all one person's, or that has none, has no row; when the chosen person's last
 * card leaves the lane, the lane is back at "All". No names and no counts in the row: a face's
 * title and label say both ("Bob: 3 Spots").
 */

/**
 * Whose face stands for a card of Out's lanes: the one who has it now, `to`: in "Waiting" the one
 * it was sent to, or for one its receiver passed on (unit S40) the last face of its way; in "Done"
 * the one who did it, the face its card shows.
 */
export const outFaceOf = (task: Pick<Task, "to">): string => task.to;

/** A face in a lane's row: the person, and how many of the lane's cards are theirs. */
export type LaneFace = { id: string; count: number };

/**
 * The faces of a lane's row, most cards first, then by name (`name` gives a person's; then by id,
 * so the order never wavers); none when the lane's cards are all one person's or it has none.
 */
export function laneFaces(items: readonly Task[], name: (id: string) => string): LaneFace[] {
  const counts = new Map<string, number>();
  for (const task of items) counts.set(outFaceOf(task), (counts.get(outFaceOf(task)) ?? 0) + 1);
  if (counts.size < 2) return [];
  return [...counts]
    .map(([id, count]) => ({ id, count }))
    .sort(
      (a, b) =>
        b.count - a.count ||
        name(a.id).localeCompare(name(b.id), "en", { sensitivity: "base" }) ||
        (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
}

/**
 * The person a lane shows as it stands: the one chosen while the lane has a row and they still
 * have a card in it; else null, "All".
 */
export function laneChoice(
  items: readonly Task[],
  chosen: string | null | undefined,
): string | null {
  if (!chosen) return null;
  const theirs = items.filter((task) => outFaceOf(task) === chosen).length;
  return theirs > 0 && theirs < items.length ? chosen : null;
}

/** The cards a lane shows: every one at "All", else the chosen person's alone, in its order. */
export function laneShown<T extends Pick<Task, "to">>(
  items: readonly T[],
  chosen: string | null,
): T[] {
  return chosen === null ? [...items] : items.filter((task) => outFaceOf(task) === chosen);
}

/** A lane's count: how many it holds, or with a face chosen how many are shown of how many ("2 of 7"). */
export const laneCount = (shown: number, all: number, chosen: boolean): string =>
  chosen ? `${shown} of ${all}` : String(all);

/** A face's title and label in a lane's row: the name and how many ("Bob: 3 Spots", "Mo: 1 Spot"). */
export const faceWords = (name: string, count: number): string =>
  `${name}: ${count} ${count === 1 ? "Spot" : "Spots"}`;

/** "All"'s title: everyone, and how many the lane holds ("Everyone: 7 Spots"). */
export const allWords = (count: number): string => faceWords("Everyone", count);

/**
 * Each lane's choice after the lanes changed, by the lane's name: a choice whose person has no card
 * left in the lane, or whose lane no longer has a row, is let go ("All"). The same object when
 * nothing changed.
 */
export function keepChoices(
  chosen: Readonly<Record<string, string>>,
  lanes: readonly Lane<Task>[],
): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const [lane, id] of Object.entries(chosen)) {
    const items = lanes.find((one) => one.name === lane)?.items ?? [];
    if (laneChoice(items, id) !== null) kept[lane] = id;
  }
  return Object.keys(kept).length === Object.keys(chosen).length
    ? (chosen as Record<string, string>)
    : kept;
}

/**
 * A task in a bin: a task I sent and withdrew (unit S30), or a task of my own that I removed (unit
 * S36), and when it went in.
 */
export type Binned = { task: Task; at: string };

/** When a withdrawn task was withdrawn: its last `withdrawn` event, else its last change. */
export const withdrawnAt = (task: Pick<Task, "events" | "updatedAt">): string =>
  task.events.findLast((event) => event.kind === "withdrawn")?.at ?? task.updatedAt;

/** The tasks the filter keeps that are withdrawn, newest first by when each was withdrawn. */
const binned = (tasks: Iterable<Task>, keep: (task: Task) => boolean): Binned[] =>
  [...tasks]
    .filter((task) => task.status === "withdrawn" && keep(task))
    .map((task) => ({ task, at: withdrawnAt(task) }))
    .sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));

/*
 * Bins give back (unit S36): whatever a person can put in a bin, they can restore from it with one
 * press, to where it was (`restore` in machine.ts). There are two bins, drawn alike, each on the
 * bar of the screen it belongs to; a new kind of bin comes with its Restore.
 */

/**
 * Out's bin (unit S30): the tasks I sent to someone else and withdrew, newest first by when each
 * was withdrawn. They are in no lane and on no other screen. A task of my own that I removed is
 * not here: it was never sent (and is never on Out); it is In's bin (`removedOf`).
 */
export function binOf(tasks: Iterable<Task>, me: string): Binned[] {
  return binned(tasks, (task) => task.from === me && task.to !== me);
}

/**
 * In's bin (unit S36): the tasks of my own that I removed, newest first by when each was removed.
 * They are in no group and on no other screen; restored, one waits in In's "New" again.
 */
export function removedOf(tasks: Iterable<Task>, me: string): Binned[] {
  return binned(tasks, (task) => task.from === me && task.to === me);
}

/**
 * What Restore does, as its title and label say it (unit S36): a Spot I withdrew goes back to the
 * one who has it ("Restore: sends it to Bob again"), or to my In when it had been sent back to me;
 * a Spot of my own goes back to my In.
 */
export function restoreWords(task: Task, name: (id: string) => string): string {
  if (ownTask(task)) return "Restore: back to your In";
  if (restoresTo(task) === "rejected") return "Restore: back to your In, to change and send again";
  return `Restore: sends it to ${name(task.to) || "them"} again`;
}

/** Why a task I sent back is back with me: my reason, as the last send-back says it. */
export const reasonOf = (task: Pick<Task, "events">): string =>
  task.events.findLast((event) => event.kind === "rejected")?.text ?? "";

// ── one place for each task ─────────────────────────────────────────────────

/** The three screens (unit S26; named In, Dashboard and Out since unit S31). */
export type Screen = "inbox" | "dashboard" | "sent";

/** Where a task shows: the screen, and its group, list or lane there, or Out's bin. */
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
 * Where each task is, by its id (unit S31's table): on one of the three screens, or none (a task
 * between others). In holds "New" (the todo set's groups), "Review" (unit S39), the records of
 * what I passed on and sent back, and in its bin the tasks of my own I removed ("The bin", unit S36); the Dashboard my
 * runs and what I did by hand; Out the tasks I sent to someone else (never a task of my own) in
 * its lanes, and those I withdrew in its bin ("The bin", unit S30). The screens draw the same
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
    for (const item of set[group] as TodoItem[])
      put(item.task.id, { screen: "inbox", where: name });
  }
  for (const item of set.review) put(item.task.id, { screen: "inbox", where: REVIEW });
  for (const list of recordLists(handled, byId, me)) {
    for (const record of list.items) put(record.taskId, { screen: "inbox", where: list.name });
  }
  for (const lane of dashboardLanes({ runs: [...runs], handled, tasks: byId, me, complete })) {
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
  for (const { task } of removedOf(all, me)) put(task.id, { screen: "inbox", where: "The bin" });
  return places;
}
