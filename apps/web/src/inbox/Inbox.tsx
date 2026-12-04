import type { Person, Task } from "@spot/core";
import { IconChevronRight, IconEdit, IconPaperclip } from "@tabler/icons-react";
import { type DragEvent, useState } from "react";
import { api } from "../api.ts";
import { when } from "../parts/ago.ts";
import { Bar } from "../parts/Bar.tsx";
import { Chip } from "../parts/Chip.tsx";
import { Face, Who } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { Passed, passTargets, usePeople } from "../parts/Passed.tsx";
import { ProofInside, proofChips } from "../parts/Proofs.tsx";
import { Slip } from "../parts/Slip.tsx";
import { useDesk, usePerson } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * The inbox (design section 8): the bar with the number waiting, then one card for each waiting
 * task, oldest first. A row shows the title, Definition of Done, proofs and attachments, followed
 * by the sender (with the forward arrow when someone passed it on) and the day and time it reached
 * me ("Dec 3, 2:05 PM", unit S16).
 *
 * Passing it on (unit S13): a card can be picked up with the mouse. While it is dragged the bar
 * says "pass to" and shows the faces of everyone who may get it; dropping it on one passes it
 * there. The card leaves at once; a pass the hub refuses puts it back and says why.
 */

/** What a dragged card carries, so dropping it on anything that is not ours does nothing. */
const DRAGGED = "application/x-spot-task";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * When the task reached me: when it was sent or sent again (revised), or when it was passed to me;
 * the latest of those.
 */
export function receivedAt(task: Task, me: string | null | undefined): string {
  const reached = task.events.findLast(
    (event) =>
      event.kind === "sent" ||
      event.kind === "revised" ||
      (event.kind === "passed" && event.text === me),
  );
  return reached?.at ?? task.createdAt;
}

function InboxDetails({ task }: { task: Task }) {
  const asked = proofChips.filter((chip) => task.done.proofs.includes(chip.kind));
  const files = task.files.length;
  return (
    <span className="sub">
      <span className="two" title={task.done.text}>
        {task.done.text}
      </span>
      {(asked.length > 0 || files > 0) && (
        <span className="evidence">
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
        </span>
      )}
    </span>
  );
}

type CardProps = {
  task: Task;
  /** When it reached me. */
  received: string;
  onOpen: () => void;
  /** Set when there is someone to pass it to: the card can then be picked up. */
  onLift?: () => void;
  onDrop?: () => void;
  lifted: boolean;
};

function InboxCard({ task, received, onOpen, onLift, onDrop, lifted }: CardProps) {
  const sender = usePerson(task.from);
  const lift = (event: DragEvent) => {
    // Firefox starts a drag only with something to carry.
    event.dataTransfer?.setData(DRAGGED, task.id);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
    onLift?.();
  };
  return (
    <button
      type="button"
      className={lifted ? "task card sticker press lifted" : "task card sticker press"}
      onClick={onOpen}
      draggable={onLift ? true : undefined}
      onDragStart={onLift ? lift : undefined}
      onDragEnd={onDrop}
    >
      <span className="state paper">
        <I of={IconEdit} />
      </span>
      <span className="lines">
        <span className="title" title={task.title}>
          {task.title}
        </span>
        <InboxDetails task={task} />
      </span>
      <Who person={sender}>
        <Passed via={task.via} />
      </Who>
      <time className="ago" dateTime={received}>
        {when(received)}
      </time>
      <I of={IconChevronRight} className="row-arrow" />
    </button>
  );
}

type PassToProps = {
  people: Person[];
  /** The one under the dragged card, or null. */
  over: string | null;
  onOver: (id: string | null) => void;
  onPass: (id: string) => void;
};

/** How near an end of the row of faces a dragged card scrolls it that way, and by how much. */
const EDGE = 40;
const STEP = 12;

/**
 * In the bar while a card is dragged, right after the screen's name (the nearest the bar comes to
 * the cards): "pass to", then the faces it may be dropped on, each with its name under it. More
 * than fit scroll sideways; held near either end of the row, the card scrolls it.
 */
