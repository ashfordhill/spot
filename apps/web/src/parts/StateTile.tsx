import { TILE_NAMES, type TileKind } from "@spot/core";
import type { ComponentType } from "react";
import {
  SpotAwaiting,
  SpotBack,
  SpotDone,
  SpotFailed,
  SpotForward,
  SpotIn,
  SpotReview,
  SpotRunning,
  type SvgProps,
} from "../icons/index.tsx";
import { useLessMotion } from "./motion.ts";

/*
 * The small square at the left of every row and card (unit S26): it shows the task's state and
 * nothing else, one icon for each state (`TileKind` in @spot/core's places.ts, which also says
 * which state a task, a run or a record is in).
 *
 * Unit S32: every state is drawn on the orange dot, the task itself (design/icons/spot-*.svg; the
 * owner's picks of 2026-12-04), from the one table below, so a change of any one is a change of one
 * entry (and its file) and its test. Behind every icon is the same plain tile: the paper colour, a
 * thin line in the dim line's colour, the icon's lines in the text's colour; no pastel fill behind
 * any state, in either theme. A tile has a `title` and an `aria-label`: the state's name.
 */

/** Which drawing each state shows (unit S32). */
export const DRAWINGS: Record<TileKind, ComponentType<SvgProps>> = {
  /** The spot coming into the tray. */
  new: SpotIn,
  /** Under the glass; also a run of mine that waits for my own look (unit S31). */
  review: SpotReview,
  /** The round hook back, the dot at its tail. */
  "sent-back": SpotBack,
  /** One drawing for a stop and a failure (unit S31): the big dot with the exclamation mark. */
  stopped: SpotFailed,
  failed: SpotFailed,
  /** The hourglass, the dot the sand still at the top. */
  awaiting: SpotAwaiting,
  /** The ring, the dot riding on it; "In progress" on Out's Waiting (unit S31). */
  running: SpotRunning,
  "in-progress": SpotRunning,
  /** The big dot with the check. */
  done: SpotDone,
  /** The round hook on, Sent back's mirror image. */
  forwarded: SpotForward,
};

/** The drawings that move: they are still for a person who asks for less motion. */
const MOVES: ReadonlySet<ComponentType<SvgProps>> = new Set([SpotRunning]);

/** The one icon of a state, without its tile (the small head of a group on In, unit S31). */
export function StateIcon({ kind }: { kind: TileKind }) {
  const Drawing = DRAWINGS[kind];
  const still = useLessMotion();
  return <Drawing className={still && MOVES.has(Drawing) ? "i still" : "i"} />;
}

/**
 * The tile of a state: the one plain tile and the state's drawing, named. Its class names the look
 * it shares (Stopped takes Failed's, In progress takes Running's; unit S31).
 */
const LOOKS: Partial<Record<TileKind, TileKind>> = { stopped: "failed", "in-progress": "running" };

export function Tile({ kind }: { kind: TileKind }) {
  const name = TILE_NAMES[kind];
  return (
    <span
      className={`state ${LOOKS[kind] ?? kind}`}
      data-kind={kind}
      role="img"
      aria-label={name}
      title={name}
    >
      <StateIcon kind={kind} />
    </span>
  );
}
