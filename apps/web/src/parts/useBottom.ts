import { type RefObject, type UIEvent, useLayoutEffect, useRef } from "react";

/*
 * Keeps a scrolling well at its bottom as things are added (the run's log, the ask panel's
 * transcript), unless the person has scrolled up to read; scrolling back down follows again.
 */

/** How near the bottom (px) still counts as at the bottom. */
const NEAR = 24;

/** `change` and `more`: what, when it changes, may have added to the bottom. */
export function useBottom<T extends HTMLElement>(
  change: unknown,
  more?: unknown,
): { ref: RefObject<T | null>; onScroll: (event: UIEvent<T>) => void } {
  const ref = useRef<T>(null);
  const pinned = useRef(true);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `change` and `more` are why it scrolls.
  useLayoutEffect(() => {
    const el = ref.current;
    if (el && pinned.current) el.scrollTop = el.scrollHeight;
  }, [change, more]);

  const onScroll = (event: UIEvent<T>) => {
    const el = event.currentTarget;
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight <= NEAR;
  };
  return { ref, onScroll };
}
