import {
  type Person,
  returnedCount,
  sentBackCount,
  sentLanes,
  sentLine,
  sentTile,
  sentTime,
  type Task,
} from "@spot/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { taskBadge, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { I } from "../parts/Icon.tsx";
import { type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { Tile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";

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
 * Sent back), not here. The bar has the view switch and "Send a task", which opens the task box to
 * write a new one. A card opens the task to look at it (withdraw while it waits). A task passed on
 * shows the person it is with now, and the small forward arrow.
 */

// The lanes, a card's tile, line and time are @spot/core's (places.ts): the examples' test reads
// the same rules (unit S23).
export { sentLanes, sentLine, sentTime } from "@spot/core";

type Open = { use: "compose" } | { use: "task"; id: string } | null;

export function Sent() {
  const sent = useDesk((desk) => desk.sent);
  const people = useDesk((desk) => desk.state?.people);
  const [view, setView] = useView("sent");
  const [open, setOpen] = useState<Open>(null);
  const landing = useLanding();
  const close = () => setOpen(null);
  const person = (id: string): Person | null => people?.find((p) => p.id === id) ?? null;
  const lanes = sentLanes(sent);
  // A task that leaves Sent (withdrawn, come back to me for review or sent back) closes its box.
  const opened =
    open?.use === "task"
      ? (lanes.flatMap((lane) => lane.items).find((t) => t.id === open.id) ?? null)
      : null;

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
    open: () => setOpen({ use: "task", id: task.id }),
  });
  const shown = lanes.map((lane): Lane<Shown> => ({ ...lane, items: lane.items.map(shownOf) }));

  return (
    <div className="page board">
      <Bar name="Sent" description="What you asked of others.">
        <ViewSwitch view={view} onChange={setView} />
        <button
          type="button"
          className="send sticker press"
          title="Send a task"
          aria-label="Send a task"
          onClick={() => setOpen({ use: "compose" })}
        >
          <I of={IconPlus} />
          <span>Send a task</span>
        </button>
      </Bar>
      <Lanes lanes={shown} view={view} />
      {open?.use === "compose" && <TaskBox use="compose" onClose={close} />}
      {opened && (
        <TaskBox key={`${opened.id}-${opened.status}`} use="look" task={opened} onClose={close} />
      )}
    </div>
  );
}
