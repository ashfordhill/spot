import {
  allowed,
  anyArtifact,
  checked,
  type FileRef,
  type LogLine,
  type Proof,
  type Run,
  type RunState,
  runClock,
  runTile,
  type Task,
  withoutReport,
} from "@spot/core";
import {
  IconArrowLeft,
  IconArrowUp,
  IconCheck,
  IconCoin,
  IconFolder,
  IconKey,
  IconMessageQuestion,
  IconPaperclip,
  IconPlayerStopFilled,
  IconRefresh,
  IconRobot,
  IconX,
} from "@tabler/icons-react";
import { type KeyboardEvent, memo, type ReactNode, useEffect, useRef, useState } from "react";
import { type AcceptInput, api } from "../api.ts";
import { money } from "../parts/ago.ts";
import { Chip } from "../parts/Chip.tsx";
import { Clock } from "../parts/Clock.tsx";
import { Face } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { ProofInside, proofChip, proofHref, proofRows, proofWords } from "../parts/Proofs.tsx";
import { type Reader, ReceiptBox, ReceiptButton } from "../parts/Receipt.tsx";
import { RoundButton } from "../parts/RoundButton.tsx";
import { Slip } from "../parts/Slip.tsx";
import { Slot } from "../parts/Slot.tsx";
import { Tile } from "../parts/StateTile.tsx";
import { useBottom } from "../parts/useBottom.ts";
import { useDesk, usePerson } from "../store.ts";
import { goodLink, goodSentTo } from "../taskbox/TaskBox.tsx";

/*
 * A run (design section 8, "A run"; the mock's screen 4). The bar: back, the state tile, the
 * title, the clock while it runs (unit S21: minutes and seconds since it started, counting), the
 * folder, model and cost chips, the button that opens the receipt once the run has ended (unit
 * S17), the sender's face and stop. The log well, which loads the lines there are and then follows
 * the event stream, keeping to the bottom unless the person has scrolled up. On the right: The
 * Definition of Done with a row for each artifact asked for (the code's proofs); while the run
 * waits for an artifact (unit S22), the row to give one: a link, or a file by the paperclip, then
 * "check again" and "Accept", which is off until an artifact holds, counting the one given here.
 * Then the prompt that was run, the summary when done, the error when failed. At the bottom, the
 * field to say something to the agent; it is hidden on a done run. Work its sender returned for
 * changes asks what they want changed, the field holding their words to send on as they are. Done
 * work that waits for its sender's review says "In review by" them at the head, with the review
 * tile.
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const basename = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;
const over = (state: RunState) => state === "done" || state === "failed" || state === "stopped";

// ── the log ─────────────────────────────────────────────────────────────────

/**
 * One line; drawn once, as a line never changes. The agent's report (`SPOT:` and its fields) is
 * Spot's to read: what it says is shown as the summary, the question or the error.
 */
const Line = memo(function Line({ line }: { line: LogLine }) {
  if (line.kind === "agent") {
    const words = withoutReport(line.text);
    return words.trim() === "" ? null : <div className="agent">{words}</div>;
  }
  if (line.kind === "ask") {
    return (
      <div className="ask">
        <I of={IconMessageQuestion} />
        <span>{line.text}</span>
      </div>
    );
  }
  return <div className={line.kind}>{line.text}</div>;
});

/** The log well. It follows the bottom as lines come, unless the person has scrolled up. */
function Log({ lines, tail, after }: { lines: LogLine[]; tail: ReactNode; after: string }) {
  const { ref, onScroll } = useBottom<HTMLDivElement>(lines, after);
  return (
    <div ref={ref} className="log well" role="log" aria-label="Log" onScroll={onScroll}>
      {lines.map((line) => (
        <Line key={line.seq} line={line} />
      ))}
      {tail}
    </div>
  );
}

/** In needs-permission: what was refused, with ✓ (allow) and ✕ (refuse). */
function Refused({
  run,
  busy,
  onPermit,
}: {
  run: Run;
  busy: boolean;
  onPermit: (allow: boolean) => void;
}) {
  return (
    <div className="ask refused">
      <I of={IconKey} />
      <ul className="denied">
        {run.denied.map((denied, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the same tool may be refused twice.
          <li key={i}>
            <b>{denied.tool}</b> <code>{denied.input}</code>
          </li>
        ))}
      </ul>
      <RoundButton tone="go" label="Allow" disabled={busy} onPress={() => onPermit(true)}>
        <I of={IconCheck} />
      </RoundButton>
      <RoundButton tone="no" label="Refuse" disabled={busy} onPress={() => onPermit(false)}>
        <I of={IconX} />
      </RoundButton>
    </div>
  );
}

