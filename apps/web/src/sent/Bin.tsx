import type { Binned } from "@spot/core";
import { IconTrash, IconX } from "@tabler/icons-react";
import { when } from "../parts/ago.ts";
import { Box } from "../parts/Box.tsx";
import { Who } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { usePerson } from "../store.ts";

/*
 * The bin (unit S30): where a task I sent goes when I withdraw it. A button with the bin on Sent's
 * bar, after the page's title, with a small quiet count while it holds anything; its title and
 * label say how many. Pressing it opens "Withdrawn": each task's title, who it was sent to and
 * when it was withdrawn, newest first; pressing one opens its box to read, as Sent opens a done
 * task. Empty, it says "Nothing withdrawn." Nothing more: no putting back, no emptying.
 */

/** "The bin: 3 withdrawn tasks". */
export const binWords = (count: number): string =>
  `The bin: ${count} withdrawn ${count === 1 ? "task" : "tasks"}`;

export function BinButton({ count, onOpen }: { count: number; onOpen: () => void }) {
  const said = binWords(count);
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

/** A withdrawn task: its title, who it was sent to, when it was withdrawn. */
function BinnedRow({ item, onOpen }: { item: Binned; onOpen: () => void }) {
  const to = usePerson(item.task.to);
  return (
    <li>
      <button type="button" className="binned press" data-task={item.task.id} onClick={onOpen}>
        <span className="title" title={item.task.title}>
          {item.task.title}
        </span>
        <Who person={to} />
        <time dateTime={item.at} title={`Withdrawn ${when(item.at, true)}`}>
          {when(item.at)}
        </time>
      </button>
    </li>
  );
}

type BinBoxProps = {
  items: Binned[];
  /** Opens a task's box to read. */
  onOpen: (taskId: string) => void;
  onClose: () => void;
};

export function BinBox({ items, onOpen, onClose }: BinBoxProps) {
  return (
    <Box label="Withdrawn" className="bin-box" onClose={onClose}>
      <div className="top">
        <h2>Withdrawn</h2>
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
      <div className="middle">
        {items.length === 0 ? (
          <p className="none">Nothing withdrawn.</p>
        ) : (
          <ul className="binned-list">
            {items.map((item) => (
              <BinnedRow key={item.task.id} item={item} onOpen={() => onOpen(item.task.id)} />
            ))}
          </ul>
        )}
      </div>
    </Box>
  );
}
