import {
  type ArtifactKindInfo,
  type AskLine,
  boardRunning,
  type DeskEventName,
  type DeskState,
  type ExtensionInfo,
  type FileRef,
  keepChoices,
  type LogLine,
  type Period,
  type Person,
  type Run,
  sentLanes,
  type Task,
  type Todo,
  todo,
} from "@spot/core";
import { useMemo } from "react";
import { create } from "zustand";
import { api, listen } from "./api.ts";
import { you } from "./parts/Face.tsx";

/*
 * What the screens know: the desk's state (me, the hub, people, signals), the two boxes, my runs,
 * the extensions and the kinds of artifact the desk has (unit S27), and the logs and ask
 * transcripts a screen has opened, kept current from the desk's event stream.
 */

/** A file attached on the Create page (unit S39): its name, and its record at the hub once uploaded. */
export type Attached = { key: number; name: string; ref: FileRef | null };

/**
 * What is typed on the Create page (unit S39): who it is for, the title, The Definition of Done and
 * the kinds it needs, the prompt, the files attached and Review before done.
 */
export type Draft = {
  to: string | null;
  title: string;
  doneText: string;
  proofs: string[];
  prompt: string;
  files: Attached[];
  review: boolean;
};

/** The Create page with nothing typed. */
export const EMPTY_DRAFT: Draft = {
  to: null,
  title: "",
  doneText: "",
  proofs: [],
  prompt: "",
  files: [],
  review: false,
};

export type Desk = {
  /** Null until the desk has answered once. */
  state: DeskState | null;
  /** Waiting tasks sent to me, oldest first. */
  inbox: Task[];
  /** Tasks I sent someone else, except withdrawn ones, newest first (my own are in the inbox). */
  sent: Task[];
  /** Every task heard of, by id: the run screen reads its task here. */
  tasks: Record<string, Task>;
  /** When each task heard of was last updated, so that an older copy arriving late is let go. */
  seen: Record<string, string>;
  /** My runs, newest first. */
  runs: Run[];
  /** The log of each run a screen has opened (`loadLog`), oldest line first. */
  logs: Record<string, LogLine[]>;
  /** The ask transcript of each task a screen has opened (`loadAsks`), oldest line first. */
  asks: Record<string, AskLine[]>;
  /** The desk's extensions, installed and available, as `GET /api/extensions` lists them. */
  extensions: ExtensionInfo[];
  /** The kinds of artifact the desk has (unit S27), as `GET /api/artifact-kinds` lists them. */
  kinds: ArtifactKindInfo[];
  /**
   * The face chosen in each lane of Out, by the lane's name (unit S34): a person's id; a lane not
   * named is at "All". Held while the app is open, on every screen; a reload starts at "All".
   */
  outChosen: Record<string, string>;
  /** Chooses a face in a lane of Out, or "All" (null). */
  chooseOut: (lane: string, person: string | null) => void;
  /**
   * The period "Prompt metrics" shows (unit S35): "Last 30 days" at first, held while the app is
   * open; a reload starts at it again.
   */
  period: Period;
  choosePeriod: (period: Period) => void;
  /**
   * What is typed on the Create page (unit S39): held while the app is open, so going to another
   * screen and coming back finds the page as it was left; kept nowhere, so a reload starts empty;
   * emptied after Send. A file still uploading when the page is left lands here all the same.
   */
  draft: Draft;
  changeDraft: (change: (now: Draft) => Draft) => void;
  /**
   * The folders folded on Artifacts (unit S39), by their keys ("today", "2026-11"): all open at
   * first; held while the app is open, a reload opens them all again.
   */
  filesFolded: string[];
  foldFiles: (key: string) => void;
  /**
   * Reads the state, the extensions and the kinds of artifact, and the boxes, runs and opened logs
   * and transcripts when joined.
   */
  load: () => Promise<void>;
  /** Applies one event of the stream. */
  take: (event: DeskEventName, data: unknown) => void;
  setState: (state: DeskState) => void;
  putTask: (task: Task) => void;
  putRun: (run: Run) => void;
  /** Reads a run's log (the lines after those already here); `log` events then add to it. */
  loadLog: (runId: string) => Promise<void>;
  /** Reads a task's ask transcript; `ask` events then keep it current. */
  loadAsks: (taskId: string) => Promise<void>;
};

