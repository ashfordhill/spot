import type {
  AgentInfo,
  DefinitionOfDone,
  FileRef,
  Permission,
  Person,
  ProofKind,
  Settings,
  Task,
} from "@spot/core";
import {
  IconArrowBackUp,
  IconBolt,
  IconFolder,
  IconGitMerge,
  IconGitPullRequest,
  IconLink,
  IconLock,
  IconMessageQuestion,
  IconPaperclip,
  IconPencil,
  IconPlayerPlayFilled,
  IconRobot,
  IconX,
  type TablerIcon,
} from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Box } from "../parts/Box.tsx";
import { Chip } from "../parts/Chip.tsx";
import { AddDiamond, Diamond } from "../parts/Diamond.tsx";
import { Face, Who } from "../parts/Face.tsx";
import { FolderPicker } from "../parts/FolderPicker.tsx";
import { I } from "../parts/Icon.tsx";
import { RoundButton } from "../parts/RoundButton.tsx";
import { Slip } from "../parts/Slip.tsx";
import { Slot } from "../parts/Slot.tsx";
import { useDesk, usePerson } from "../store.ts";

/*
 * The task box (design section 8): one box, several uses.
 *   receive: from an inbox card. The prompt can be edited; run it, or send it back with a reason.
 *   compose: from the `+` card on Sent. Everything can be written; ▶ sends it.
 *   look:    from any other card on Sent. Read-only.
 */

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// ── The Definition of Done's proofs ─────────────────────────────────────────

type ProofChip = { kind: ProofKind; icon: TablerIcon; word: string | null; label: string };

/** The four proofs, in the order they are shown and sent. */
export const proofChips: ProofChip[] = [
  { kind: "pr-open", icon: IconGitPullRequest, word: "open", label: "pull request open" },
  { kind: "pr-merged", icon: IconGitMerge, word: "merged", label: "pull request merged" },
  { kind: "file", icon: IconPaperclip, word: null, label: "file" },
  { kind: "link", icon: IconLink, word: null, label: "link" },
];

/** Turns one proof on or off. A pull request is asked for open or merged, never both. */
export function toggleProof(proofs: ProofKind[], kind: ProofKind): ProofKind[] {
  if (proofs.includes(kind)) return proofs.filter((k) => k !== kind);
  const other = kind === "pr-open" ? "pr-merged" : kind === "pr-merged" ? "pr-open" : null;
  const next = [...proofs.filter((k) => k !== other), kind];
  return proofChips.map((chip) => chip.kind).filter((k) => next.includes(k));
}

function ProofInside({ chip }: { chip: ProofChip }) {
  return (
    <>
      <I of={chip.icon} />
      {chip.word && <span>{chip.word}</span>}
    </>
  );
}

// ── Parts every use shares ──────────────────────────────────────────────────

