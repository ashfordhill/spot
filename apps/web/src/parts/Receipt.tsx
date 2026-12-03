import type { Proof, Usage } from "@spot/core";
import { IconArrowUp, IconCheck, IconEdit, IconPaperclip, IconX } from "@tabler/icons-react";
import { useState } from "react";
import { api } from "../api.ts";
import { dayAndTime, duration, thousands } from "./ago.ts";
import { I } from "./Icon.tsx";
import { proofChip, proofChips } from "./Proofs.tsx";
import { Stamp } from "./Stamp.tsx";

/*
 * The receipt (design section 8): what a run took, handed back as a paper slip like a till's, the
 * same for both people once the run has ended (done, failed or stopped). Mono lines, a label on
 * the left and a value on the right with a dotted leader between; dashed rules; the proofs and the
 * files handed back; the cost; the receiver's one line to the sender. The ink outline runs down
 * its sides and along its zigzag bottom edge (an SVG). A done one has the DONE stamp beside its
 * cost.
 */

/** What a receipt is made of: a run's, or a task's result. */
export type Bill = {
  title: string;
  startedAt: string;
  endedAt: string | null;
  /** The agent's name as shown; "" when not known (a task ended before results kept it). */
  agent: string;
  model: string | null;
  usage: Usage;
  proofs: Proof[];
  costUsd: number | null;
};

export type ReceiptLine = { label: string; value: string };

const NONE = "-";

/** The lines between the first two rules, as they read. */
export function receiptLines(bill: Bill): ReceiptLine[] {
  const { usage } = bill;
  // A run always has a turn: none means the run was kept before Spot measured it.
  const measured = usage.turns > 0;
  const lines: ReceiptLine[] = [{ label: "Agent", value: bill.agent || NONE }];
  if (bill.model) lines.push({ label: "Model", value: bill.model });
  const span = bill.endedAt ? Date.parse(bill.endedAt) - Date.parse(bill.startedAt) : Number.NaN;
  lines.push(
    { label: "Worked", value: measured ? duration(usage.workMs) : NONE },
    { label: "Start to end", value: Number.isNaN(span) ? NONE : duration(span) },
    { label: "Turns", value: measured ? thousands(usage.turns) : NONE },
    { label: "Tokens in", value: usage.tokensIn === null ? NONE : thousands(usage.tokensIn) },
    { label: "Tokens out", value: usage.tokensOut === null ? NONE : thousands(usage.tokensOut) },
  );
  return lines;
}

/** One line for each kind of proof given, in the chips' order: held when any of that kind held. */
export function proofLines(proofs: Proof[]): { kind: Proof["kind"]; ok: boolean }[] {
  return proofChips
    .filter((chip) => proofs.some((proof) => proof.kind === chip.kind))
    .map((chip) => ({
      kind: chip.kind,
      ok: proofs.some((proof) => proof.kind === chip.kind && proof.ok),
    }));
}

/** The files handed back: their ids and names. */
export function handedBack(proofs: Proof[]): { id: string; name: string }[] {
  return proofs
    .filter((proof) => proof.kind === "file" && proof.ok && proof.value !== "")
    .map((proof) => ({ id: proof.value, name: proof.name || "a file" }));
}

/** The cost as the receipt says it: "$0.06", or "-" when the agent gives none. */
export const costOf = (costUsd: number | null): string =>
  costUsd === null ? NONE : `$${costUsd.toFixed(2)}`;

/** The receipt's note: the receiver may write it, the sender reads it. */
export type NoteSide =
  | {
      side: "receiver";
      /** The sender's name, for the field's placeholder. */
      to: string;
      note: string;
      /** Saves the note; throws with what went wrong. */
      onSave: (note: string) => Promise<void>;
    }
  | { side: "sender"; from: string; note: string };

type ReceiptProps = {
  bill: Bill;
  /** The DONE stamp beside the cost, and whether it comes down now. */
  stamp?: { lands: boolean; onLanded?: () => void } | null;
  note?: NoteSide | null;
};

function Leader({ label, value }: ReceiptLine) {
  return (
    <div className="line">
      <span className="k">{label}</span>
      <span className="lead" />
      <span className="v">{value}</span>
    </div>
  );
}

