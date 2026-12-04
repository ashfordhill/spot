import {
  doneMissing,
  type Person,
  type Run,
  type Task,
  TODO_GROUPS,
  type TodoItem,
} from "@spot/core";
import { IconChevronRight, IconPaperclip, IconPlus } from "@tabler/icons-react";
import {
  type ClipboardEvent,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useRef,
  useState,
} from "react";
import { api } from "../api.ts";
import { openRun, runLine } from "../dashboard/Dashboard.tsx";
import { when } from "../parts/ago.ts";
import { Bar } from "../parts/Bar.tsx";
import { Chip } from "../parts/Chip.tsx";
import { Face, Who, you } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { Passed, passTargets, usePeople } from "../parts/Passed.tsx";
import { ProofInside, proofChips } from "../parts/Proofs.tsx";
import { Slip } from "../parts/Slip.tsx";
import { NewTile, ReviewTile, RunTile, SentBackTile } from "../parts/StateTile.tsx";
import { useDesk, usePerson, useTodo } from "../store.ts";
import { reasonOf, TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * The inbox (design section 8): everything that needs me (unit S21: the todo set, `todo` in
 * @spot/core). The bar with the number of things in it; then one table, the set's groups one under
 * another, each with a small head line (its name, its count, the columns' names), shown only when
 * it holds something:
 *   New               a task that waits with me: the title, Definition of Done, proofs and
 *                     attachments; the sender (with the forward arrow when someone passed it on);
 *                     "Received", the day and time it reached me ("Dec 3, 2:05 PM", unit S16).
 *                     Pressing it opens the task box.
 *   Paused or failed  a run of mine that cannot go on without me: its state tile, the title, what
 *                     matters (the question, what was refused, "Waiting for an artifact", the
 *                     error, "Stopped"); the task's sender; "Since", when the run came to that
 *                     state. Pressing it opens the run.
 *   To review         work done on a task I sent, for my sign-off (unit S22): the review tile, the
 *                     title, the summary; who did it; "Received", when it came for review.
 *                     Pressing it opens the review box: sign it off, or send it back.
 *   Sent back         a task I sent that came back: the spot-back tile, the title, the reason; the
 *                     person who sent it back; when. Pressing it opens the box to revise it.
 * With nothing at all: "No tasks".
 *
 * Passing it on (unit S13): a New card can be picked up with the mouse. While it is dragged the
 * bar says "pass to" and shows the faces of everyone who may get it; dropping it on one passes it
 * there. The card leaves at once; a pass the hub refuses puts it back and says why. A task of my
 * own with no Definition of Done yet cannot be picked up: it is passed on only with one.
 *
 * The quick line (unit S19), above the list and always there: a task for myself in a line. Enter
 * or the plus adds it with that title alone; several lines pasted add it at once, the first line
 * its title and the rest its prompt. It lands at the bottom of "New", which scrolls to show it;
 * its From says "You".
 */

/** What a dragged card carries, so dropping it on anything that is not ours does nothing. */
const DRAGGED = "application/x-spot-task";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
/** The longest title a task has (the hub's `Title`). */
const TITLE_MAX = 120;

/** The first `max` UTF-16 units of `text`, never splitting a character in two. */
function cut(text: string, max: number): string {
  if (text.length <= max) return text;
  const code = text.charCodeAt(max - 1);
  return text.slice(0, code >= 0xd800 && code <= 0xdbff ? max - 1 : max);
}

/**
 * A task for myself from what was typed or pasted in the quick line (unit S19): the first line
 * that is not empty is its title, cut to 120 characters; the rest of that line goes to the top of
 * the prompt, and the lines after it are the prompt as they came. Nothing but empty lines: null.
 */
export function quickTask(text: string): { title: string; prompt: string } | null {
  const lines = text.split(/\r\n|\r|\n/);
  const at = lines.findIndex((line) => line.trim() !== "");
  if (at === -1) return null;
  const first = (lines[at] ?? "").trim();
  const title = cut(first, TITLE_MAX).trim();
  const rest = first.slice(cut(first, TITLE_MAX).length).trim();
  const body = [...(rest ? [rest] : []), ...lines.slice(at + 1)];
  while (body.length > 0 && body[0]?.trim() === "") body.shift();
  while (body.length > 0 && body.at(-1)?.trim() === "") body.pop();
  return { title, prompt: body.join("\n") };
}

type QuickProps = {
  /** Adds the task; a promise that fails says why. */
  onAdd: (task: { title: string; prompt: string }) => Promise<void>;
};

/** The quick line: a task for myself, in a line. */
function QuickLine({ onAdd }: QuickProps) {
  const [text, setText] = useState("");
  const field = useRef<HTMLInputElement>(null);
  // The tasks go to the desk one after another, in the order written (unit S25): all sent at
  // once, a quick run of them reached the hub, and the list, in any order.
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const add = (written: string) => {
    const task = quickTask(written);
    // The field empties at once, ready for the next; a task the desk refuses comes back to it.
    setText("");
    field.current?.focus();
    if (!task) return;
    const added = queue.current.then(() => onAdd(task));
    queue.current = added.catch(() => {});
    added.catch(() => setText((now) => (now === "" ? written : now)));
  };
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      add(text);
    }
  };
  // Several lines pasted (a line field would join them into one): the task is added at once, with
  // what is already in the field where they went.
  const paste = (event: ClipboardEvent<HTMLInputElement>) => {
    const pasted = event.clipboardData.getData("text/plain");
    if (!/[\r\n]/.test(pasted.trim())) return;
    event.preventDefault();
    const input = event.currentTarget;
    const from = input.selectionStart ?? text.length;
    const to = input.selectionEnd ?? text.length;
    add(text.slice(0, from) + pasted + text.slice(to));
  };

  return (
    <div className="quick">
      <input
        ref={field}
        className="in"
        type="text"
        placeholder="A task for myself"
        aria-label="A task for myself"
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={enter}
        onPaste={paste}
      />
      <button
        type="button"
        className="add press"
        title="Add a task for myself"
        aria-label="Add a task for myself"
        onClick={() => add(text)}
      >
        <I of={IconPlus} />
      </button>
    </div>
  );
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

/** A row's last three columns: the person, the day and time, the chevron. */
function Tail({
  person,
  at,
  children,
}: {
  person: Person | null;
  at: string;
  children?: ReactNode;
}) {
  return (
    <>
      <Who person={person}>{children}</Who>
      <time className="ago" dateTime={at}>
        {when(at)}
      </time>
      <I of={IconChevronRight} className="row-arrow" />
    </>
  );
}

/** A New row: a task that waits with me. */
function InboxCard({ task, received, onOpen, onLift, onDrop, lifted }: CardProps) {
  const me = useDesk((desk) => desk.state?.me?.id);
  const sender = you(usePerson(task.from), me);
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
      data-task={task.id}
      onClick={onOpen}
      draggable={onLift ? true : undefined}
      onDragStart={onLift ? lift : undefined}
      onDragEnd={onDrop}
    >
      <NewTile />
      <span className="lines">
        <span className="title" title={task.title}>
          {task.title}
        </span>
        <InboxDetails task={task} />
      </span>
      <Tail person={sender} at={received}>
        <Passed via={task.via} />
      </Tail>
    </button>
  );
}

