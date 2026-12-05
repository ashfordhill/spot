import { type RefObject, type UIEvent, useLayoutEffect, useRef, useState } from "react";

/*
 * Keeps a scrolling well at its bottom as things are added (the run's log, the ask panel's
 * transcript, a run's prompts on its side), unless the person has scrolled up to read; scrolling
 * back down follows again.
 *
 * It also says (unit S30) whether the well is scrolled up by more than a third of its height from
 * the end (`away`: the run's "Jump to the latest" shows then), whether something was added while
 * it was scrolled up (`fresh`: the button's small dot), and goes to the end on `toEnd`.
 */

/** How near the bottom (px) still counts as at the bottom. */
const NEAR = 24;

export type Bottom<T extends HTMLElement> = {
  ref: RefObject<T | null>;
  onScroll: (event: UIEvent<T>) => void;
  /** Scrolled up by more than a third of its height from the end. */
  away: boolean;
  /** Something was added while it was scrolled up; cleared at the end. */
  fresh: boolean;
  /** Goes to the end, and follows it again. */
  toEnd: () => void;
};

/** `change` and `more`: what, when it changes, may have added to the bottom. */
export function useBottom<T extends HTMLElement>(change: unknown, more?: unknown): Bottom<T> {
  const ref = useRef<T>(null);
  const pinned = useRef(true);
  const seen = useRef(change);
  const [away, setAway] = useState(false);
  const [fresh, setFresh] = useState(false);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `change` and `more` are why it scrolls.
  useLayoutEffect(() => {
    const el = ref.current;
    const added = change !== seen.current;
    seen.current = change;
    if (!el) return;
    if (pinned.current) el.scrollTop = el.scrollHeight;
    // Scrolled up: what came is not pulled into view; the button says it is there.
    else if (added) setFresh(true);
  }, [change, more]);

  const onScroll = (event: UIEvent<T>) => {
    const el = event.currentTarget;
    const left = el.scrollHeight - el.scrollTop - el.clientHeight;
    pinned.current = left <= NEAR;
    setAway(left > el.clientHeight / 3);
    if (pinned.current) setFresh(false);
  };

  const toEnd = () => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
    pinned.current = true;
    setAway(false);
    setFresh(false);
  };

  return { ref, onScroll, away, fresh, toEnd };
}
