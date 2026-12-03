import type { TaskStatus } from "@spot/core";
import {
  IconAlertTriangle,
  IconArrowBackUp,
  IconCheck,
  IconHourglassEmpty,
  IconPlayerStopFilled,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { I } from "./Icon.tsx";

/*
 * The small square that says where a task or a run is: a colour and an icon (design section 8,
 * the tables of Dashboard and Sent).
 */

export type Tone = "going" | "you" | "bad" | "ok" | "wait" | "paper";

export function StateTile({
  tone,
  label,
  children,
}: {
  tone: Tone;
  label: string;
  children: ReactNode;
}) {
  return (
    <span className={`state ${tone}`} role="img" aria-label={label} title={label}>
      {children}
    </span>
  );
}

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

/** A sent task's tile, by its status. */
export function TaskTile({ status }: { status: TaskStatus }) {
  switch (status) {
    case "waiting":
      return (
        <StateTile tone="wait" label="waiting">
          <I of={IconHourglassEmpty} />
        </StateTile>
      );
    case "rejected":
      return (
        <StateTile tone="bad" label="sent back">
          <I of={IconArrowBackUp} />
        </StateTile>
      );
    case "running":
      return (
        <StateTile tone="going" label="running">
          <Dots />
        </StateTile>
      );
    case "done":
      return (
        <StateTile tone="ok" label="done">
          <I of={IconCheck} />
        </StateTile>
      );
    case "failed":
      return (
        <StateTile tone="bad" label="failed">
          <I of={IconAlertTriangle} />
        </StateTile>
      );
    case "stopped":
      return (
        <StateTile tone="paper" label="stopped">
          <I of={IconPlayerStopFilled} className="fill" />
        </StateTile>
      );
    case "withdrawn":
      // Sent leaves withdrawn tasks out; the design gives them no tile.
      return null;
  }
}
