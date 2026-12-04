import { useSyncExternalStore } from "react";

/*
 * The clock of a running run (unit S21): the minutes and seconds since it started, "02:41",
 * changing every second ("1:02:41" from an hour on). It shows on a running card, its row and at the
 * head of the run's screen, and goes the moment the run stops running.
 *
 * One ticking source for the whole screen: one interval, started when the first clock shows and
 * stopped when the last one goes; each clock subscribes to it, so only the clocks are drawn again
 * each second, not the screens they stand on.
 */

/** "02:41" for 2 min 41 s; "1:02:41" from an hour on; nothing below zero. */
export function clock(ms: number): string {
  const seconds = Number.isFinite(ms) && ms > 0 ? Math.floor(ms / 1000) : 0;
  const hours = Math.floor(seconds / 3600);
  const mm = String(Math.floor((seconds % 3600) / 60)).padStart(2, "0");
  const ss = String(seconds % 60).padStart(2, "0");
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

export const TICK_MS = 1000;

const listeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
let now = 0;

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (timer === null) {
    now = Date.now();
    timer = setInterval(() => {
      now = Date.now();
      for (const one of listeners) one();
    }, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };
}

// While nothing ticks, the time is read as it is asked for, to the second, so a clock that comes
// shows the right time at once; while it ticks, the time of the last tick.
const snapshot = (): number => (timer === null ? Math.floor(Date.now() / 1000) * 1000 : now);

/** The time now, moved on by the one ticking source each second while anything shows it. */
export function useSecond(): number {
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}

/** How many clocks tick now (for the tests: one source, not one for each card). */
export const ticking = (): { clocks: number; timers: number } => ({
  clocks: listeners.size,
  timers: timer === null ? 0 : 1,
});

/** A running run's clock: the time since `since`, kept current. */
export function Clock({ since, className }: { since: string; className?: string }) {
  const at = useSecond();
  const shown = clock(at - Date.parse(since));
  return (
    <time
      className={className ? `clock ${className}` : "clock"}
      dateTime={since}
      title={`Running for ${shown}`}
    >
      {shown}
    </time>
  );
}