/** The bottom edge: teeth whose ink outline follows them; stretched to the slip's width. */
const TEETH = 20;
const TOOTH = 12;
const zigzag = (() => {
  const points = ["0 0", "0 10"];
  for (let i = 0; i < TEETH; i++)
    points.push(`${i * TOOTH + TOOTH / 2} 2`, `${(i + 1) * TOOTH} 10`);
  points.push(`${TEETH * TOOTH} 0`);
  return `M${points.join(" L")}`;
})();

function Edge() {
  return (
    <svg
      className="edge"
      viewBox={`0 0 ${TEETH * TOOTH} 11`}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path className="sheet" d={`${zigzag} Z`} />
      <path className="rim" d={zigzag} />
    </svg>
  );
}

/** The receiver's field, or their note with the edit tile. */
function Write({ to, note, onSave }: Extract<NoteSide, { side: "receiver" }>) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(note);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (note !== "" && !editing) {
    return (
      <div className="said">
        <p>{note}</p>
        <button
          type="button"
          className="sq small sticker press"
          title="Change the note"
          aria-label="Change the note"
          onClick={() => {
            setText(note);
            setError(null);
            setEditing(true);
          }}
        >
          <I of={IconEdit} />
        </button>
      </div>
    );
  }

  const changed = text.trim() !== note;
  const save = async () => {
    if (!changed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSave(text.trim());
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };
  const label = `A line for ${to}`;
  return (
    <>
      <div className="write">
        <input
          className="in"
          type="text"
          placeholder={label}
          aria-label={label}
          value={text}
          maxLength={200}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void save();
            } else if (event.key === "Escape" && note !== "") {
              // Back to the note as it was; the box (if any) stays open.
              event.stopPropagation();
              setEditing(false);
            }
          }}
        />
        <button
          type="button"
          className="round go sticker press tiny"
          title="Save the note"
          aria-label="Save the note"
          disabled={!changed || busy}
          onClick={() => void save()}
        >
          <I of={IconArrowUp} />
        </button>
      </div>
      {error && (
        <p className="slip bad" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

export function Receipt({ bill, stamp = null, note = null }: ReceiptProps) {
  const proofs = proofLines(bill.proofs);
  const files = handedBack(bill.proofs);
  return (
    <section className="receipt" aria-label="Receipt">
      <div className="paper">
        <p className="what" title={bill.title}>
          {bill.title}
        </p>
        {bill.endedAt && <div className="when">{dayAndTime(bill.endedAt)}</div>}
        <div className="rule" />
        {receiptLines(bill).map((line) => (
          <Leader key={line.label} {...line} />
        ))}
        {(proofs.length > 0 || files.length > 0) && <div className="rule" />}
        {proofs.map((proof) => {
          const chip = proofChip(proof.kind);
          const said = `${chip.label}: ${proof.ok ? "held" : "did not hold"}`;
          return (
            <div key={proof.kind} className="line proof">
              <span className="k">
                <I of={chip.icon} />
                {chip.label}
              </span>
              <span className="lead" />
              <span className="v" role="img" aria-label={said} title={said}>
                <I of={proof.ok ? IconCheck : IconX} />
              </span>
            </div>
          );
        })}
        {files.map((file) => (
          <a
            key={file.id}
            className="line handed"
            href={api.fileUrl(file.id)}
            target="_blank"
            rel="noopener noreferrer"
            title={file.name}
          >
            <span className="k">
              <I of={IconPaperclip} />
              <span>{file.name}</span>
            </span>
          </a>
        ))}
        <div className="rule" />
        <div className="total">
          <Leader label="Cost" value={costOf(bill.costUsd)} />
          {stamp && <Stamp kind="done" lands={stamp.lands} onLanded={stamp.onLanded} />}
        </div>
        {note?.side === "receiver" && <Write {...note} />}
        {note?.side === "sender" && note.note !== "" && (
          <>
            <span className="by">from {note.from}</span>
            <div className="said">
              <p>{note.note}</p>
            </div>
          </>
        )}
      </div>
      <Edge />
    </section>
  );
}
