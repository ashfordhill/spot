import {
  allowed,
  anyArtifact,
  called,
  checkedProof,
  type FileRef,
  heldFile,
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
  IconArrowDown,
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
import {
  type KeyboardEvent,
  memo,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
  useState,
} from "react";
import { type AcceptInput, api } from "../api.ts";
import { money, when } from "../parts/ago.ts";
import { Chip } from "../parts/Chip.tsx";
import { Clock } from "../parts/Clock.tsx";
import { Face } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { WayFaces } from "../parts/Lanes.tsx";
import { useWay } from "../parts/Passed.tsx";
import {
  askedChips,
  FileChip,
  InstallButton,
  ProofInside,
  proofHref,
  proofRows,
  proofTitle,
  proofWords,
  Requested,
  toInstall,
  UNKNOWN_KIND,
  useChip,
  useHandFields,
  useKinds,
} from "../parts/Proofs.tsx";
import { type Reader, ReceiptBox, ReceiptButton } from "../parts/Receipt.tsx";
import { RoundButton } from "../parts/RoundButton.tsx";
import { Slip } from "../parts/Slip.tsx";
import { Slot } from "../parts/Slot.tsx";
import { Tile } from "../parts/StateTile.tsx";
import { useBottom } from "../parts/useBottom.ts";
import { useDesk, usePerson } from "../store.ts";
import { goodLink, goodText } from "../taskbox/TaskBox.tsx";

/*
 * A run (design section 8, "A run"; the mock's screen 4). The bar: back, the state tile, the
 * title, the clock while it runs (unit S21: minutes and seconds since it started, counting), the
 * folder, model and cost chips, the button that opens the receipt once the run has ended (unit
 * S17), the sender's face (the way it came in faces, on a Spot that was passed on: unit S40) and
 * stop. The log well, which loads the lines there are and then follows
 * the event stream, keeping to the bottom unless the person has scrolled up. On the right: The
 * Definition of Done with a row for each artifact asked for (the code's proofs); while the run
 * waits for an artifact (unit S22), the row to give one: a link, or a file by the paperclip, then
 * "check again" and "Accept", which is off until an artifact holds, counting the one given here.
 * Then the prompt that was run, the summary when done, the error when failed. At the bottom, the
 * field to say something to the agent; it is hidden on a done run. Work its sender returned for
 * changes asks what they want changed, the field holding their words to send on as they are. Done
 * work that waits for its sender's review says "Under review by" them at the head (unit S31).
 *
 * Unit S31: The Definition of Done ends with "Needs:" (unit S38; "Requested artifact:" before) and the chips of what the task
 * asks for, as a row of In shows them. A run whose agent is done and handed back a file waits for
 * my own look (needs-look): the Review tile, "Look at what the agent made" under the title, the
 * files it made as chips to open ("Kept under Artifacts."), and two buttons: "Accept" (the main
 * one: the task goes on as it would have at the run's end) and "Ask for changes", which opens the
 * field at the foot; what is typed there goes to the agent in the same session, and it runs again.
 *
 * Unit S30: what I sent is set in the type the agent's words are, in its bubble. Under The
 * Definition of Done and the prompt (and the summary or the error), "Your prompts": what I sent
 * the agent in this run after its first prompt, newest last, each a small bubble at the right with
 * its first lines and its time; nothing until the first. It takes the room left in the side and
 * scrolls by itself, keeping the newest in view. Pressing one scrolls the conversation to it and
 * marks it for a moment. Scrolled up by more than a third of its height, the conversation has a
 * round "Jump to the latest" at its foot; what comes meanwhile does not pull the view down, and
 * the button carries a small dot.
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));
const basename = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;
const over = (state: RunState) => state === "done" || state === "failed" || state === "stopped";

// ── the log ─────────────────────────────────────────────────────────────────

/**
 * One line; drawn once, as a line never changes. The agent's report (`SPOT:` and its fields) is
 * Spot's to read: what it says is shown as the summary, the question or the error. What I said
 * carries its place in the log, so a prompt pressed on the side finds it.
 */
const Line = memo(function Line({ line }: { line: LogLine }) {
  if (line.kind === "me") {
    return (
      <div className="me" data-seq={line.seq}>
        {line.text}
      </div>
    );
  }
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

type LogProps = {
  lines: LogLine[];
  tail: ReactNode;
  after: string;
  /** The conversation's frame: a prompt pressed on the side is looked for in it. */
  frame: RefObject<HTMLDivElement | null>;
};

/**
 * The log well. It follows the bottom as lines come, unless the person has scrolled up; scrolled
 * up by more than a third of its height, "Jump to the latest" shows at its foot (unit S30), with a
 * small dot once something has come since.
 */
function Log({ lines, tail, after, frame }: LogProps) {
  const { ref, onScroll, away, fresh, toEnd } = useBottom<HTMLDivElement>(lines, after);
  return (
    <div className="convo" ref={frame}>
      <div ref={ref} className="log well" role="log" aria-label="Log" onScroll={onScroll}>
        {lines.map((line) => (
          <Line key={line.seq} line={line} />
        ))}
        {tail}
      </div>
      {away && (
        <button
          type="button"
          className="jump press"
          title="Jump to the latest"
          aria-label="Jump to the latest"
          onClick={toEnd}
        >
          <I of={IconArrowDown} />
          {fresh && <span className="new" role="img" aria-label="Something new" />}
        </button>
      )}
    </div>
  );
}

/** How long a prompt pressed on the side stays marked in the conversation (ms). */
export const MARK_MS = 1600;

/**
 * Scrolls the conversation to what I said at `seq` and marks it for a moment: a thin accent
 * outline that fades.
 */
function goTo(frame: HTMLElement | null, seq: number) {
  const said = frame?.querySelector<HTMLElement>(`.log [data-seq="${seq}"]`);
  if (!said) return;
  said.scrollIntoView?.({ block: "center" });
  said.classList.remove("lit");
  // Read once, so the mark starts again on a second press.
  void said.offsetWidth;
  said.classList.add("lit");
  window.setTimeout(() => said.classList.remove("lit"), MARK_MS);
}

/**
 * What I sent the agent in this run after its first prompt (unit S30): each thing said while it
 * worked or to start it again, each answer to its question, each change its sender asked for
 * passed on; newest last. Nothing at all until the first. It scrolls by itself, keeping the newest
 * in view as one is added; pressing one goes to it in the conversation.
 */
function Prompts({ lines, onGo }: { lines: LogLine[]; onGo: (seq: number) => void }) {
  const said = lines.filter((line) => line.kind === "me");
  const { ref, onScroll } = useBottom<HTMLOListElement>(said.length);
  if (said.length === 0) return null;
  return (
    <section className="prompts" aria-label="Your prompts">
      <h3 className="cap">Your prompts</h3>
      <ol ref={ref} className="said-list" onScroll={onScroll}>
        {said.map((line) => (
          <li key={line.seq}>
            <button
              type="button"
              className="said-bubble press"
              title="Go to it in the conversation"
              onClick={() => onGo(line.seq)}
            >
              <span className="words">{line.text}</span>
              <time dateTime={line.at}>{when(line.at)}</time>
            </button>
          </li>
        ))}
      </ol>
    </section>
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
 * One artifact asked for (unit S26): its chip, the same as everywhere a kind is shown (neutral, its
 * kind's colour on its square since unit S38), and after it its state in a word: "met", "missing", or for one
 * nobody checked (an email; a kind with no check, or whose check failed; unit S27) "not checked";
 * a check's note is its title. A kind this desk does not have is dim, and "not checked". A met one
 * opens in a new tab.
 */
function ProofRow({ proof }: { proof: Proof }) {
  const chip = useChip(proof.kind, proof.label);
  const href = proof.ok ? proofHref(proof, chip) : null;
  // What was checked stays so: a kind whose extension was switched off since is still "met" (S29's
  // review); one nobody can check now, and not held, is "not checked".
  const state = proof.ok
    ? checkedProof(proof)
      ? "met"
      : "not checked"
    : chip.known
      ? "missing"
      : "not checked";
  // The chip neutral, its kind's colour on its square (unit S38; mint or yellow before): its state
  // is the word beside it.
  const tone = chip.known ? "kind" : "kind unknown";
  const inside = <ProofInside chip={chip} words={proofWords(proof, chip)} />;
  return (
    <div className="proofrow">
      {href ? (
        <a
          className={`chip ${tone} press`}
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          title={proofTitle(proof, chip)}
        >
          {inside}
        </a>
      ) : (
        <span
          className={`chip ${tone}`}
          title={!chip.known ? UNKNOWN_KIND : proof.value ? proofTitle(proof, chip) : undefined}
        >
          {inside}
        </span>
      )}
      <span
        className={state === "not checked" ? "not-checked" : "said"}
        title={proof.note ?? undefined}
      >
        {state}
      </span>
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
 * On a run waiting for an artifact (unit S22): a link, or a line of text (an email's "Sent to",
 * unit S26), or a file in their place (the paperclip), then "check again" and "Accept". Each field
 * is drawn from the kind it is for (unit S27): its words are the kind's hint (the link's are "A link
 * that shows the work" unless the task asks for a kind of link of its own); the text field and the
 * paperclip show only when the desk has a kind of that form. Accept is off until an artifact
 * holds, counting the one given here: a good link or line of text (not both), a file the hub has.
 * Enter in either field accepts too.
 */
function ArtifactRow({ run, task, moves }: { run: Run; task: Task | null; moves: Moves }) {
  const fields = useHandFields(task?.done ?? null, run.proofs);
  const linkWords =
    fields.link && task?.done.proofs.includes(fields.link.id)
      ? fields.link.hint
      : "A link that shows the work";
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
          ? goodText(sentTo)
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
    else if (to !== "") moves.accept({ text: to });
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
            placeholder={linkWords}
            aria-label={linkWords}
            value={link}
            onChange={(event) => setLink(event.target.value)}
            onKeyDown={enter}
          />
          {fields.text && (
            <input
              className="in sent-to"
              type="text"
              placeholder={fields.text.hint}
              aria-label={fields.text.hint}
              title={`${fields.text.label} · ${fields.text.hint}`}
              value={sentTo}
              maxLength={500}
              onChange={(event) => setSentTo(event.target.value)}
              onKeyDown={enter}
            />
          )}
        </>
      )}
      {fields.file && (
        <button
          type="button"
          className="sq small sticker press"
          title="Hand back a file instead"
          aria-label="Hand back a file instead"
          onClick={() => picker.current?.click()}
        >
          <I of={IconPaperclip} />
        </button>
      )}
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
  /** The run's log: what I said in it is listed under the cards. */
  lines: LogLine[];
  onGo: (seq: number) => void;
};

function Side({ run, task, moves, lines, onGo }: SideProps) {
  const done = task?.done ?? { proofs: [...new Set(run.proofs.map((proof) => proof.kind))] };
  const rows = proofRows(done, run.proofs);
  // A kind of an extension Spot ships that this desk does not have: one press installs it.
  const install = toInstall(
    askedChips(done, useKinds()),
    useDesk((desk) => desk.extensions),
  );
  const prompt = task ? (task.runPrompt ?? task.prompt) : "";
  return (
    <aside className="side">
      <Slot caption="The Definition of Done">
        {task && <p className="text">{task.done.text}</p>}
        {rows.map((proof, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two files handed back are two rows.
          <ProofRow key={`${proof.kind}-${i}`} proof={proof} />
        ))}
        {install.length > 0 && (
          <div className="install-row">
            {install.map((extension) => (
              <InstallButton key={extension.id} extension={extension} />
            ))}
          </div>
        )}
        {run.state === "needs-proof" && <ArtifactRow run={run} task={task} moves={moves} />}
        {task && <Requested done={task.done} />}
      </Slot>
      {prompt.trim() !== "" && (
        <Slot caption="Prompt">
          <p className="text">{prompt}</p>
        </Slot>
      )}
      {(run.state === "done" || run.state === "needs-look") && run.summary && (
        <Slot caption="Summary">
          <p className="text">{run.summary}</p>
        </Slot>
      )}
      {run.state === "failed" && run.error && <Slip>{run.error}</Slip>}
      <Prompts lines={lines} onGo={onGo} />
    </aside>
  );
}

// ── saying something ────────────────────────────────────────────────────────

type SayProps = {
  busy: boolean;
  onSay: (text: string) => Promise<boolean>;
  /** What the field holds at first: the sender's words, on work they returned for changes. */
  initial?: string;
  /** The field's words: "Say something to the agent", or what changes I ask for. */
  words?: string;
  /** Takes the cursor at once (the field "Ask for changes" opens). */
  focus?: boolean;
};

function Say({
  busy,
  onSay,
  initial = "",
  words = "Say something to the agent",
  focus = false,
}: SayProps) {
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
        placeholder={words}
        aria-label={words}
        // biome-ignore lint/a11y/noAutofocus: "Ask for changes" opens the field to write in.
        autoFocus={focus}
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
  // A Spot that was passed on: the way it came, in faces, in the sender's place (unit S40).
  const way = useWay(task);
  // Me, as a screen names me (unit S37): "you" in the receipt's words.
  const mine = usePerson(me ?? "");
  const [receipt, setReceipt] = useState(false);
  // "Ask for changes" pressed: the field at the foot is open for what should change.
  const [asking, setAsking] = useState(false);
  // The field closes once the run goes on: a later look starts with it closed.
  const state = run?.state;
  useEffect(() => {
    if (state !== "needs-look") setAsking(false);
  }, [state]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const frame = useRef<HTMLDivElement>(null);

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
  // My agent is done and made files, for my own look (unit S31).
  const looking = run.state === "needs-look";
  const made = run.proofs.filter(heldFile);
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
          to: called(sender, me, true) || "the sender",
          onSave: async (text) => {
            useDesk.getState().putTask(await api.note(task.id, text));
          },
        }
      : { side: "sender", from: called(mine, me, true) || "you" };

  return (
    <>
      <div className={looking ? "bar looking" : "bar"}>
        <a href="#/dashboard" className="sq sticker press" title="Back" aria-label="Back">
          <I of={IconArrowLeft} />
        </a>
        <Tile kind={runTile(run)} />
        <div className="run-title">
          <h2 title={run.title}>{run.title}</h2>
          {looking && <p className="look-line">Look at what the agent made</p>}
        </div>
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
          {way && !inReview ? (
            <WayFaces way={way} large />
          ) : (
            sender && (
              <span
                className="sender"
                title={inReview ? `Under review by ${called(sender, me, true)}` : sender.name}
              >
                {inReview && <span className="by">Under review by</span>}
                <Face avatar={sender.avatar} small />
                <span className="name">{sender.name}</span>
              </span>
            )
          )}
        </div>
        {looking && (
          <div className="look-buttons">
            <button
              type="button"
              className="btn press"
              aria-expanded={asking}
              disabled={busy}
              onClick={() => setAsking(true)}
            >
              Ask for changes
            </button>
            <button
              type="button"
              className="btn primary press"
              disabled={busy}
              onClick={() => void move(() => api.accept(run.id, {}))}
            >
              Accept
            </button>
          </div>
        )}
        {/* Waiting for my look, the agent has stopped: Accept or Ask for changes, nothing to stop. */}
        {!over(run.state) && !looking && (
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
      {looking && (
        <section className="made" aria-label="The agent made">
          <span className="cap">The agent made:</span>
          {made.map((proof) => (
            <FileChip key={proof.value} proof={proof} />
          ))}
          <span className="kept">Kept under Artifacts.</span>
        </section>
      )}
      <div className="cols">
        {/* The conversation, and the field under it; the side runs down to the foot. */}
        <div className="thread">
          <Log
            lines={lines}
            after={run.state}
            frame={frame}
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
          {error && <Slip>{error}</Slip>}
          {run.state !== "done" && (!looking || asking) && (
            <Say
              // The sender's words come into the field once, as the run asks for the change.
              key={looking ? "changes" : wanted}
              initial={looking ? "" : wanted}
              words={looking ? "What should the agent change?" : undefined}
              focus={looking}
              busy={busy}
              onSay={(text) =>
                move(async () => {
                  await api.say(run.id, text);
                  return null;
                })
              }
            />
          )}
        </div>
        <Side
          run={run}
          task={task}
          moves={moves}
          lines={lines}
          onGo={(seq) => goTo(frame.current, seq)}
        />
      </div>
      {receipt && (
        <ReceiptBox taskId={run.taskId} reader={reader} onClose={() => setReceipt(false)} />
      )}
    </>
  );
}
