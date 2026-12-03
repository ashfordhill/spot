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
 * new task; then my sent tasks, newest first, each with its state tile, title and receiver.
 */

function SentCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const receiver = usePerson(task.to);
  return (
    <Card kind="run" over={task.status === "done"} onPress={onOpen}>
      <TaskTile status={task.status} />
      <span className="title">{task.title}</span>
      {receiver && <Face avatar={receiver.avatar} small />}
    </Card>
  );
}

type Open = { use: "compose" } | { use: "look"; id: string } | null;

export function Sent() {
  const sent = useDesk((desk) => desk.sent);
  const [open, setOpen] = useState<Open>(null);
  const close = () => setOpen(null);
  const looking = open?.use === "look" ? (sent.find((t) => t.id === open.id) ?? null) : null;

  return (
    <div className="grid">
      <Card kind="run" dashed label="New task" onPress={() => setOpen({ use: "compose" })}>
        <I of={IconPlus} />
      </Card>
      {sent.map((task) => (
        <SentCard key={task.id} task={task} onOpen={() => setOpen({ use: "look", id: task.id })} />
      ))}
      {open?.use === "compose" && <TaskBox use="compose" onClose={close} />}
      {looking && <TaskBox use="look" task={looking} onClose={close} />}
    </div>
  );
}