/** A row's title and, under it, one line of what matters. */
function Lines({ title, line }: { title: string; line: string }) {
  return (
    <span className="lines">
      <span className="title" title={title}>
        {title}
      </span>
      <span className="sub">
        <span className="two" title={line || undefined}>
          {line}
        </span>
      </span>
    </span>
  );
}

/** A Paused or failed row: a run of mine that waits for me. Pressing it opens the run. */
function RunRow({ run, since }: { run: Run; since: string }) {
  const me = useDesk((desk) => desk.state?.me?.id);
  const sender = you(usePerson(run.from), me);
  return (
    <button
      type="button"
      className="task card sticker press"
      data-run={run.id}
      onClick={() => openRun(run.id)}
    >
      <RunTile run={run} />
      <Lines title={run.title} line={runLine(run)} />
      <Tail person={sender} at={since} />
    </button>
  );
}

type BackRowProps = {
  task: Task;
  by: string;
  since: string;
  onOpen: () => void;
};

/** A Sent back row: a task I sent that came back. Pressing it opens the box to revise it. */
function BackRow({ task, by, since, onOpen }: BackRowProps) {
  const person = usePerson(by);
  return (
    <button type="button" className="task card sticker press" data-task={task.id} onClick={onOpen}>
      <SentBackTile />
      <Lines title={task.title} line={reasonOf(task)} />
      <Tail person={person} at={since} />
    </button>
  );
}

/** A To review row (unit S22): work done on a task I sent. Pressing it opens the review box. */
function ReviewRow({ task, by, since, onOpen }: BackRowProps) {
  const person = usePerson(by);
  return (
    <button type="button" className="task card sticker press" data-task={task.id} onClick={onOpen}>
      <ReviewTile />
      <Lines title={task.title} line={task.result?.summary ?? ""} />
      <Tail person={person} at={since} />
    </button>
  );
}