const byCreated = (a: Task, b: Task) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;

/** `list` without the task, and with it again when `keep` says so, ordered by when it was made. */
function place(list: Task[], task: Task, keep: boolean, newestFirst: boolean): Task[] {
  const rest = list.filter((t) => t.id !== task.id);
  if (!keep) return rest.length === list.length ? list : rest;
  const sorted = [...rest, task].sort(byCreated);
  return newestFirst ? sorted.reverse() : sorted;
}

const seenIn = (lists: Task[][]): Record<string, string> =>
  Object.fromEntries(lists.flat().map((task) => [task.id, task.updatedAt]));

const byId = (lists: Task[][]): Record<string, Task> =>
  Object.fromEntries(lists.flat().map((task) => [task.id, task]));

/** Runs newest first, by when they started. */
const newestRuns = (runs: Run[]): Run[] =>
  [...runs].sort((a, b) => (a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0));

/** True when each line comes after `last` and the one before it. */
function follows(lines: LogLine[], last: number): boolean {
  let before = last;
  for (const line of lines) {
    if (line.seq <= before) return false;
    before = line.seq;
  }
  return true;
}

/** The lines of both, each seq once, in order. */
function mergeLog(have: LogLine[], more: LogLine[]): LogLine[] {
  if (more.length === 0) return have;
  // The usual case: every new line comes after the last one here, in order.
  if (follows(more, have.at(-1)?.seq ?? Number.NEGATIVE_INFINITY)) return [...have, ...more];
  const all = new Map<number, LogLine>();
  for (const line of [...have, ...more]) all.set(line.seq, line);
  return [...all.values()].sort((a, b) => a.seq - b.seq);
}

/** A transcript line only grows, then closes: of two copies, the closed or the longer is newer. */
const newer = (a: AskLine, b: AskLine): AskLine =>
  a.open !== b.open ? (a.open ? b : a) : b.text.length >= a.text.length ? b : a;

function mergeAsks(have: AskLine[], more: AskLine[]): AskLine[] {
  const all = new Map<number, AskLine>(have.map((line) => [line.seq, line]));
  for (const line of more) {
    const before = all.get(line.seq);
    all.set(line.seq, before ? newer(before, line) : line);
  }
  return [...all.values()].sort((a, b) => a.seq - b.seq);
}

/*
 * Log lines can come in bursts (an agent reading many files). They are gathered and added once a
 * frame, so a long log is drawn again once a frame at most, not once a line.
 */
const pending = new Map<string, LogLine[]>();
let flushing = false;

const nextFrame = (fn: () => void) =>
  typeof requestAnimationFrame === "function" ? requestAnimationFrame(fn) : setTimeout(fn, 16);

function flushLogs() {
  flushing = false;
  if (pending.size === 0) return;
  const batch = new Map(pending);
  pending.clear();
  useDesk.setState((desk) => {
    const logs = { ...desk.logs };
    for (const [runId, lines] of batch) {
      const have = logs[runId];
      if (have) logs[runId] = mergeLog(have, lines);
    }
    return { logs };
  });
}

