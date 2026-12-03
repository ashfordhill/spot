import type { Person, Task } from "@spot/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { useNow } from "../parts/ago.ts";
import { Bar } from "../parts/Bar.tsx";
import { I } from "../parts/Icon.tsx";
import { type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { taskStamp, useLanding } from "../parts/Stamp.tsx";
import { TaskTile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { reasonOf, TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * Sent (design section 8): my sent tasks, newest first, in four lanes always shown: "Sent back",
 * "Waiting", "Running", "Finished" (failed and stopped, then done, dimmed). The bar has the view
 * switch and "Send a task", which opens the task box to write a new one. A sent-back card opens
 * the box to revise it; any other opens it to look. A Large card has the small stamp: DONE on a
 * done task, NOT DONE on one whose run waits for a proof. A task passed on shows the person it is
 * with now, and the small forward arrow (after the face; in List, before the name).
 */

/** The four lanes; each keeps the order of `sent` (newest first). */
export function sentLanes(sent: Task[]): Lane<Task>[] {
  const having = (...statuses: Task["status"][]) =>
    sent.filter((task) => statuses.includes(task.status));
  return [
    { name: "Sent back", spot: true, items: having("rejected") },
    { name: "Waiting", spot: false, items: having("waiting") },
    { name: "Running", spot: false, items: having("running") },
    {
      name: "Finished",
      spot: false,
      items: [...having("failed", "stopped"), ...having("done")],
    },
  ];
}

/** A card's second line: what matters about the task in its status. */
export function sentLine(task: Task): string {
  switch (task.status) {
    case "rejected":
      return reasonOf(task);
    case "done":
      return task.result?.summary ?? "";
    case "failed":
      return task.events.findLast((event) => event.kind === "failed")?.text ?? "";
    default:
      return task.done.text;
  }
}

type Open = { use: "compose" } | { use: "task"; id: string } | null;

export function Sent() {
  const sent = useDesk((desk) => desk.sent);
  const people = useDesk((desk) => desk.state?.people);
  const [view, setView] = useView("sent");
  const [open, setOpen] = useState<Open>(null);
  const now = useNow();
  const landing = useLanding();
  const close = () => setOpen(null);
  // A task withdrawn leaves Sent and closes its box.
  const opened = open?.use === "task" ? (sent.find((t) => t.id === open.id) ?? null) : null;
  const person = (id: string): Person | null => people?.find((p) => p.id === id) ?? null;

  const stampOf = (task: Task): Shown["stamp"] => {
    const kind = taskStamp(task);
    const lands = landing.lands(task.id, kind);
    return kind && { kind, lands, onLanded: () => landing.landed(task.id, kind) };
  };
  const lanes = sentLanes(sent).map((lane) => ({
    ...lane,
    items: lane.items.map(
      (task): Shown => ({
        id: task.id,
        title: task.title,
        tile: <TaskTile status={task.status} needs={task.needs} />,
        line: sentLine(task),
        person: person(task.to),
        via: task.via,
        agent: null,
        cost: task.costUsd,
        at: task.updatedAt,
        over: task.status === "done",
        stamp: stampOf(task),
        open: () => setOpen({ use: "task", id: task.id }),
      }),
    ),
  }));

  return (
    <div className="page board">
      <Bar name="Sent" description="Track the tasks you’ve sent to your team.">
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
      <Lanes lanes={lanes} view={view} runs={false} now={now} />
      {open?.use === "compose" && <TaskBox use="compose" onClose={close} />}
      {opened && (
        <TaskBox
          key={opened.id}
          use={opened.status === "rejected" ? "revise" : "look"}
          task={opened}
          onClose={close}
        />
      )}
    </div>
  );
}