/** A group's head line: its name and count, then the names of the columns. */
function GroupHead({ name, count, at }: { name: string; count: number; at: string }) {
  return (
    <div className="queue-head">
      <h2 className="group-name">
        <span>{name}</span>
        <span className="count">{count}</span>
      </h2>
      <span className="column" aria-hidden="true">
        From
      </span>
      <span className="column" aria-hidden="true">
        {at}
      </span>
    </div>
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

/** The third column's name in each group. */
const columnOf: Record<TodoItem["group"], string> = {
  new: "Received",
  paused: "Since",
  review: "Received",
  "sent-back": "Received",
};

export function Inbox() {
  const set = useTodo();
  const me = useDesk((desk) => desk.state?.me?.id);
  const people = usePeople();
  const [openId, setOpenId] = useState<string | null>(null);
  const [reviseId, setReviseId] = useState<string | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [dragged, setDragged] = useState<Task | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // Cards on their way to someone else: gone from here at once, back if the hub says no.
  const [leaving, setLeaving] = useState<string[]>([]);
  // What went wrong last: a pass the hub refused, or a task for myself the desk could not add.
  const [refused, setRefused] = useState<string | null>(null);
  // The task for myself just added: the list scrolls to it once it is there.
  const [added, setAdded] = useState<string | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const fresh = set.new.filter((item) => !leaving.includes(item.task.id));
  const groups = TODO_GROUPS.map(({ group, name }) => ({
    group,
    name,
    items: group === "new" ? fresh : (set[group] as TodoItem[]),
  })).filter((group) => group.items.length > 0);
  const count = groups.reduce((sum, group) => sum + group.items.length, 0);
  // A task that leaves the inbox (run, sent back, passed on, withdrawn) closes its box; one sent
  // back to me closes its box once it is sent again or withdrawn.
  const open = fresh.find((item) => item.task.id === openId)?.task ?? null;
  const revising = set["sent-back"].find((item) => item.task.id === reviseId)?.task ?? null;
  // The review box closes once the work is signed off or returned.
  const reviewing = set.review.find((item) => item.task.id === reviewId)?.task ?? null;
  // A card that leaves while it is dragged (withdrawn) never hears its drag end: its faces go.
  const still = dragged ? fresh.find((item) => item.task.id === dragged.id)?.task : undefined;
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

  const addMine = async (task: { title: string; prompt: string }) => {
    if (!me) return;
    setRefused(null);
    try {
      const sent = await api.send({
        to: me,
        title: task.title,
        prompt: task.prompt,
        done: { text: "", proofs: [] },
        fileIds: [],
      });
      useDesk.getState().putTask(sent);
      setAdded(sent.id);
    } catch (error) {
      setRefused(message(error));
      throw error;
    }
  };

  // The newest task is the last of "New": it is scrolled to once it shows.
  useEffect(() => {
    if (!added || !fresh.some((item) => item.task.id === added)) return;
    const card = panel.current?.querySelector<HTMLElement>(`[data-task="${added}"]`);
    card?.scrollIntoView?.({ block: "nearest" });
    setAdded(null);
  }, [added, fresh]);

  const row = (item: TodoItem) => {
    if (item.group === "paused")
      return <RunRow key={item.run.id} run={item.run} since={item.since} />;
    if (item.group === "review")
      return (
        <ReviewRow
          key={item.task.id}
          task={item.task}
          by={item.by}
          since={item.since}
          onOpen={() => {
            setRefused(null);
            setReviewId(item.task.id);
          }}
        />
      );
    if (item.group === "sent-back")
      return (
        <BackRow
          key={item.task.id}
          task={item.task}
          by={item.by}
          since={item.since}
          onOpen={() => {
            setRefused(null);
            setReviseId(item.task.id);
          }}
        />
      );
    const task = item.task;
    // A task of my own is passed on only with a Definition of Done.
    const anyone = passTargets(task, me, people).length > 0 && !doneMissing(task);
    return (
      <InboxCard
        key={task.id}
        task={task}
        received={item.since}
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
  };

  return (
    <div className="page inbox">
      <Bar
        name="Inbox"
        description="Everything that needs you."
        badge={
          count > 0 && (
            <span className="pill" title={`${count} to do`}>
              {count}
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
      <QuickLine onAdd={addMine} />
      <div className="panel" ref={panel}>
        {refused && <Slip>{refused}</Slip>}
        {count === 0 ? (
          <div className="task empty">
            <span className="none">No tasks</span>
            <span className="hint">Tasks sent to you land here.</span>
          </div>
        ) : (
          <div className="task-queue">
            {groups.map((group) => (
              <section key={group.group} className="queue-group" aria-label={group.name}>
                <GroupHead
                  name={group.name}
                  count={group.items.length}
                  at={columnOf[group.group]}
                />
                {group.items.map(row)}
              </section>
            ))}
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
      {revising && (
        <TaskBox key={revising.id} use="revise" task={revising} onClose={() => setReviseId(null)} />
      )}
      {reviewing && (
        <TaskBox
          key={reviewing.id}
          use="review"
          task={reviewing}
          onClose={() => setReviewId(null)}
        />
      )}
    </div>
  );
}
