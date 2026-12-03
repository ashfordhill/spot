import type { Task } from "@spot/core";
import { IconPlus } from "@tabler/icons-react";
import { useState } from "react";
import { Card } from "../parts/Card.tsx";
import { Face } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { TaskTile } from "../parts/StateTile.tsx";
import { useDesk, usePerson } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * Sent (design section 8): a grid. First the dashed `+` card, which opens the task box to write a
 * new task; then my sent tasks, newest first, each with its state tile, title and receiver. A
 * sent-back card opens the box to revise it; any other opens it to look.
 */

function SentCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const receiver = usePerson(task.to);
  return (
    <Card kind="run" over={task.status === "done"} onPress={onOpen}>
      <TaskTile status={task.status} needs={task.needs} />
      <span className="title">{task.title}</span>
      {receiver && <Face avatar={receiver.avatar} small />}
    </Card>
  );
}

type Open = { use: "compose" } | { use: "task"; id: string } | null;

export function Sent() {
  const sent = useDesk((desk) => desk.sent);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  // A task withdrawn leaves Sent and closes its box.
  const opened = open?.use === "task" ? (sent.find((t) => t.id === open.id) ?? null) : null;

  return (
    <div className="grid">
      <Card kind="run" dashed label="New task" onPress={() => setOpen({ use: "compose" })}>
        <span className="state paper">
          <I of={IconPlus} />
        </span>
      </Card>
      {sent.map((task) => (
        <SentCard key={task.id} task={task} onOpen={() => setOpen({ use: "task", id: task.id })} />
      ))}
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
