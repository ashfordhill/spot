import {
  type Handled,
  latestRuns,
  type Person,
  type Run,
  returnedCount,
  sentBackCount,
  type Task,
  TODO_GROUPS,
  type Todo,
  type TodoItem,
} from "@spot/core";
import { IconCheck } from "@tabler/icons-react";
import { useState } from "react";
import { api } from "../api.ts";
import { type Landing, runBadge, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { you } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { type CardTime, type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { Slip } from "../parts/Slip.tsx";
import {
  ForwardedTile,
  NewTile,
  ReviewTile,
  RunTile,
  SentBackTile,
  StateTile,
} from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk, useTodo } from "../store.ts";
import { reasonOf, TaskBox } from "../taskbox/TaskBox.tsx";
import { HandledBox } from "./HandledBox.tsx";

/*
 * The dashboard (design section 8): four lanes always shown (units S21, S22):
 *   "Todo":      the whole todo set (`todo` in @spot/core), its cards under the small head line of
 *                each group that holds something: "New" (tasks that wait with me; a card opens the
 *                task box), "Paused or failed" (my runs that cannot go on without me; a card opens
 *                the run), "To review" (work done on tasks I sent, for my sign-off; a card opens
 *                the review box), "Sent back" (tasks I sent that came back; a card opens the box
 *                to revise it).
 *   "Running":   my running runs.
 *   "In review": work I did that waits for its sender's sign-off (unit S22): the review tile, the
 *                summary, the "In review" badge, no time. A run's card opens the run; a task I did
 *                by hand opens its small box. Signed off, it moves to "Done"; returned, to "Todo".
 *   "Done":      my done runs, and the tasks I finished by hand, sent back or passed on, newest
 *                first by when each ended or was handled. A stopped run is not here: it is in
 *                "Todo".
 * Only the latest run of a task is on the board. A run whose task has moved on since it ended
 * (back in my inbox, withdrawn, sent back or passed on) leaves it: the task is in my inbox again,
 * or here as what I did with it. The bar has the view switch: Large, Thumbnails or List
 * (parts/Lanes.tsx).
 */

/** A card on the board: something that needs me, a run, or a task I handled. */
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

/** The four lanes. */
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

const basename = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

/** A run's second line: what matters about it in its state (on its card, and its inbox row). */
export function runLine(run: Run): string {
  switch (run.state) {
    case "needs-input":
      return run.question ?? "";
    case "needs-permission": {
      const first = run.denied[0];
      return first ? `${first.tool} ${first.input}` : "";
    }
    case "needs-proof":
      return "Waiting for an artifact";
    case "running":
      return basename(run.folder);
    case "done":
      return run.summary ?? "";
    case "failed":
      return run.error ?? "";
    case "stopped":
      return "Stopped";
  }
}

/** A run card's time: running, the clock since it started; done, how long the agent worked. */
export function runTime(run: Run): CardTime {
  if (run.state === "running") return { running: run.startedAt };
  if (run.state === "done") return { worked: run.usage.workMs };
  return null;
}

/** A card's badge, Done, which comes down when the run turns done. */
export function badgeOf(run: Run, landing: Landing): Shown["badge"] {
  const kind = runBadge(run);
  // Seen with no badge too, so a badge that comes later lands.
  const lands = landing.lands(run.id, kind);
  return kind && { kind, lands, onLanded: () => landing.landed(run.id, kind) };
}

/** The tile of a task I handled: the spot's arrow of what I did, or the check of one by hand. */
export function HandledTile({ what }: { what: Handled["what"] }) {
  if (what === "by-hand")
    return (
      <StateTile tone="ok" label="done by hand">
        <I of={IconCheck} />
      </StateTile>
    );
  return what === "sent-back" ? <SentBackTile /> : <ForwardedTile />;
}

/**
 * A card of a task I handled (units S16, S19): what I did, its badge, and from whom it came. One I
 * did by hand that waits for its sender's review (unit S22) is an "In review" card.
 */
export function handledShown(
  record: Handled,
  person: (id: string | null) => Person | null,
  task: Task | undefined,
  open: () => void,
): Shown {
  const byHand = record.what === "by-hand";
  if (byHand && task?.status === "in-review") {
    return {
      id: `handled-${record.taskId}`,
      title: record.title,
      tile: <ReviewTile />,
      line: record.summary ?? "",
      person: person(record.from),
      cost: null,
      time: null,
      over: false,
      badge: { kind: "in-review", lands: false, onLanded: () => {} },
      sentBack: sentBackCount(task),
      returned: returnedCount(task),
      open,
    };
  }
  return {
    id: `handled-${record.taskId}`,
    title: record.title,
    tile: <HandledTile what={record.what} />,
    line: (byHand ? record.summary : record.reason) ?? "",
    person: person(record.from),
    cost: null,
    // Where a run's card has how long the agent worked, one done by hand says so.
    time: byHand ? "by-hand" : null,
    over: byHand,
    badge: {
      kind: record.what === "by-hand" ? "done" : record.what,
      to: person(record.to),
      lands: false,
      onLanded: () => {},
    },
    sentBack: task ? sentBackCount(task) : undefined,
    returned: task ? returnedCount(task) : undefined,
    open,
  };
}

export const openRun = (id: string) => {
  window.location.hash = `#/run/${encodeURIComponent(id)}`;
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const noRecords: Handled[] = [];

/** What is open over the board: a task I handled, a task to take, one to revise or to review. */
type Opened = { use: "handled" | "receive" | "revise" | "review"; id: string } | null;

export function Dashboard() {
  const runs = useDesk((desk) => desk.runs);
  const tasks = useDesk((desk) => desk.tasks);
  const inbox = useDesk((desk) => desk.inbox);
  const sent = useDesk((desk) => desk.sent);
  const handled = useDesk((desk) => desk.state?.handled ?? noRecords);
  const people = useDesk((desk) => desk.state?.people);
  const me = useDesk((desk) => desk.state?.me?.id ?? "");
  const set = useTodo();
  const [view, setView] = useView("dashboard");
  const [opened, setOpened] = useState<Opened>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const landing = useLanding();
  // A task of my own came from me: its card says "You".
  const person = (id: string | null): Person | null =>
    you((id && people?.find((p) => p.id === id)) || null, me);

  const runShown = (run: Run): Shown => {
    const task = tasks[run.taskId];
    // Done, and waiting for its sender's sign-off (unit S22): no time; the "In review" badge.
    if (run.state === "done" && task?.status === "in-review") {
      return {
        id: run.id,
        title: run.title,
        tile: <ReviewTile />,
        line: runLine(run),
        person: person(run.from),
        cost: run.costUsd,
        time: null,
        over: false,
        badge: { kind: "in-review", lands: false, onLanded: () => {} },
        sentBack: sentBackCount(task),
        returned: returnedCount(task),
        open: () => openRun(run.id),
      };
    }
    return {
      id: run.id,
      title: run.title,
      tile: <RunTile run={run} />,
      line: runLine(run),
      person: person(run.from),
      cost: run.costUsd,
      time: runTime(run),
      over: run.state === "done",
      badge: badgeOf(run, landing),
      sentBack: task ? sentBackCount(task) : undefined,
      returned: task ? returnedCount(task) : undefined,
      open: () => openRun(run.id),
    };
  };

  const todoShown = (item: TodoItem): Shown => {
    if (item.group === "paused") return runShown(item.run);
    const task = item.task;
    const base = {
      title: task.title,
      cost: null,
      time: null,
      over: false,
      badge: null,
      sentBack: sentBackCount(task),
      returned: returnedCount(task),
    };
    if (item.group === "new")
      return {
        ...base,
        id: `new-${task.id}`,
        tile: <NewTile />,
        line: task.done.text,
        person: person(task.from),
        via: task.via,
        open: () => setOpened({ use: "receive", id: task.id }),
      };
    // Work done on a task I sent, for my sign-off (unit S22): who did it, and what they say.
    if (item.group === "review")
      return {
        ...base,
        id: `review-${task.id}`,
        tile: <ReviewTile />,
        line: task.result?.summary ?? "",
        person: person(item.by),
        open: () => setOpened({ use: "review", id: task.id }),
      };
    return {
      ...base,
      id: `back-${task.id}`,
      tile: <SentBackTile />,
      line: reasonOf(task),
      person: person(item.by),
      open: () => setOpened({ use: "revise", id: task.id }),
    };
  };

  const shownOf = (item: BoardItem): Shown => {
    if ("todo" in item) return todoShown(item.todo);
    if ("run" in item) return runShown(item.run);
    const record = item.handled;
    return handledShown(record, person, tasks[record.taskId], () =>
      setOpened({ use: "handled", id: record.taskId }),
    );
  };
  const shown = (lane: Lane<BoardItem>): Lane<Shown> => ({
    ...lane,
    items: lane.items.map(shownOf),
    groups: lane.groups?.map((group) => ({
      ...group,
      items: group.items.map(shownOf),
    })),
  });
  const lanes = dashboardLanes({ set, runs, handled, tasks }).map(shown);

  // What is open closes when it moves on: a record that goes (the task came back to me), a task
  // that leaves my inbox, one revised and sent again.
  const close = () => setOpened(null);
  const record =
    opened?.use === "handled" ? handled.find((h) => h.taskId === opened.id) : undefined;
  const taking =
    opened?.use === "receive" ? inbox.find((task) => task.id === opened.id) : undefined;
  const revising =
    opened?.use === "revise"
      ? sent.find((task) => task.id === opened.id && task.status === "rejected")
      : undefined;
  // The review box closes once the work is signed off or returned.
  const reviewing =
    opened?.use === "review"
      ? sent.find((task) => task.id === opened.id && task.status === "in-review")
      : undefined;

  const pass = async (task: Task, to: string) => {
    setRefused(null);
    try {
      useDesk.getState().putTask(await api.pass(task.id, to));
    } catch (error) {
      setRefused(message(error));
    }
  };

  return (
    <div className="page board">
      <Bar name="Dashboard" description="Monitor runs and see what needs your attention.">
        <ViewSwitch view={view} onChange={setView} />
      </Bar>
      {refused && <Slip>{refused}</Slip>}
      <Lanes lanes={lanes} view={view} />
      {record && <HandledBox record={record} onClose={close} />}
      {taking && (
        <TaskBox
          key={taking.id}
          use="receive"
          task={taking}
          onClose={close}
          onPass={(to) => {
            close();
            void pass(taking, to);
          }}
        />
      )}
      {revising && <TaskBox key={revising.id} use="revise" task={revising} onClose={close} />}
      {reviewing && <TaskBox key={reviewing.id} use="review" task={reviewing} onClose={close} />}
    </div>
  );
}
