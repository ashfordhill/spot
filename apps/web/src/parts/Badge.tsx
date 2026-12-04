import type { Person, Run, Task } from "@spot/core";
import { useCallback, useRef } from "react";
import { SpotBack, SpotForward } from "../icons/index.tsx";
import { Face } from "./Face.tsx";

/*
 * The outcome badge (unit S16): one part wherever it shows: the "Done" lanes of the Dashboard and
 * Sent (Large cards, List rows) and the receipt. A pill at 14px; in the dark theme flat, the
 * state's pastel with ink words in the body font, in the light the redesign's pill in the title
 * font; never turned.
 *   Done          a run or task that was actually done                 mint
 *   Sent back     a task I sent back: the spot-back icon, the words    pink
 *   Forwarded to  a task I passed on: the spot-forward icon, the words, then the person's small
 *                 face and name                                         sky
 *   In review     work I did that waits for its sender's sign-off (unit S22)    sky
 * Since unit S21 there is no "Not done" (a run waiting for an artifact is in "Todo"; its tile and
 * its words say it) and no "Stopped" (a stopped run is in "Todo"; its tile says it). A failed card
 * has none either. When it comes while the screen is open, it lands once (in the dark it grows
 * from 0.9 to its size in 150ms).
 */

export type BadgeKind = "done" | "sent-back" | "forwarded" | "in-review";

const words: Record<BadgeKind, string> = {
  done: "Done",
  "sent-back": "Sent back",
  forwarded: "Forwarded to",
  "in-review": "In review",
};

/** A run's badge: Done when it was done; else none. */
export function runBadge(run: Pick<Run, "state">): BadgeKind | null {
  return run.state === "done" ? "done" : null;
}

/** A sent task's badge: Done when it was done; else none. */
export function taskBadge(task: Pick<Task, "status">): BadgeKind | null {
  return task.status === "done" ? "done" : null;
}

type BadgeProps = {
  kind: BadgeKind;
  /** Forwarded: who it went to (their face and name follow the words). */
  to?: Person | null;
  /** Comes down once, as it appears. */
  lands?: boolean;
  /** Called when it has come down. */
  onLanded?: () => void;
};

/** What the badge says, as one line: "Forwarded to Bob". */
export const badgeWords = (kind: BadgeKind, to?: Person | null): string =>
  kind === "forwarded" ? `${words.forwarded} ${to?.name ?? "someone"}` : words[kind];

export function Badge({ kind, to = null, lands = false, onLanded }: BadgeProps) {
  const said = badgeWords(kind, to);
  return (
    <span
      className={lands ? `badge ${kind} lands` : `badge ${kind}`}
      role="img"
      aria-label={said}
      title={said}
      onAnimationEnd={onLanded}
    >
      {kind === "sent-back" && <SpotBack className="i" />}
      {kind === "forwarded" && <SpotForward className="i" />}
      <span className="words">{words[kind]}</span>
      {kind === "forwarded" && to && (
        <span className="to">
          <Face avatar={to.avatar} tiny />
          <span className="name">{to.name}</span>
        </span>
      )}
    </span>
  );
}

export type Landing = {
  /** Does the badge of this task or run come down? */
  lands: (id: string, kind: BadgeKind | null) => boolean;
  /** It has come down: it stays where it is from now on, even when drawn again. */
  landed: (id: string, kind: BadgeKind) => void;
};

/**
 * Which badges land on a screen: the badge each task or run had when the screen first saw it stays
 * still; one that comes after lands, once.
 */
export function useLanding(): Landing {
  const first = useRef(new Map<string, BadgeKind | null>());
  const done = useRef(new Set<string>());
  const lands = useCallback((id: string, kind: BadgeKind | null) => {
    if (!first.current.has(id)) first.current.set(id, kind);
    if (kind === null || first.current.get(id) === kind) return false;
    return !done.current.has(`${id} ${kind}`);
  }, []);
  const landed = useCallback((id: string, kind: BadgeKind) => {
    done.current.add(`${id} ${kind}`);
  }, []);
  return { lands, landed };
}