// ── the right column ────────────────────────────────────────────────────────

/**
 * One artifact asked for (unit S26): its chip, the same as everywhere a kind is shown, mint when it
 * holds and yellow while missing, and after it its state in a word: "met", "missing", or for an
 * email, which Spot does not check, "not checked". A met one opens in a new tab.
 */
function ProofRow({ proof }: { proof: Proof }) {
  const href = proof.ok ? proofHref(proof) : null;
  const state = !proof.ok ? "missing" : checked(proof.kind) ? "met" : "not checked";
  const tone = proof.ok ? "mint" : "yellow";
  const inside = <ProofInside chip={proofChip(proof.kind)} words={proofWords(proof)} />;
  return (
    <div className="proofrow">
      {href ? (
        <a
          className={`chip ${tone} press`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={proof.value}
        >
          {inside}
        </a>
      ) : (
        <span className={`chip ${tone}`}>{inside}</span>
      )}
      <span className={state === "not checked" ? "not-checked" : "said"}>{state}</span>
    </div>
  );
}

type Moves = {
  busy: boolean;
  check: () => void;
  accept: (given: AcceptInput) => void;
  error: (text: string) => void;
};

/**
 * On a run waiting for an artifact (unit S22): a link, or who an email went to ("Sent to", unit
 * S26), or a file in their place (the paperclip), then "check again" and "Accept". Accept is off
 * until an artifact holds, counting the one given here: a good link or a "Sent to" (not both), a
 * file the hub has. Enter in either field accepts too.
 */
function ArtifactRow({ run, moves }: { run: Run; moves: Moves }) {
  const [link, setLink] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [file, setFile] = useState<{ name: string; ref: FileRef | null } | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const typed = link.trim();
  const to = sentTo.trim();
  const holds = file
    ? file.ref !== null
    : typed !== "" && to !== ""
      ? false
      : typed !== ""
        ? goodLink(typed)
        : to !== ""
          ? goodSentTo(sentTo)
          : anyArtifact(run.proofs);
  const ready = holds && !moves.busy;

  const attach = (chosen: File) => {
    setFile({ name: chosen.name, ref: null });
    api.upload(chosen).then(
      (ref) => setFile((now) => (now && now.ref === null ? { ...now, ref } : now)),
      (e) => {
        setFile(null);
        moves.error(message(e));
      },
    );
  };
  const accept = () => {
    if (!ready) return;
    if (file?.ref) moves.accept({ fileId: file.ref.id });
    else if (typed !== "") moves.accept({ link: typed });
    else if (to !== "") moves.accept({ email: { to } });
    else moves.accept({});
  };
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      accept();
    }
  };

  return (
    <div className="checks hand-row artifact-row">
      {file ? (
        <span className={file.ref ? "in attached" : "in attached pending"} title={file.name}>
          <I of={IconPaperclip} />
          <span className="name">{file.name}</span>
          <button
            type="button"
            className="rm press"
            title={`Take off ${file.name}`}
            aria-label={`Take off ${file.name}`}
            onClick={() => setFile(null)}
          >
            <I of={IconX} />
          </button>
        </span>
      ) : (
        <>
          <input
            className="in"
            type="url"
            placeholder="A link that shows the work"
            aria-label="A link that shows the work"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={enter}
          />
          <input
            className="in sent-to"
            type="text"
            placeholder="Sent to"
            aria-label="Sent to"
            title="Who the email went to"
            value={sentTo}
            maxLength={200}
            onChange={(event) => setSentTo(event.target.value)}
            onKeyDown={enter}
          />
        </>
      )}
      <button
        type="button"
        className="sq small sticker press"
        title="Hand back a file instead"
        aria-label="Hand back a file instead"
        onClick={() => picker.current?.click()}
      >
        <I of={IconPaperclip} />
      </button>
      <input
        ref={picker}
        type="file"
        hidden
        aria-label="A file that shows the work"
        onChange={(event) => {
          const [chosen] = [...(event.target.files ?? [])];
          event.target.value = "";
          if (chosen) attach(chosen);
        }}
      />
      <button
        type="button"
        className="sq small sticker press"
        title="Check again"
        aria-label="Check again"
        disabled={moves.busy}
        onClick={moves.check}
      >
        <I of={IconRefresh} />
      </button>
      <button
        type="button"
        className="sq small sticker press accept"
        title="Accept"
        aria-label="Accept"
        disabled={!ready}
        onClick={accept}
      >
        <I of={IconCheck} />
      </button>
    </div>
  );
}

