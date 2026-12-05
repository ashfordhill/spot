import {
  type ArtifactKindInfo,
  checkedProof,
  type InputKind,
  type Proof,
  Receipt,
  type ReceiptUsage,
} from "@spot/core";
import {
  IconArrowUp,
  IconCheck,
  IconChevronDown,
  IconChevronUp,
  IconCopy,
  IconEdit,
  IconPaperclip,
  IconReceipt,
  IconX,
} from "@tabler/icons-react";
import { Fragment, useEffect, useId, useState } from "react";
import { api } from "../api.ts";
import { useDesk, usePerson } from "../store.ts";
import { duration, money, thousands, when } from "./ago.ts";
import { Badge, type BadgeKind } from "./Badge.tsx";
import { Box } from "./Box.tsx";
import { Face } from "./Face.tsx";
import { I } from "./Icon.tsx";
import { chipOf, type KindChip, KindIcon, proofWords, useKinds } from "./Proofs.tsx";
import { Slip } from "./Slip.tsx";

/*
 * The receipt (units S12 and S17): both people see it once a run has ended, as a pop-up a button
 * opens ("Receipt", on a run's screen and in the box opened from Sent). It is the receipt as data
 * (`GET /api/tasks/:id/receipt`), drawn in two parts: the numbers (what the run took, the
 * artifacts, the files handed back, the cost, the outcome badge and the receiver's note; "In
 * review" while the work waits for its sender's sign-off, unit S22) and "Prompts" (unit S30; "What
 * the agent was given" before): the prompt as sent and as run, then every prompt the receiver sent
 * after it and every other input they gave, in order, each with its time and its words in full (a
 * long one opens with a press). Its head copies the whole of it as JSON.
 *
 * The run's numbers (unit S30): the agent and model, the time worked and from start to end, and
 * one line "Tokens", what the agent read and wrote added up (its title says each); no turns and no
 * follow-ups.
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** What a receipt is made of: a run's, or a task's result. */
export type Bill = {
  title: string;
  startedAt: string;
  endedAt: string | null;
  /** The agent's name as shown; "" when not known (a task ended before results kept it). */
  agent: string;
  model: string | null;
  /** The time worked and the tokens (unit S30: a run's turns are not on the receipt). */
  usage: ReceiptUsage;
  proofs: Proof[];
  costUsd: number | null;
  /** Finished by hand (unit S19): no agent, no run's numbers; what was done is said instead. */
  byHand?: boolean;
  /** What was done, said on a receipt of a task done by hand. */
  summary?: string;
  /** The counts (unit S19): how often the task was sent back. */
  sentBack?: number;
  /** How often its sender returned the work for changes (unit S22). */
  returned?: number;
};

/** A line of the receipt: its words, its value, and what it means when that needs saying. */
export type ReceiptLine = { label: string; value: string; title?: string };

const NONE = "-";

/**
 * The lines between the first two rules, as they read: the run's (a task done by hand has none but
 * "Done by hand"), then the counts.
 */
export function receiptLines(bill: Bill): ReceiptLine[] {
  const counts = countLines(bill);
  if (bill.byHand) return [{ label: "Done by hand", value: "" }, ...counts];
  return [...runLines(bill), ...counts];
}

/**
 * The counts: "Sent back" (unit S19) and "Returned" (unit S22: for changes, after review), each a
 * number; none when not given. (No "Follow-ups" since unit S30: the prompts are listed instead.)
 */
export function countLines(bill: Bill): ReceiptLine[] {
  if (bill.sentBack === undefined) return [];
  return [
    { label: "Sent back", value: thousands(bill.sentBack) },
    { label: "Returned", value: thousands(bill.returned ?? 0) },
  ];
}

/**
 * The "Tokens" line (unit S30): everything the agent read and wrote, added up; its title says
 * each. "-" when the agent reports neither.
 */
export function tokensLine(usage: ReceiptUsage): ReceiptLine {
  const { tokensIn, tokensOut } = usage;
  if (tokensIn === null && tokensOut === null) return { label: "Tokens", value: NONE };
  const said = (count: number | null) => (count === null ? NONE : thousands(count));
  return {
    label: "Tokens",
    value: thousands((tokensIn ?? 0) + (tokensOut ?? 0)),
    title: `Everything the agent read and wrote: ${said(tokensIn)} read, ${said(tokensOut)} written.`,
  };
}

