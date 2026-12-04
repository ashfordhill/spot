import { TILE_NAMES, type TileKind } from "@spot/core";
import {
  IconAlertTriangle,
  IconCheck,
  IconEyeCheck,
  IconHourglassEmpty,
  IconPlayerStopFilled,
} from "@tabler/icons-react";
import { SpotBack, SpotForward, SpotIn } from "../icons/index.tsx";
import { I } from "./Icon.tsx";

/*
 * The small square at the left of every row and card (unit S26): it shows the task's state and
 * nothing else, one icon for each state (`TileKind` in @spot/core's places.ts, which also says
 * which state a task, a run or a record is in):
 *   New         the spot coming in: an arrow down into a tray, the spot above it   paper
 *   Review      the eye with a check                                             sky
 *   Sent back   the spot going back (design/icons/spot-back.svg)                 paper
 *   Stopped     a filled square with round corners: every kind of stop           yellow
 *   Failed      the warning triangle                                             red
 *   Awaiting    the hourglass: someone else has to act                           lilac
 *   Running     the three dots, hopping (still for a person who asks for less motion)  aqua
 *   Done        the check                                                        mint
 *   Forwarded   the spot going on (design/icons/spot-forward.svg)                paper
 * The three with the spot sit on the paper colour with a thin line, the others on their pastel. A
 * tile has a `title` and an `aria-label`: the state's name.
 */

/** Running: the three hopping dots. */
export function Dots() {
  return (
    <span className="dots">
      <b />
      <b />
      <b />
    </span>
  );
}

function Inside({ kind }: { kind: TileKind }) {
  switch (kind) {
    case "new":
      return <SpotIn className="i" />;
    case "review":
      return <I of={IconEyeCheck} />;
    case "sent-back":
      return <SpotBack className="i" />;
    case "stopped":
      return <I of={IconPlayerStopFilled} className="fill" />;
    case "failed":
      return <I of={IconAlertTriangle} />;
    case "awaiting":
      return <I of={IconHourglassEmpty} />;
    case "running":
      return <Dots />;
    case "done":
      return <I of={IconCheck} />;
    case "forwarded":
      return <SpotForward className="i" />;
  }
}

/** The tile of a state: its colour and its one icon, named. */
export function Tile({ kind }: { kind: TileKind }) {
  const name = TILE_NAMES[kind];
  return (
    <span className={`state ${kind}`} role="img" aria-label={name} title={name}>
      <Inside kind={kind} />
    </span>
  );
}