type SideProps = {
  run: Run;
  task: Task | null;
  moves: Moves;
};

function Side({ run, task, moves }: SideProps) {
  const kinds = task?.done.proofs ?? [...new Set(run.proofs.map((proof) => proof.kind))];
  const rows = proofRows(kinds, run.proofs);
  const prompt = task ? (task.runPrompt ?? task.prompt) : "";
  return (
    <aside className="side">
      <Slot caption="The Definition of Done">
        {task && <p className="text">{task.done.text}</p>}
        {rows.map((proof, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two files handed back are two rows.
          <ProofRow key={`${proof.kind}-${i}`} proof={proof} />
        ))}
        {run.state === "needs-proof" && <ArtifactRow run={run} moves={moves} />}
      </Slot>
      {prompt.trim() !== "" && (
        <Slot caption="Prompt">
          <p className="text">{prompt}</p>
        </Slot>
      )}
      {run.state === "done" && run.summary && (
        <Slot caption="Summary">
          <p className="text">{run.summary}</p>
        </Slot>
      )}
      {run.state === "failed" && run.error && <Slip>{run.error}</Slip>}
    </aside>
  );
}

// ── saying something ────────────────────────────────────────────────────────

type SayProps = {
  busy: boolean;
  onSay: (text: string) => Promise<boolean>;
  /** What the field holds at first: the sender's words, on work they returned for changes. */
  initial?: string;
};

function Say({ busy, onSay, initial = "" }: SayProps) {
  const [text, setText] = useState(initial);
  const send = async () => {
    if (!text.trim() || busy) return;
    if (await onSay(text.trim())) setText("");
  };
  return (
    <div className="say">
      <textarea
        className="field well"
        rows={1}
        placeholder="Say something to the agent"
        aria-label="Say something to the agent"
        value={text}
        maxLength={20000}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          // Enter sends; Shift+Enter makes a new line.
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            void send();
          }
        }}
      />
      <RoundButton tone="go" label="Say" disabled={busy} onPress={() => void send()}>
        <I of={IconArrowUp} />
      </RoundButton>
    </div>
  );
}

// ── the screen ──────────────────────────────────────────────────────────────

const noLines: LogLine[] = [];

