import {
  type BadgeKind,
  type BoardItem,
  boardBadge,
  boardTime,
  dashboardLanes,
  type Handled,
  type Person,
  type Run,
  returnedCount,
  sentBackCount,
  type Task,
  type TodoItem,
} from "@spot/core";
import { IconCheck } from "@tabler/icons-react";
import { useState } from "react";
import { api } from "../api.ts";
import { type Landing, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { you } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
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

// The lanes, and which card has a badge or a time, are @spot/core's (places.ts): the examples' test
// reads the same rules (unit S23).
export { type BoardItem, dashboardLanes, runTime } from "@spot/core";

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

/**
 * A run card's badge, as @spot/core's `boardBadge` gives it: Done comes down when the run turns
 * done while the screen is open; "In review" stands still.
 */
export function badgeOf(id: string, kind: BadgeKind | null, landing: Landing): Shown["badge"] {
  // Seen with no badge too, so a badge that comes later lands.
  const lands = landing.lands(id, kind === "done" ? kind : null);
  if (kind !== "done") return kind && { kind, lands: false, onLanded: () => {} };
  return { kind, lands, onLanded: () => landing.landed(id, kind) };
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
  tasks: Record<string, Task>,
  open: () => void,
): Shown {
  const item: BoardItem = { handled: record };
  const task: Task | undefined = tasks[record.taskId];
  const byHand = record.what === "by-hand";
  const kind = boardBadge(item, tasks);
  const review = kind === "in-review";
  return {
    id: `handled-${record.taskId}`,
    title: record.title,
    tile: review ? <ReviewTile /> : <HandledTile what={record.what} />,
    line: (byHand ? record.summary : record.reason) ?? "",
    person: person(record.from),
    cost: null,
    // Where a run's card has how long the agent worked, one done by hand says "by hand".
    time: boardTime(item, tasks),
    over: byHand && !review,
    badge: kind && {
      kind,
      ...(kind === "forwarded" ? { to: person(record.to) } : {}),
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

  // A run's card: done and waiting for its sender's sign-off (unit S22), the review tile, no time
  // and the "In review" badge; else its state's tile, and its time and badge as core says.
  const runShown = (run: Run, item: BoardItem): Shown => {
    const task = tasks[run.taskId];
    const kind = boardBadge(item, tasks);
    const review = kind === "in-review";
    return {
      id: run.id,
      title: run.title,
      tile: review ? <ReviewTile /> : <RunTile run={run} />,
      line: runLine(run),
      person: person(run.from),
      cost: run.costUsd,
      time: boardTime(item, tasks),
      over: run.state === "done" && !review,
      badge: badgeOf(run.id, kind, landing),
      sentBack: task ? sentBackCount(task) : undefined,
      returned: task ? returnedCount(task) : undefined,
      open: () => openRun(run.id),
    };
  };

  const todoShown = (item: TodoItem): Shown => {
    if (item.group === "paused") return runShown(item.run, { todo: item });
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
    if ("run" in item) return runShown(item.run, item);
    const record = item.handled;
    return handledShown(record, person, tasks, () =>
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
