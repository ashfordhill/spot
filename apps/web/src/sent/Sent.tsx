import { lastStart, type Person, returnedCount, sentBackCount, type Task, todo } from "@spot/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { taskBadge, useLanding } from "../parts/Badge.tsx";
import { Bar } from "../parts/Bar.tsx";
import { I } from "../parts/Icon.tsx";
import { type CardTime, type Lane, Lanes, type Shown } from "../parts/Lanes.tsx";
import { TaskTile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { reasonOf, TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * Sent (design section 8): my sent tasks in four lanes always shown (unit S21):
 *   "Todo":    the tasks I sent that came back to me, as the todo set has them: under "To review"
 *              the work done that waits for my sign-off (unit S22), under "Sent back" those sent
 *              back.
 *   "Waiting": tasks that wait with their receiver, and those whose run failed or was stopped over
 *              there: they are with the receiver, who must act (the failed or stopped tile; for a
 *              failure, the error).
 *   "Running": running, with the clock since its last start.
 *   "Done":    done only, newest first by when each ended, with the Done badge.
 * The bar has the view switch and "Send a task", which opens the task box to write a new one. A
 * sent-back card opens the box to revise it; a card to review, the review box (unit S22: sign it
 * off, or send it back with what should change); any other opens it to look. A task passed on
 * shows the person it is with now, and the small forward arrow.
 */

const endOf = (task: Task) => task.result?.endedAt ?? task.updatedAt;

/** The four lanes; each keeps the order of `sent` (newest first) but Todo (the set's) and Done. */
export function sentLanes(sent: Task[], me: string): Lane<Task>[] {
  const having = (...statuses: Task["status"][]) =>
    sent.filter((task) => statuses.includes(task.status));
  const done = having("done").sort((a, b) =>
    endOf(a) < endOf(b) ? 1 : endOf(a) > endOf(b) ? -1 : 0,
  );
  const set = todo({ me, tasks: sent, runs: [] });
  const review = set.review.map((item) => item.task);
  const back = set["sent-back"].map((item) => item.task);
  return [
    {
      name: "Todo",
      spot: true,
      items: [...review, ...back],
      groups: [
        { name: "To review", items: review },
        { name: "Sent back", items: back },
      ],
    },
    {
      name: "Waiting",
      spot: false,
      items: having("waiting", "failed", "stopped"),
    },
    { name: "Running", spot: false, items: having("running") },
    { name: "Done", spot: false, items: done },
  ];
}

/**
 * A sent card's time: running, the clock since its last start; done, how long the agent worked.
 * Done by hand (unit S19), none: no agent worked on it.
 */
export function sentTime(task: Task): CardTime {
  if (task.status === "running") return { running: lastStart(task) };
  if (task.result?.byHand) return null;
  if (task.status === "done") return { worked: task.result?.usage.workMs ?? 0 };
  return null;
}

/** A card's second line: what matters about the task in its status. */
export function sentLine(task: Task): string {
  switch (task.status) {
    case "rejected":
      return reasonOf(task);
    case "done":
    case "in-review":
      return task.result?.summary ?? "";
    case "failed":
      return task.events.findLast((event) => event.kind === "failed")?.text ?? "";
    case "stopped":
      return "Stopped";
    default:
      return task.done.text;
  }
}

type Open = { use: "compose" } | { use: "task"; id: string } | null;

export function Sent() {
  const sent = useDesk((desk) => desk.sent);
  const people = useDesk((desk) => desk.state?.people);
  const [view, setView] = useView("sent");
  const me = useDesk((desk) => desk.state?.me?.id ?? "");
  const [open, setOpen] = useState<Open>(null);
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
  const shownOf = (task: Task): Shown => ({
    id: task.id,
    title: task.title,
    tile: <TaskTile status={task.status} needs={task.needs} />,
    line: sentLine(task),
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
  const lanes = sentLanes(sent, me).map(
    (lane): Lane<Shown> => ({
      ...lane,
      items: lane.items.map(shownOf),
      groups: lane.groups?.map((group) => ({
        ...group,
        items: group.items.map(shownOf),
      })),
    }),
  );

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
      <Lanes lanes={lanes} view={view} />
      {open?.use === "compose" && <TaskBox use="compose" onClose={close} />}
      {opened && (
        <TaskBox
          key={`${opened.id}-${opened.status}`}
          use={
            opened.status === "rejected"
              ? "revise"
              : opened.status === "in-review"
                ? "review"
                : "look"
          }
          task={opened}
          onClose={close}
        />
      )}
    </div>
  );
}