function Top({ title, word, person }: { title: string; word: string; person: Person | null }) {
  return (
    <div className="top">
      <h2>{title}</h2>
      <span className="from">{word}</span>
      <Who person={person} />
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

// ── receive ─────────────────────────────────────────────────────────────────

const permissions: { id: Permission; icon: TablerIcon }[] = [
  { id: "ask", icon: IconLock },
  { id: "edits", icon: IconPencil },
  { id: "full", icon: IconBolt },
];

const basename = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

function Receive({ task, onClose }: { task: Task; onClose: () => void }) {
  const sender = usePerson(task.from);
  const [prompt, setPrompt] = useState(task.prompt);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [agents, setAgents] = useState<AgentInfo[]>([]);
  const [agent, setAgent] = useState<string | null>(null);
  const [permission, setPermission] = useState<Permission>("edits");
  const [folder, setFolder] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [back, setBack] = useState(false);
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
      // The saved model belongs to the saved agent; another agent runs with its own default.
      const model = agent === settings?.agent ? {} : { model: null };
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

  return (
    <Box label={task.title} className="receive" onClose={onClose}>
      <Top title={task.title} word="from" person={sender} />
      <Attachments files={task.files} />
      <Done done={task.done} />
      {back ? (
        <Slot caption="Why?" className="prompt why">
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
        <Slot caption="Prompt" className="prompt">
          <textarea
            aria-label="Prompt"
            value={prompt}
            maxLength={20000}
            onChange={(event) => setPrompt(event.target.value)}
          />
        </Slot>
      )}
      {error && <Slip>{error}</Slip>}
      <div className="acts">
        <RoundButton
          tone="no"
          label={back ? "Keep it" : "Send back"}
          onPress={() => setBack(!back)}
        >
          <I of={IconX} />
        </RoundButton>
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
              <Chip tone="yellow" label="Ask my agent" onPress={() => {}} disabled>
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

// ── compose ─────────────────────────────────────────────────────────────────

type Attached = { key: number; name: string; ref: FileRef | null };
let attachedKeys = 0;

function Compose({ onClose }: { onClose: () => void }) {
  const me = useDesk((desk) => desk.state?.me ?? null);
  const people = useDesk((desk) => desk.state?.people);
  const row = me ? [me, ...(people ?? []).filter((p) => p.id !== me.id)] : (people ?? []);
  const [to, setTo] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [doneText, setDoneText] = useState("");
  const [proofs, setProofs] = useState<ProofKind[]>([]);
  const [prompt, setPrompt] = useState("");
  const [files, setFiles] = useState<Attached[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = (list: File[]) => {
    for (const file of list) {
      attachedKeys += 1;
      const key = attachedKeys;
      setFiles((now) => [...now, { key, name: file.name, ref: null }]);
      api.upload(file).then(
        (ref) => setFiles((now) => now.map((f) => (f.key === key ? { ...f, ref } : f))),
        (e) => {
          setFiles((now) => now.filter((f) => f.key !== key));
          setError(message(e));
        },
      );
    }
  };

  const ready =
    to !== null &&
    title.trim() !== "" &&
    doneText.trim() !== "" &&
    files.every((f) => f.ref) &&
    !busy;

  const send = async () => {
    if (!ready || !to) return;
    setBusy(true);
    setError(null);
    try {
      const task = await api.send({
        to,
        title: title.trim(),
        prompt,
        done: { text: doneText.trim(), proofs },
        fileIds: files.flatMap((f) => (f.ref ? [f.ref.id] : [])),
      });
      useDesk.getState().putTask(task);
      onClose();
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  return (
    <Box label="New task" className="compose" onClose={onClose} onDropFiles={add}>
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
      <Slot caption="Title">
        <input
          className="title"
          aria-label="Title"
          value={title}
          maxLength={120}
          onChange={(event) => setTitle(event.target.value)}
        />
      </Slot>
      <Slot caption="Attachments">
        <div className="files">
          {files.map((file) => (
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
          value={doneText}
          maxLength={2000}
          onChange={(event) => setDoneText(event.target.value)}
        />
        <div className="proofs">
          {proofChips.map((chip) => {
            const on = proofs.includes(chip.kind);
            return (
              <Chip
                key={chip.kind}
                tone={on ? "sky" : null}
                label={chip.label}
                pressed={on}
                onPress={() => setProofs((now) => toggleProof(now, chip.kind))}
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
          value={prompt}
          maxLength={20000}
          onChange={(event) => setPrompt(event.target.value)}
        />
      </Slot>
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

// ── look ────────────────────────────────────────────────────────────────────

function Look({ task, onClose }: { task: Task; onClose: () => void }) {
  const receiver = usePerson(task.to);
  return (
    <Box label={task.title} className="look" onClose={onClose}>
      <Top title={task.title} word="to" person={receiver} />
      <Attachments files={task.files} />
      <Done done={task.done} />
      {task.prompt.trim() !== "" && (
        <Slot caption="Prompt" className="prompt">
          <p className="text">{task.prompt}</p>
        </Slot>
      )}
    </Box>
  );
}

// ── the box ─────────────────────────────────────────────────────────────────

export type TaskBoxProps =
  | { use: "compose"; onClose: () => void }
  | { use: "receive" | "look"; task: Task; onClose: () => void };

export function TaskBox(props: TaskBoxProps) {
  if (props.use === "compose") return <Compose onClose={props.onClose} />;
  if (props.use === "receive") return <Receive task={props.task} onClose={props.onClose} />;
  return <Look task={props.task} onClose={props.onClose} />;
}
