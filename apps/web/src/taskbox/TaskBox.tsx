import {
  type AgentInfo,
  type AskLine,
  called,
  type DefinitionOfDone,
  type FileRef,
  GivenText,
  Link,
  lastReturn,
  type Permission,
  type Person,
  type Settings,
  type Task,
  YOU,
} from "@spot/core";
import {
  IconArrowBarToLeft,
  IconArrowUp,
  IconBolt,
  IconCheck,
  IconFolder,
  IconLock,
  IconMessageQuestion,
  IconPaperclip,
  IconPencil,
  IconPlayerPlayFilled,
  IconRobot,
  IconTrash,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react";
import { type KeyboardEvent, useEffect, useRef, useState } from "react";
import { api, type ByHandInput, type ReviseInput } from "../api.ts";
import { Restore, SpotBack, SpotForward } from "../icons/index.tsx";
import { Box } from "../parts/Box.tsx";
import { Chip } from "../parts/Chip.tsx";
import { AddDiamond, Diamond } from "../parts/Diamond.tsx";
import { Dots } from "../parts/Dots.tsx";
import { Face, Who, you } from "../parts/Face.tsx";
import { FolderPicker } from "../parts/FolderPicker.tsx";
import { I } from "../parts/Icon.tsx";
import { passTargets, usePeople, Via } from "../parts/Passed.tsx";
import { ArtifactPicker, ProofLink, Requested, useHandFields } from "../parts/Proofs.tsx";
import { ReceiptBox, ReceiptButton } from "../parts/Receipt.tsx";
import { RoundButton } from "../parts/RoundButton.tsx";
import { Slip } from "../parts/Slip.tsx";
import { Slot } from "../parts/Slot.tsx";
import { useBottom } from "../parts/useBottom.ts";
import { useRestore, useRestoreWords } from "../sent/Bin.tsx";
import { useDesk, usePerson } from "../store.ts";

/*
 * The task box (design section 8): one box, five uses.
 *   receive: from an inbox card. The prompt can be edited; run it, send it back with a reason, or
 *            pass it on to someone else. The ask panel, attached to its right edge, asks my own
 *            agent about the task.
 *            Work its sender returned for changes after I did it by hand (unit S22) says so above
 *            The Definition of Done: "<sender> wants changes: <reason>".
 *   compose: from "Send a Spot" at the head of the menu (unit S30), with that heading, over
 *            whatever screen is open. Everything can be written; ▶ sends it. At the foot, the
 *            last thing above the buttons, the switch "Review before done" (unit S22), off; for a
 *            task to myself it stays where it is, off, dim and fixed: "Not for a Spot to
 *            yourself." (unit S30), so choosing "You" or anyone else moves nothing.
 *   revise:  from a sent-back card in the inbox. The reason at the top; everything can be edited,
 *            the switch too; the bin withdraws it (to the bin on Sent, unit S30), ▶ sends it
 *            again.
 *   look:    from any other card on Sent. Read-only: the prompt as run; once its run has ended
 *            (done, failed or stopped) the summary, with the button that opens the receipt beside
 *            its heading (unit S17); the bin withdraws it while it waits. Opened from a bin (Out's,
 *            or In's for a Spot of my own, unit S36), Restore takes it back to where it was.
 *   review:  from a card to review (unit S22). As look draws a done task, with every artifact
 *            (each opens); then "Sign off", and "Send back", which opens "What should change?"
 *            and sends once it has words.
 * Every use but compose shows, after the person, who passed the task on ("via" and their faces).
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export { toggleProof } from "../parts/Proofs.tsx";

// ── Parts every use shares ──────────────────────────────────────────────────

type TopProps = { title: string; word: string; person: Person | null; via: string[] };

function Top({ title, word, person, via }: TopProps) {
  return (
    <div className="top">
      <h2>{title}</h2>
      {/* The person and who it went through stay together: under a long title, on a line of their own. */}
      <div className="whom">
        <span className="from">{word}</span>
        <Who person={person} />
        <Via via={via} />
      </div>
    </div>
  );
}

function Attachments({ files }: { files: FileRef[] }) {
  if (files.length === 0) return null;
  return (
    <Slot caption="Attachments">
      <div className="files">
        {files.map((file) => (
          <Diamond key={file.id} file={file} />
        ))}
      </div>
    </Slot>
  );
}

/**
 * The Definition of Done, read: its text, then the kinds of artifact it asks for (unit S26), with
 * "Install <name>" for a kind of an extension Spot ships that this desk does not have (unit S27).
 */
function Done({ done }: { done: DefinitionOfDone }) {
  return (
    <Slot caption="The Definition of Done">
      <p className="text">{done.text}</p>
      <Requested done={done} install />
    </Slot>
  );
}

/**
 * The box for a new Spot, and the menu's head that opens it: their heading, title and label (unit
 * S30; unit S33: what is sent is "a Spot").
 */
export const SEND = "Send a Spot";

/** The switch's dim line for a Spot to myself (unit S30; unit S33: "Spot"). */
export const NOT_FOR_ME = "Not for a Spot to yourself.";

/**
 * Review before done (unit S22): the switch at the foot of the box (unit S30), off at first. On,
 * the work waits for my sign-off before it counts as done. The words press it too. For a task to
 * myself (`mine`) it stays where it is, off and dim, and cannot be turned on.
 */
