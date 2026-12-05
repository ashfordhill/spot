import { TILE_NAMES, type TileKind } from "@spot/core";
import {
  IconAlertTriangle,
  IconCheck,
  IconEyeCheck,
  IconHourglassEmpty,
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
 *   Failed      the warning triangle                                             red
 *   Stopped     Failed's tile (unit S31: every kind of stop and a failure look alike on the
 *               Dashboard's "Needs action"; the chip under the title says why), named "Stopped"
 *   Awaiting    the hourglass: someone else has to act                           lilac
 *   Running     the three dots, hopping (still for a person who asks for less motion)  aqua
 *   In progress Running's tile, named "In progress": a task I sent that its receiver started
 *               (Out's "Waiting", unit S31), whatever its run does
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

/** The one icon of a state, without its tile (the small head of a group on In, unit S31). */
export function StateIcon({ kind }: { kind: TileKind }) {
  return <Inside kind={kind} />;
}

/** The look a tile takes: Stopped takes Failed's, In progress takes Running's (unit S31). */
const LOOKS: Partial<Record<TileKind, TileKind>> = { stopped: "failed", "in-progress": "running" };

function Inside({ kind }: { kind: TileKind }) {
  switch (kind) {
    case "new":
      return <SpotIn className="i" />;
    case "review":
      return <I of={IconEyeCheck} />;
    case "sent-back":
      return <SpotBack className="i" />;
    case "stopped":
    case "failed":
      return <I of={IconAlertTriangle} />;
    case "awaiting":
      return <I of={IconHourglassEmpty} />;
    case "running":
    case "in-progress":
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
    <span
      className={`state ${LOOKS[kind] ?? kind}`}
      data-kind={kind}
      role="img"
      aria-label={name}
      title={name}
    >
      <Inside kind={kind} />
    </span>
  );
}
