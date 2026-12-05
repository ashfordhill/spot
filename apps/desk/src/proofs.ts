import { realpathSync, statSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";
import {
  type ArtifactAsk,
  formHolds,
  kindLabel,
  type Proof,
  type ProofKind,
  type ReportLine,
  type Task,
} from "@spot/core";
import type { ArtifactKinds, Checked, Given, Registered } from "./extensions/kinds.ts";

/*
 * The artifacts (the code's proofs) of The Definition of Done (design section 7, "Artifacts"): what
 * the agent's report hands back is checked before a task counts as done. Spot names no kind here
 * (unit S27): each kind this desk has is in its registry (extensions/kinds.ts), with the word its
 * report line begins with (`FILE`, `LINK`, an extension's own) and what is handed back on it:
 *
 *   link   the first address on its lines that is an http or https one (else the first given);
 *   file   every path on its lines that is a file inside the run's folder or the task's `out/`,
 *          uploaded to the hub; held when at least one was;
 *   text   the first line of text of the right form (else the first given).
 *
 * Then the kind's own check (kinds.ts). A kind asked for that this desk does not have is not
 * checked and does not hold.
 *
 * An artifact always (unit S22): what the report hands back beyond the kinds asked for is checked
 * too, and kept when it holds, so a task that asks for no kind has one, and a kind that did not
 * hold may be accepted by hand beside another that did. Each line counts once: a line a kind asked
 * for reads is not read again, and the first kind (in the registry's order) that holds on a line
 * takes it.
 */

export type ProofContext = {
  kinds: ArtifactKinds;
  /** The task the artifacts are for, when the desk knows it: a kind's check is told it. */
  task: Task | null;
  /** The run's folder: a relative path is read from here. */
  folder: string;
  /** Folders a handed-back file may be in. */
  roots: string[];
  /** Uploads the file to the hub; its id and name, or null when it could not be. */
  upload(path: string): Promise<{ id: string; name: string } | null>;
  /** Says something about an artifact in the run's log. */
  note(text: string): void;
};

/** An artifact of `kind` as its check came to. */
export function proofOf(kind: Registered, given: Given, checked: Checked): Proof {
  return {
    kind: kind.id,
    value: given.value,
    ok: checked.ok,
    ask: kind.ask,
    label: kind.label,
    checked: checked.checked,
    ...(given.name !== undefined ? { name: given.name } : {}),
    ...(checked.note ? { note: checked.note } : {}),
  };
}

/** A kind asked for with nothing handed back for it. */
function missing(kind: ProofKind, registered: Registered | null, task: Task | null): Proof {
  if (!registered) {
    // Nobody on this desk can check it: "not checked", and it does not hold.
    return {
      kind,
      value: "",
      ok: false,
      checked: false,
      label: kindLabel(kind, task?.done.labels?.[kind]),
    };
  }
  return {
    kind,
    value: "",
    ok: false,
    ask: registered.ask,
    label: registered.label,
    checked: registered.check !== null,
  };
}

/** Uploads each file named that is inside the roots; one given for each uploaded. */
async function handBack(paths: string[], context: ProofContext): Promise<Given[]> {
  const uploaded: Given[] = [];
  for (const path of paths) {
    const full = inside(resolve(context.folder, path), context.roots);
    if (!full) {
      context.note(`Not handed back: ${path} is not a file in the run's folder or out/.`);
      continue;
    }
    const file = await context.upload(full);
    if (file) uploaded.push({ value: file.id, name: file.name, path: full });
  }
  return uploaded;
}

/** The value to check of those on a kind's lines: the first of the right form, else the first. */
const pick = (ask: ArtifactAsk, values: string[]): string | undefined =>
  values.find((value) => formHolds(ask, value)) ?? values[0];

/**
 * Checks what was handed back on `kind`'s lines: every file for a file, else the one picked. An
 * empty list when nothing was handed back on them.
 */
async function checkLines(
  kind: Registered,
  values: string[],
  context: ProofContext,
): Promise<Proof[]> {
  const check = { task: context.task, folder: context.folder };
  if (kind.ask === "file") {
    const files = await handBack(values, context);
    const proofs: Proof[] = [];
    for (const given of files) {
      proofs.push(proofOf(kind, given, await context.kinds.check(kind, given, check)));
    }
    return proofs;
  }
  const value = pick(kind.ask, values);
  if (value === undefined) return [];
  const given = { value };
  return [proofOf(kind, given, await context.kinds.check(kind, given, check))];
}

/**
 * The artifacts, one for each kind asked for (an artifact for each file handed back), then what
 * the report handed back beyond those kinds that holds (unit S22). Artifacts met before
 * (`previous`) are kept as they are and not checked again.
 */
export async function checkProofs(
  kinds: ProofKind[],
  lines: ReportLine[],
  previous: Proof[],
  context: ProofContext,
): Promise<Proof[]> {
  const valuesOf = (line: string) =>
    lines.filter((one) => one.key === line).map((one) => one.value);
  const proofs: Proof[] = [];
  /** The lines a kind asked for reads: not read again for what is beyond. */
  const used = new Set<string>();
  for (const kind of kinds) {
    const registered = context.kinds.get(kind);
    if (registered) used.add(registered.line);
    const met = previous.filter((proof) => proof.kind === kind && proof.ok);
    if (met.length > 0) {
      proofs.push(...met);
      continue;
    }
    if (!registered) {
      proofs.push(missing(kind, null, context.task));
      continue;
    }
    const checked = await checkLines(registered, valuesOf(registered.line), context);
    proofs.push(...(checked.length > 0 ? checked : [missing(kind, registered, context.task)]));
  }
  return [...proofs, ...(await beyond(kinds, valuesOf, used, previous, context))];
}

/**
 * What the report handed back beyond the kinds asked for, when it holds (unit S22): each kind of
 * this desk in the registry's order, on a line no kind asked for reads and no kind before it took.
 * Those held before are kept as they are; one that does not hold is left out, for nobody asked for
 * it.
 */
async function beyond(
  kinds: ProofKind[],
  valuesOf: (line: string) => string[],
  used: Set<string>,
  previous: Proof[],
  context: ProofContext,
): Promise<Proof[]> {
  const asked = new Set<ProofKind>(kinds);
  const kept = previous.filter((proof) => proof.ok && !asked.has(proof.kind));
  const more: Proof[] = [...kept];
  const taken = new Set(used);
  for (const kind of kept) {
    const line = context.kinds.get(kind.kind)?.line;
    if (line) taken.add(line);
  }
  for (const kind of context.kinds.list()) {
    if (asked.has(kind.id) || taken.has(kind.line)) continue;
    const values = valuesOf(kind.line);
    if (values.length === 0) continue;
    const held = (await checkLines(kind, values, context)).filter((proof) => proof.ok);
    if (held.length === 0) continue;
    more.push(...held);
    taken.add(kind.line);
  }
  return more;
}

/**
 * What a person hands back by hand (Accept, done by hand; unit S27): a link, a file at the hub or
 * a line of text, as an artifact of the first kind it holds for: the kinds the task asks for that
 * take that form and do not hold yet (in the order asked), then this desk's kinds of that form (in
 * the registry's order). One that holds for none is of the first kind tried, not holding. Null
 * when this desk has no kind of that form.
 */
export async function givenProof(
  ask: ArtifactAsk,
  given: Given,
  asked: ProofKind[],
  held: readonly Proof[],
  kinds: ArtifactKinds,
  context: { task: Task | null; folder: string | null },
): Promise<Proof | null> {
  const first = asked
    .filter((kind) => !held.some((proof) => proof.kind === kind && proof.ok))
    .map((kind) => kinds.get(kind))
    .filter((kind): kind is Registered => kind !== null && kind.ask === ask);
  const rest = kinds.list().filter((kind) => kind.ask === ask && !first.includes(kind));
  const tried = [...first, ...rest];
  let fallback: Proof | null = null;
  for (const kind of tried) {
    const proof = proofOf(kind, given, await kinds.check(kind, given, context));
    if (proof.ok) return proof;
    fallback ??= proof;
  }
  return fallback;
}

/** The file's real path when it is a file inside one of the roots; null otherwise. */
function inside(path: string, roots: string[]): string | null {
  let real: string;
  try {
    real = realpathSync(path);
    if (!statSync(real).isFile()) return null;
  } catch {
    return null;
  }
  for (const root of roots) {
    let base: string;
    try {
      base = realpathSync(root);
    } catch {
      continue;
    }
    const rel = relative(base, real);
    if (rel !== "" && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel)) return real;
  }
  return null;
}
