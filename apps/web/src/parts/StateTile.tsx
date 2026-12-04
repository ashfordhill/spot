import type { Need, Run, TaskStatus } from "@spot/core";
import {
  IconAlertTriangle,
  IconCheck,
  IconEdit,
  IconEyeCheck,
  IconHourglassEmpty,
  IconKey,
  IconMessageQuestion,
  IconPaperclip,
  IconPlayerStopFilled,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { SpotBack, SpotForward } from "../icons/index.tsx";
import { I } from "./Icon.tsx";
import { proofChip } from "./Proofs.tsx";

/*
 * The small square that says where a task or a run is: a colour and an icon (design section 8,
 * the tables of Dashboard and Sent).
 */

export type Tone = "going" | "you" | "bad" | "ok" | "wait" | "paper" | "review";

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

/** A task that waits with me (the inbox's "New"): the edit icon on the paper tile. */
export function NewTile() {
  return (
    <StateTile tone="paper" label="new">
      <I of={IconEdit} />
    </StateTile>
  );
}

/** A task sent back (unit S21): the spot-back icon on the paper tile. */
export function SentBackTile() {
  return (
    <StateTile tone="paper" label="sent back">
      <SpotBack className="i" />
    </StateTile>
  );
}

/** A task passed on (unit S21): the spot-forward icon on the paper tile. */
export function ForwardedTile() {
  return (
    <StateTile tone="paper" label="forwarded">
      <SpotForward className="i" />
    </StateTile>
  );
}

/**
 * Work that waits for its sender's review (unit S22): the eye with the check on the sky tile, on
 * the receiver's "In review" card and the sender's "To review" one.
 */
export function ReviewTile() {
  return (
    <StateTile tone="review" label="in review">
      <I of={IconEyeCheck} />
    </StateTile>
  );
}

/** What a running task needs, in words: the code's "proof" is an artifact on the screens. */
const needWords: Record<Need, string> = {
  input: "input",
  permission: "permission",
  proof: "an artifact",
};

/**
 * A sent task's tile, by its status. A running task that needs its receiver says so in its label;
 * it has no spot (unit S21: the spot means "this needs you", and it needs the receiver; S23 fix).
 */
export function TaskTile({ status, needs = null }: { status: TaskStatus; needs?: Need | null }) {
  switch (status) {
    case "waiting":
      return (
        <StateTile tone="wait" label="waiting">
          <I of={IconHourglassEmpty} />
        </StateTile>
      );
    case "rejected":
      return <SentBackTile />;
    case "running":
      return (
        <StateTile tone="going" label={needs ? `running: needs ${needWords[needs]}` : "running"}>
          <Dots />
        </StateTile>
      );
    case "in-review":
      return <ReviewTile />;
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

/** A run's tile, by its state (design section 8, Dashboard). */
export function RunTile({ run }: { run: Pick<Run, "state" | "proofs"> }) {
  switch (run.state) {
    case "running":
      return (
        <StateTile tone="going" label="running">
          <Dots />
        </StateTile>
      );
    case "needs-input":
      return (
        <StateTile tone="you" label="needs input">
          <I of={IconMessageQuestion} />
        </StateTile>
      );
    case "needs-permission":
      return (
        <StateTile tone="you" label="needs permission">
          <I of={IconKey} />
        </StateTile>
      );
    case "needs-proof": {
      // The icon of the artifact that is missing; the paperclip when none was named (unit S22).
      const missing = run.proofs.find((proof) => !proof.ok);
      return (
        <StateTile tone="you" label="needs an artifact">
          <I of={missing ? proofChip(missing.kind).icon : IconPaperclip} />
        </StateTile>
      );
    }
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
    case "done":
      return (
        <StateTile tone="ok" label="done">
          <I of={IconCheck} />
        </StateTile>
      );
  }
}
