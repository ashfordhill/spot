import type { Task } from "@spot/core";
import { IconEdit } from "@tabler/icons-react";
import { useState } from "react";
import { SpotIcon } from "../icons/index.tsx";
import { Card } from "../parts/Card.tsx";
import { Who } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { useDesk, usePerson } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * The inbox (design section 8): one card for each waiting task, oldest first. Pressing a card
 * opens the task box. With nothing waiting, one dashed card outline with a dimmed spot.
 */

function InboxCard({ task, onOpen }: { task: Task; onOpen: () => void }) {
  const sender = usePerson(task.from);
  return (
    <Card kind="task" onPress={onOpen}>
      <I of={IconEdit} />
      <span className="title" title={task.title}>
        {task.title}
      </span>
      <Who person={sender} />
    </Card>
  );
}

export function Inbox() {
  const inbox = useDesk((desk) => desk.inbox);
  const [openId, setOpenId] = useState<string | null>(null);
  // A task that leaves the inbox (run, sent back, withdrawn) closes its box.
  const open = inbox.find((task) => task.id === openId) ?? null;

  return (
    <div className="panel">
      {inbox.length === 0 ? (
        <div className="task empty" role="img" aria-label="Nothing waiting">
          <SpotIcon />
        </div>
      ) : (
        inbox.map((task) => (
          <InboxCard key={task.id} task={task} onOpen={() => setOpenId(task.id)} />
        ))
      )}
      {open && <TaskBox use="receive" task={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}
