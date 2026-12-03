import type { Person, Run, RunState } from "@spot/core";
import { useAgentNames } from "../parts/agents.ts";
import { useNow } from "../parts/ago.ts";
import { Bar } from "../parts/Bar.tsx";
import { type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { type Landing, runStamp, useLanding } from "../parts/Stamp.tsx";
import { RunTile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";

/*
 * The dashboard (design section 8): my runs, the latest of each task, in three lanes always shown:
 * "Needs you" (input, permission, proof), "Running", "Finished" (failed and stopped, then done,
 * dimmed). The bar has the view switch: Large, Thumbnails or List (parts/Lanes.tsx). A Large card
 * has the small stamp: DONE on a done run, NOT DONE on one waiting for a proof.
 */

const rank: Record<RunState, number> = {
  "needs-input": 0,
  "needs-permission": 0,
  "needs-proof": 0,
  running: 1,
  failed: 2,
  stopped: 2,
  done: 3,
};

/** The latest run of each task, in the dashboard's order; newest first within each part. */
export function dashboardOrder(runs: Run[]): Run[] {
  const newest = [...runs].sort((a, b) =>
    a.startedAt < b.startedAt ? 1 : a.startedAt > b.startedAt ? -1 : 0,
  );
  const seen = new Set<string>();
  const latest = newest.filter((run) => {
    if (seen.has(run.taskId)) return false;
    seen.add(run.taskId);
    return true;
  });
  return latest.sort((a, b) => rank[a.state] - rank[b.state]);
}

/** The three lanes, from the dashboard's order (so each keeps its order inside). */
export function runLanes(runs: Run[]): Lane<Run>[] {
  const shown = dashboardOrder(runs);
  const of = (lane: number) => shown.filter((run) => Math.min(rank[run.state], 2) === lane);
  return [
    { name: "Needs you", spot: true, items: of(0) },
    { name: "Running", spot: false, items: of(1) },
    { name: "Finished", spot: false, items: of(2) },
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

/** A card's stamp, which comes down when the run turns done or to waiting for a proof. */
export function stampOf(run: Run, landing: Landing): Shown["stamp"] {
  const kind = runStamp(run);
  // Seen with no stamp too, so a stamp that comes later lands.
  const lands = landing.lands(run.id, kind);
  return kind && { kind, lands, onLanded: () => landing.landed(run.id, kind) };
}

export const openRun = (id: string) => {
  window.location.hash = `#/run/${encodeURIComponent(id)}`;
};

export function Dashboard() {
  const runs = useDesk((desk) => desk.runs);
  const people = useDesk((desk) => desk.state?.people);
  const [view, setView] = useView("dashboard");
  const agentName = useAgentNames();
  const now = useNow();
  const landing = useLanding();
  const person = (id: string): Person | null => people?.find((p) => p.id === id) ?? null;

  const lanes = runLanes(runs).map((lane) => ({
    ...lane,
    items: lane.items.map(
      (run): Shown => ({
        id: run.id,
        title: run.title,
        tile: <RunTile run={run} />,
        line: runLine(run),
        person: person(run.from),
        agent: agentName(run.agent),
        cost: run.costUsd,
        at: run.startedAt,
        over: run.state === "done",
        stamp: stampOf(run, landing),
        open: () => openRun(run.id),
      }),
    ),
  }));

  return (
    <div className="page board">
      <Bar name="Dashboard" description="Monitor runs and see what needs your attention.">
        <ViewSwitch view={view} onChange={setView} />
      </Bar>
      <Lanes lanes={lanes} view={view} runs now={now} />
    </div>
  );
}