function ReviewSwitch({
  on,
  onChange,
  mine = false,
}: {
  on: boolean;
  onChange: (on: boolean) => void;
  mine?: boolean;
}) {
  const shown = on && !mine;
  const flip = mine ? undefined : () => onChange(!on);
  return (
    <div className={mine ? "review-switch fixed" : "review-switch"}>
      <button
        type="button"
        role="switch"
        aria-checked={shown}
        className={shown ? "switch on" : "switch"}
        title={
          mine
            ? `Review before done: ${NOT_FOR_ME.toLowerCase()}`
            : shown
              ? "Review before done: on"
              : "Review before done: off"
        }
        aria-label="Review before done"
        disabled={mine}
        onClick={flip}
      >
        <span className="knob" />
      </button>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: the switch beside is the control; its words take the mouse too. */}
      <span className="words" onClick={flip}>
        <span className="name">Review before done</span>
        <span className="hint">{mine ? NOT_FOR_ME : "You sign off before it counts as done."}</span>
      </span>
    </div>
  );
}

/** Work returned for changes (unit S22): "<sender> wants changes: <reason>". */
export const wantsChanges = (name: string, reason: string): string =>
  `${name} ${name === YOU ? "want" : "wants"} changes: ${reason}`;

// ── the ask panel ───────────────────────────────────────────────────────────

const noAsks: AskLine[] = [];

type AskProps = {
  task: Task;
  folder: string;
  agent: string;
  /** Left out: the saved model. */
  model: { model?: null };
  onUse: (answer: string) => void;
};

/** A second box on the task box's right edge: the transcript in a well, and a field. */
function AskPanel({ task, folder, agent, model, onUse }: AskProps) {
  const lines = useDesk((desk) => desk.asks[task.id] ?? noAsks);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ref, onScroll } = useBottom<HTMLDivElement>(lines);
  const answering = busy || lines.some((line) => line.open);
  // Opened, the panel is for asking: the field takes the caret, and says what it is for.
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);

  useEffect(() => {
    useDesk
      .getState()
      .loadAsks(task.id)
      .catch((e) => setError(message(e)));
  }, [task.id]);

  const ask = async () => {
    const question = text.trim();
    if (!question || answering) return;
    setBusy(true);
    setError(null);
    try {
      await api.ask(task.id, { text: question, folder, agent, ...model });
      setText("");
    } catch (e) {
      setError(message(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="asker sticker" aria-label="Ask my agent">
      <div
        ref={ref}
        className="talk well"
        role="log"
        aria-label="Asked and answered"
        onScroll={onScroll}
      >
        {lines.map((line) =>
          line.who === "me" ? (
            <p key={line.seq} className="me">
              {line.text}
            </p>
          ) : (
            <div key={line.seq} className="answer">
              {line.text && <p>{line.text}</p>}
              {line.open ? (
                <Dots />
              ) : (
                line.text && (
                  <button
                    type="button"
                    className="use sq small sticker press"
                    title="Use this answer"
                    aria-label="Use this answer"
                    onClick={() => onUse(line.text)}
                  >
                    <I of={IconArrowBarToLeft} />
                  </button>
                )
              )}
            </div>
          ),
        )}
      </div>
      {error && <Slip>{error}</Slip>}
      <div className="say">
        <textarea
          ref={field}
          className="field well"
          rows={1}
          placeholder="Ask my agent about it"
          aria-label="Ask my agent about it"
          value={text}
          maxLength={20000}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              void ask();
            }
          }}
        />
        <RoundButton
          tone="go"
          label="Send the question"
          disabled={answering}
          onPress={() => void ask()}
        >
          <I of={IconArrowUp} />
        </RoundButton>
      </div>
    </section>
  );
}

// ── receive ─────────────────────────────────────────────────────────────────

const permissions: { id: Permission; icon: TablerIcon }[] = [
  { id: "ask", icon: IconLock },
  { id: "edits", icon: IconPencil },
  { id: "full", icon: IconBolt },
];

const basename = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

type PassRowProps = {
  people: Person[];
  onPass: (to: string) => void;
  /** The height of the slot it took the place of, so the box and its buttons stay put. */
  height: number | null;
};

/** Pass to: the faces of everyone who may get the task, each with its name under it. */
function PassRow({ people, onPass, height }: PassRowProps) {
  return (
    <Slot caption="Pass to" className="prompt passing" height={height}>
      <div className="passrow">
        <div className="people">
          {people.map((person) => (
            <button
              key={person.id}
              type="button"
              className="pick"
              title={person.name}
              aria-label={`Pass it to ${person.name}`}
              onClick={() => onPass(person.id)}
            >
              <Face avatar={person.avatar} />
              <span className="name">{person.name}</span>
            </button>
          ))}
        </div>
      </div>
    </Slot>
  );
}

/** Is this a link the hub takes: an http or https address, well formed (unit S19)? */
export const goodLink = (text: string): boolean => Link.safeParse(text).success;

type ByHandProps = {
  /** The Definition of Done: the kinds it asks for say what the fields are for (unit S27). */
  done: DefinitionOfDone;
  /** The height of the slot it took the place of, so the box and its buttons stay put. */
  height: number | null;
  busy: boolean;
  onFinish: (input: ByHandInput) => void;
  onError: (text: string) => void;
};