/** What the run took: the agent and model, the times and the tokens. */
function runLines(bill: Bill): ReceiptLine[] {
  const { usage } = bill;
  // Nothing measured at all: the run was kept before Spot measured it (unit S12).
  const measured = usage.workMs > 0 || usage.tokensIn !== null || usage.tokensOut !== null;
  const lines: ReceiptLine[] = [{ label: "Agent", value: bill.agent || NONE }];
  if (bill.model) lines.push({ label: "Model", value: bill.model });
  const span = bill.endedAt ? Date.parse(bill.endedAt) - Date.parse(bill.startedAt) : Number.NaN;
  lines.push(
    { label: "Worked", value: measured ? duration(usage.workMs) : NONE },
    { label: "Start to end", value: Number.isNaN(span) ? NONE : duration(span) },
    tokensLine(usage),
  );
  return lines;
}

/** A line of the receipt for a kind of artifact given. */
export type ProofLine = {
  kind: Proof["kind"];
  chip: KindChip;
  ok: boolean;
  /** Whether anyone checked what held: an email, or a kind with no check, was not (unit S27). */
  checked: boolean;
  words: string;
};

/**
 * One line for each kind of artifact given, in the order given: held when any of it held, with
 * the words of its chip ("Email · sent to Dana" for an email that holds, unit S26).
 */
export function proofLines(proofs: Proof[], kinds: readonly ArtifactKindInfo[]): ProofLine[] {
  const order = [...new Set(proofs.map((proof) => proof.kind))];
  return order.map((kind) => {
    const mine = proofs.filter((proof) => proof.kind === kind);
    const held = mine.find((proof) => proof.ok);
    const chip = chipOf(kind, kinds, ...mine.map((proof) => proof.label));
    return {
      kind,
      chip,
      ok: held !== undefined,
      checked: held ? checkedProof(held) : true,
      words: held ? proofWords(held, chip) : chip.label,
    };
  });
}

/** The files handed back: their ids and names. */
export function handedBack(proofs: Proof[]): { id: string; name: string }[] {
  return proofs
    .filter((proof) => proof.ask === "file" && proof.ok && proof.value !== "")
    .map((proof) => ({ id: proof.value, name: proof.name || "a file" }));
}

/** The cost as the receipt says it: "$0.06" ("<$0.01" under half a cent), "-" when none is given. */
export const costOf = (costUsd: number | null): string =>
  costUsd === null ? NONE : money(costUsd);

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

type NumbersProps = {
  bill: Bill;
  /** The outcome badge beside the cost (Done), and whether it comes down now. */
  badge?: { kind: BadgeKind; lands: boolean; onLanded?: () => void } | null;
  note?: NoteSide | null;
};

