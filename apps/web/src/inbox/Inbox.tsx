import type { Task } from "@spot/core";
import { IconEdit, IconPaperclip } from "@tabler/icons-react";
import { useState } from "react";
import { ago, useNow } from "../parts/ago.ts";
import { Bar } from "../parts/Bar.tsx";
import { Chip } from "../parts/Chip.tsx";
import { Who } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { ProofInside, proofChips } from "../parts/Proofs.tsx";
import { useDesk, usePerson } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * The inbox (design section 8): the bar with the number waiting, then one card for each waiting
 * task, oldest first. A card has two lines: the edit tile, the title and the sender; then The
 * Definition of Done, its proofs, the attachments and how long ago it was sent. Pressing a card
 * opens the task box. With nothing waiting, a dashed card outline says so in words.
 */

/** A card's second line, at its right: the proofs asked for, the attachments, how long ago. */
export function InboxLine({ task, now }: { task: Task; now: number }) {
  const asked = proofChips.filter((chip) => task.done.proofs.includes(chip.kind));
  const files = task.files.length;
  return (
    <span className="sub">
      <span className="two" title={task.done.text}>
        {task.done.text}
      </span>
      {asked.map((chip) => (
        <Chip key={chip.kind} tone="sky" label={chip.label}>
          <ProofInside chip={chip} />
        </Chip>
      ))}
      {files > 0 && (
        <span
          className="clip"
          role="img"
          title={files === 1 ? "1 attachment" : `${files} attachments`}
          aria-label={files === 1 ? "1 attachment" : `${files} attachments`}
        >
          <I of={IconPaperclip} />
          {files}
        </span>
      )}
      <span className="ago">{ago(task.updatedAt, now)}</span>
    </span>
  );
}

function InboxCard({ task, now, onOpen }: { task: Task; now: number; onOpen: () => void }) {
  const sender = usePerson(task.from);
  return (
    <button type="button" className="task card sticker press" onClick={onOpen}>
      <span className="state paper">
        <I of={IconEdit} />
      </span>
      <span className="lines">
        <span className="title" title={task.title}>
          {task.title}
        </span>
        <InboxLine task={task} now={now} />
      </span>
      <Who person={sender} />
    </button>
  );
}

export function Inbox() {
  const inbox = useDesk((desk) => desk.inbox);
  const [openId, setOpenId] = useState<string | null>(null);
  const now = useNow();
  // A task that leaves the inbox (run, sent back, withdrawn) closes its box.
  const open = inbox.find((task) => task.id === openId) ?? null;
  const waiting = inbox.length;

  return (
    <div className="page inbox">
      <Bar
        name="Inbox"
        after={
          waiting > 0 && (
            <span className="pill" title={`${waiting} waiting`}>
              {waiting}
            </span>
          )
        }
      />
      <div className="panel">
        {waiting === 0 ? (
          <div className="task empty">
            <span className="none">No tasks</span>
            <span className="hint">Tasks sent to you land here.</span>
          </div>
        ) : (
          inbox.map((task) => (
            <InboxCard key={task.id} task={task} now={now} onOpen={() => setOpenId(task.id)} />
          ))
        )}
      </div>
      {open && <TaskBox use="receive" task={open} onClose={() => setOpenId(null)} />}
    </div>
  );
}