/** Is this a line of text the hub takes as handed back: one line of 1 to 500 characters (unit S27)? */
export const goodText = (text: string): boolean => GivenText.safeParse(text).success;

/**
 * Done by hand (unit S19): a link to what was done, or a line of text (an email's "Sent to", unit
 * S26), or a file in their place (the paperclip), what was done in a line (optional), and the
 * arrow. Each field is drawn from the kind it is for (unit S27): its words are the kind's hint (the
 * link's are "A link to what you did" unless the task asks for a kind of link of its own); the text
 * field and the paperclip show only when the desk has a kind of that form. The arrow is off until
 * there is one artifact: a file, or a good link or line of text, not both; Enter in any field
 * finishes too.
 */
function ByHandRow({ done, height, busy, onFinish, onError }: ByHandProps) {
  const fields = useHandFields(done, []);
  const linkWords =
    fields.link && done.proofs.includes(fields.link.id)
      ? fields.link.hint
      : "A link to what you did";
  const [link, setLink] = useState("");
  const [sentTo, setSentTo] = useState("");
  const [file, setFile] = useState<{ name: string; ref: FileRef | null } | null>(null);
  const [summary, setSummary] = useState("");
  const picker = useRef<HTMLInputElement>(null);
  const linked = link.trim() !== "";
  const emailed = sentTo.trim() !== "";
  const ready =
    !busy &&
    (file
      ? file.ref !== null
      : linked !== emailed && (linked ? goodLink(link.trim()) : goodText(sentTo)));

  const attach = (chosen: File) => {
    setFile({ name: chosen.name, ref: null });
    api.upload(chosen).then(
      (ref) => setFile((now) => (now && now.ref === null ? { ...now, ref } : now)),
      (e) => {
        setFile(null);
        onError(message(e));
      },
    );
  };
  const finish = () => {
    if (!ready) return;
    const said = summary.trim();
    if (file?.ref) onFinish({ summary: said, fileId: file.ref.id });
    else if (emailed) onFinish({ summary: said, text: sentTo.trim() });
    else onFinish({ summary: said, link: link.trim() });
  };
  const enter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      finish();
    }
  };

  return (
    <Slot caption="Done by hand" className="prompt by-hand" height={height}>
      <div className="hand-row">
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
              // biome-ignore lint/a11y/noAutofocus: the box opened this row for writing in.
              autoFocus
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
            title="Attach a file instead"
            aria-label="Attach a file instead"
            onClick={() => picker.current?.click()}
          >
            <I of={IconPaperclip} />
          </button>
        )}
        <input
          ref={picker}
          type="file"
          hidden
          aria-label="A file that shows what you did"
          onChange={(event) => {
            const [chosen] = [...(event.target.files ?? [])];
            event.target.value = "";
            if (chosen) attach(chosen);
          }}
        />
      </div>
      <div className="hand-row">
        <input
          className="in"
          type="text"
          placeholder="What you did (optional)"
          aria-label="What you did (optional)"
          value={summary}
          maxLength={2000}
          onChange={(event) => setSummary(event.target.value)}
          onKeyDown={enter}
        />
        <RoundButton tone="go" label="Finish by hand" disabled={!ready} onPress={finish}>
          <I of={IconArrowUp} />
        </RoundButton>
      </div>
    </Slot>
  );
}

type DoneFieldProps = {
  text: string;
  proofs: string[];
  /** The labels the task carries, for a kind this desk does not have. */
  labels?: Record<string, string>;
  onText: (text: string) => void;
  onProofs: (proofs: string[]) => void;
  /** Marked: it must be written before the task is run or passed on. */
  needed: boolean;
};

/**
 * The Definition of Done of a task of my own (unit S19): I am its sender, so I may write it here.
 * Empty, it is marked: the task is run or passed on only once it is written.
 */
function DoneField({ text, proofs, labels, onText, onProofs, needed }: DoneFieldProps) {
  return (
    <Slot
      caption={
        <>
          <span>The Definition of Done</span>
          {needed && <span className="hint">needed to run it or pass it on</span>}
        </>
      }
      className={needed ? "done-field needed" : "done-field"}
    >
      <textarea
        className="done"
        aria-label="The Definition of Done"
        aria-invalid={needed || undefined}
        value={text}
        maxLength={2000}
        onChange={(event) => onText(event.target.value)}
      />
      <ArtifactPicker kinds={proofs} labels={labels} onChange={onProofs} />
    </Slot>
  );
}

type ReceiveProps = {
  task: Task;
  onClose: () => void;
  /** Passes the task to this person; the inbox closes the box. Left out: no passing. */
  onPass?: (to: string) => void;
};

/** What the slot under The Definition of Done holds, and what the buttons are about. */
type Mode = "prompt" | "back" | "pass" | "hand" | "remove";

