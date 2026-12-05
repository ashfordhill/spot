import {
  type ActionWhy,
  actionWords,
  type BoardItem,
  boardClock,
  boardTile,
  called,
  dashboardLanes,
  type Handled,
  heldFile,
  NOTHING_NEEDS_ACTION,
  type Person,
  type Run,
  type Task,
  underReview,
} from "@spot/core";
import { useMemo, useState } from "react";
import { Bar } from "../parts/Bar.tsx";
import { Chip } from "../parts/Chip.tsx";
import { Face } from "../parts/Face.tsx";
import { type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { usePeople } from "../parts/Passed.tsx";
import { FileChip } from "../parts/Proofs.tsx";
import { Tile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { HandledBox } from "./HandledBox.tsx";

/*
 * The Dashboard (design section 8; unit S31): my own work, in three lanes always shown:
 *   "Running":      my running runs, with the clock.
 *   "Needs action": my runs that stopped (a question, a permission, an artifact, stopped by me,
 *                   returned for changes), that failed, or that wait for my own look at the files
 *                   my agent made; oldest first. The lane's head has Failed's icon and the cards no
 *                   tile (unit S38): the first chip under the title says why ("Has a question",
 *                   "Needs a permission", "Needs an artifact", "Stopped by you", "Wants changes",
 *                   "Failed"). A run waiting for my look says "Review", then a chip for each file,
 *                   with its name; pressing one opens the file. Empty: "Nothing needs action."
 *   "Done":         my done runs and the tasks I finished by hand, newest first. One whose sender
 *                   has still to sign it off has the chip "Under review" with the sender's face.
 * A run's card opens the run; a task done by hand opens its small box. Only the latest run of a
 * task is on the board. What I passed on or sent back is In's ("Forwarded", "Sent back"), not here.
 * The bar has the view switch: Large, Thumbnails or List (parts/Lanes.tsx).
 */

// The lanes, and which card has a tile, a chip or a clock, are @spot/core's (places.ts): the
// examples' test reads the same rules (unit S23).
export { type BoardItem, dashboardLanes } from "@spot/core";

export const openRun = (id: string) => {
  window.location.hash = `#/run/${encodeURIComponent(id)}`;
};

/** "Under review", with the face of the one who signs it off (unit S31). */
export function UnderReview({ person }: { person: Person | null }) {
  const me = useDesk((desk) => desk.state?.me?.id);
  const label = person ? `Under review by ${called(person, me, true)}` : "Under review";
  return (
    <Chip label={label}>
      {person && <Face avatar={person.avatar} tiny />}
      <span>Under review</span>
    </Chip>
  );
}

/**
 * Why a run needs action, as the chip under its title (unit S38: first, since the card has no tile
 * and the lane's head carries Failed's icon); a look's "Review", then its files.
 */
export function ActionChips({ run, why }: { run: Run; why: ActionWhy }) {
  return (
    <>
      <Chip>{actionWords(why)}</Chip>
      {why === "look" &&
        run.proofs.filter(heldFile).map((proof) => <FileChip key={proof.value} proof={proof} />)}
    </>
  );
}

const noRecords: Handled[] = [];
const nobody: Task[] = [];

export function Dashboard() {
  const runs = useDesk((desk) => desk.runs);
  const known = useDesk((desk) => desk.tasks);
  const inbox = useDesk((desk) => desk.inbox ?? nobody);
  const sent = useDesk((desk) => desk.sent ?? nobody);
  const handled = useDesk((desk) => desk.state?.handled ?? noRecords);
  // As a screen names them: me as "You" (unit S37).
  const people = usePeople();
  const me = useDesk((desk) => desk.state?.me?.id ?? "");
  const complete = useDesk((desk) => desk.state?.hub.connected ?? false);
  const [view, setView] = useView("dashboard");
  // The task I did by hand whose small box is open.
  const [opened, setOpened] = useState<string | null>(null);
  // Every task heard of, as the menu's count reads them (the todo set).
  const tasks = useMemo(() => {
    const all: Record<string, Task> = {};
    for (const task of [...Object.values(known), ...sent, ...inbox]) all[task.id] = task;
    return all;
  }, [known, sent, inbox]);
  // A task of my own came from me: its card says "You".
  const person = (id: string | null): Person | null =>
    (id && people.find((p) => p.id === id)) || null;

  const chipsOf = (item: BoardItem) => {
    if ("run" in item && item.why) return <ActionChips run={item.run} why={item.why} />;
    const signs = underReview(item, tasks);
    return signs ? <UnderReview person={person(signs)} /> : null;
  };

  const shownOf = (item: BoardItem): Shown => {
    const common = {
      tile: <Tile kind={boardTile(item)} />,
      chips: chipsOf(item),
      clock: boardClock(item, tasks),
    };
    if ("run" in item) {
      const { run } = item;
      return {
        ...common,
        id: run.id,
        title: run.title,
        person: person(run.from),
        over: run.state === "done",
        open: () => openRun(run.id),
      };
    }
    const record = item.handled;
    return {
      ...common,
      id: `handled-${record.taskId}`,
      title: record.title,
      person: person(record.from),
      over: true,
      open: () => setOpened(record.taskId),
    };
  };
  const lanes = dashboardLanes({ runs, handled, tasks, me, complete }).map(
    (lane): Lane<Shown> => ({ ...lane, items: lane.items.map(shownOf) }),
  );

  // The small box closes when its record goes (the task came back to me).
  const record = opened ? handled.find((h) => h.taskId === opened) : undefined;

  return (
    <div className="page board">
      <Bar name="Dashboard" description="The work you are doing.">
        <ViewSwitch view={view} onChange={setView} />
      </Bar>
      <Lanes lanes={lanes} view={view} none={{ "Needs action": NOTHING_NEEDS_ACTION }} />
      {record && <HandledBox record={record} onClose={() => setOpened(null)} />}
    </div>
  );
}