function PassTo({ people, over, onOver, onPass }: PassToProps) {
  const ours = (event: DragEvent) => event.dataTransfer?.types?.includes(DRAGGED) ?? true;
  const scroll = (event: DragEvent<HTMLDivElement>) => {
    const row = event.currentTarget;
    const { left, right } = row.getBoundingClientRect();
    if (event.clientX < left + EDGE) row.scrollLeft -= STEP;
    else if (event.clientX > right - EDGE) row.scrollLeft += STEP;
  };
  return (
    <div className="passto">
      <span className="word">pass to</span>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a dragged card scrolls it, by mouse. */}
      <div className="faces" onDragOver={scroll}>
        {people.map((person) => (
          // biome-ignore lint/a11y/noStaticElementInteractions: a face to drop a card on, by mouse.
          <span
            key={person.id}
            className={over === person.id ? "at over" : "at"}
            title={person.name}
            onDragEnter={(event) => {
              if (!ours(event)) return;
              event.preventDefault();
              onOver(person.id);
            }}
            onDragOver={(event) => {
              if (!ours(event)) return;
              event.preventDefault();
              if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
              if (over !== person.id) onOver(person.id);
            }}
            onDragLeave={(event) => {
              const into = event.relatedTarget as Node | null;
              if (into && event.currentTarget.contains(into)) return;
              if (over === person.id) onOver(null);
            }}
            onDrop={(event) => {
              if (!ours(event)) return;
              event.preventDefault();
              onPass(person.id);
            }}
          >
            <Face avatar={person.avatar} mini />
            {/* A title does not show while something is dragged: the name is under the face. */}
            <span className="name">{person.name}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

export function Inbox() {
  const inbox = useDesk((desk) => desk.inbox);
  const me = useDesk((desk) => desk.state?.me?.id);
  const people = usePeople();
  const [openId, setOpenId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Task | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // Cards on their way to someone else: gone from here at once, back if the hub says no.
  const [leaving, setLeaving] = useState<string[]>([]);
  const [refused, setRefused] = useState<string | null>(null);
  const shown = inbox.filter((task) => !leaving.includes(task.id));
  // A task that leaves the inbox (run, sent back, passed on, withdrawn) closes its box.
  const open = shown.find((task) => task.id === openId) ?? null;
  const waiting = shown.length;
  // A card that leaves while it is dragged (withdrawn) never hears its drag end: its faces go.
  const still = dragged ? shown.find((task) => task.id === dragged.id) : undefined;
  const targets = still ? passTargets(still, me, people) : [];

  const pass = async (task: Task, to: string) => {
    setRefused(null);
    setLeaving((now) => [...now, task.id]);
    try {
      useDesk.getState().putTask(await api.pass(task.id, to));
    } catch (error) {
      setRefused(message(error));
    } finally {
      setLeaving((now) => now.filter((id) => id !== task.id));
    }
  };

  const putDown = () => {
    setDragged(null);
    setOver(null);
  };

  return (
    <div className="page inbox">
      <Bar
        name="Inbox"
        description="Review tasks sent to your agent."
        badge={
          waiting > 0 && (
            <span className="pill" title={`${waiting} waiting`}>
              {waiting}
            </span>
          )
        }
        after={
          still &&
          targets.length > 0 && (
            <PassTo
              people={targets}
              over={over}
              onOver={setOver}
              onPass={(to) => {
                // The card is gone once passed: it never hears its own drag end.
                putDown();
                void pass(still, to);
              }}
            />
          )
        }
      />
      <div className="panel">
        {refused && <Slip>{refused}</Slip>}
        {waiting === 0 ? (
          <div className="task empty">
            <span className="none">No tasks</span>
            <span className="hint">Tasks sent to you land here.</span>
          </div>
        ) : (
          <div className="task-queue">
            <div className="queue-head" aria-hidden="true">
              <span>Task</span>
              <span>From</span>
              <span>Received</span>
            </div>
            {shown.map((task) => {
              const anyone = passTargets(task, me, people).length > 0;
              return (
                <InboxCard
                  key={task.id}
                  task={task}
                  received={receivedAt(task, me)}
                  lifted={dragged?.id === task.id}
                  onOpen={() => {
                    setRefused(null);
                    setOpenId(task.id);
                  }}
                  onLift={
                    anyone
                      ? () => {
                          setRefused(null);
                          setDragged(task);
                        }
                      : undefined
                  }
                  onDrop={putDown}
                />
              );
            })}
          </div>
        )}
      </div>
      {open && (
        <TaskBox
          use="receive"
          task={open}
          onClose={() => setOpenId(null)}
          onPass={(to) => {
            setOpenId(null);
            void pass(open, to);
          }}
        />
      )}
    </div>
  );
}
