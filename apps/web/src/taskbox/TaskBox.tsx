import type {
  AgentInfo,
  AskLine,
  DefinitionOfDone,
  FileRef,
  Permission,
  Person,
  Proof,
  ProofKind,
  Settings,
  Task,
} from "@spot/core";
import {
  IconArrowBackUp,
  IconArrowBarToLeft,
  IconArrowForwardUp,
  IconArrowUp,
  IconBolt,
  IconFolder,
  IconLock,
  IconMessageQuestion,
  IconPencil,
  IconPlayerPlayFilled,
  IconRobot,
  IconTrash,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import { api, type ReviseInput } from "../api.ts";
import { Box } from "../parts/Box.tsx";
import { Chip } from "../parts/Chip.tsx";
import { AddDiamond, Diamond } from "../parts/Diamond.tsx";
import { Face, Who } from "../parts/Face.tsx";
import { FolderPicker } from "../parts/FolderPicker.tsx";
import { I } from "../parts/Icon.tsx";
import { passTargets, usePeople, Via } from "../parts/Passed.tsx";
import { ProofInside, proofChip, proofChips, proofHref } from "../parts/Proofs.tsx";
import { ReceiptBox, ReceiptButton } from "../parts/Receipt.tsx";
import { RoundButton } from "../parts/RoundButton.tsx";
import { Slip } from "../parts/Slip.tsx";
import { Slot } from "../parts/Slot.tsx";
import { Dots } from "../parts/StateTile.tsx";
import { useBottom } from "../parts/useBottom.ts";
import { useDesk, usePerson } from "../store.ts";

/*
 * The task box (design section 8): one box, four uses.
 *   receive: from an inbox card. The prompt can be edited; run it, send it back with a reason, or
 *            pass it on to someone else. The ask panel, attached to its right edge, asks my own
 *            agent about the task.
 *   compose: from "Send a task" on Sent's bar, with that heading. Everything can be written; ▶
 *            sends it.
 *   revise:  from a sent-back card on Sent. The reason at the top; everything can be edited; the
 *            bin withdraws it, ▶ sends it again.
 *   look:    from any other card on Sent. Read-only: the prompt as run; once its run has ended
 *            (done, failed or stopped) the summary, with the button that opens the receipt beside
 *            its heading (unit S17); the bin withdraws it while it waits.
 * Every use but compose shows, after the person, who passed the task on ("via" and their faces).
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Turns one proof on or off. A pull request is asked for open or merged, never both. */
export function toggleProof(proofs: ProofKind[], kind: ProofKind): ProofKind[] {
  if (proofs.includes(kind)) return proofs.filter((k) => k !== kind);
  const other = kind === "pr-open" ? "pr-merged" : kind === "pr-merged" ? "pr-open" : null;
  const next = [...proofs.filter((k) => k !== other), kind];
  return proofChips.map((chip) => chip.kind).filter((k) => next.includes(k));
}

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

function Done({ done }: { done: DefinitionOfDone }) {
  const asked = proofChips.filter((chip) => done.proofs.includes(chip.kind));
  return (
    <Slot caption="The Definition of Done">
      <p className="text">{done.text}</p>
      {asked.length > 0 && (
        <div className="proofs">
          {asked.map((chip) => (
            <Chip key={chip.kind} tone="sky" label={chip.label}>
              <ProofInside chip={chip} />
            </Chip>
          ))}
        </div>
      )}
    </Slot>
  );
}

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
          className="field well"
          rows={1}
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

type ReceiveProps = {
  task: Task;
  onClose: () => void;
  /** Passes the task to this person; the inbox closes the box. Left out: no passing. */
  onPass?: (to: string) => void;
};

function Receive({ task, onClose, onPass }: ReceiveProps) {
  const sender = usePerson(task.from);
  const me = useDesk((desk) => desk.state?.me?.id);
  const people = usePeople();
  const targets = onPass ? passTargets(task, me, people) : [];
  const [prompt, setPrompt] = useState(task.prompt);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [agent, setAgent] = useState<string | null>(null);
  const [permission, setPermission] = useState<Permission>("edits");
  const [folder, setFolder] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [asking, setAsking] = useState(false);
  // What the slot under The Definition of Done holds: the prompt, Why? (sending it back), or the
  // faces to pass it to. Each button opens its own and puts the other away.
  const [slot, setSlot] = useState<"prompt" | "back" | "pass">("prompt");
  const back = slot === "back";
  const passing = slot === "pass" && targets.length > 0;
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

  const run = async () => {
    if (!folder || !agent) return;
    setBusy(true);
    setError(null);
    try {
      await api.execute(task.id, { prompt, folder, agent, permission, ...model });
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  const sendBack = async () => {
    setBusy(true);
    setError(null);
    try {
      useDesk.getState().putTask(await api.reject(task.id, reason.trim()));
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  // The answer goes under what the prompt already says.
  const use = (answer: string) =>
    setPrompt((now) => (now.trim() ? `${now.trimEnd()}\n\n${answer}` : answer));

  const aside =
    asking && folder && agent && !back && !passing ? (
      <AskPanel task={task} folder={folder} agent={agent} model={model} onUse={use} />
    ) : null;

  return (
    <Box label={task.title} className="receive" onClose={onClose} aside={aside}>
      <Top title={task.title} word="from" person={sender} via={task.via} />
      <div className="middle">
        <Attachments files={task.files} />
        <Done done={task.done} />
        {/* Keyed apart: Why? is a field of its own, so it mounts and takes the focus. */}
        {passing && onPass ? (
          <PassRow people={targets} onPass={onPass} height={slotHeight} />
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
        <RoundButton
          tone="no"
          label={back ? "Keep it" : "Send back"}
          onPress={() => setSlot(back ? "prompt" : "back")}
        >
          <I of={IconX} />
        </RoundButton>
        {targets.length > 0 && (
          <RoundButton
            tone="paper"
            label="Pass it on"
            pressed={passing}
            onPress={() => {
              if (!passing) setSlotHeight(shownSlot.current?.offsetHeight ?? null);
              setSlot(passing ? "prompt" : "pass");
            }}
          >
            <I of={IconArrowForwardUp} />
          </RoundButton>
        )}
        <div className="mid">
          {!back && (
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
        {back ? (
          <RoundButton
            tone="no"
            label="Send it back"
            disabled={!reason.trim() || busy}
            onPress={() => void sendBack()}
          >
            <I of={IconArrowBackUp} />
          </RoundButton>
        ) : (
          <RoundButton
            tone="go"
            label="Run"
            disabled={!folder || !agent || busy}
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
  proofs: ProofKind[];
  prompt: string;
  files: Attached[];
};

/** What compose and revise write: the title, attachments, The Definition of Done and prompt. */
function useDraft(start: Task | null, onError: (text: string) => void) {
  const [draft, setDraft] = useState<Draft>(() => ({
    title: start?.title ?? "",
    doneText: start?.done.text ?? "",
    proofs: start?.done.proofs ?? [],
    prompt: start?.prompt ?? "",
    files: (start?.files ?? []).map(attach),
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
    draft.doneText.trim() !== "" &&
    draft.files.every((f) => f.ref !== null);

  const body = (): ReviseInput => ({
    title: draft.title.trim(),
    prompt: draft.prompt,
    done: { text: draft.doneText.trim(), proofs: draft.proofs },
    fileIds: draft.files.flatMap((f) => (f.ref ? [f.ref.id] : [])),
  });

  return { draft, change, setFiles, add, ready, body };
}

type DraftTools = ReturnType<typeof useDraft>;

function DraftFields({ tools }: { tools: DraftTools }) {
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
      <Slot caption="The Definition of Done">
        <textarea
          className="done"
          aria-label="The Definition of Done"
          value={draft.doneText}
          maxLength={2000}
          onChange={(event) => change({ doneText: event.target.value })}
        />
        <div className="proofs">
          {proofChips.map((chip) => {
            const on = draft.proofs.includes(chip.kind);
            return (
              <Chip
                key={chip.kind}
                tone={on ? "sky" : null}
                label={chip.label}
                pressed={on}
                onPress={() => change({ proofs: toggleProof(draft.proofs, chip.kind) })}
              >
                <ProofInside chip={chip} />
              </Chip>
            );
          })}
        </div>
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
  const people = useDesk((desk) => desk.state?.people);
  const row = me ? [me, ...(people ?? []).filter((p) => p.id !== me.id)] : (people ?? []);
  const [to, setTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tools = useDraft(null, setError);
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
    <Box label="Send a task" className="compose" onClose={onClose} onDropFiles={tools.add}>
      <h2 className="heading">Send a task</h2>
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
        <DraftFields tools={tools} />
      </div>
      {error && <Slip>{error}</Slip>}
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

/** The bin: withdraws a task I sent. */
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
    <RoundButton tone="no" label="Withdraw" disabled={busy} onPress={() => void withdraw()}>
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

/** A proof handed back: a chip that opens the pull request, link or file; yellow if not met. */
function ProofLink({ proof }: { proof: Proof }) {
  const chip = proofChip(proof.kind);
  const href = proofHref(proof);
  const tone = proof.ok ? "mint" : "yellow";
  if (!href) {
    return (
      <Chip tone={tone} label={chip.label}>
        <ProofInside chip={chip} />
      </Chip>
    );
  }
  return (
    <a
      className={`chip ${tone} press`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={proof.value}
      aria-label={chip.label}
    >
      <ProofInside chip={chip} />
    </a>
  );
}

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

function Look({ task, onClose }: { task: Task; onClose: () => void }) {
  const receiver = usePerson(task.to);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState(false);
  const asRun = task.runPrompt !== null && task.runPrompt !== task.prompt ? task.runPrompt : null;
  const result = ended(task.status) ? task.result : null;
  // The files handed back are the receipt's lines; the pull request and link open from here.
  const opened = (result?.proofs ?? []).filter((proof) => proof.kind !== "file");
  const summary = summaryOf(task);
  return (
    <Box label={task.title} className="look" onClose={onClose}>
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
                {opened.map((proof) => (
                  <ProofLink key={proof.kind} proof={proof} />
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
          reader={{ side: "sender", from: receiver?.name ?? "the receiver" }}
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
    </Box>
  );
}

// ── the box ─────────────────────────────────────────────────────────────────

export type TaskBoxProps =
  | { use: "compose"; onClose: () => void }
  | { use: "receive"; task: Task; onClose: () => void; onPass?: (to: string) => void }
  | { use: "revise" | "look"; task: Task; onClose: () => void };

export function TaskBox(props: TaskBoxProps) {
  if (props.use === "compose") return <Compose onClose={props.onClose} />;
  if (props.use === "receive") {
    return <Receive task={props.task} onClose={props.onClose} onPass={props.onPass} />;
  }
  if (props.use === "revise") return <Revise task={props.task} onClose={props.onClose} />;
  return <Look task={props.task} onClose={props.onClose} />;
}