export const useDesk = create<Desk>((set, get) => ({
  state: null,
  inbox: [],
  sent: [],
  tasks: {},
  seen: {},
  runs: [],
  logs: {},
  asks: {},
  extensions: [],
  kinds: [],
  outChosen: {},
  period: "30d",
  draft: EMPTY_DRAFT,
  filesFolded: [],

  choosePeriod(period) {
    set({ period });
  },

  changeDraft(change) {
    set((desk) => ({ draft: change(desk.draft) }));
  },

  foldFiles(key) {
    set((desk) => ({
      filesFolded: desk.filesFolded.includes(key)
        ? desk.filesFolded.filter((one) => one !== key)
        : [...desk.filesFolded, key],
    }));
  },

  chooseOut(lane, person) {
    set((desk) => {
      const { [lane]: _was, ...rest } = desk.outChosen;
      return { outChosen: person === null ? rest : { ...rest, [lane]: person } };
    });
  },

  async load() {
    // The screens work without the extensions' list: a desk that cannot give it shows no items.
    const [state, extensions, kinds] = await Promise.all([
      api.state(),
      api.extensions().catch(() => get().extensions),
      api.artifactKinds().catch(() => get().kinds),
    ]);
    if (!state.me) {
      set({
        state,
        extensions,
        kinds,
        inbox: [],
        sent: [],
        tasks: {},
        seen: {},
        runs: [],
        logs: {},
        asks: {},
        outChosen: {},
      });
      return;
    }
    // Every task of mine too: the Dashboard reads where an ended run's task stands now.
    const [inbox, sent, runs, all] = await Promise.all([
      api.inbox(),
      api.sent(),
      api.runs(),
      api.tasks().catch(() => [] as Task[]),
    ]);
    set((desk) => ({
      state,
      extensions,
      kinds,
      inbox,
      sent,
      runs: newestRuns(runs),
      tasks: { ...desk.tasks, ...byId([all, inbox, sent]) },
      seen: { ...desk.seen, ...seenIn([all, inbox, sent]) },
    }));
    // Whatever was missed while the stream was away.
    const { logs, asks } = get();
    await Promise.all([
      ...Object.keys(logs).map((runId) => get().loadLog(runId)),
      ...Object.keys(asks).map((taskId) => get().loadAsks(taskId)),
    ]);
  },

  take(event, data) {
    if (event === "state") get().setState(data as DeskState);
    else if (event === "task") get().putTask(data as Task);
    else if (event === "run") get().putRun(data as Run);
    else if (event === "extensions") set({ extensions: data as ExtensionInfo[] });
    else if (event === "artifact-kinds") set({ kinds: data as ArtifactKindInfo[] });
    else if (event === "log") {
      const { runId, line } = data as { runId: string; line: LogLine };
      if (!get().logs[runId]) return;
      pending.set(runId, [...(pending.get(runId) ?? []), line]);
      if (!flushing) {
        flushing = true;
        nextFrame(flushLogs);
      }
    } else if (event === "ask") {
      const { taskId, line } = data as { taskId: string; line: AskLine };
      const have = get().asks[taskId];
      if (have) set((desk) => ({ asks: { ...desk.asks, [taskId]: mergeAsks(have, [line]) } }));
    }
  },

  setState(state) {
    const was = get().state;
    set({ state });
    // Joined just now (here or in another window): the boxes can be read. Or the desk's link with
    // the hub is back: read them again, for a task that left meanwhile (passed on) is told by no
    // event of its own.
    const joinedNow = state.me && !was?.me;
    const backNow = state.me && was?.me && state.hub.connected && !was.hub.connected;
    if (joinedNow || backNow)
      void get()
        .load()
        .catch(() => {});
  },

  putTask(task) {
    const me = get().state?.me?.id;
    const seen = get().seen[task.id];
    if (!me || (seen && task.updatedAt < seen)) return;
    set((desk) => ({
      inbox: place(desk.inbox, task, task.to === me && task.status === "waiting", false),
      sent: place(
        desk.sent,
        task,
        task.from === me && task.to !== me && task.status !== "withdrawn",
        true,
      ),
      tasks: { ...desk.tasks, [task.id]: task },
      seen: { ...desk.seen, [task.id]: task.updatedAt },
    }));
  },

  putRun(run) {
    set((desk) => {
      const at = desk.runs.findIndex((r) => r.id === run.id);
      if (at === -1) return { runs: newestRuns([...desk.runs, run]) };
      const runs = [...desk.runs];
      runs[at] = run;
      return { runs };
    });
  },

  async loadLog(runId) {
    if (!get().logs[runId]) set((desk) => ({ logs: { ...desk.logs, [runId]: [] } }));
    const after = get().logs[runId]?.at(-1)?.seq ?? 0;
    const lines = await api.log(runId, after);
    set((desk) => ({ logs: { ...desk.logs, [runId]: mergeLog(desk.logs[runId] ?? [], lines) } }));
  },

  async loadAsks(taskId) {
    if (!get().asks[taskId]) set((desk) => ({ asks: { ...desk.asks, [taskId]: [] } }));
    const lines = await api.askLines(taskId);
    set((desk) => ({
      asks: { ...desk.asks, [taskId]: mergeAsks(desk.asks[taskId] ?? [], lines) },
    }));
  },
}));

