import type { ComponentType } from "react";
import {
  SpotAwaiting,
  SpotBack,
  SpotDone,
  SpotFailed,
  SpotForward,
  SpotNew,
  SpotReview,
  SpotRunning,
  type SvgProps,
} from "../icons/index.tsx";
import { useLessMotion } from "./motion.ts";

/*
 * A column's or a lane's head (unit S38, the owner's H3): a band in its state's colour (the token
 * `--state-<state>` mixed 15% into the head's own background), at least 56px tall. In it, from the
 * left: the state's icon, 23px, the drawing its tile had on the rows (New's is the dot with its
 * sparkle; Running's ring turns, still for a person who asks for less motion); the name, in the
 * title's type; the count in a pill of the state's colour; and at the right end the note where
 * there is one ("You passed these on"), dim. No dot of colour, no tile: the rows under it carry no
 * icon of their own, since the head has it (the owner: "there's no reason to keep repeating the
 * same icon in the row").
 */

/** The states a head can be in, each with its colour token, `--state-<state>`. */
export type BandState =
  | "new"
  | "review"
  | "forwarded"
  | "back"
  | "running"
  | "action"
  | "done"
  | "waiting";

/** Each state's drawing, as its rows' tile had it. */
export const BAND_DRAWINGS: Record<BandState, ComponentType<SvgProps>> = {
  /** In: New. The dot with its sparkle, a new Spot (the owner: "for New we should have the sparkle dot"). */
  new: SpotNew,
  /** In: Review (unit S39). */
  review: SpotReview,
  /** In: Forwarded; Out: Forwarded. */
  forwarded: SpotForward,
  /** In: Sent back. */
  back: SpotBack,
  /** Dashboard: Running. */
  running: SpotRunning,
  /** Dashboard: Needs action, every stop and failure (unit S31). */
  action: SpotFailed,
  /** Dashboard: Done; Out: Done. */
  done: SpotDone,
  /** Out: Waiting. */
  waiting: SpotAwaiting,
};

/** The state of each lane of the Dashboard and Out, by its name. */
export const LANE_STATES: Record<string, BandState> = {
  Running: "running",
  "Needs action": "action",
  Done: "done",
  Waiting: "waiting",
  Forwarded: "forwarded",
};

type BandProps = {
  state: BandState;
  name: string;
  /** The count in the pill: a number, or Out's "2 of 7" (unit S34). */
  count: number | string;
  /** Dim words at the right end ("You passed these on"); cut short, its title holds them. */
  note?: string;
  className?: string;
};

export function Band({ state, name, count, note, className }: BandProps) {
  const Drawing = BAND_DRAWINGS[state];
  const still = useLessMotion();
  return (
    <h2 className={className ? `band ${state} ${className}` : `band ${state}`} data-state={state}>
      <Drawing className={still && Drawing === SpotRunning ? "i still" : "i"} />
      <span className="name">{name}</span>
      <span className="count">{count}</span>
      {note && (
        <span className="note" title={note}>
          {note}
        </span>
      )}
    </h2>
  );
}
