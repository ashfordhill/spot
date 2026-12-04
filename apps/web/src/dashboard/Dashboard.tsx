import {
  type BadgeKind,
  type BoardItem,
  boardBadge,
  boardTile,
  boardTime,
  dashboardLanes,
  type Handled,
  type Person,
  type Run,
  returnedCount,
  runLine,
  sentBackCount,
  type Task,
} from "@spot/core";
import { useState } from "react";
import { type Landing, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { you } from "../parts/Face.tsx";
import { type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { Tile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { HandledBox } from "./HandledBox.tsx";

/*
 * The dashboard (design section 8): my work that does not need me now (unit S26: what needs me is
 * in the inbox, and only there), in three lanes always shown:
 *   "Running":   my running runs, with the clock.
 *   "In review": work I did that waits for its sender's sign-off (unit S22): the awaiting tile, the
 *                summary, the "In review" badge, no time. A run's card opens the run; a task I did
 *                by hand opens its small box. Signed off, it moves to "Done"; returned, it is in the
 *                inbox (Stopped; or New for one done by hand).
 *   "Done":      my done runs, and the tasks I finished by hand, sent back or passed on, newest
 *                first by when each ended or was handled.
 * Only the latest run of a task is on the board. A run whose task has moved on since it ended
 * (back in my inbox, withdrawn, sent back or passed on) leaves it: the task is in my inbox again,
 * or here as what I did with it. The bar has the view switch: Large, Thumbnails or List
 * (parts/Lanes.tsx). Each card's tile shows its state and nothing else (@spot/core's
 * `boardTile`).
 */

// The lanes, and which card has a tile, a badge or a time, are @spot/core's (places.ts): the
// examples' test reads the same rules (unit S23).
export { type BoardItem, dashboardLanes, runLine, runTime } from "@spot/core";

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
    tile: <Tile kind={boardTile(item, tasks)} />,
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

const noRecords: Handled[] = [];

export function Dashboard() {
  const runs = useDesk((desk) => desk.runs);
  const tasks = useDesk((desk) => desk.tasks);
  const handled = useDesk((desk) => desk.state?.handled ?? noRecords);
  const people = useDesk((desk) => desk.state?.people);
  const me = useDesk((desk) => desk.state?.me?.id ?? "");
  const [view, setView] = useView("dashboard");
  // The task I handled whose small box is open.
  const [opened, setOpened] = useState<string | null>(null);
  const landing = useLanding();
  // A task of my own came from me: its card says "You".
  const person = (id: string | null): Person | null =>
    you((id && people?.find((p) => p.id === id)) || null, me);

  // A run's card: its state's tile (done and waiting for its sender's sign-off, unit S22: the
  // awaiting tile, no time and the "In review" badge), its time and badge as core says.
  const runShown = (run: Run, item: BoardItem): Shown => {
    const task: Task | undefined = tasks[run.taskId];
    const kind = boardBadge(item, tasks);
    const review = kind === "in-review";
    return {
      id: run.id,
      title: run.title,
      tile: <Tile kind={boardTile(item, tasks)} />,
      line: runLine(run, task ?? null),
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

  const shownOf = (item: BoardItem): Shown => {
    if ("run" in item) return runShown(item.run, item);
    const record = item.handled;
    return handledShown(record, person, tasks, () => setOpened(record.taskId));
  };
  const lanes = dashboardLanes({ runs, handled, tasks, me }).map(
    (lane): Lane<Shown> => ({ ...lane, items: lane.items.map(shownOf) }),
  );

  // The small box closes when its record goes (the task came back to me).
  const record = opened ? handled.find((h) => h.taskId === opened) : undefined;

  return (
    <div className="page board">
      <Bar name="Dashboard" description="The work you are doing.">
        <ViewSwitch view={view} onChange={setView} />
      </Bar>
      <Lanes lanes={lanes} view={view} />
      {record && <HandledBox record={record} onClose={() => setOpened(null)} />}
    </div>
  );
}
