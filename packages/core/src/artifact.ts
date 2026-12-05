import {
  type ArtifactAsk,
  type ArtifactFile,
  GivenText,
  Link,
  type Proof,
  type ProofKind,
  type Run,
  type Task,
} from "./schemas.ts";

/*
 * An artifact always (unit S22): no task becomes done, or goes to review, without at least one
 * artifact that holds: something handed back that shows the work. The screens call it an
 * artifact; the code, the stored data and the routes keep the older name, a proof (`Proof`,
 * `proofs`, `needs-proof`).
 *
 * Spot knows no kind here (unit S27): the kinds are registered on each desk, and whether one holds
 * is what the desk's check said (`ok`), handed back in the form its `ask` names:
 *
 *   link   an http or https address, of the right form (never fetched);
 *   file   a file at the hub, by its id (the hub checks it is there, and whose it is);
 *   text   one line of 1 to 500 characters (an email's "<who it went to> | <its subject>").
 *
 * The sender may name the kinds they want (The Definition of Done's proofs); then each of those
 * must hold too. When they name none, any one artifact will do.
 */

/** What an artifact was handed back as: its own `ask`, or an address for one that says none. */
export const askOf = (proof: Pick<Proof, "ask">): ArtifactAsk => proof.ask ?? "link";

/** Is `value` handed back in the form `ask` names? */
export function formHolds(ask: ArtifactAsk, value: string): boolean {
  if (ask === "file") return value.trim() !== "";
  if (ask === "text") return GivenText.safeParse(value).success;
  return Link.safeParse(value).success;
}

/** Does this artifact hold? Its check said so (`ok`), and it is there in the form it names. */
export const artifactHolds = (proof: Proof): boolean =>
  proof.ok && formHolds(askOf(proof), proof.value);

/**
 * Did anyone check it? Not for a kind with no check (it holds when it is given), nor for a kind
 * the desk does not have (it does not hold): the screens say "not checked".
 */
export const checkedProof = (proof: Pick<Proof, "checked">): boolean => proof.checked !== false;

/** At least one artifact holds. */
export const anyArtifact = (proofs: readonly Proof[]): boolean => proofs.some(artifactHolds);

/** The kinds asked for that do not hold, in the order asked. */
export const unheldKinds = (kinds: readonly ProofKind[], proofs: readonly Proof[]): ProofKind[] =>
  kinds.filter((kind) => !proofs.some((proof) => proof.kind === kind && artifactHolds(proof)));

/** Why a task is not done, or sent to review, without one. */
export const ARTIFACT_MISSING = "Hand back an artifact first: something that shows the work.";

/** The part of a kind's id before its colon: the extension it is from, or null for Spot's own. */
export const kindExtension = (kind: ProofKind): string | null =>
  kind.includes(":") ? (kind.split(":")[0] ?? null) : null;

/**
 * A kind in words: the first label given (as a desk's own kinds have it, as an artifact handed back
 * carries it, as a task's labels have it), else its id.
 */
export const kindLabel = (kind: ProofKind, ...labels: (string | null | undefined)[]): string =>
  labels.find((label): label is string => typeof label === "string" && label.trim() !== "") ?? kind;

// ── the Artifacts screen (unit S31) ─────────────────────────────────────────

/** A file handed back: held, of the form "file", at the hub (its id the value). */
export const heldFile = (proof: Proof): boolean =>
  proof.ok && askOf(proof) === "file" && proof.value !== "";

type FilesInput = {
  me: string;
  /** Every task I can read: those I sent or received, as the desk has them. */
  tasks: Iterable<Task>;
  /** My runs: what a run of mine handed back that the task's result does not hold yet. */
  runs: readonly Run[];
  /** An agent's name as shown ("Claude Code"), by its id. */
  agentName: (id: string) => string;
};

/**
 * Every file handed back as an artifact in a task I can read, as its sender or as one who worked
 * on it (unit S31), newest first: those of each task's result (who made it: the hub's record, else
 * the one the task is with, whose result it is; the agent, unless it was done by hand), then those
 * a latest run of mine handed back that its task's result does not hold yet (a run waiting for my
 * look, say). Only files: not links, emails or an extension's kinds, nor a task's attachments.
 * Each file once.
 */
export function artifactFiles({ me, tasks, runs, agentName }: FilesInput): ArtifactFile[] {
  const files = new Map<string, ArtifactFile>();
  const all = [...tasks];
  for (const task of all) {
    const result = task.result;
    if (!result || (task.from !== me && task.to !== me)) continue;
    for (const proof of result.proofs.filter(heldFile)) {
      if (files.has(proof.value)) continue;
      files.set(proof.value, {
        id: proof.value,
        name: proof.name ?? proof.value,
        size: proof.size ?? null,
        taskId: task.id,
        title: task.title,
        by: proof.by ?? task.to,
        agent: result.byHand ? null : result.agent || null,
        byHand: result.byHand,
        at: proof.at ?? result.endedAt,
      });
    }
  }
  const titles = new Map(all.map((task) => [task.id, task.title]));
  const latest = new Map<string, Run>();
  for (const run of runs) {
    const before = latest.get(run.taskId);
    if (!before || before.startedAt < run.startedAt) latest.set(run.taskId, run);
  }
  for (const run of latest.values()) {
    for (const proof of run.proofs.filter(heldFile)) {
      if (files.has(proof.value)) continue;
      files.set(proof.value, {
        id: proof.value,
        name: proof.name ?? proof.value,
        size: proof.size ?? null,
        taskId: run.taskId,
        title: titles.get(run.taskId) ?? run.title,
        by: proof.by ?? me,
        agent: agentName(run.agent) || null,
        byHand: false,
        at: proof.at ?? run.since,
      });
    }
  }
  return [...files.values()].sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0));
}
