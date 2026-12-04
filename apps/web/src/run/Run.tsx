import {
  allowed,
  type LogLine,
  type Proof,
  type Run,
  type RunState,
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
  IconPlayerStopFilled,
  IconRefresh,
  IconRobot,
  IconX,
} from "@tabler/icons-react";
import { memo, type ReactNode, useEffect, useState } from "react";
import { api } from "../api.ts";
import { useAgentNames } from "../parts/agents.ts";
import { money } from "../parts/ago.ts";
import { Badge, type Landing, runBadge, useLanding } from "../parts/Badge.tsx";
import { Chip } from "../parts/Chip.tsx";
import { Face } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { proofChip, proofHref, proofRows } from "../parts/Proofs.tsx";
import { type NoteSide, Receipt } from "../parts/Receipt.tsx";
import { RoundButton } from "../parts/RoundButton.tsx";
import { Slip } from "../parts/Slip.tsx";
import { Slot } from "../parts/Slot.tsx";
import { RunTile } from "../parts/StateTile.tsx";
import { useBottom } from "../parts/useBottom.ts";
import { useDesk, usePerson } from "../store.ts";

/*
 * A run (design section 8, "A run"; the mock's screen 4). The bar: back, the state tile, the
 * title, the folder, model and cost chips, the sender's face and stop. The log well, which loads
 * the lines there are and then follows the event stream, keeping to the bottom unless the person
 * has scrolled up. On the right: The Definition of Done with a row for each proof (and NOT DONE
 * stamped on it while a proof is awaited), the prompt that was run, the receipt once the run has
 * ended (with DONE when done, and my line to the sender), the summary when done, the error when
 * failed. At the bottom, the field to say something to the agent; it is hidden on a done run.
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
 * One proof: a yellow tile while missing, mint when met, with the word its chip has in the task
 * box ("open", "merged"; the paperclip and the link stand alone). A met proof opens in a new tab.
 */
function ProofRow({ proof }: { proof: Proof }) {
  const chip = proofChip(proof.kind);
  const href = proof.ok ? proofHref(proof) : null;
  const said = `${chip.label}: ${proof.ok ? "met" : "missing"}`;
  const inside = (
    <>
      <span
        className={proof.ok ? "state mini ok" : "state mini wait"}
        role="img"
        aria-label={said}
        title={said}
      >
        <I of={chip.icon} />
      </span>
      {chip.word && <span>{chip.word}</span>}
    </>
  );
  if (!href) return <div className="proofrow">{inside}</div>;
  return (
    <a
      className="proofrow"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={proof.value}
    >
      {inside}
    </a>
  );
}

type Moves = { busy: boolean; check: () => void; byHand: () => void };

type SideProps = {
  run: Run;
  task: Task | null;
  moves: Moves;
  /** The agent's name as shown. */
  agent: string;
  landing: Landing;
  /** My line to the sender on the receipt, when I may write it. */
  note: NoteSide | null;
};

function Side({ run, task, moves, agent, landing, note }: SideProps) {
  const kinds = task?.done.proofs ?? [...new Set(run.proofs.map((proof) => proof.kind))];
  const rows = proofRows(kinds, run.proofs);
  const prompt = task ? (task.runPrompt ?? task.prompt) : "";
  const badge = runBadge(run);
  const lands = landing.lands(run.id, badge);
  const landed = () => {
    if (badge) landing.landed(run.id, badge);
  };
  return (
    <aside className="side">
      <Slot caption="The Definition of Done">
        {task && <p className="text">{task.done.text}</p>}
        {rows.map((proof, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: two files handed back are two rows.
          <ProofRow key={`${proof.kind}-${i}`} proof={proof} />
        ))}
        {run.state === "needs-proof" && (
          <div className="checks">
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
              className="sq small sticker press"
              title="Done by hand"
              aria-label="Done by hand"
              disabled={moves.busy}
              onClick={moves.byHand}
            >
              <I of={IconCheck} />
            </button>
            {badge === "not-done" && <Badge kind="not-done" lands={lands} onLanded={landed} />}
          </div>
        )}
      </Slot>
      {prompt.trim() !== "" && (
        <Slot caption="Prompt">
          <p className="text">{prompt}</p>
        </Slot>
      )}
      {over(run.state) && (
        <Receipt
          bill={{
            title: run.title,
            startedAt: run.startedAt,
            endedAt: run.endedAt,
            agent,
            model: run.model,
            usage: run.usage,
            proofs: run.proofs,
            costUsd: run.costUsd,
          }}
          badge={
            badge === "done" || badge === "stopped"
              ? { kind: badge, lands, onLanded: landed }
              : null
          }
          note={note}
        />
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

function Say({ busy, onSay }: { busy: boolean; onSay: (text: string) => Promise<boolean> }) {
  const [text, setText] = useState("");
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
  const agentName = useAgentNames();
  const landing = useLanding();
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
    byHand: () => void move(() => api.doneByHand(run.id)),
  };
  const note: NoteSide | null =
    task && me && latest && allowed(task, me, "note")
      ? {
          side: "receiver",
          to: sender?.name ?? "the sender",
          note: task.result?.note ?? "",
          onSave: async (text) => {
            useDesk.getState().putTask(await api.note(task.id, text));
          },
        }
      : null;

  return (
    <>
      <div className="bar">
        <a href="#/dashboard" className="sq sticker press" title="Back" aria-label="Back">
          <I of={IconArrowLeft} />
        </a>
        <RunTile run={run} />
        <h2 title={run.title}>{run.title}</h2>
        <div className="run-meta">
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
          {sender && (
            <span className="sender" title={sender.name}>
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
        <Side
          run={run}
          task={task}
          moves={moves}
          agent={agentName(run.agent)}
          landing={landing}
          note={note}
        />
      </div>
      {error && <Slip>{error}</Slip>}
      {run.state !== "done" && (
        <Say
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
