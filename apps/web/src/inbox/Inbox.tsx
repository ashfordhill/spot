import {
  called,
  doneMissing,
  GROUP_TILES,
  type Handled,
  NOTHING_NEW,
  NOTHING_TO_REVIEW,
  newCount,
  newGroups,
  type Person,
  passedWay,
  RECORD_LISTS,
  REVIEW,
  recordLists,
  removedOf,
  reviewCount,
  type Task,
  type TodoItem,
} from "@spot/core";
import { IconChevronDown } from "@tabler/icons-react";
import { type DragEvent, type ReactNode, useMemo, useState } from "react";
import { api } from "../api.ts";
import { HandledBox } from "../dashboard/HandledBox.tsx";
import { when } from "../parts/ago.ts";
import { Band } from "../parts/Band.tsx";
import { Bar } from "../parts/Bar.tsx";
import { Face, Who, you } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { FaceAt, WayFaces } from "../parts/Lanes.tsx";
import { passTargets, usePeople } from "../parts/Passed.tsx";
import { HandedBack, Requested } from "../parts/Proofs.tsx";
import { Slip } from "../parts/Slip.tsx";
import { StateIcon } from "../parts/StateTile.tsx";
import { BinBox, BinButton } from "../sent/Bin.tsx";
import { useDesk, usePerson, useTodo } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * In (design section 8; unit S31, once "Inbox"): what others sent me, what they handed back for
 * my sign-off, and my records of what I passed on or sent back. The bar with "In" (unit S38: no
 * number beside it, the menu has it); then three columns side by side, their widths 1.2 to 1 to 1
 * (unit S39): New; Review; Forwarded over Sent back. Where three do not fit, New at the left and
 * Review, Forwarded and Sent back one over another at the right; where two do not, one column:
 * New, Review, Forwarded, Sent back. Each is headed by a band in its state's colour with its icon,
 * its name and its count (parts/Band.tsx, unit S38). No row has a tile: the head and the group's
 * head carry it.
 *   New            what waits for me (the todo set's groups, `newGroups` in @spot/core), each a
 *                  section that folds under its own head (the chevron, its state's icon, its name,
 *                  its count; darker than its rows, unit S38), only when it holds something, oldest
 *                  first:
 *     Sent to you        a task sent straight to me.
 *     Forwarded to you   a task passed to me; the row says "via" and whom before its time.
 *     Sent back to you   a task I sent that came back. Opens the box to revise it.
 *                  A row, in two lines (unit S38): the title, and at the right the sender's face and
 *                  name; under it "Needs:" and a chip for each kind it asks for, and at the right,
 *                  level with the last line of chips, the day and time it reached me ("12/05
 *                  16:10"; "via Priya · " before it on one forwarded to me). No line of text. With
 *                  nothing in it, "Nothing new."
 *   Review         work done on a task I sent, handed back for my sign-off (unit S39; "To review"
 *                  under New before), oldest first: the title and the person who did it;
 *                  "Handed back:" and its artifacts' chips, and when it came. Opens the review box.
 *                  "Nothing to review." (My own agent's work waiting for my look is not here: it
 *                  is the Dashboard's "Needs action", the owner: "Review is an action".)
 *   Forwarded      what I passed on (the desk's records), newest first: the title, the way in
 *                  faces: its sender → me ⤳ the one I passed it to. No chip, no status. Pressing it
 *                  opens the record's small box. "Nothing forwarded."
 *   Sent back      what I sent back, newest first: the title, the face of the one I sent it back
 *                  to. Pressing it opens its small box, with my reason. "Nothing sent back."
 * A record goes from its list when its task comes back to me. The count on In in the menu is New's
 * and Review's together (unit S39).
 *
 * The bar has, after "In", the bin (unit S36): the Spots of my own that I removed, in no group. Its
 * box, "Removed", is Out's bin's: each row opens the Spot to read, and Restore puts it back in
 * "New", under "Sent to you".
 *
 * Passing it on (unit S13): a row sent or forwarded to me can be picked up with the mouse. While it
 * is dragged the bar says "pass to" and shows the faces of everyone who may get it; dropping it on
 * one passes it there. The row leaves at once; a pass the hub refuses puts it back and says why. A
 * task of my own with no Definition of Done yet cannot be picked up: it is passed on only with one.
 */

/** What a dragged card carries, so dropping it on anything that is not ours does nothing. */
const DRAGGED = "application/x-spot-task";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * At the right of a row's second line, at its lower right corner: the day and time it reached me
 * (unit S38: "12/05 16:10", small and dim), with "via Priya · " before it on a Spot forwarded to me.
 */
function When({ at, label, children }: { at: string; label: string; children?: ReactNode }) {
  return (
    <span className="row-when">
      {children}
      <time className="ago" dateTime={at} title={`${label} ${when(at)}`}>
        {when(at)}
      </time>
    </span>
  );
}

/** "via Priya" (or "via Priya, Bob"): who passed a task on before it reached me. */
function ViaWords({ via }: { via: string[] }) {
  const people = usePeople();
  const me = useDesk((desk) => desk.state?.me?.id);
  if (via.length === 0) return null;
  const name = (id: string) =>
    called(
      people.find((person) => person.id === id),
      me,
      true,
    ) || "someone";
  const words = `via ${via.map(name).join(", ")}`;
  return (
    <>
      <span className="via-words" title={words}>
        {words}
      </span>
      <span className="sep" aria-hidden="true">
        {" · "}
      </span>
    </>
  );
}

/**
 * A row's first line: the title, and at the right what goes there (the person, or the way in
 * faces). No tile (unit S38), no line of text (unit S31).
 */
function First({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <span className="r1">
      <span className="title" title={title}>
        {title}
      </span>
      {children}
    </span>
  );
}

type RowProps = {
  item: TodoItem;
  onOpen: () => void;
  /** Set when there is someone to pass it to: the row can then be picked up. */
  onLift?: () => void;
  onDrop?: () => void;
  lifted: boolean;
};

/** A row of "New". */
function NewRow({ item, onOpen, onLift, onDrop, lifted }: RowProps) {
  const me = useDesk((desk) => desk.state?.me?.id);
  const task = item.task;
  const fresh = item.group === "direct" || item.group === "forwarded";
  const person = you(usePerson(fresh ? task.from : item.by), me);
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
      data-group={item.group}
      onClick={onOpen}
      draggable={onLift ? true : undefined}
      onDragStart={onLift ? lift : undefined}
      onDragEnd={onDrop}
    >
      <First title={task.title}>
        <Who person={person} />
      </First>
      <span className="r2">
        {fresh && <Requested done={task.done} />}
        {item.group === "review" && <HandedBack proofs={task.result?.proofs ?? []} />}
        <When at={item.since} label={item.group === "sent-back" ? "Sent back" : "Received"}>
          {item.group === "forwarded" && <ViaWords via={task.via} />}
        </When>
      </span>
    </button>
  );
}

/** The people of a way, by id; me as my own face. */
function useFaces(ids: readonly string[]): (Person | null)[] {
  const people = usePeople();
  return ids.map((id) => people.find((person) => person.id === id) ?? null);
}

/** A Forwarded record: the way it went, sender → me ⤳ the one I passed it to. */
function ForwardedRow({ record, onOpen }: { record: Handled; onOpen: () => void }) {
  const me = useDesk((desk) => desk.state?.me?.id) ?? "";
  const people = usePeople();
  const name = (id: string) => people.find((person) => person.id === id)?.name ?? "";
  const way = passedWay(record, me, name);
  const [from, mine, to] = useFaces(way.faces);
  return (
    <button
      type="button"
      className="task card record sticker press"
      data-task={record.taskId}
      onClick={onOpen}
    >
      <First title={record.title}>
        <WayFaces way={{ people: [from ?? null, mine ?? null, to ?? null], words: way.words }} />
      </First>
    </button>
  );
}

/** A Sent back record: the face of the one I sent it back to. */
function SentBackRow({ record, onOpen }: { record: Handled; onOpen: () => void }) {
  const person = usePerson(record.from);
  return (
    <button
      type="button"
      className="task card record sticker press"
      data-task={record.taskId}
      onClick={onOpen}
    >
      <First title={record.title}>{person && <FaceAt person={person} />}</First>
    </button>
  );
}

/**
 * A group's small head (unit S38: a section that folds, its head darker than its rows): the
 * chevron, its state's icon, its name, its count. Pressed, it folds the group away or opens it
 * again; folded is remembered in this browser.
 */
function GroupHead({
  item,
  name,
  count,
  shut,
  onFold,
}: {
  item: TodoItem;
  name: string;
  count: number;
  shut: boolean;
  onFold: () => void;
}) {
  return (
    <h3 className="queue-fold">
      <button
        type="button"
        className="queue-head press"
        aria-expanded={!shut}
        title={shut ? `Unfold ${name}` : `Fold ${name}`}
        onClick={onFold}
      >
        <I of={IconChevronDown} className="chevron" />
        <StateIcon kind={GROUP_TILES[item.group]} />
        <span>{name}</span>
        <span className="count">{count}</span>
      </button>
    </h3>
  );
}

/** Where In's folded groups are kept, in this browser: their keys, as a list. */
export const FOLDED = "spot.in.folded";

function keptFolds(): Set<string> {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(FOLDED) ?? "[]");
    return new Set(Array.isArray(kept) ? kept.filter((one) => typeof one === "string") : []);
  } catch {
    return new Set();
  }
}

/** The groups folded away, kept in this browser; and one press to fold or unfold a group. */
function useFolds(): [Set<string>, (group: string) => void] {
  const [folded, setFolded] = useState(keptFolds);
  const fold = (group: string) =>
    setFolded((now) => {
      const next = new Set(now);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      try {
        localStorage.setItem(FOLDED, JSON.stringify([...next]));
      } catch {
        // Folded for now, then.
      }
      return next;
    });
  return [folded, fold];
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

/** The state of each list of records, for its band. */
const RECORD_STATES = { forwarded: "forwarded", "sent-back": "back" } as const;

export function Inbox() {
  const set = useTodo();
  const me = useDesk((desk) => desk.state?.me?.id);
  const handled = useDesk((desk) => desk.state?.handled);
  const tasks = useDesk((desk) => desk.tasks);
  const people = usePeople();
  const [openId, setOpenId] = useState<string | null>(null);
  const [reviseId, setReviseId] = useState<string | null>(null);
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);
  // In's bin (unit S36): open or not, and the Spot opened from it to read.
  const [binOpen, setBinOpen] = useState(false);
  const [binnedId, setBinnedId] = useState<string | null>(null);
  const [folded, fold] = useFolds();
  const [dragged, setDragged] = useState<Task | null>(null);
  const [over, setOver] = useState<string | null>(null);
  // Rows on their way to someone else: gone from here at once, back if the hub says no.
  const [leaving, setLeaving] = useState<string[]>([]);
  // What went wrong last: a pass the hub refused.
  const [refused, setRefused] = useState<string | null>(null);
  const stay = <T extends { task: Task }>(items: T[]) =>
    items.filter((item) => !leaving.includes(item.task.id));
  const shown = { ...set, direct: stay(set.direct), forwarded: stay(set.forwarded) };
  const groups = newGroups(shown);
  const count = newCount(shown);
  const reviews = shown.review;
  const lists = recordLists(handled ?? [], tasks, me);
  const bin = useMemo(() => (me ? removedOf(Object.values(tasks), me) : []), [tasks, me]);
  // Restored, a Spot leaves the bin, and the box opened from it closes.
  const binned = bin.find((item) => item.task.id === binnedId)?.task ?? null;
  const fresh = [...shown.direct, ...shown.forwarded];
  // A task that leaves In's "New" (run, sent back, passed on, withdrawn) closes its box; one sent
  // back to me closes its box once it is sent again or withdrawn.
  const open = fresh.find((item) => item.task.id === openId)?.task ?? null;
  const revising = set["sent-back"].find((item) => item.task.id === reviseId)?.task ?? null;
  // The review box closes once the work is signed off or returned.
  const reviewing = set.review.find((item) => item.task.id === reviewId)?.task ?? null;
  const record = lists.flatMap((list) => list.items).find((one) => one.taskId === recordId) ?? null;
  // A row that leaves while it is dragged (withdrawn) never hears its drag end: its faces go.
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

  const row = (item: TodoItem) => {
    const task = item.task;
    if (item.group === "review" || item.group === "sent-back")
      return (
        <NewRow
          key={task.id}
          item={item}
          lifted={false}
          onOpen={() => {
            setRefused(null);
            if (item.group === "review") setReviewId(task.id);
            else setReviseId(task.id);
          }}
        />
      );
    // A task of my own is passed on only with a Definition of Done.
    const anyone = passTargets(task, me, people).length > 0 && !doneMissing(task);
    return (
      <NewRow
        key={task.id}
        item={item}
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
        name="In"
        description="What others sent you."
        badge={<BinButton kind="removed" count={bin.length} onOpen={() => setBinOpen(true)} />}
        after={
          still &&
          targets.length > 0 && (
            <PassTo
              people={targets}
              over={over}
              onOver={setOver}
              onPass={(to) => {
                // The row is gone once passed: it never hears its own drag end.
                putDown();
                void pass(still, to);
              }}
            />
          )
        }
      />
      <div className="panel">
        {refused && <Slip>{refused}</Slip>}
        <div className="inbox-columns">
          <section className="task-queue in-new" aria-label="New">
            <Band state="new" name="New" count={count} className="queue-title" />
            {groups.map((group) => {
              const shut = folded.has(group.group);
              return (
                <section
                  key={group.group}
                  className={shut ? "queue-group shut" : "queue-group"}
                  aria-label={group.name}
                >
                  <GroupHead
                    item={group.items[0] as TodoItem}
                    name={group.name}
                    count={group.items.length}
                    shut={shut}
                    onFold={() => fold(group.group)}
                  />
                  {!shut && group.items.map(row)}
                </section>
              );
            })}
            {count === 0 && <p className="queue-none">{NOTHING_NEW}</p>}
          </section>
          <section className="task-queue in-review" aria-label={REVIEW}>
            <Band state="review" name={REVIEW} count={reviewCount(shown)} className="queue-title" />
            {reviews.map(row)}
            {reviews.length === 0 && <p className="queue-none">{NOTHING_TO_REVIEW}</p>}
          </section>
          <div className="records">
            {RECORD_LISTS.map((list, at) => {
              const items = lists[at]?.items ?? [];
              return (
                <section key={list.what} className="task-queue" aria-label={list.name}>
                  <Band
                    state={RECORD_STATES[list.what]}
                    name={list.name}
                    count={items.length}
                    note={list.line}
                    className="queue-title"
                  />
                  {items.map((one) =>
                    one.what === "forwarded" ? (
                      <ForwardedRow
                        key={one.taskId}
                        record={one}
                        onOpen={() => setRecordId(one.taskId)}
                      />
                    ) : (
                      <SentBackRow
                        key={one.taskId}
                        record={one}
                        onOpen={() => setRecordId(one.taskId)}
                      />
                    ),
                  )}
                  {items.length === 0 && <p className="queue-none">{list.none}</p>}
                </section>
              );
            })}
          </div>
        </div>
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
      {record && <HandledBox record={record} onClose={() => setRecordId(null)} />}
      {binOpen && (
        <BinBox kind="removed" items={bin} onOpen={setBinnedId} onClose={() => setBinOpen(false)} />
      )}
      {binned && (
        <TaskBox
          key={`${binned.id}-${binned.status}`}
          use="look"
          task={binned}
          onClose={() => setBinnedId(null)}
        />
      )}
    </div>
  );
}
