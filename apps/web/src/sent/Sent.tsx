import { lastStart, type Person, sentBackCount, type Task } from "@spot/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { useNow } from "../parts/ago.ts";
import { taskBadge, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { I } from "../parts/Icon.tsx";
import { type CardTime, type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { TaskTile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { reasonOf, TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * Sent (design section 8): my sent tasks in four lanes always shown: "Sent back", "Waiting" (and
 * failed: a failed task is with its receiver and waits for them), "Running", "Done" (done and
 * stopped, newest first by when each ended). The bar has the view switch and "Send a task", which
 * opens the task box to write a new one. A sent-back card opens the box to revise it; any other
 * opens it to look. A card has the outcome badge: Done, Not done while its run waits for a proof,
 * Stopped. A task passed on shows the person it is with now, and the small forward arrow.
 */

const endOf = (task: Task) => task.result?.endedAt ?? task.updatedAt;

/** The four lanes; each keeps the order of `sent` (newest first), Done by when each ended. */
export function sentLanes(sent: Task[]): Lane<Task>[] {
  const having = (...statuses: Task["status"][]) =>
    sent.filter((task) => statuses.includes(task.status));
  const done = having("done", "stopped").sort((a, b) =>
    endOf(a) < endOf(b) ? 1 : endOf(a) > endOf(b) ? -1 : 0,
  );
  return [
    { name: "Sent back", spot: true, items: having("rejected") },
    { name: "Waiting", spot: false, items: having("waiting", "failed") },
    { name: "Running", spot: false, items: having("running") },
    { name: "Done", spot: false, items: done },
  ];
}

/**
 * A sent card's time: running, since its last start; done or stopped, how long the agent worked.
 * Done by hand (unit S19), none: no agent worked on it.
 */
export function sentTime(task: Task): CardTime {
  if (task.status === "running") return { running: lastStart(task) };
  if (task.result?.byHand) return null;
  if (task.status === "done" || task.status === "stopped")
    return { worked: task.result?.usage.workMs ?? 0 };
  return null;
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
  const now = useNow(10_000);
  const landing = useLanding();
  const close = () => setOpen(null);
  // A task withdrawn leaves Sent and closes its box.
  const opened = open?.use === "task" ? (sent.find((t) => t.id === open.id) ?? null) : null;
  const person = (id: string): Person | null => people?.find((p) => p.id === id) ?? null;

  const badgeOf = (task: Task): Shown["badge"] => {
    const kind = taskBadge(task);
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
        time: sentTime(task),
        over: task.status === "done",
        badge: badgeOf(task),
        sentBack: sentBackCount(task),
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
