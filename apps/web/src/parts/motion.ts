import { useSyncExternalStore } from "react";

/*
 * Whether the person asks for less motion (their system's "reduce motion"), kept current (unit S32).
 * What moves for a state (the ring of Running, the Dashboard's icon while something runs) is still
 * for them: the screens leave the moving class off, and tokens.css takes every animation away under
 * the same media query besides.
 */

export const LESS_MOTION = "(prefers-reduced-motion: reduce)";

const query = (): MediaQueryList | null =>
  typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(LESS_MOTION)
    : null;

const subscribe = (change: () => void) => {
  const list = query();
  list?.addEventListener?.("change", change);
  return () => list?.removeEventListener?.("change", change);
};

const lessMotion = (): boolean => query()?.matches ?? false;

/** True while the person asks for less motion. */
export const useLessMotion = (): boolean => useSyncExternalStore(subscribe, lessMotion);
