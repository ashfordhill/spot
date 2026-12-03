import type { Run, RunState } from "@spot/core";
import { Card } from "../parts/Card.tsx";
import { Face } from "../parts/Face.tsx";
import { RunTile } from "../parts/StateTile.tsx";
import { useDesk, usePerson } from "../store.ts";

/*
 * The dashboard (design section 8): my runs as cards in a grid, each with its state tile, the
 * title and the sender's face. Those that need me first, then running, then failed and stopped,
 * then done (dimmed). A task run more than once shows its latest run. With no runs, one dashed
 * card outline and no words.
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

export const openRun = (id: string) => {
  window.location.hash = `#/run/${encodeURIComponent(id)}`;
};

function RunCard({ run }: { run: Run }) {
  const sender = usePerson(run.from);
  return (
    <Card kind="run" over={run.state === "done"} onPress={() => openRun(run.id)}>
      <RunTile run={run} />
      <span className="title">{run.title}</span>
      {sender && <Face avatar={sender.avatar} small />}
    </Card>
  );
}

export function Dashboard() {
  const runs = useDesk((desk) => desk.runs);
  const shown = dashboardOrder(runs);
  return (
    <div className="grid">
      {shown.length === 0 ? (
        <div className="run empty" role="img" aria-label="No runs" />
      ) : (
        shown.map((run) => <RunCard key={run.id} run={run} />)
      )}
    </div>
  );
}
