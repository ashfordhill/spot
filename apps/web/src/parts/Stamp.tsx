import type { Run, Task } from "@spot/core";
import { useCallback, useRef } from "react";

/*
 * Shows whether the Definition of Done was proven. The badge enters once when that status changes
 * on the active screen, with reduced motion handled by the shared theme.
 */

export type StampKind = "done" | "not-done";

const words: Record<StampKind, string> = { done: "Done", "not-done": "Not done" };

/** A run's stamp: DONE when it is done, NOT DONE while it waits for a proof, else none. */
export function runStamp(run: Pick<Run, "state">): StampKind | null {
  if (run.state === "done") return "done";
  if (run.state === "needs-proof") return "not-done";
  return null;
}

/** A sent task's stamp: DONE when done, NOT DONE while its run waits for a proof, else none. */
export function taskStamp(task: Pick<Task, "status" | "needs">): StampKind | null {
  if (task.status === "done") return "done";
  if (task.status === "running" && task.needs === "proof") return "not-done";
  return null;
}

type StampProps = {
  kind: StampKind;
  size?: "large" | "small";
  /** Comes down once, as it appears. */
  lands?: boolean;
  /** Called when it has come down. */
  onLanded?: () => void;
};

export function Stamp({ kind, size = "large", lands = false, onLanded }: StampProps) {
  const classes = ["stamp", size, kind === "not-done" && "not", lands && "lands"];
  return (
    <span
      className={classes.filter(Boolean).join(" ")}
      role="img"
      aria-label={words[kind]}
      title={words[kind]}
      onAnimationEnd={onLanded}
    >
      {words[kind]}
    </span>
  );
}

export type Landing = {
  /** Does the stamp of this task or run come down? */
  lands: (id: string, kind: StampKind | null) => boolean;
  /** It has come down: it stays where it is from now on, even when drawn again. */
  landed: (id: string, kind: StampKind) => void;
};

/**
 * Which stamps land on a screen: the stamp each task or run had when the screen first saw it stays
 * still; one that comes after lands, once.
 */
export function useLanding(): Landing {
  const first = useRef(new Map<string, StampKind | null>());
  const done = useRef(new Set<string>());
  const lands = useCallback((id: string, kind: StampKind | null) => {
    if (!first.current.has(id)) first.current.set(id, kind);
    if (kind === null || first.current.get(id) === kind) return false;
    return !done.current.has(`${id} ${kind}`);
  }, []);
  const landed = useCallback((id: string, kind: StampKind) => {
    done.current.add(`${id} ${kind}`);
  }, []);
  return { lands, landed };
}