function Receive({ task, onClose, onPass }: ReceiveProps) {
  const me = useDesk((desk) => desk.state?.me?.id);
  // A task of my own (unit S19): no send back (remove instead); its Definition of Done is mine to
  // write, and is needed before it is run or passed on.
  const own = task.from === task.to;
  const sender = you(usePerson(task.from), me);
  const people = usePeople();
  const targets = onPass ? passTargets(task, me, people) : [];
  // Returned for changes after I did it by hand (unit S22): what the sender wants changed.
  const returned = lastReturn(task);
  const [prompt, setPrompt] = useState(task.prompt);
  const [doneText, setDoneText] = useState(task.done.text);
  const [proofs, setProofs] = useState<string[]>(task.done.proofs);
  const written = doneText.trim() !== "";
  const [settings, setSettings] = useState<Settings | null>(null);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [agent, setAgent] = useState<string | null>(null);
  const [permission, setPermission] = useState<Permission>("edits");
  const [folder, setFolder] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState(false);
  // What the slot under The Definition of Done holds: the prompt, Why? (sending it back), the
  // faces to pass it to, or what was done by hand. Each button opens its own and puts the others
  // away. Removing a task of my own asks once, in the buttons' row.
  const [mode, setMode] = useState<Mode>("prompt");
  const back = mode === "back";
  const passing = mode === "pass" && targets.length > 0 && written;
  const hand = mode === "hand";
  const removing = mode === "remove";
  // The row of faces is as tall as the slot it replaces, so the pass button stays under the pointer.
  const shownSlot = useRef<HTMLElement>(null);
  const [slotHeight, setSlotHeight] = useState<number | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([api.settings(), api.agents()]).then(
      ([saved, all]) => {
        if (!live) return;
        const installed = all.filter((a) => a.ok);
        setSettings(saved);
        setAgents(installed);
        setAgent(installed.find((a) => a.id === saved.agent)?.id ?? installed[0]?.id ?? null);
        setPermission(saved.permission);
      },
      (e) => live && setError(message(e)),
    );
    return () => {
      live = false;
    };
  }, []);

  const chosen = agents.find((a) => a.id === agent) ?? null;
  const shown = permissions.find((p) => p.id === permission) ?? permissions[1];
  // The saved model belongs to the saved agent; another agent runs with its own default.
  const model = agent === settings?.agent ? {} : { model: null };

  const nextAgent = () => {
    const at = agents.findIndex((a) => a.id === agent);
    setAgent(agents[(at + 1) % agents.length]?.id ?? null);
  };
  const nextPermission = () => {
    const at = permissions.findIndex((p) => p.id === permission);
    setPermission(permissions[(at + 1) % permissions.length]?.id ?? "edits");
  };

  /** Opens a mode, or puts it away when it is open; the slot keeps the height it had. */
  const toggle = (next: Mode) => {
    if (mode !== next && (next === "pass" || next === "hand")) {
      setSlotHeight(shownSlot.current?.offsetHeight ?? null);
    }
    setMode(mode === next ? "prompt" : next);
  };

  /**
   * Keeps The Definition of Done I wrote on a task of my own (a revise: I am its sender), before
   * it is run, passed on or done by hand.
   */
  const doneChanged =
    own && (doneText.trim() !== task.done.text || proofs.join() !== task.done.proofs.join());
  const keepDone = async (): Promise<void> => {
    if (!doneChanged) return;
    const revised = await api.revise(task.id, {
      title: task.title,
      prompt: task.prompt,
      done: { text: doneText.trim(), proofs },
      fileIds: task.files.map((file) => file.id),
    });
    useDesk.getState().putTask(revised);
  };

  const act = async (move: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await move();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  const run = () =>
    act(async () => {
      if (!folder || !agent) return;
      await keepDone();
      await api.execute(task.id, { prompt, folder, agent, permission, ...model });
      onClose();
    });

  const sendBack = () =>
    act(async () => {
      useDesk.getState().putTask(await api.reject(task.id, reason.trim()));
      onClose();
    });

  const remove = () =>
    act(async () => {
      useDesk.getState().putTask(await api.withdraw(task.id));
      onClose();
    });

  // The inbox takes the card away at once; a Definition of Done I wrote is kept first.
  const passTo = (to: string) => {
    if (!doneChanged) onPass?.(to);
    else
      void act(async () => {
        await keepDone();
        onPass?.(to);
      });
  };

  const byHand = (input: ByHandInput) =>
    act(async () => {
      if (written) await keepDone();
      useDesk.getState().putTask(await api.finishByHand(task.id, input));
      onClose();
    });

  // The answer goes under what the prompt already says.
  const use = (answer: string) =>
    setPrompt((now) => (now.trim() ? `${now.trimEnd()}\n\n${answer}` : answer));

  const aside =
    asking && folder && agent && mode === "prompt" ? (
      <AskPanel task={task} folder={folder} agent={agent} model={model} onUse={use} />
    ) : null;

  return (
    <Box label={task.title} className="receive" onClose={onClose} aside={aside}>
      <Top title={task.title} word="from" person={sender} via={task.via} />
      <div className="middle">
        <Attachments files={task.files} />
        {returned && (
          <p className="slip bad reason wants">
            {wantsChanges(sender?.name ?? "The sender", returned.text)}
          </p>
        )}
        {own ? (
          <DoneField
            text={doneText}
            proofs={proofs}
            labels={task.done.labels}
            onText={setDoneText}
            onProofs={setProofs}
            needed={!written}
          />
        ) : (
          <Done done={task.done} />
        )}
        {/* Keyed apart: Why? is a field of its own, so it mounts and takes the focus. */}
        {passing ? (
          <PassRow people={targets} onPass={passTo} height={slotHeight} />
        ) : hand ? (
          <ByHandRow
            done={task.done}
            height={slotHeight}
            busy={busy}
            onFinish={(input) => void byHand(input)}
            onError={setError}
          />
        ) : back ? (
          <Slot key="why" caption="Why?" className="prompt why" ref={shownSlot}>
            <textarea
              aria-label="Why?"
              value={reason}
              maxLength={2000}
              // biome-ignore lint/a11y/noAutofocus: the box opened this slot for writing in.
              autoFocus
              onChange={(event) => setReason(event.target.value)}
            />
          </Slot>
        ) : (
          <Slot key="prompt" caption="Prompt" className="prompt" ref={shownSlot}>
            <textarea
              aria-label="Prompt"
              value={prompt}
              maxLength={20000}
              onChange={(event) => setPrompt(event.target.value)}
            />
          </Slot>
        )}
      </div>
      {error && <Slip>{error}</Slip>}
      <div className="acts">
        {own ? (
          <RoundButton
            tone="no"
            label={removing ? "Keep it" : "Remove"}
            // Unit S36: where a removed Spot goes, In's bin, from which it can be restored.
            title={removing ? undefined : "Remove: moves it to the bin"}
            pressed={removing}
            onPress={() => toggle("remove")}
          >
            <I of={IconTrash} />
          </RoundButton>
        ) : (
          <RoundButton
            tone="no"
            label={back ? "Keep it" : "Send back"}
            onPress={() => toggle("back")}
          >
            <I of={IconX} />
          </RoundButton>
        )}
        {targets.length > 0 && !removing && (
          <RoundButton
            tone="paper"
            label="Pass it on"
            pressed={passing}
            disabled={!written}
            onPress={() => toggle("pass")}
          >
            <SpotForward className="i" />
          </RoundButton>
        )}
        <div className="mid">
          {removing && <p className="ask-once">Remove this Spot?</p>}
          {!back && !removing && (
            <>
              <Chip
                label={folder ? `Folder: ${folder}` : "Choose a folder"}
                onPress={() => setPicking(true)}
              >
                <I of={IconFolder} />
                {folder && <span>{basename(folder)}</span>}
              </Chip>
              <Chip
                label={chosen ? `Agent: ${chosen.name}` : "No agent is installed"}
                onPress={nextAgent}
                disabled={agents.length === 0}
              >
                <I of={IconRobot} />
                {chosen && <span>{chosen.name}</span>}
              </Chip>
              <Chip label={`Permission: ${permission}`} onPress={nextPermission}>
                <I of={shown?.icon ?? IconPencil} />
              </Chip>
              <Chip
                tone="yellow"
                label="Ask my agent"
                pressed={Boolean(aside)}
                onPress={() => setAsking(!asking)}
                disabled={!folder || !agent}
              >
                <I of={IconMessageQuestion} />
              </Chip>
            </>
          )}
        </div>
        {!back && !removing && (
          <RoundButton
            tone="paper"
            label="Done by hand"
            pressed={hand}
            onPress={() => toggle("hand")}
          >
            <I of={IconCheck} />
          </RoundButton>
        )}
        {back ? (
          <RoundButton
            tone="no"
            label="Send it back"
            disabled={!reason.trim() || busy}
            onPress={() => void sendBack()}
          >
            <SpotBack className="i" />
          </RoundButton>
        ) : removing ? (
          <RoundButton tone="no" label="Remove it" disabled={busy} onPress={() => void remove()}>
            <I of={IconTrash} />
          </RoundButton>
        ) : (
          <RoundButton
            tone="go"
            label="Run"
            disabled={!folder || !agent || busy || (own && !written)}
            onPress={() => void run()}
          >
            <I of={IconPlayerPlayFilled} className="fill" />
          </RoundButton>
        )}
      </div>
      {picking && (
        <FolderPicker
          onChoose={(path) => {
            setFolder(path);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </Box>
  );
}

// ── compose and revise: the fields that can be written ──────────────────────

type Attached = { key: number; name: string; ref: FileRef | null };
let attachedKeys = 0;
const attach = (ref: FileRef): Attached => {
  attachedKeys += 1;
  return { key: attachedKeys, name: ref.name, ref };
};

type Draft = {
  title: string;
  doneText: string;
  proofs: string[];
  /** The labels the task carries (unit S27), for a kind this desk does not have. */
  labels: Record<string, string>;
  prompt: string;
  files: Attached[];
  /** Review before done (unit S22). */
  review: boolean;
};

/**
 * What compose and revise write: the title, attachments, The Definition of Done and prompt. The
 * Definition of Done may be left empty for a task of my own (`own`, unit S19).
 */
function useDraft(start: Task | null, onError: (text: string) => void, own = false) {
  const [draft, setDraft] = useState<Draft>(() => ({
    title: start?.title ?? "",
    doneText: start?.done.text ?? "",
    proofs: start?.done.proofs ?? [],
    labels: start?.done.labels ?? {},
    prompt: start?.prompt ?? "",
    files: (start?.files ?? []).map(attach),
    review: start?.review ?? false,
  }));
  const change = (patch: Partial<Draft>) => setDraft((now) => ({ ...now, ...patch }));
  const setFiles = (fn: (files: Attached[]) => Attached[]) =>
    setDraft((now) => ({ ...now, files: fn(now.files) }));

  /** Uploads each file at once; ▶ stays dull while one is on its way. */
  const add = (list: File[]) => {
    for (const file of list) {
      attachedKeys += 1;
      const key = attachedKeys;
      setFiles((now) => [...now, { key, name: file.name, ref: null }]);
      api.upload(file).then(
        (ref) => setFiles((now) => now.map((f) => (f.key === key ? { ...f, ref } : f))),
        (e) => {
          setFiles((now) => now.filter((f) => f.key !== key));
          onError(message(e));
        },
      );
    }
  };

  const ready =
    draft.title.trim() !== "" &&
    (own || draft.doneText.trim() !== "") &&
    draft.files.every((f) => f.ref !== null);

  const body = (): ReviseInput => ({
    title: draft.title.trim(),
    prompt: draft.prompt,
    done: { text: draft.doneText.trim(), proofs: draft.proofs },
    fileIds: draft.files.flatMap((f) => (f.ref ? [f.ref.id] : [])),
    // A task for myself is not reviewed: I would sign off my own work.
    review: own ? false : draft.review,
  });

  return { draft, change, setFiles, add, ready, body };
}

type DraftTools = ReturnType<typeof useDraft>;

/**
 * `optional`: The Definition of Done may be left empty (a task for myself, unit S19). The switch
 * "Review before done" is not among these fields: it is at the box's foot (unit S30).
 */
function DraftFields({ tools, optional = false }: { tools: DraftTools; optional?: boolean }) {
  const { draft, change, setFiles, add } = tools;
  return (
    <>
      <Slot caption="Title">
        <input
          className="title"
          aria-label="Title"
          value={draft.title}
          maxLength={120}
          onChange={(event) => change({ title: event.target.value })}
        />
      </Slot>
      <Slot caption="Attachments">
        <div className="files">
          {draft.files.map((file) => (
            <Diamond
              key={file.key}
              file={{ name: file.name, id: file.ref?.id }}
              pending={!file.ref}
              onRemove={() => setFiles((now) => now.filter((f) => f.key !== file.key))}
            />
          ))}
          <AddDiamond onFiles={add} />
        </div>
      </Slot>
      <Slot
        caption={
          <>
            <span>The Definition of Done</span>
            {optional && <span className="hint">optional for yourself</span>}
          </>
        }
      >
        <textarea
          className="done"
          aria-label="The Definition of Done"
          value={draft.doneText}
          maxLength={2000}
          onChange={(event) => change({ doneText: event.target.value })}
        />
        <ArtifactPicker
          kinds={draft.proofs}
          labels={draft.labels}
          onChange={(proofs) => change({ proofs })}
        />
      </Slot>
      <Slot caption="Prompt" className="prompt">
        <textarea
          aria-label="Prompt"
          value={draft.prompt}
          maxLength={20000}
          onChange={(event) => change({ prompt: event.target.value })}
        />
      </Slot>
    </>
  );
}

// ── compose ─────────────────────────────────────────────────────────────────

function Compose({ onClose }: { onClose: () => void }) {
  const me = useDesk((desk) => desk.state?.me ?? null);
  const people = usePeople();
  // I come first, named "You" (unit S19; `you`, unit S37): a task for myself lands in my own inbox.
  const row = me ? [you(me, me.id) ?? me, ...people.filter((p) => p.id !== me.id)] : people;
  const [to, setTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mine = to !== null && to === me?.id;
  const tools = useDraft(null, setError, mine);
  const ready = to !== null && tools.ready && !busy;

  const send = async () => {
    if (!ready || !to) return;
    setBusy(true);
    setError(null);
    try {
      useDesk.getState().putTask(await api.send({ to, ...tools.body() }));
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <Box label={SEND} className="compose" onClose={onClose} onDropFiles={tools.add}>
      <h2 className="heading">{SEND}</h2>
      <div className="top">
        <span className="from">to</span>
        <div className="people" role="radiogroup" aria-label="Who it is for">
          {row.map((person) => (
            // biome-ignore lint/a11y/useSemanticElements: a face to press, one of a row.
            <button
              key={person.id}
              type="button"
              role="radio"
              aria-checked={to === person.id}
              aria-label={person.name}
              title={person.name}
              className={to === person.id ? "pick on" : "pick"}
              onClick={() => setTo(person.id)}
            >
              <Face avatar={person.avatar} />
              <span className="name">{person.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="middle">
        <DraftFields tools={tools} optional={mine} />
      </div>
      {error && <Slip>{error}</Slip>}
      <ReviewSwitch
        on={tools.draft.review}
        onChange={(review) => tools.change({ review })}
        mine={mine}
      />
      <div className="acts">
        <span className="mid" />
        <RoundButton tone="go" label="Send" disabled={!ready} onPress={() => void send()}>
          <I of={IconPlayerPlayFilled} className="fill" />
        </RoundButton>
      </div>
    </Box>
  );
}

// ── revise ──────────────────────────────────────────────────────────────────

/** Why it came back: the text of its latest `rejected` event. */
export const reasonOf = (task: Task): string =>
  task.events.findLast((event) => event.kind === "rejected")?.text ?? "";

/** The bin: withdraws a task I sent; it goes to the bin on Sent (unit S30). */
function Withdraw({ task, busy, onDone, onError, setBusy }: WithdrawProps) {
  const withdraw = async () => {
    setBusy(true);
    try {
      useDesk.getState().putTask(await api.withdraw(task.id));
      onDone();
    } catch (e) {
      onError(message(e));
      setBusy(false);
    }
  };
  return (
    <RoundButton
      tone="no"
      label="Withdraw"
      title="Withdraw: moves it to the bin"
      disabled={busy}
      onPress={() => void withdraw()}
    >
      <I of={IconTrash} />
    </RoundButton>
  );
}
type WithdrawProps = {
  task: Task;
  busy: boolean;
  onDone: () => void;
  onError: (text: string) => void;
  setBusy: (busy: boolean) => void;
};

function Revise({ task, onClose }: { task: Task; onClose: () => void }) {
  const receiver = usePerson(task.to);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tools = useDraft(task, setError);
  const ready = tools.ready && !busy;

  const sendAgain = async () => {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      useDesk.getState().putTask(await api.revise(task.id, tools.body()));
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <Box label={task.title} className="revise" onClose={onClose} onDropFiles={tools.add}>
      <div className="top">
        <p className="slip bad reason">{reasonOf(task)}</p>
        <div className="whom">
          <Who person={receiver} />
          <Via via={task.via} />
        </div>
      </div>
      <div className="middle">
        <DraftFields tools={tools} />
      </div>
      {error && <Slip>{error}</Slip>}
      <ReviewSwitch on={tools.draft.review} onChange={(review) => tools.change({ review })} />
      <div className="acts">
        <Withdraw
          task={task}
          busy={busy}
          setBusy={setBusy}
          onDone={onClose}
          onError={(text) => setError(text)}
        />
        <span className="mid" />
        <RoundButton
          tone="go"
          label="Send again"
          disabled={!ready}
          onPress={() => void sendAgain()}
        >
          <I of={IconPlayerPlayFilled} className="fill" />
        </RoundButton>
      </div>
    </Box>
  );
}

// ── look ────────────────────────────────────────────────────────────────────

const ended = (status: Task["status"]) =>
  status === "done" || status === "failed" || status === "stopped";

/**
 * What the summary says: the agent's for a done run, the reason a failed one gave (as its card
 * says), else nothing.
 */
function summaryOf(task: Task): string {
  if (task.status === "done") return task.result?.summary ?? "";
  if (task.status === "failed") {
    return task.events.findLast((event) => event.kind === "failed")?.text ?? "";
  }
  return "";
}

/**
 * Restore, in the box of a Spot opened from a bin (unit S36): the same as the row's, its words
 * saying where it goes. Restored, the Spot leaves the bin and its box closes; when the hub cannot
 * be reached the box says so and nothing moves.
 */
function RestoreAct({ task, busy, onPress }: { task: Task; busy: boolean; onPress: () => void }) {
  const said = useRestoreWords(task);
  return (
    <RoundButton tone="paper" label={said} disabled={busy} onPress={onPress}>
      <Restore className="i" />
    </RoundButton>
  );
}

function Look({ task, onClose }: { task: Task; onClose: () => void }) {
  const me = useDesk((desk) => desk.state?.me?.id);
  const receiver = usePerson(task.to);
  // A Spot of my own (opened from In's bin, unit S36): from "You", as In says it.
  const own = task.from === task.to;
  const back = useRestore();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState(false);
  const asRun = task.runPrompt !== null && task.runPrompt !== task.prompt ? task.runPrompt : null;
  const result = ended(task.status) ? task.result : null;
  // The files handed back are the receipt's lines; the links and the rest open from here.
  const opened = (result?.proofs ?? []).filter((proof) => proof.ask !== "file");
  const summary = summaryOf(task);
  return (
    <Box label={task.title} className="look" onClose={onClose}>
      <Top
        title={task.title}
        word={own ? "from" : "to"}
        person={own ? you(receiver, me) : receiver}
        via={task.via}
      />
      <div className="middle">
        <Attachments files={task.files} />
        <Done done={task.done} />
        {task.prompt.trim() !== "" && (
          <Slot caption="Prompt" className="prompt">
            <p className="text">{task.prompt}</p>
          </Slot>
        )}
        {asRun !== null && (
          <Slot caption="Prompt as run">
            <p className="text">{asRun}</p>
          </Slot>
        )}
        {result && (
          <Slot
            caption={
              <>
                <span>Summary</span>
                <ReceiptButton onPress={() => setReceipt(true)} />
              </>
            }
            className="summary"
          >
            {summary !== "" && <p className="text">{summary}</p>}
            {opened.length > 0 && (
              <div className="proofs">
                {opened.map((proof, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: two links of a kind are two chips.
                  <ProofLink key={`${proof.kind}-${i}`} proof={proof} />
                ))}
              </div>
            )}
            {summary === "" && opened.length === 0 && <p className="text none">No summary</p>}
          </Slot>
        )}
      </div>
      {receipt && (
        <ReceiptBox
          taskId={task.id}
          reader={{ side: "sender", from: called(receiver, me, true) || "the receiver" }}
          onClose={() => setReceipt(false)}
        />
      )}
      {error && <Slip>{error}</Slip>}
      {task.status === "waiting" && (
        <div className="acts">
          <Withdraw task={task} busy={busy} setBusy={setBusy} onDone={onClose} onError={setError} />
          <span className="mid" />
        </div>
      )}
      {back.error && <Slip>{back.error}</Slip>}
      {task.status === "withdrawn" && (
        <div className="acts">
          <span className="mid" />
          <RestoreAct
            task={task}
            busy={back.busy !== null}
            onPress={() => void back.restore(task).then((done) => done && onClose())}
          />
        </div>
      )}
    </Box>
  );
}

// ── review ──────────────────────────────────────────────────────────────────

/**
 * The work done on a task I sent, for my sign-off (unit S22): the box of a done task as look draws
 * it, every artifact with it (each that has an address opens: a link, a file through my desk),
 * then "Sign off" and "Send back". Sending back opens "What should change?" in place of the
 * buttons' meaning: the arrow sends it once it has words. Either closes the box.
 */
function Review({ task, onClose }: { task: Task; onClose: () => void }) {
  const me = useDesk((desk) => desk.state?.me?.id);
  const receiver = usePerson(task.to);
  const [back, setBack] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState(false);
  const asRun = task.runPrompt !== null && task.runPrompt !== task.prompt ? task.runPrompt : null;
  const result = task.result;
  const artifacts = (result?.proofs ?? []).filter((proof) => proof.ok && proof.value !== "");
  const summary = result?.summary ?? "";

  const act = async (move: () => Promise<Task>) => {
    setBusy(true);
    setError(null);
    try {
      useDesk.getState().putTask(await move());
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <Box label={task.title} className="look review" onClose={onClose}>
      <Top title={task.title} word="to" person={receiver} via={task.via} />
      <div className="middle">
        <Attachments files={task.files} />
        <Done done={task.done} />
        {task.prompt.trim() !== "" && (
          <Slot caption="Prompt" className="prompt">
            <p className="text">{task.prompt}</p>
          </Slot>
        )}
        {asRun !== null && (
          <Slot caption="Prompt as run">
            <p className="text">{asRun}</p>
          </Slot>
        )}
        <Slot
          caption={
            <>
              <span>Summary</span>
              <ReceiptButton onPress={() => setReceipt(true)} />
            </>
          }
          className="summary"
        >
          {summary !== "" ? (
            <p className="text">{summary}</p>
          ) : (
            <p className="text none">No summary</p>
          )}
          {artifacts.length > 0 && (
            <ul className="artifacts">
              {artifacts.map((proof, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: two files handed back are two rows.
                <li key={`${proof.kind}-${i}`}>
                  <ProofLink proof={proof} />
                  {/* A line of text's chip says it already (an email's "sent to", unit S26), and a
                      file's chip its name (unit S31). */}
                  {proof.ask !== "text" && !(proof.ask === "file" && proof.name) && (
                    <span className="dim" title={proof.name ?? proof.value}>
                      {proof.name ?? proof.value}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Slot>
        {back && (
          <Slot caption="What should change?" className="prompt why">
            <textarea
              aria-label="What should change?"
              value={reason}
              maxLength={2000}
              // biome-ignore lint/a11y/noAutofocus: the box opened this slot for writing in.
              autoFocus
              onChange={(event) => setReason(event.target.value)}
            />
          </Slot>
        )}
      </div>
      {receipt && (
        <ReceiptBox
          taskId={task.id}
          reader={{ side: "sender", from: called(receiver, me, true) || "the receiver" }}
          onClose={() => setReceipt(false)}
        />
      )}
      {error && <Slip>{error}</Slip>}
      <div className="acts">
        <RoundButton
          tone="no"
          label={back ? "Keep it" : "Send back"}
          pressed={back}
          onPress={() => setBack(!back)}
        >
          <I of={IconX} />
        </RoundButton>
        <span className="mid" />
        {back ? (
          <RoundButton
            tone="no"
            label="Send it back"
            disabled={!reason.trim() || busy}
            onPress={() => void act(() => api.returnWork(task.id, reason.trim()))}
          >
            <SpotBack className="i" />
          </RoundButton>
        ) : (
          <RoundButton
            tone="go"
            label="Sign off"
            disabled={busy}
            onPress={() => void act(() => api.signOff(task.id))}
          >
            <I of={IconCheck} />
          </RoundButton>
        )}
      </div>
    </Box>
  );
}

// ── the box ─────────────────────────────────────────────────────────────────

export type TaskBoxProps =
  | { use: "compose"; onClose: () => void }
  | { use: "receive"; task: Task; onClose: () => void; onPass?: (to: string) => void }
  | { use: "revise" | "look" | "review"; task: Task; onClose: () => void };

export function TaskBox(props: TaskBoxProps) {
  if (props.use === "compose") return <Compose onClose={props.onClose} />;
  if (props.use === "receive") {
    return <Receive task={props.task} onClose={props.onClose} onPass={props.onPass} />;
  }
  if (props.use === "revise") return <Revise task={props.task} onClose={props.onClose} />;
  if (props.use === "review") return <Review task={props.task} onClose={props.onClose} />;
  return <Look task={props.task} onClose={props.onClose} />;
}
