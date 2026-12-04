import type { Person, Run, Task } from "@spot/core";
import { useCallback, useRef } from "react";
import { Face } from "./Face.tsx";

/*
 * The outcome badge (unit S16): one part wherever it shows (Large cards, List rows, the receipt,
 * the run's Definition of Done): a pill at 14px; in the dark theme flat, the state's pastel with
 * ink words in the body font, in the light the redesign's pill in the title font; never turned.
 *   Done          a run or task that was actually done                 mint
 *   Not done      a run waiting for a proof                             red
 *   Stopped       a stopped run or task                                 paper
 *   Sent back     a task I sent back                                    pink
 *   Forwarded to  a task I passed on, then the person's small face and name   sky
 * A failed card has none: its tile and its lane say it. When it comes while the screen is open, it
 * lands once (in the dark it grows from 0.9 to its size in 150ms).
 */

export type BadgeKind = "done" | "not-done" | "stopped" | "sent-back" | "forwarded";

const words: Record<BadgeKind, string> = {
  done: "Done",
  "not-done": "Not done",
  stopped: "Stopped",
  "sent-back": "Sent back",
  forwarded: "Forwarded to",
};

/** A run's badge: Done, Not done while it waits for a proof, Stopped; else none. */
export function runBadge(run: Pick<Run, "state">): BadgeKind | null {
  if (run.state === "done") return "done";
  if (run.state === "needs-proof") return "not-done";
  if (run.state === "stopped") return "stopped";
  return null;
}

/** A sent task's badge: Done, Not done while its run waits for a proof, Stopped; else none. */
export function taskBadge(task: Pick<Task, "status" | "needs">): BadgeKind | null {
  if (task.status === "done") return "done";
  if (task.status === "running" && task.needs === "proof") return "not-done";
  if (task.status === "stopped") return "stopped";
  return null;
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