export function RunScreen({ id }: { id: string }) {
  const run = useDesk((desk) => desk.runs.find((r) => r.id === id) ?? null);
  const task = useDesk((desk) => (run ? (desk.tasks[run.taskId] ?? null) : null));
  const lines = useDesk((desk) => desk.logs[id] ?? noLines);
  const sender = usePerson(run?.from ?? "");
  const me = useDesk((desk) => desk.state?.me?.id ?? null);
  // The note goes on the task's result, which is its latest run's.
  const latest = useDesk((desk) =>
    run ? desk.runs.find((r) => r.taskId === run.taskId)?.id === run.id : false,
  );
  const myName = useDesk((desk) => desk.state?.me?.name ?? "me");
  const [receipt, setReceipt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // The lines there are; the `log` events add the rest.
  useEffect(() => {
    useDesk
      .getState()
      .loadLog(id)
      .catch((e) => setError(message(e)));
  }, [id]);

  // A run or task the store has not heard of yet is read once.
  const known = run !== null;
  useEffect(() => {
    if (known) return;
    api.run(id).then(
      (found) => useDesk.getState().putRun(found),
      (e) => setError(message(e)),
    );
  }, [id, known]);
  const taskId = run?.taskId ?? null;
  const haveTask = task !== null;
  useEffect(() => {
    if (!taskId || haveTask) return;
    api.task(taskId).then(
      (found) => useDesk.getState().putTask(found),
      (e) => setError(message(e)),
    );
  }, [taskId, haveTask]);

  /**
   * Does one move. The desk answers once the hub is told, so its `run` events can be newer than
   * the run it answers with: that is kept only when no event has changed the run meanwhile.
   */
  const move = async (work: () => Promise<Run | null>): Promise<boolean> => {
    setBusy(true);
    setError(null);
    const current = () => useDesk.getState().runs.find((r) => r.id === id);
    const before = current();
    try {
      const after = await work();
      if (after && current() === before) useDesk.getState().putRun(after);
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  if (!run) return error ? <Slip>{error}</Slip> : null;

  const moves: Moves = {
    busy,
    check: () => void move(() => api.check(run.id)),
    accept: (given) => void move(() => api.accept(run.id, given)),
    error: setError,
  };
  // Done, and waiting for its sender's sign-off (unit S22).
  const inReview = run.state === "done" && task?.status === "in-review";
  // Asked what the sender wants changed (unit S22): the answer field holds their words.
  const back = task?.events.findLast((event) => event.kind === "returned");
  const wanted =
    run.state === "needs-input" && back && run.question?.endsWith(`wants changes: ${back.text}`)
      ? back.text
      : "";
  // My line to the sender, on the receipt: written while the task's result is this run's; read
  // only once the task has moved on.
  const reader: Reader =
    task && me && allowed(task, me, "note")
      ? {
          side: "receiver",
          to: sender?.name ?? "the sender",
          onSave: async (text) => {
            useDesk.getState().putTask(await api.note(task.id, text));
          },
        }
      : { side: "sender", from: myName };

  return (
    <>
      <div className="bar">
        <a href="#/dashboard" className="sq sticker press" title="Back" aria-label="Back">
          <I of={IconArrowLeft} />
        </a>
        <Tile kind={runTile(run, task)} />
        <h2 title={run.title}>{run.title}</h2>
        <div className="run-meta">
          {run.state === "running" && <Clock since={runClock(run, task)} className="chip" />}
          <Chip label={`Folder: ${run.folder}`}>
            <I of={IconFolder} />
            <span>{basename(run.folder)}</span>
          </Chip>
          <Chip label={`Model: ${run.model ?? run.agent}`}>
            <I of={IconRobot} />
            <span>{run.model ?? run.agent}</span>
          </Chip>
          {run.costUsd !== null && (
            <Chip tone="mint" label={`Cost: ${money(run.costUsd)}`}>
              <I of={IconCoin} />
              <span>{money(run.costUsd)}</span>
            </Chip>
          )}
          {/* The receipt is the task's: its latest run's, once that has ended. */}
          {over(run.state) && latest && <ReceiptButton onPress={() => setReceipt(true)} />}
          {sender && (
            <span className="sender" title={inReview ? `In review by ${sender.name}` : sender.name}>
              {inReview && <span className="by">In review by</span>}
              <Face avatar={sender.avatar} small />
              <span className="name">{sender.name}</span>
            </span>
          )}
        </div>
        {!over(run.state) && (
          <button
            type="button"
            className="sq stop sticker press"
            title="Stop"
            aria-label="Stop"
            disabled={busy}
            onClick={() => void move(() => api.stop(run.id))}
          >
            <I of={IconPlayerStopFilled} className="fill" />
          </button>
        )}
      </div>
      <div className="cols">
        <Log
          lines={lines}
          after={run.state}
          tail={
            run.state === "needs-permission" && run.denied.length > 0 ? (
              <Refused
                run={run}
                busy={busy}
                onPermit={(allow) => void move(() => api.permit(run.id, allow))}
              />
            ) : null
          }
        />
        <Side run={run} task={task} moves={moves} />
      </div>
      {error && <Slip>{error}</Slip>}
      {receipt && (
        <ReceiptBox taskId={run.taskId} reader={reader} onClose={() => setReceipt(false)} />
      )}
      {run.state !== "done" && (
        <Say
          // The sender's words come into the field once, as the run asks for the change.
          key={wanted}
          initial={wanted}
          busy={busy}
          onSay={(text) =>
            move(async () => {
              await api.say(run.id, text);
              return null;
            })
          }
        />
      )}
    </>
  );
}
