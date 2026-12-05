import {
  binOf,
  type Person,
  returnedCount,
  sentBackCount,
  sentLanes,
  sentLine,
  sentTile,
  sentTime,
  type Task,
} from "@spot/core";
import { useMemo, useState } from "react";
import { taskBadge, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { Tile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";
import { BinBox, BinButton } from "./Bin.tsx";

/*
 * Sent (design section 8): what I asked of others that does not need me now (unit S26), in three
 * lanes always shown:
 *   "Waiting": the other person has it and no agent is working: not started, or their run waits
 *              for them, was stopped or failed. The awaiting tile (the failed one when their run
 *              failed), and on the second line why, in their name ("Bob's run has a question",
 *              "Bob's run failed: …").
 *   "Running": their agent is working, with the clock since its last start.
 *   "Done":    done only, newest first by when each ended, with the Done badge.
 * Work that came for my review and a task sent back to me need me: they are in the inbox (Review,
 * Sent back), not here. The bar has, after its title, the bin (unit S30: the tasks I withdrew, in
 * no lane), and at the right the view switch; "Send a task" is at the head of the menu. A card
 * opens the task to look at it (withdraw while it waits). A task passed on shows the person it is
 * with now, and the small forward arrow.
 */

// The lanes, a card's tile, line and time are @spot/core's (places.ts): the examples' test reads
// the same rules (unit S23).
export { sentLanes, sentLine, sentTime } from "@spot/core";

export function Sent() {
  const sent = useDesk((desk) => desk.sent);
  const tasks = useDesk((desk) => desk.tasks);
  const me = useDesk((desk) => desk.state?.me?.id ?? "");
  const people = useDesk((desk) => desk.state?.people);
  const [view, setView] = useView("sent");
  // The task whose box is open, and where it was opened: a lane or the bin.
  const [open, setOpen] = useState<{ id: string; from: "lane" | "bin" } | null>(null);
  const [binOpen, setBinOpen] = useState(false);
  const landing = useLanding();
  const person = (id: string): Person | null => people?.find((p) => p.id === id) ?? null;
  const lanes = sentLanes(sent);
  const bin = useMemo(() => binOf(Object.values(tasks), me), [tasks, me]);
  // A task that leaves its lane (come back to me for review, sent back, withdrawn) closes its box.
  const opened =
    open === null
      ? null
      : open.from === "bin"
        ? (bin.find((item) => item.task.id === open.id)?.task ?? null)
        : (lanes.flatMap((lane) => lane.items).find((t) => t.id === open.id) ?? null);

  const badgeOf = (task: Task): Shown["badge"] => {
    const kind = taskBadge(task);
    const lands = landing.lands(task.id, kind);
    return kind && { kind, lands, onLanded: () => landing.landed(task.id, kind) };
  };
  const shownOf = (task: Task): Shown => ({
    id: task.id,
    title: task.title,
    tile: <Tile kind={sentTile(task)} />,
    line: sentLine(task, person(task.to)?.name ?? "They"),
    person: person(task.to),
    via: task.via,
    cost: task.costUsd,
    time: sentTime(task),
    over: task.status === "done",
    badge: badgeOf(task),
    sentBack: sentBackCount(task),
    returned: returnedCount(task),
    open: () => setOpen({ id: task.id, from: "lane" }),
  });
  const shown = lanes.map((lane): Lane<Shown> => ({ ...lane, items: lane.items.map(shownOf) }));

  return (
    <div className="page board">
      <Bar
        name="Sent"
        description="What you asked of others."
        badge={<BinButton count={bin.length} onOpen={() => setBinOpen(true)} />}
      >
        <ViewSwitch view={view} onChange={setView} />
      </Bar>
      <Lanes lanes={shown} view={view} />
      {binOpen && (
        <BinBox
          items={bin}
          onOpen={(id) => setOpen({ id, from: "bin" })}
          onClose={() => setBinOpen(false)}
        />
      )}
      {opened && (
        <TaskBox
          key={`${opened.id}-${opened.status}`}
          use="look"
          task={opened}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