// Out's choices follow its lanes (unit S34): when the chosen person's last card leaves a lane, or
// the lane's row goes, that lane is back at "All", whichever screen is open at the time.
useDesk.subscribe((desk, before) => {
  if (desk.sent === before.sent) return;
  const kept = keepChoices(desk.outChosen, sentLanes(desk.sent));
  if (kept !== desk.outChosen) useDesk.setState({ outChosen: kept });
});

/** Opens the event stream and keeps the store current. Returns a function that stops it. */
export function follow(): () => void {
  const desk = useDesk.getState();
  return listen(
    (event, data) => desk.take(event, data),
    () => void desk.load().catch(() => {}),
  );
}

/**
 * A person by id, from the people the desk knows, as a screen names them: me as "You" (unit S37,
 * `you`). My own name is `state.me.name`.
 */
export function usePerson(id: string): Person | null {
  const person = useDesk((desk) => desk.state?.people.find((one) => one.id === id) ?? null);
  const me = useDesk((desk) => desk.state?.me?.id);
  return useMemo(() => you(person, me), [person, me]);
}

/**
 * My todo set (unit S21) from what the screens know: every task heard of, my runs, the tasks I
 * handled, and whether the desk has the hub's whole list. The desk counts the same set, by the
 * same rule (`todo` in @spot/core), for the rail's spot.
 */
export function todoOf(desk: Pick<Desk, "state" | "tasks" | "inbox" | "sent" | "runs">): Todo {
  return todo({
    me: desk.state?.me?.id ?? "",
    tasks: [...Object.values(desk.tasks), ...desk.sent, ...desk.inbox],
    runs: desk.runs,
    handled: (desk.state?.handled ?? []).map((record) => record.taskId),
    complete: desk.state?.hub.connected ?? false,
  });
}

/** My todo set, kept current. */
export function useTodo(): Todo {
  const state = useDesk((desk) => desk.state);
  const tasks = useDesk((desk) => desk.tasks);
  const inbox = useDesk((desk) => desk.inbox);
  const sent = useDesk((desk) => desk.sent);
  const runs = useDesk((desk) => desk.runs);
  return useMemo(
    () => todoOf({ state, tasks, inbox, sent, runs }),
    [state, tasks, inbox, sent, runs],
  );
}

/**
 * Whether a run of mine is running: the Dashboard's "Running" holds a card (unit S32), by the
 * board's own rule (`boardRunning` in @spot/core) over what the screens know.
 */
export function runningOf(
  desk: Pick<Desk, "state" | "tasks" | "inbox" | "sent" | "runs">,
): boolean {
  const tasks: Record<string, Task> = {};
  for (const task of [...Object.values(desk.tasks), ...desk.sent, ...desk.inbox]) {
    tasks[task.id] = task;
  }
  return boardRunning({ runs: desk.runs, handled: desk.state?.handled ?? [], tasks }).length > 0;
}

/** Whether a run of mine is running, kept current: the menu's Dashboard icon moves while it is. */
export function useRunning(): boolean {
  return useDesk(runningOf);
}
