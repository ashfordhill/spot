import { type Binned, restoreWords, type Task } from "@spot/core";
import { IconTrash, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { api } from "../api.ts";
import { Restore } from "../icons/index.tsx";
import { when } from "../parts/ago.ts";
import { Box } from "../parts/Box.tsx";
import { Who } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { usePeople } from "../parts/Passed.tsx";
import { Slip } from "../parts/Slip.tsx";
import { useDesk, usePerson } from "../store.ts";

/*
 * The bins (unit S30; one component for both since unit S36). A button with the bin on a screen's
 * bar, after its title (and on In after its count), with a small quiet count while it holds
 * anything; its title and label say how many. Pressing it opens the box: each Spot's title, on
 * Out who it was sent to, and when it went in, newest first; pressing a row opens the Spot to
 * read. Empty, it says so.
 *   Out's ("withdrawn"): the Spots I sent to someone and withdrew. The box is "Withdrawn".
 *   In's ("removed"):    the Spots of my own that I removed. The box is "Removed".
 * Bins give back (unit S36): at the right end of each row, beside the row's own press and never
 * inside it, Restore, an icon alone whose title and label say where the Spot goes. One press
 * restores, asking nothing first (it can be withdrawn again): the row leaves the list, the box
 * stays open, the count goes down. When the hub cannot be reached, the box says so on its slip, as
 * the app's other moves do, and nothing moves. The box of a Spot opened from a row has the same
 * Restore. Nothing else: no emptying.
 */

export type BinKind = "withdrawn" | "removed";

/** Each bin's words: the box's name, a row's time, and what the empty box says. */
const WORDS: Record<BinKind, { name: string; none: string }> = {
  withdrawn: { name: "Withdrawn", none: "Nothing withdrawn." },
  removed: { name: "Removed", none: "Nothing removed." },
};

/** "The bin: 3 withdrawn Spots", "The bin: 1 removed Spot". */
export const binWords = (count: number, kind: BinKind = "withdrawn"): string =>
  `The bin: ${count} ${kind} ${count === 1 ? "Spot" : "Spots"}`;

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/**
 * Restores a Spot from its bin: the desk's answer goes to the store, so the Spot leaves the bin and
 * is where it was. `error` is what went wrong last (the hub cannot be reached, a refusal); nothing
 * moves then.
 */
export function useRestore() {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const restore = async (task: Task): Promise<boolean> => {
    setBusy(task.id);
    setError(null);
    try {
      useDesk.getState().putTask(await api.restore(task.id));
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(null);
    }
  };
  return { restore, busy, error };
}

/** What Restore says it does: "Restore: sends it to Bob again", "Restore: back to your In". */
export function useRestoreWords(task: Task): string {
  const people = usePeople();
  return restoreWords(task, (id) => people.find((person) => person.id === id)?.name ?? "");
}

/** Restore on a row of a bin: a quiet square, the icon alone. */
function RestoreButton({
  task,
  busy,
  onPress,
}: {
  task: Task;
  busy: boolean;
  onPress: () => void;
}) {
  const said = useRestoreWords(task);
  return (
    <button
      type="button"
      className="restore sq small sticker press"
      title={said}
      aria-label={said}
      disabled={busy}
      onClick={onPress}
    >
      <Restore className="i" />
    </button>
  );
}

export function BinButton({
  count,
  onOpen,
  kind = "withdrawn",
}: {
  count: number;
  onOpen: () => void;
  kind?: BinKind;
}) {
  const said = binWords(count, kind);
  return (
    <button type="button" className="bin press" title={said} aria-label={said} onClick={onOpen}>
      <I of={IconTrash} />
      {count > 0 && (
        <span className="count" aria-hidden="true">
          {count}
        </span>
      )}
    </button>
  );
}

/** A Spot in a bin: its title, on Out who it was sent to, when it went in; then Restore. */
function BinnedRow({
  item,
  kind,
  busy,
  onOpen,
  onRestore,
}: {
  item: Binned;
  kind: BinKind;
  busy: boolean;
  onOpen: () => void;
  onRestore: () => void;
}) {
  const to = usePerson(item.task.to);
  const said = WORDS[kind].name;
  return (
    <li className="binned">
      <button type="button" className="binned-open press" data-task={item.task.id} onClick={onOpen}>
        <span className="title" title={item.task.title}>
          {item.task.title}
        </span>
        {kind === "withdrawn" && <Who person={to} />}
        <time dateTime={item.at} title={`${said} ${when(item.at, true)}`}>
          {when(item.at)}
        </time>
      </button>
      <RestoreButton task={item.task} busy={busy} onPress={onRestore} />
    </li>
  );
}

type BinBoxProps = {
  items: Binned[];
  kind?: BinKind;
  /** Opens a Spot's box to read. */
  onOpen: (taskId: string) => void;
  onClose: () => void;
};

export function BinBox({ items, kind = "withdrawn", onOpen, onClose }: BinBoxProps) {
  const { restore, busy, error } = useRestore();
  const { name, none } = WORDS[kind];
  return (
    <Box label={name} className={`bin-box ${kind}`} onClose={onClose}>
      <div className="top">
        <h2>{name}</h2>
        <button
          type="button"
          className="sq small sticker press"
          title="Close"
          aria-label="Close"
          onClick={onClose}
        >
          <I of={IconX} />
        </button>
      </div>
      {error && <Slip>{error}</Slip>}
      <div className="middle">
        {items.length === 0 ? (
          <p className="none">{none}</p>
        ) : (
          <ul className="binned-list">
            {items.map((item) => (
              <BinnedRow
                key={item.task.id}
                item={item}
                kind={kind}
                busy={busy === item.task.id}
                onOpen={() => onOpen(item.task.id)}
                onRestore={() => void restore(item.task)}
              />
            ))}
          </ul>
        )}
      </div>
    </Box>
  );
}
