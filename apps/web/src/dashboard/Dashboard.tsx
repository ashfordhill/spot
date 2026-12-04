import type { Handled, Person, Run, RunState, Task } from "@spot/core";
import { sentBackCount } from "@spot/core";
import { IconArrowBackUp, IconArrowForwardUp, IconCheck } from "@tabler/icons-react";
import { useState } from "react";
import { useAgentNames } from "../parts/agents.ts";
import { useNow } from "../parts/ago.ts";
import { type Landing, runBadge, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { you } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { type CardTime, type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { RunTile, StateTile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { HandledBox } from "./HandledBox.tsx";

/*
 * The dashboard (design section 8): my runs, the latest of each task, the tasks I sent back or
 * passed on (unit S16) and those I did by hand (unit S19), in three lanes always shown:
 *   "Needs you": runs needing input, a permission or a proof, and failed runs (a failed run waits
 *                for me: I can say something to start it again, send it back or pass it on).
 *   "Running":   running runs.
 *   "Done":      done and stopped runs, and the tasks I sent back, passed on or did by hand,
 *                newest first by when each ended or was handled.
 * A run whose task has moved on since (back in my inbox, withdrawn, sent back or passed on) leaves
 * the board: the task is in my inbox again, or here as what I did with it. The bar has the view
 * switch: Large, Thumbnails or List (parts/Lanes.tsx).
 */

const rank: Record<RunState, number> = {
  "needs-input": 0,
  "needs-permission": 0,
  "needs-proof": 0,
  failed: 0,
  running: 1,
  stopped: 2,
  done: 2,
};

const newestStart = (a: Run, b: Run) =>
  a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0;

/** The latest run of each task, in the dashboard's order; newest first within each part. */
export function dashboardOrder(runs: Run[]): Run[] {
  const seen = new Set<string>();
  const latest = [...runs].sort(newestStart).filter((run) => {
    if (seen.has(run.taskId)) return false;
    seen.add(run.taskId);
    return true;
  });
  return latest.sort((a, b) => rank[a.state] - rank[b.state]);
}

/**
 * Is an ended run's task still where the run left it? A failed run counts while its task stands
 * failed (or running again) with me, as the Dashboard's spot counts it; a stopped one likewise. A
 * task the screens have not heard of stands.
 */
export function stands(run: Run, task: Task | undefined): boolean {
  if (!task) return true;
  if (run.state === "failed") return task.status === "failed" || task.status === "running";
  if (run.state === "stopped") return task.status === "stopped" || task.status === "running";
  return true;
}

/** A card on the board: a run, or a task I sent back, passed on or did by hand. */
export type BoardItem = { run: Run } | { handled: Handled };

const endOf = (item: BoardItem): string =>
  "run" in item ? (item.run.endedAt ?? item.run.startedAt) : item.handled.at;

/** The three lanes. */
export function runLanes(
  runs: Run[],
  handled: Handled[] = [],
  tasks: Record<string, Task> = {},
): Lane<BoardItem>[] {
  const mine = new Set(handled.map((record) => record.taskId));
  const shown = dashboardOrder(runs).filter(
    (run) => !mine.has(run.taskId) && stands(run, tasks[run.taskId]),
  );
  const of = (lane: number) => shown.filter((run) => rank[run.state] === lane);
  const done: BoardItem[] = [
    ...of(2).map((run) => ({ run })),
    ...handled.map((record) => ({ handled: record })),
  ].sort((a, b) => (endOf(a) < endOf(b) ? 1 : endOf(a) > endOf(b) ? -1 : 0));
  return [
    { name: "Needs you", spot: true, items: of(0).map((run) => ({ run })) },
    { name: "Running", spot: false, items: of(1).map((run) => ({ run })) },
    { name: "Done", spot: false, items: done },
  ];
}

const basename = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

/** A card's second line: what matters about the run in its state. */
export function runLine(run: Run): string {
  switch (run.state) {
    case "needs-input":
      return run.question ?? "";
    case "needs-permission": {
      const first = run.denied[0];
      return first ? `${first.tool} ${first.input}` : "";
    }
    case "needs-proof":
      return "Waiting for proof";
    case "running":
      return basename(run.folder);
    case "done":
      return run.summary ?? "";
    case "failed":
      return run.error ?? "";
    case "stopped":
      return "";
  }
}

/** A run card's time: running, since it started; done or stopped, how long the agent worked. */
export function runTime(run: Run): CardTime {
  if (run.state === "running") return { running: run.startedAt };
  if (run.state === "done" || run.state === "stopped") return { worked: run.usage.workMs };
  return null;
}

/** A card's badge, which comes down when the run turns done, stopped or to waiting for a proof. */
export function badgeOf(run: Run, landing: Landing): Shown["badge"] {
  const kind = runBadge(run);
  // Seen with no badge too, so a badge that comes later lands.
  const lands = landing.lands(run.id, kind);
  return kind && { kind, lands, onLanded: () => landing.landed(run.id, kind) };
}

/** The tile of a task I handled: the arrow of what I did, or the check of one done by hand. */
export function HandledTile({ what }: { what: Handled["what"] }) {
  if (what === "by-hand")
    return (
      <StateTile tone="ok" label="done by hand">
        <I of={IconCheck} />
      </StateTile>
    );
  return what === "sent-back" ? (
    <StateTile tone="paper" label="sent back">
      <I of={IconArrowBackUp} />
    </StateTile>
  ) : (
    <StateTile tone="paper" label="forwarded">
      <I of={IconArrowForwardUp} />
    </StateTile>
  );
}

/** A card of a task I handled (units S16, S19): what I did, its badge, and from whom it came. */
export function handledShown(
  record: Handled,
  person: (id: string | null) => Person | null,
  task: Task | undefined,
  open: () => void,
): Shown {
  const byHand = record.what === "by-hand";
  return {
    id: `handled-${record.taskId}`,
    title: record.title,
    tile: <HandledTile what={record.what} />,
    line: (byHand ? record.summary : record.reason) ?? "",
    person: person(record.from),
    // Where a run's card names its agent, one done by hand says so.
    agent: byHand ? "by hand" : null,
    cost: null,
    time: null,
    over: byHand,
    badge: {
      kind: record.what === "by-hand" ? "done" : record.what,
      to: person(record.to),
      lands: false,
      onLanded: () => {},
    },
    sentBack: task ? sentBackCount(task) : undefined,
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
  const [view, setView] = useView("dashboard");
  const [opened, setOpened] = useState<string | null>(null);
  const agentName = useAgentNames();
  const now = useNow(10_000);
  const landing = useLanding();
  const me = useDesk((desk) => desk.state?.me?.id);
  // A task of my own came from me: its card says "You".
  const person = (id: string | null): Person | null =>
    you((id && people?.find((p) => p.id === id)) || null, me);

  const shownOf = (item: BoardItem): Shown => {
    if ("handled" in item) {
      const record = item.handled;
      return handledShown(record, person, tasks[record.taskId], () => setOpened(record.taskId));
    }
    const run = item.run;
    const task = tasks[run.taskId];
    return {
      id: run.id,
      title: run.title,
      tile: <RunTile run={run} />,
      line: runLine(run),
      person: person(run.from),
      agent: agentName(run.agent),
      cost: run.costUsd,
      time: runTime(run),
      over: run.state === "done",
      badge: badgeOf(run, landing),
      sentBack: task ? sentBackCount(task) : undefined,
      open: () => openRun(run.id),
    };
  };
  const lanes = runLanes(runs, handled, tasks).map((lane) => ({
    ...lane,
    items: lane.items.map(shownOf),
  }));
  // A record that goes (the task came back to me) closes its box.
  const record = opened ? handled.find((h) => h.taskId === opened) : undefined;

  return (
    <div className="page board">
      <Bar name="Dashboard" description="Monitor runs and see what needs your attention.">
        <ViewSwitch view={view} onChange={setView} />
      </Bar>
      <Lanes lanes={lanes} view={view} runs now={now} />
      {record && <HandledBox record={record} onClose={() => setOpened(null)} />}
    </div>
  );
}