function Fact({ label, value, title }: ReceiptLine) {
  return (
    <div className="line" title={title}>
      <span className="k">{label}</span>
      <span className="v">{value}</span>
    </div>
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

/** The numbers: what the run took, the artifacts, the files handed back, the cost and the note. */
export function Numbers({ bill, badge = null, note = null }: NumbersProps) {
  const proofs = proofLines(bill.proofs, useKinds());
  const files = handedBack(bill.proofs);
  return (
    <section className="receipt" aria-label="The numbers">
      <div className="paper">
        <p className="what" title={bill.title}>
          {bill.title}
        </p>
        {bill.endedAt && <div className="when">{when(bill.endedAt, true)}</div>}
        <div className="rule" />
        {receiptLines(bill).map((line) =>
          line.label === "Done by hand" ? (
            <Fragment key={line.label}>
              <div className="line by-hand">
                <span className="k">Done by hand</span>
              </div>
              {bill.summary && <p className="what-done">{bill.summary}</p>}
            </Fragment>
          ) : (
            <Fact key={line.label} {...line} />
          ),
        )}
        {(proofs.length > 0 || files.length > 0) && <div className="rule" />}
        {proofs.map((proof) => {
          const said = `${proof.words}: ${proof.ok ? "held" : "did not hold"}`;
          return (
            <div key={proof.kind} className="line proof">
              <span className="k" title={proof.words}>
                <KindIcon chip={proof.chip} />
                <span className="words">{proof.words}</span>
              </span>
              {proof.ok && !proof.checked ? (
                // Nobody checked it: an email, a kind with no check (units S26, S27).
                <span className="v not-checked">not checked</span>
              ) : (
                <span
                  className={proof.ok ? "v held" : "v unheld"}
                  role="img"
                  aria-label={said}
                  title={said}
                >
                  <I of={proof.ok ? IconCheck : IconX} />
                </span>
              )}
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
          <Fact label="Cost" value={costOf(bill.costUsd)} />
          {badge && <Badge kind={badge.kind} lands={badge.lands} onLanded={badge.onLanded} />}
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
    </section>
  );
}

/** The numbers of the receipt as data. */
export const billOf = (receipt: Receipt): Bill => ({
  title: receipt.task.title,
  startedAt: receipt.startedAt,
  endedAt: receipt.endedAt,
  agent: receipt.agent,
  model: receipt.model,
  usage: receipt.usage,
  proofs: receipt.proofs,
  costUsd: receipt.costUsd,
  byHand: receipt.byHand,
  summary: receipt.summary,
  sentBack: receipt.sentBack,
  returned: receipt.returned,
});

// ── what the agent was given ────────────────────────────────────────────────

/** One entry: its head (the kind in words, the person, the day and time), then the words given. */
export type GivenEntry = {
  key: string;
  head: string;
  by: string;
  at: string;
  /** For an answer, the agent's question, shown dim before it. */
  asked: string | null;
  /** The words as typed, or what was asked for; null when there are none (a stop). */
  text: string | null;
};

const inputHeads: Record<InputKind, string> = {
  message: "Said",
  answer: "Answered",
  allow: "Allowed",
  refuse: "Refused",
  "by-hand": "Accepted by hand",
  stop: "Stopped",
};

/**
 * The entries, in order of time: the prompt as sent and as run (one entry, "Prompt, run as sent",
 * when the receiver ran it as it was sent), then each input. A task done by hand had no run: only
 * the prompt as sent.
 */
export function givenEntries(receipt: Receipt): GivenEntry[] {
  const { sent, run } = receipt.prompts;
  const prompt = (key: string, head: string, given: typeof sent): GivenEntry => ({
    key,
    head,
    by: given.by,
    at: given.at,
    asked: null,
    text: given.text,
  });
  const entries =
    run === null
      ? [prompt("sent", "Prompt as sent", sent)]
      : sent.text === run.text
        ? [prompt("prompt", "Prompt, run as sent", sent)]
        : [prompt("sent", "Prompt as sent", sent), prompt("run", "Prompt as run", run)];
  receipt.inputs.forEach((input, i) => {
    const typed = input.kind === "message" || input.kind === "answer";
    entries.push({
      key: `input-${i}`,
      head: inputHeads[input.kind],
      by: input.by,
      at: input.at,
      asked: input.kind === "answer" ? input.about : null,
      text: input.kind === "stop" ? null : typed ? input.text : input.about,
    });
  });
  return entries;
}

/** About how many characters a line of an entry's well holds, at its narrowest. */
const LINE_CHARS = 48;
/** An entry longer than this many lines shows its first ones, and opens with a press. */
export const LONG_LINES = 12;

/** About how many lines the words take in an entry's well. */
export function linesOf(text: string): number {
  return text
    .split("\n")
    .reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / LINE_CHARS)), 0);
}

/**
 * An entry's words, as typed (unit S30: in full). A long one shows its first lines; a press opens
 * it whole, and another closes it.
 */
function Words({ entry, prompt }: { entry: GivenEntry; prompt: boolean }) {
  const [open, setOpen] = useState(false);
  const text = entry.text ?? "";
  const inside = (
    <>
      {entry.asked !== null && <p className="asked">{entry.asked}</p>}
      {prompt && text.trim() === "" ? <p className="none">No prompt</p> : <p>{text}</p>}
    </>
  );
  const long = linesOf(text) + (entry.asked === null ? 0 : linesOf(entry.asked)) > LONG_LINES;
  if (!long) return <div className="words well">{inside}</div>;
  const said = open ? "Show less" : "Show all of it";
  return (
    <button
      type="button"
      className={open ? "words well long open press" : "words well long press"}
      aria-expanded={open}
      title={said}
      onClick={() => setOpen(!open)}
    >
      {inside}
      <I of={open ? IconChevronUp : IconChevronDown} className="opens" />
    </button>
  );
}

function Entry({ entry, prompt }: { entry: GivenEntry; prompt: boolean }) {
  const person = usePerson(entry.by);
  return (
    <li className="entry">
      <div className="head">
        <span className="kind">{entry.head}</span>
        {person && (
          <span className="by" title={person.name}>
            <Face avatar={person.avatar} tiny />
            <span className="name">{person.name}</span>
          </span>
        )}
        <time dateTime={entry.at}>{when(entry.at, true)}</time>
      </div>
      {entry.text !== null && <Words entry={entry} prompt={prompt} />}
    </li>
  );
}

/**
 * "Prompts" (unit S30; "What the agent was given" before): the prompt as sent and as run, then the
 * prompts sent after it and the other inputs, in order; a dim line when some were not kept. A task
 * done by hand had no agent: what was asked, the prompt as sent.
 */
export function Given({ receipt }: { receipt: Receipt }) {
  const head = useId();
  return (
    <section className="given" aria-labelledby={head}>
      <h3 id={head} className="cap">
        {receipt.byHand ? "What was asked" : "Prompts"}
      </h3>
      <ol className="entries">
        {givenEntries(receipt).map((entry) => (
          <Entry key={entry.key} entry={entry} prompt={!entry.key.startsWith("input-")} />
        ))}
      </ol>
      {receipt.inputsCut && <p className="cut">More than 500 inputs: the rest were not kept.</p>}
    </section>
  );
}

// ── the button and the pop-up ───────────────────────────────────────────────

/** The button that opens the receipt: its icon and the word. */
export function ReceiptButton({ onPress }: { onPress: () => void }) {
  return (
    <button type="button" className="chip press receipt-button" onClick={onPress}>
      <I of={IconReceipt} />
      <span>Receipt</span>
    </button>
  );
}

/** The receipt's JSON as it is copied: indented by two spaces. */
export const receiptJson = (receipt: Receipt): string => JSON.stringify(receipt, null, 2);

/** Who reads the receipt: the receiver, who may write the note, or the sender, who reads it. */
export type Reader =
  | {
      side: "receiver";
      /** The sender's name, for the note's placeholder. */
      to: string;
      /** Saves the note; throws with what went wrong. */
      onSave: (note: string) => Promise<void>;
    }
  | { side: "sender"; from: string };

type ReceiptBoxProps = {
  taskId: string;
  /** null: the note is not shown. */
  reader: Reader | null;
  onClose: () => void;
};

/**
 * The receipt over the screen: a box in the middle on the shade, closed by its button, Escape or
 * the shade. Up to 760px wide and the window less 48px high, its body scrolling; the whole window
 * under 700px. The numbers and what the agent was given stand side by side in a box 640px wide or
 * more, else one under the other.
 */
export function ReceiptBox({ taskId, reader, onClose }: ReceiptBoxProps) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    api.receipt(taskId).then(
      (found) => {
        // Read as the receipt is now (unit S30): one kept with follow-ups and turns, without.
        if (live) setReceipt(Receipt.parse(found));
      },
      (e) => {
        if (live) setError(message(e));
      },
    );
    return () => {
      live = false;
    };
  }, [taskId]);

  // The check shows for a second.
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1000);
    return () => clearTimeout(timer);
  }, [copied]);

  const copy = async () => {
    if (!receipt) return;
    try {
      await navigator.clipboard.writeText(receiptJson(receipt));
      setCopied(true);
    } catch (e) {
      setError(`The receipt could not be copied: ${message(e)}`);
    }
  };

  const note: NoteSide | null =
    receipt && reader
      ? reader.side === "receiver"
        ? {
            side: "receiver",
            to: reader.to,
            note: receipt.note,
            onSave: async (text) => {
              await reader.onSave(text);
              setReceipt((now) => now && { ...now, note: text });
            },
          }
        : { side: "sender", from: reader.from, note: receipt.note }
      : null;
  // Done alone has a badge (unit S21): a stopped or failed run's receipt says how it ended. Done
  // work that waits for its sender's sign-off is "Under review" (unit S22; the words since S31).
  const inReview = useDesk((desk) => desk.tasks[taskId]?.status === "in-review");
  const badge: BadgeKind | null =
    receipt?.status === "done" ? (inReview ? "in-review" : "done") : null;

  return (
    <Box label="Receipt" className="receipt-box" onClose={onClose}>
      <div className="top">
        <h2>Receipt</h2>
        <button
          type="button"
          className="sq small sticker press"
          title="Copy as JSON"
          aria-label="Copy as JSON"
          disabled={!receipt}
          onClick={() => void copy()}
        >
          <I of={copied ? IconCheck : IconCopy} />
        </button>
        <button
          type="button"
          className="sq small sticker press"
          title="Close"
          aria-label="Close"
          onClick={onClose}
        >
          <I of={IconX} />
        </button>
      </div>
      {error && <Slip>{error}</Slip>}
      {receipt && (
        <div className="middle parts">
          <Numbers
            bill={billOf(receipt)}
            badge={badge ? { kind: badge, lands: false } : null}
            note={note}
          />
          <Given receipt={receipt} />
        </div>
      )}
    </Box>
  );
}
