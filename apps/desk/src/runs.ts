import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, extname, isAbsolute, join, resolve } from "node:path";
import {
  type AcceptBody,
  ARTIFACT_MISSING,
  addInput,
  allowed,
  anyArtifact,
  buildRunPrompt,
  doneRefusal,
  type ExecuteBody,
  FileName,
  type FileRef,
  handedBackIds,
  heldFile,
  type InputKind,
  kindLabel,
  type LogKind,
  type LogLine,
  moveRefusal,
  type Need,
  noUsage,
  type Outcome,
  type Proof,
  type ProofKind,
  parseReport,
  type Receipt,
  type Run,
  type RunState,
  receiptOf,
  type Settings,
  type Task,
  unheldKinds,
} from "@spot/core";
import type { AgentRegistry } from "./agents/registry.ts";
import type { AgentEvent, AgentSession } from "./agents/types.ts";
import { HttpError } from "./errors.ts";
import type { Events } from "./events.ts";
import type { ArtifactKinds } from "./extensions/kinds.ts";
import type { HubClient } from "./hub-client.ts";
import { checkProofs, givenProof } from "./proofs.ts";
import { ALWAYS } from "./spot-artifacts/main.ts";
import type { RunMemo, RunRecord, SeedClock, Store } from "./store.ts";

/*
 * Runs (design section 7, "How a run moves"). A run is one execution of a task by the receiver's
 * agent in a folder on this machine. Each turn of the agent is one `start` of its adapter; the
 * turn's end decides the run's state; the person's `say`, `permit`, `check`, `done` and `stop`
 * move it on. Runs and their log lines are kept in `desk.db` and told on the event stream as they
 * happen. Several runs may go at once.
 *
 * The hub is told by `sync`, which compares the run with the task as the hub has it and makes the
 * moves that are missing (start, progress, finish). One that fails is tried again when the link
 * with the hub is back.
 *
 * What a run measures (`Run.usage`, design section 7) is counted here, the same way for every
 * agent: a turn handed to the agent adds one to `turns`, and the time from handing it over until its
 * `turn-end` arrives (or it is stopped) is added to `workMs`; time spent waiting for the person is
 * not. The tokens are the agent's own totals, as its last `turn-end` gave them.
 *
 * What the person gives the agent during a run is kept with it, in order (`Run.inputs`, unit S17):
 * what they say (an answer when the run waited for input, its question with it), a permission
 * allowed or refused, a run accepted by hand, a stop. The hub gets them with every `finish`.
 *
 * An artifact always (unit S22): a run is done only when the kinds The Definition of Done names
 * hold and at least one artifact does (`@spot/core`'s artifact.ts); otherwise it waits for an
 * artifact (needs-proof: the code keeps the older name). The person may accept it by hand, with a
 * link or a file of their own, once one holds. Work the sender returns for changes reopens the
 * task's latest run: it waits for the person, asked what the sender wants changed.
 *
 * Seed mode (unit S23; SPOT_SEED=1, the demo's seeding alone): a move may carry the time it
 * happened (`at`, from the request's x-spot-at), and a run of the scripted agent may be started
 * with pretend figures. Such a run keeps its own clock (`RunMemo.seed`): each turn begins at the
 * time its request gave; a pretend turn's log lines and the messages said during it are spread
 * evenly over its share of the pretend work (shared among the pretend turns by their lines); a
 * stop ends its turn when it was given. The usage and cost are the pretend figures, plus what any
 * later turn the person gives for real measures.
 */

/** What the run manager and the asking need from the desk. */
export type DeskContext = {
  home: string;
  store: Store;
  events: Events;
  agents: AgentRegistry;
  /** The kinds of artifact this desk has (unit S27). */
  kinds: ArtifactKinds;
  /** My person id. A 409 before joining. */
  me(): string;
  /** The hub's client; `at` (seed mode, unit S23) is sent as the time of what it stamps. */
  hub(at?: string | null): HubClient;
  /** Seed mode (unit S23): started with SPOT_SEED=1, for the demo's examples. */
  seed?: boolean;
  /** The task as the desk knows it, or as the hub gives it. */
  task(id: string): Promise<Task>;
  /** Keeps a task the hub answered with. */
  took(task: Task): Task;
  personName(id: string): string;
  settings(): Settings;
  /** Something the state depends on may have changed. */
  publish(): void;
};

export const CLOSED_QUESTION = "Spot was closed while this was running. Say something to carry on.";
export const ALLOWED_TEXT = "You may use it now. Carry on.";
export const REFUSED_TEXT = "That was refused. Find another way, or say why you cannot.";

/** How often runs waiting for an artifact are checked again. */
const RECHECK_MS = 2 * 60 * 1000;
const MAX_FILE_BYTES = 25 * 1024 * 1024;

const needs: Partial<Record<RunState, Need>> = {
  "needs-input": "input",
  "needs-permission": "permission",
  "needs-proof": "proof",
  "needs-look": "look",
};
const finished = (state: RunState) => state === "done" || state === "failed" || state === "stopped";

/**
 * The kinds asked for as the run prompt says them (unit S27): each by this desk's label and its
 * sentence, or by the task's label with none when this desk does not have it.
 */
export function askedKinds(kinds: ArtifactKinds, task: Pick<Task, "done">) {
  return task.done.proofs.map((kind) => {
    const registered = kinds.get(kind);
    return {
      label: kindLabel(kind, registered?.label, task.done.labels?.[kind]),
      report: registered?.report ?? null,
    };
  });
}

// ── the task's folders ──────────────────────────────────────────────────────

export function taskFolders(home: string, taskId: string): { inDir: string; outDir: string } {
  // Ids come from the hub; one that could lead out of tasks/ is not taken.
  if (!/^[\w-]+$/.test(taskId)) throw new HttpError(502, "The hub gave a task id that is not one.");
  const base = join(home, "tasks", taskId);
  return { inDir: join(base, "in"), outDir: join(base, "out") };
}

/** Downloads the task's attachments to `tasks/<id>/in/`; their absolute paths, in order. */
export async function fetchAttachments(ctx: DeskContext, task: Task): Promise<string[]> {
  const { inDir } = taskFolders(ctx.home, task.id);
  mkdirSync(inDir, { recursive: true });
  const used = new Set<string>();
  const paths: string[] = [];
  for (const file of task.files) {
    // Two attachments of one name are kept apart by the start of their ids.
    const name = used.has(file.name) ? `${file.id.slice(0, 8)}-${file.name}` : file.name;
    // Names and ids come from the hub, which takes only names with no folders in them; nor does
    // the desk.
    if (!FileName.safeParse(name).success) {
      throw new HttpError(502, `The hub gave an attachment a name that is not a file's: ${name}`);
    }
    used.add(name);
    const res = await ctx.hub().download(file.id);
    const path = join(inDir, name);
    writeFileSync(path, Buffer.from(await res.arrayBuffer()));
    paths.push(path);
  }
  return paths;
}

/** The folder, when it is an absolute path to a folder that exists; a 400 otherwise. */
export function existingFolder(folder: string): string {
  if (!isAbsolute(folder)) throw new HttpError(400, "folder is an absolute path.");
  const path = resolve(folder);
  let ok = false;
  try {
    ok = statSync(path).isDirectory();
  } catch {
    ok = false;
  }
  if (!ok) throw new HttpError(400, `${path} is not a folder.`);
  return path;
}

const mimes: Record<string, string> = {
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".csv": "text/csv",
  ".json": "application/json",
  ".html": "text/html",
  ".pdf": "application/pdf",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".zip": "application/zip",
};

/**
 * The type a file handed back is sent with: by its extension, else plain text when its bytes are
 * UTF-8 with no NUL (scripts and source files, so the sender's tab shows them), else bytes.
 */
export function mimeOf(name: string, bytes: Uint8Array): string {
  const known = mimes[extname(name).toLowerCase()];
  if (known) return known;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
    if (!text.includes("\u0000")) return "text/plain; charset=utf-8";
  } catch {
    // Not UTF-8.
  }
  return "application/octet-stream";
}

// ── the run manager ─────────────────────────────────────────────────────────

/** The agent's current turn of a run. */
type Turn = {
  session: AgentSession;
  /** When the desk handed it to the agent (ms). */
  begunAt: number;
  /** When its `turn-end` arrived (ms), or null. */
  endAt: number | null;
  /** Its working time has been added to the run's. */
  counted: boolean;
  /** Its `turn-end` has come (or it ended without one). */
  ended: boolean;
  /** What was said after the turn ended but before the run had settled: said by resuming. */
  held: string[];
  /** Stopped by the person, or by the desk closing: what it gives now is ignored. */
  stopped: boolean;
  /** A pretend turn of a seeded run (unit S23): its time is the pretend work's, not measured. */
  pretend: boolean;
  /** Kept when its events have ended (the process has gone). */
  gone: Promise<void>;
};

export class Runs {
  /** The current turn of each run that has one. */
  private readonly turns = new Map<string, Turn>();
  /** The last turn of each run, until its process has gone. */
  private readonly gone = new Map<string, Promise<void>>();
  private readonly locks = new Map<string, Promise<unknown>>();
  private readonly hubQueue = new Map<string, Promise<void>>();
  private readonly timer: NodeJS.Timeout;
  private closing = false;

  constructor(private readonly ctx: DeskContext) {
    // A run marked running has lost its agent: the desk stopped while it worked.
    for (const record of ctx.store.runs()) {
      if (record.run.state !== "running") continue;
      record.run = {
        ...record.run,
        state: "needs-input",
        question: CLOSED_QUESTION,
        since: new Date().toISOString(),
      };
      record.memo = { ...record.memo, synced: false };
      ctx.store.putRun(record);
      this.line(record.run.id, "note", CLOSED_QUESTION);
    }
    this.timer = setInterval(() => this.recheckAll(), RECHECK_MS);
    this.timer.unref();
  }

  // ── reading ───────────────────────────────────────────────────────────────

  list(): Run[] {
    return this.ctx.store.runs().map((record) => record.run);
  }

  get(id: string): Run {
    return this.record(id).run;
  }

  log(id: string, after: number): LogLine[] {
    this.record(id);
    return this.ctx.store.log(id, after);
  }

  // ── moves ─────────────────────────────────────────────────────────────────

  /**
   * Held as a lock, so a desk that is closing waits for a run the hub may have been told of: it is
   * kept, and found waiting for the person when the desk starts again.
   */
  execute(taskId: string, body: ExecuteBody, at: string | null = null): Promise<Run> {
    return this.locked(`execute:${taskId}`, () => this.startRun(taskId, body, at));
  }

  private async startRun(taskId: string, body: ExecuteBody, at: string | null): Promise<Run> {
    const { ctx } = this;
    // Pretend figures are the demo's seeding's alone, and the scripted agent's (unit S23).
    if (body.pretend && !ctx.seed) {
      throw new HttpError(400, "pretend figures are for the demo's seeding (SPOT_SEED=1) only.");
    }
    const settings = ctx.settings();
    const task = await ctx.task(taskId);
    if (!allowed(task, ctx.me(), "start")) {
      throw new HttpError(403, moveRefusal("start", task.status));
    }
    // A task of my own is run once its Definition of Done is written (unit S19).
    const missing = doneRefusal(task, "start", task.from, task.to);
    if (missing) throw new HttpError(409, missing);
    const folder = existingFolder(body.folder);
    const agent = body.agent ?? settings.agent;
    await ctx.agents.ready(agent);
    const model = body.model === undefined ? settings.model : body.model;
    const permission = body.permission ?? settings.permission;
    if (body.pretend && agent !== "fake") {
      throw new HttpError(400, "pretend figures are for the scripted agent only.");
    }

    const attachmentPaths = await fetchAttachments(ctx, task);
    const { inDir, outDir } = taskFolders(ctx.home, task.id);
    mkdirSync(outDir, { recursive: true });
    const message = buildRunPrompt({
      task,
      senderName: ctx.personName(task.from),
      prompt: body.prompt,
      attachmentPaths,
      outFolder: outDir,
      kinds: askedKinds(ctx.kinds, task),
      always: ALWAYS,
    });
    // Once the hub is told, the task is running: a desk that is closing tells it nothing new.
    if (this.closing) throw new HttpError(503, "The desk is closing.");
    const started = ctx.took(await ctx.hub(at).start(task.id, { runPrompt: body.prompt }));

    const startedAt = at ?? new Date().toISOString();
    const pretend = body.pretend ?? null;
    const run: Run = {
      id: randomUUID(),
      taskId: task.id,
      title: started.title,
      from: started.from,
      folder,
      agent,
      model,
      permission,
      state: "running",
      question: null,
      denied: [],
      proofs: [],
      summary: null,
      error: null,
      // Pretend figures (seed mode) stand in place of what the run measures.
      costUsd: pretend?.costUsd ?? null,
      usage: pretend
        ? {
            workMs: pretend.workMs,
            turns: 0,
            tokensIn: pretend.tokensIn,
            tokensOut: pretend.tokensOut,
          }
        : noUsage(),
      inputs: [],
      startedAt,
      endedAt: null,
      since: startedAt,
    };
    const record: RunRecord = {
      run,
      session: null,
      memo: {
        prompt: body.prompt,
        message,
        model,
        kinds: started.done.proofs,
        allow: [],
        extraDirs: [inDir, outDir],
        named: null,
        synced: true,
        inputsCut: false,
        handed: [],
        // A return before this run (its task was returned, then failed) is not this run's.
        returnedAt: started.events.findLast((event) => event.kind === "returned")?.at ?? null,
        // Seed mode (unit S23): a run started at a given time, or with pretend figures, keeps its
        // own clock.
        ...(ctx.seed && (at || pretend)
          ? {
              seed: {
                pretend,
                turns: [],
                said: [],
                realMs: 0,
                base: { tokensIn: 0, tokensOut: 0, costUsd: 0 },
              } satisfies SeedClock,
            }
          : {}),
      },
    };
    this.save(record);
    this.begin(record, message, { at: startedAt, pretend: pretend !== null });
    return run;
  }

  say(id: string, text: string, at: string | null = null): Promise<void> {
    return this.locked(id, async () => {
      const record = this.record(id);
      const { state } = record.run;
      if (state === "done") throw new HttpError(409, "The run is done.");
      const turn = this.turns.get(id);
      if (state === "running" && turn && !turn.stopped) {
        const kept = this.given(record, "message", text, null, at);
        const line = this.line(id, "me", text, at);
        // Said during a pretend turn: its time follows its line's, spread with the turn (S23).
        if (kept !== null && turn.pretend)
          record.memo.seed?.said.push({ input: kept, seq: line.seq });
        this.save(record);
        if (turn.ended) turn.held.push(text);
        else turn.session.send(text);
        return;
      }
      if (state === "failed" || state === "stopped") await this.mayStartAgain(record);
      // Said to a run waiting for input, it answers the run's question, which is kept with it.
      if (state === "needs-input")
        this.given(record, "answer", text, record.run.question ?? "", at);
      else this.given(record, "message", text, null, at);
      this.line(id, "me", text, at);
      // Changes asked for after my look (unit S31): what the agent hands back next is checked
      // afresh, as after a return; the files it handed back before stay at the hub.
      if (state === "needs-look") {
        record.run = { ...record.run, proofs: [], summary: null };
        record.memo = { ...record.memo, named: null };
      }
      await this.resume(record, text, {}, this.personAt(record, at));
      await this.told(id);
    });
  }

  stop(id: string, at: string | null = null): Promise<Run> {
    return this.locked(id, async () => {
      const record = this.record(id);
      if (finished(record.run.state)) {
        throw new HttpError(409, `The run is ${record.run.state} already.`);
      }
      const turn = this.turns.get(id);
      if (turn) {
        turn.stopped = true;
        turn.session.stop();
        this.turns.delete(id);
        this.worked(record, turn);
      }
      this.given(record, "stop", "", null, at);
      this.line(id, "note", "Stopped.", at);
      const run = this.settle(record, { state: "stopped" }, at ?? new Date().toISOString());
      await this.told(id);
      return run;
    });
  }

  permit(id: string, allow: boolean, at: string | null = null): Promise<Run> {
    return this.locked(id, async () => {
      const record = this.record(id);
      if (record.run.state !== "needs-permission") {
        throw new HttpError(409, "The run is not waiting for a permission.");
      }
      const tools = [...new Set(record.run.denied.map((denied) => denied.tool))];
      // What was asked for, one line for each thing, as the run's screen shows it.
      const asked = record.run.denied.map((denied) => `${denied.tool} ${denied.input}`);
      this.given(record, allow ? "allow" : "refuse", "", asked.join("\n"), at);
      this.line(id, "note", `${allow ? "Allowed" : "Refused"}: ${tools.join(", ")}.`, at);
      const memo = allow ? { allow: [...new Set([...record.memo.allow, ...tools])] } : {};
      const text = allow ? ALLOWED_TEXT : REFUSED_TEXT;
      const run = await this.resume(record, text, memo, this.personAt(record, at));
      await this.told(id);
      return run;
    });
  }

  check(id: string, at: string | null = null): Promise<Run> {
    return this.locked(id, async () => {
      const record = this.record(id);
      if (record.run.state !== "needs-proof") {
        throw new HttpError(409, "The run is not waiting for an artifact.");
      }
      const run = await this.proofs(record, record.run.summary ?? "", at);
      await this.told(id);
      return run;
    });
  }

  /**
   * Accepted by hand (unit S22; it was "done by hand"): the person takes the run as done, with a
   * link or a file of their own when they give one. At least one artifact must hold, counting the
   * one given (a 422 otherwise); a kind asked for that did not hold may be accepted beside it. The
   * input kept says what was given (the link, the file's name), else the kinds that did not hold.
   */
  done(id: string, body: AcceptBody = {}, at: string | null = null): Promise<Run> {
    return this.locked(id, async () => {
      const record = this.record(id);
      const { state } = record.run;
      if (state === "needs-look") return this.looked(record, body, at);
      if (state !== "needs-proof" && state !== "needs-input") {
        throw new HttpError(409, "Only a run waiting for an artifact or for you can be accepted.");
      }
      const task = await this.taskOf(record.run.taskId);
      const given = await this.artifactGiven(body, record, task);
      // What is given takes the place of one of its kind that did not hold.
      const proofs = given
        ? [
            ...record.run.proofs.filter((proof) => proof.ok || proof.kind !== given.proof.kind),
            given.proof,
          ]
        : record.run.proofs;
      if (!anyArtifact(proofs)) throw new HttpError(422, ARTIFACT_MISSING);
      const unheld = unheldKinds(record.memo.kinds, proofs).map((kind) =>
        this.labelOf(kind, proofs, task),
      );
      const about = given ? given.about : unheld.length > 0 ? unheld.join("\n") : null;
      this.given(record, "by-hand", "", about, at);
      if (given?.file)
        record.memo = { ...record.memo, handed: [...record.memo.handed, given.file] };
      const accepted = given ? `Accepted by hand, with ${given.about}.` : "Accepted by hand.";
      this.line(id, "note", accepted, at);
      const summary = record.run.summary ?? "Accepted by hand.";
      const run = this.settle(record, { state: "done", proofs, summary }, at);
      await this.told(id);
      return run;
    });
  }

  /**
   * Accepted after my own look at what the agent made (unit S31): what would have happened at the
   * run's end happens now: it is done, with what it handed back (the hub puts the task in review
   * when its sender asked to sign it off). Nothing is given with it, and nothing is kept as an
   * input: the agent's work is taken as it is.
   */
  private async looked(record: RunRecord, body: AcceptBody, at: string | null): Promise<Run> {
    if (body.link !== undefined || body.fileId !== undefined || body.text !== undefined) {
      throw new HttpError(400, "A run waiting for your look is accepted as it is.");
    }
    this.line(record.run.id, "note", "Accepted.", at);
    const summary = record.run.summary ?? "";
    const run = this.settle(record, { state: "done", proofs: record.run.proofs, summary }, at);
    await this.told(record.run.id);
    return run;
  }

  /**
   * The link, the file or the line of text given with an accept, as an artifact of the first kind
   * it holds for (unit S27: the kinds the task asks for that do not hold yet, then this desk's); a
   * file must be at the hub, and one I uploaded: the hub takes no other as handed back (an
   * attachment of the task, say, is not).
   */
  private async artifactGiven(
    body: AcceptBody,
    record: RunRecord,
    task: Task | null,
  ): Promise<{ proof: Proof; about: string; file: FileRef | null } | null> {
    const context = { task, folder: record.run.folder };
    const kindOf = async (ask: "link" | "file" | "text", value: string, name?: string) => {
      const given = name === undefined ? { value } : { value, name };
      const proof = await givenProof(
        ask,
        given,
        record.memo.kinds,
        record.run.proofs,
        this.ctx.kinds,
        context,
      );
      if (!proof) throw new HttpError(400, `This desk has no kind of artifact handed back so.`);
      return proof;
    };
    if (body.link !== undefined) {
      return { proof: await kindOf("link", body.link), about: body.link, file: null };
    }
    if (body.text !== undefined) {
      return { proof: await kindOf("text", body.text), about: body.text, file: null };
    }
    if (body.fileId === undefined) return null;
    let file: FileRef;
    try {
      const found = await this.ctx.hub().fileRef(body.fileId);
      if (found.by !== null && found.by !== this.ctx.me()) {
        throw new HttpError(422, "That file is not yours: hand back a file you uploaded.");
      }
      file = found.file;
    } catch (error) {
      if (error instanceof HttpError && (error.status === 404 || error.status === 403)) {
        throw new HttpError(422, "That file is not at the hub: hand it back again.");
      }
      throw error;
    }
    const proof = await kindOf("file", file.id, file.name);
    // When: the time the run settles (`settle` fills it in, a seeded run's time too).
    const made = { size: file.size, by: this.ctx.me() };
    return { proof: proof.ok ? { ...proof, ...made } : proof, about: file.name, file };
  }

  /** The task, as the desk knows it or the hub gives it; null when neither can. */
  private async taskOf(id: string): Promise<Task | null> {
    try {
      return await this.ctx.task(id);
    } catch {
      return null;
    }
  }

  /** A kind in words: this desk's label, the artifact's, the task's, else its id. */
  private labelOf(kind: ProofKind, proofs: readonly Proof[], task: Task | null): string {
    return kindLabel(
      kind,
      this.ctx.kinds.get(kind)?.label,
      proofs.find((proof) => proof.kind === kind)?.label,
      task?.done.labels?.[kind],
    );
  }

  /**
   * The sender returned the work for changes (unit S22): the task's latest run, done, waits for the
   * person again, asked what the sender wants changed; when they answer, the same session carries
   * on, and the run's new ending is checked afresh (what it handed back before is the task's result
   * on the hub until then). Each return reopens the run once: also one that came while the desk was
   * closed, found when it connects.
   */
  returned(task: Task): void {
    const back = task.events.at(-1);
    if (task.status !== "running" || task.needs !== "input" || back?.kind !== "returned") return;
    const latest = this.latest().find((run) => run.taskId === task.id);
    if (!latest || task.to !== this.ctx.me()) return;
    void this.locked(latest.id, async () => {
      const record = this.record(latest.id);
      if (record.memo.returnedAt === back.at) return;
      record.memo = { ...record.memo, returnedAt: back.at, named: null };
      if (record.run.state !== "done") {
        this.ctx.store.putRun(record);
        return;
      }
      const question = `${this.ctx.personName(task.from)} wants changes: ${back.text}`;
      // A seeded run (unit S23) came to wait for the person when the return was made.
      const at = record.memo.seed ? back.at : null;
      this.line(record.run.id, "ask", question, at);
      this.settle(record, { state: "needs-input", question, proofs: [], summary: null }, at);
    }).catch(() => {});
  }

  /** Kept when the hub has been told what the task's latest run is now (or could not be). */
  async settled(taskId: string): Promise<void> {
    const latest = this.latest().find((run) => run.taskId === taskId);
    if (latest) await this.told(latest.id);
  }

  /**
   * The receipt of the task's latest run as this desk alone knows it, once the run has ended: for
   * when the hub cannot be reached. Null when there is none.
   */
  ownReceipt(task: Task): Receipt | null {
    const latest = this.latest().find((run) => run.taskId === task.id);
    const record = latest ? this.ctx.store.run(latest.id) : null;
    if (!record || !finished(record.run.state)) return null;
    const { run, memo } = record;
    const status = run.state as Outcome;
    // The note is on the hub's result of this run, when the hub has it.
    const note = task.result?.startedAt === run.startedAt ? task.result.note : "";
    const handed = handedBackIds(run.proofs);
    return receiptOf(
      { ...task, runPrompt: memo.prompt },
      {
        summary: status === "done" ? (run.summary ?? "") : "",
        proofs: run.proofs,
        costUsd: run.costUsd,
        model: run.model,
        usage: run.usage,
        agent: this.ctx.agents.get(run.agent)?.name ?? run.agent,
        startedAt: run.startedAt,
        endedAt: run.endedAt ?? run.startedAt,
        note,
        inputs: run.inputs,
        inputsCut: memo.inputsCut,
        byHand: false,
      },
      memo.handed.filter((file) => handed.includes(file.id)),
      status,
    );
  }

  /** Runs whose hub moves failed are told again (the link with the hub is back). */
  resync(): void {
    for (const record of this.ctx.store.runs()) {
      if (!record.memo.synced) void this.sync(record.run.id);
    }
    // A file that could not be handed back while the hub was away is handed back now.
    this.recheckAll();
  }

  /** Stops every agent without changing a run: those left running are found when it starts. */
  async close(): Promise<void> {
    this.closing = true;
    clearInterval(this.timer);
    for (const [id, turn] of this.turns) {
      turn.stopped = true;
      turn.session.stop();
      // The time it worked is kept with the run, which is found waiting when the desk starts.
      const record = this.ctx.store.run(id);
      if (record && !turn.counted) {
        this.worked(record, turn);
        this.ctx.store.putRun(record);
      }
    }
    const pending = [...this.gone.values(), ...this.locks.values(), ...this.hubQueue.values()];
    await Promise.race([
      Promise.allSettled(pending),
      new Promise((resolve) => setTimeout(resolve, 5000).unref()),
    ]);
  }

  // ── the agent's turns ─────────────────────────────────────────────────────

  /**
   * Starts a turn of the agent with `prompt`, carrying on the run's session if it has one. A
   * seeded run's clock (unit S23) gets the turn: when it began (`at`; null: it carries the last
   * one on) and whether it is a pretend turn.
   */
  private begin(
    record: RunRecord,
    prompt: string,
    clock: { at: string | null; pretend: boolean } = { at: null, pretend: false },
  ): void {
    // A desk that is closing starts no agent: the run is left running, and found when it starts.
    if (this.closing) return;
    const seed = record.memo.seed;
    let pretendTurn = false;
    if (seed) {
      const last = seed.turns.at(-1);
      // A turn that ended with the person speaking is carried on by this one.
      if (last && last.to === null) {
        last.to = this.ctx.store.lastSeq(record.run.id);
        if (!last.pretend) last.endedAt = new Date().toISOString();
      }
      pretendTurn = seed.pretend !== null && clock.pretend;
      seed.turns.push({
        at: clock.at ?? last?.at ?? record.run.startedAt,
        from: this.ctx.store.lastSeq(record.run.id) + 1,
        to: null,
        pretend: pretendTurn,
        stoppedAt: null,
        endedAt: null,
      });
    }
    const { run, memo } = record;
    const adapter = this.ctx.agents.get(run.agent);
    let session: AgentSession;
    const begunAt = Date.now();
    try {
      if (!adapter) throw new Error(`There is no agent called ${run.agent}.`);
      session = adapter.start({
        cwd: run.folder,
        prompt,
        extraDirs: memo.extraDirs,
        permission: run.permission,
        model: memo.model,
        resume: record.session,
        allow: memo.allow,
      });
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      void this.locked(run.id, () => this.turnEnd(run.id, null, failure(text)));
      return;
    }
    const turn: Turn = {
      session,
      begunAt,
      endAt: null,
      counted: false,
      ended: false,
      held: [],
      stopped: false,
      pretend: pretendTurn,
      gone: Promise.resolve(),
    };
    this.turns.set(run.id, turn);
    // One more turn handed to the agent.
    record.run = { ...run, usage: { ...run.usage, turns: run.usage.turns + 1 } };
    this.save(record);
    turn.gone = this.follow(run.id, turn);
    this.gone.set(run.id, turn.gone);
    void turn.gone.then(() => {
      if (this.gone.get(run.id) === turn.gone) this.gone.delete(run.id);
    });
  }

  /** Reads the turn's events until they end. */
  private async follow(id: string, turn: Turn): Promise<void> {
    try {
      for await (const event of turn.session.events) {
        if (turn.stopped || this.closing) continue;
        if (event.type === "turn-end") {
          turn.ended = true;
          turn.endAt = Date.now();
          void this.locked(id, () => this.turnEnd(id, turn, event));
        } else {
          this.took(id, event);
        }
      }
    } catch (error) {
      if (!turn.ended && !turn.stopped && !this.closing) {
        turn.ended = true;
        turn.endAt = Date.now();
        const text = error instanceof Error ? error.message : String(error);
        void this.locked(id, () => this.turnEnd(id, turn, failure(text)));
      }
    } finally {
      if (!turn.ended && !turn.stopped && !this.closing) {
        turn.ended = true;
        turn.endAt = Date.now();
        const why = "The agent ended without finishing its turn.";
        void this.locked(id, () => this.turnEnd(id, turn, failure(why)));
      }
      if (this.turns.get(id) === turn && (turn.stopped || this.closing)) this.turns.delete(id);
    }
  }

  /** An event of a turn: the session, the agent's words, a tool. */
  private took(id: string, event: AgentEvent): void {
    if (event.type === "session") {
      const record = this.record(id);
      if (record.session === event.id && record.run.model === (event.model ?? record.run.model)) {
        return;
      }
      record.session = event.id;
      record.run = { ...record.run, model: event.model ?? record.run.model };
      this.save(record);
    } else if (event.type === "text") {
      this.line(id, "agent", event.text);
    } else if (event.type === "tool") {
      this.line(id, "tool", event.text);
    } else if (event.type === "out") {
      this.line(id, "out", event.text);
    }
  }

  /** The end of a turn decides the run's state (design section 7, step 3). */
  private async turnEnd(
    id: string,
    turn: Turn | null,
    end: AgentEvent & { type: "turn-end" },
  ): Promise<void> {
    if (this.closing) return;
    // A turn that is no longer the run's (stopped, or followed by another) has nothing to say.
    if (turn ? turn.stopped || this.turns.get(id) !== turn : this.turns.has(id)) return;
    if (turn) this.turns.delete(id);
    const record = this.record(id);
    if (record.run.state !== "running") return;
    if (turn) this.worked(record, turn);
    const { usage } = record.run;
    record.run = {
      ...record.run,
      costUsd: end.costUsd ?? record.run.costUsd,
      usage: {
        ...usage,
        tokensIn: end.tokensIn ?? usage.tokensIn,
        tokensOut: end.tokensOut ?? usage.tokensOut,
      },
    };
    // A seeded run's pretend figures stand in place of what the agent reported (unit S23).
    this.pretendFigures(record, turn, end);
    // What the turn took is kept now: checking the artifacts may outlast the desk, which then finds
    // the run waiting for the person when it starts again, with this turn counted.
    this.ctx.store.putRun(record);

    if (turn && turn.held.length > 0 && !end.error) {
      // The person spoke as the turn ended: the agent hears it before anything is settled.
      await this.resume(record, turn.held.join("\n\n"), {}, { at: null, pretend: turn.pretend });
      return;
    }
    if (end.error) {
      this.line(id, "error", end.error);
      this.settle(record, { state: "failed", error: end.error });
      return;
    }
    if (end.denied.length > 0) {
      for (const denied of end.denied)
        this.line(id, "note", `Refused: ${denied.tool} ${denied.input}`);
      this.settle(record, { state: "needs-permission", denied: end.denied });
      return;
    }
    const report = parseReport(end.finalText);
    switch (report.kind) {
      case "ask":
      case "none": {
        const question =
          (report.kind === "ask" ? report.question : "") ||
          end.finalText.trim() ||
          "The agent stopped without a word.";
        this.line(id, "ask", question);
        this.settle(record, { state: "needs-input", question });
        return;
      }
      case "failed": {
        const reason = report.reason || "The agent says the task cannot be done.";
        this.line(id, "error", reason);
        this.settle(record, { state: "failed", error: reason });
        return;
      }
      case "done": {
        record.memo = { ...record.memo, named: report.lines };
        await this.proofs(record, report.summary);
        return;
      }
    }
  }

  /**
   * Checks the artifacts: done when each kind asked for holds and at least one artifact does
   * (unit S22); waiting for an artifact (needs-proof) otherwise.
   */
  private async proofs(record: RunRecord, summary: string, at: string | null = null): Promise<Run> {
    const { run, memo } = record;
    const { outDir } = taskFolders(this.ctx.home, run.taskId);
    const handed: FileRef[] = [];
    const task = await this.taskOf(run.taskId);
    const checked = await checkProofs(memo.kinds, memo.named ?? [], run.proofs, {
      kinds: this.ctx.kinds,
      task,
      folder: run.folder,
      roots: [run.folder, outDir],
      upload: (path) => this.upload(run.id, path, handed),
      note: (text) => this.line(run.id, "note", text),
    });
    // A file handed back says its size, who made it and when (unit S31), as the hub keeps it.
    const proofs = checked.map((proof) => this.made(proof, handed));
    if (this.closing) return run;
    const fresh = this.record(run.id);
    fresh.memo = { ...memo, handed: [...memo.handed, ...handed] };
    fresh.run = { ...fresh.run, costUsd: run.costUsd, usage: run.usage };
    const missing = unheldKinds(memo.kinds, proofs).map((kind) => this.labelOf(kind, proofs, task));
    if (missing.length === 0 && anyArtifact(proofs)) {
      // My own look first (unit S31): the agent handed back a file, so the run waits for me to
      // look at what it made before the task goes on.
      if (proofs.some(heldFile)) {
        if (fresh.run.state !== "needs-look") {
          this.line(
            run.id,
            "note",
            "Look at what the agent made, then accept it or ask for changes.",
            at,
          );
        }
        return this.settle(fresh, { state: "needs-look", proofs, summary }, at);
      }
      return this.settle(fresh, { state: "done", proofs, summary }, at);
    }
    if (fresh.run.state !== "needs-proof") {
      const what = missing.length > 0 ? `: ${missing.join(", ")}` : "";
      this.line(run.id, "note", `Waiting for an artifact${what}.`, at);
    }
    return this.settle(fresh, { state: "needs-proof", proofs, summary }, at);
  }

  /**
   * A file this run just handed back, with its size, who made it (me) and when (unit S31); any
   * other artifact as it is.
   */
  private made(proof: Proof, handed: readonly FileRef[]): Proof {
    const file = heldFile(proof) ? handed.find((one) => one.id === proof.value) : undefined;
    if (!file || proof.by !== undefined) return proof;
    // When: the time the run settles (`settle` fills it in, a seeded run's time too).
    return { ...proof, size: file.size, by: this.ctx.me() };
  }

  /** Hands a file back: uploads it to the hub and adds it to `handed`. Its id and name, or null. */
  private async upload(
    id: string,
    path: string,
    handed: FileRef[],
  ): Promise<{ id: string; name: string } | null> {
    const name = basename(path);
    try {
      const bytes = readFileSync(path);
      if (bytes.length > MAX_FILE_BYTES) {
        this.line(id, "note", `Not handed back: ${name} is over 25 MB.`);
        return null;
      }
      const file = await this.ctx.hub().upload(name, bytes, mimeOf(name, bytes));
      handed.push(file);
      this.line(id, "note", `Handed back: ${name}.`);
      return { id: file.id, name: file.name };
    } catch (error) {
      const text = error instanceof Error ? error.message : String(error);
      this.line(id, "error", `${name} could not be handed back: ${text}`);
      return null;
    }
  }

  /**
   * Back to running: the agent carries its session on with `text`. `clock`: when the turn begins
   * and whether it is a pretend one (a seeded run, unit S23).
   */
  private async resume(
    record: RunRecord,
    text: string,
    memo: Partial<RunMemo> = {},
    clock: { at: string | null; pretend: boolean } = { at: null, pretend: false },
  ): Promise<Run> {
    const previous = this.turns.get(record.run.id);
    if (previous) {
      previous.stopped = true;
      previous.session.stop();
      this.turns.delete(record.run.id);
      this.worked(record, previous);
    }
    // The last turn's process has gone before the next begins.
    await this.gone.get(record.run.id);
    record.memo = { ...record.memo, ...memo };
    const run = this.settle(record, { state: "running" }, clock.at);
    // Without a session (the agent never gave one) it starts again with the whole task.
    const prompt = record.session ? text : `${record.memo.message}\n\n${text}`;
    this.begin(record, prompt, clock.at === null ? clock : { ...clock, at: run.since });
    return run;
  }

  /** A failed or stopped run may go again only as the latest run of a task that may start. */
  private async mayStartAgain(record: RunRecord): Promise<void> {
    const latest = this.latest().find((run) => run.taskId === record.run.taskId);
    if (latest && latest.id !== record.run.id) {
      throw new HttpError(409, "A later run of this task has started; say it there.");
    }
    const task = await this.ctx.task(record.run.taskId);
    if (task.status !== "running" && !allowed(task, this.ctx.me(), "start")) {
      throw new HttpError(403, `The task is ${task.status} now.`);
    }
  }

  /**
   * Puts the run in a state, keeps it, tells the screens and then the hub. `at`: when, for a move
   * that gave its time (seed mode, unit S23); a seeded run's turn that ends here ends when its clock
   * says.
   */
  private settle(
    record: RunRecord,
    change: Partial<Run> & { state: RunState },
    at: string | null = null,
  ): Run {
    const end = finished(change.state);
    let now = at ?? new Date().toISOString();
    const seed = record.memo.seed;
    const open = seed?.turns.at(-1);
    if (seed && open && open.to === null && change.state !== "running") {
      open.to = this.ctx.store.lastSeq(record.run.id);
      if (change.state === "stopped") open.stoppedAt = now;
      if (!open.pretend) open.endedAt = now;
      const ended = this.retime(record);
      if (ended && at === null) now = ended;
    }
    // When it came to this state (unit S21); the same state settled again keeps its time.
    const since = change.state === record.run.state ? record.run.since : now;
    // A file just handed back (its maker known, its time not yet) was handed back now (unit S31).
    const proofs = change.proofs?.map((proof) =>
      proof.by !== undefined && proof.at === undefined ? { ...proof, at: now } : proof,
    );
    record.run = {
      ...record.run,
      question: null,
      denied: [],
      error: null,
      ...change,
      ...(proofs ? { proofs } : {}),
      endedAt: end ? now : null,
      since,
    };
    record.memo = { ...record.memo, synced: false };
    this.save(record);
    void this.sync(record.run.id);
    return record.run;
  }

  // ── the hub ───────────────────────────────────────────────────────────────

  /** Kept when the hub has been told (or could not be) what the run is now. */
  private told(id: string): Promise<void> {
    return (this.hubQueue.get(id) ?? Promise.resolve()).catch(() => {});
  }

  /** Tells the hub what it does not know yet of the run, one call after another. */
  private sync(id: string): Promise<void> {
    const before = this.hubQueue.get(id) ?? Promise.resolve();
    const next = before.catch(() => {}).then(() => this.syncNow(id));
    this.hubQueue.set(id, next);
    void next.finally(() => {
      if (this.hubQueue.get(id) === next) this.hubQueue.delete(id);
    });
    return next;
  }

  private async syncNow(id: string): Promise<void> {
    if (this.closing) return;
    const record = this.ctx.store.run(id);
    if (!record) return;
    let ok = true;
    // Only the latest run of a task speaks for it.
    const latest = this.latest().find((run) => run.taskId === record.run.taskId);
    if (latest?.id === id) {
      try {
        await this.tellHub(record);
      } catch (error) {
        ok = false;
        if (!this.closing) {
          const text = error instanceof Error ? error.message : String(error);
          this.line(id, "error", `The hub was not told: ${text}`);
        }
      }
    }
    if (this.closing) return;
    const fresh = this.ctx.store.run(id);
    if (fresh && fresh.memo.synced !== ok) {
      fresh.memo = { ...fresh.memo, synced: ok };
      this.ctx.store.putRun(fresh);
    }
  }

  private async tellHub(record: RunRecord): Promise<void> {
    const { ctx } = this;
    const { run, memo } = record;
    let task = await ctx.task(run.taskId);
    // A seeded run tells the hub when each thing happened by its own clock (unit S23).
    const at = ctx.seed && memo.seed ? (finished(run.state) ? run.endedAt : run.since) : null;
    const hub = ctx.hub(at);
    if (!finished(run.state)) {
      const need = needs[run.state] ?? null;
      if (task.status !== "running") {
        task = ctx.took(await hub.start(task.id, { runPrompt: memo.prompt }));
      }
      if (task.needs !== need || task.costUsd !== run.costUsd) {
        ctx.took(await hub.progress(task.id, { needs: need, costUsd: run.costUsd }));
      }
      return;
    }
    if (task.status !== "running") return;
    const outcome = run.state as "done" | "failed" | "stopped";
    // Every ending tells the sender what the run took: the proofs as far as they were checked, the
    // numbers, the agent's name and the times.
    ctx.took(
      await hub.finish(task.id, {
        outcome,
        summary:
          outcome === "done" ? (run.summary ?? "") : outcome === "failed" ? (run.error ?? "") : "",
        proofs: run.proofs,
        costUsd: run.costUsd,
        model: run.model,
        usage: run.usage,
        agent: ctx.agents.get(run.agent)?.name ?? run.agent,
        startedAt: run.startedAt,
        endedAt: run.endedAt,
        inputs: run.inputs,
        inputsCut: memo.inputsCut,
      }),
    );
  }

  // ── keeping ───────────────────────────────────────────────────────────────

  /**
   * Keeps what the person gave the agent at the end of the run's inputs (500 at most), at `at` or
   * now. Its place in the inputs, or null when it was not kept.
   */
  private given(
    record: RunRecord,
    kind: InputKind,
    text: string,
    about: string | null,
    at: string | null = null,
  ): number | null {
    const input = { at: at ?? new Date().toISOString(), by: this.ctx.me(), kind, text, about };
    const before = record.run.inputs.length;
    const kept = addInput(record.run.inputs, record.memo.inputsCut, input);
    record.run = { ...record.run, inputs: kept.inputs };
    record.memo = { ...record.memo, inputsCut: kept.cut };
    return kept.inputs.length > before ? kept.inputs.length - 1 : null;
  }

  /**
   * Adds a turn's working time to the run, once: from being handed over to its end, or now. A
   * seeded run with pretend figures (unit S23) works the pretend time, plus what turns that are not
   * pretend measured.
   */
  private worked(record: RunRecord, turn: Turn): void {
    if (turn.counted) return;
    turn.counted = true;
    const ms = Math.max(0, Math.round((turn.endAt ?? Date.now()) - turn.begunAt));
    const { usage } = record.run;
    const seed = record.memo.seed;
    if (seed?.pretend) {
      if (!turn.pretend) seed.realMs += ms;
      const workMs = seed.pretend.workMs + seed.realMs;
      record.run = { ...record.run, usage: { ...usage, workMs } };
      return;
    }
    record.run = { ...record.run, usage: { ...usage, workMs: usage.workMs + ms } };
  }

  /** When a move by the person begins a turn: its given time, or now (a turn for real). */
  private personAt(record: RunRecord, at: string | null): { at: string; pretend: boolean } {
    return {
      at: at ?? new Date().toISOString(),
      pretend: at !== null && Boolean(record.memo.seed?.pretend),
    };
  }

  /**
   * A seeded run's figures at a turn's end (unit S23): the pretend ones, plus what the agent
   * reported beyond its totals at the last pretend turn's end.
   */
  private pretendFigures(
    record: RunRecord,
    turn: Turn | null,
    end: AgentEvent & { type: "turn-end" },
  ): void {
    const seed = record.memo.seed;
    if (!seed?.pretend) return;
    const { pretend, base } = seed;
    if (!turn || turn.pretend) {
      seed.base = {
        tokensIn: end.tokensIn ?? base.tokensIn,
        tokensOut: end.tokensOut ?? base.tokensOut,
        costUsd: end.costUsd ?? base.costUsd,
      };
    }
    const more = (now: number | null, from: number) => Math.max(0, (now ?? from) - from);
    record.run = {
      ...record.run,
      costUsd: Math.round((pretend.costUsd + more(end.costUsd, seed.base.costUsd)) * 1e6) / 1e6,
      usage: {
        ...record.run.usage,
        workMs: pretend.workMs + seed.realMs,
        tokensIn: pretend.tokensIn + more(end.tokensIn, seed.base.tokensIn),
        tokensOut: pretend.tokensOut + more(end.tokensOut, seed.base.tokensOut),
      },
    };
  }

  /**
   * A seeded run's times (unit S23), worked out again from its turns: each begins when it was
   * given, or when the one before ended if that is later; a pretend turn lasts its share of the
   * pretend work (the pretend turns share it by their lines), one the person stopped until the
   * stop, any other as long as it really took. A pretend turn's lines are spread evenly over it,
   * the last at its end, and a message said during it takes its line's time. Gives when the last
   * turn that has ended ended, or null when the run has no pretend figures.
   */
  private retime(record: RunRecord): string | null {
    const seed = record.memo.seed;
    if (!seed?.pretend) return null;
    const id = record.run.id;
    const seqs = this.ctx.store.log(id).map((line) => line.seq);
    const ended = seed.turns.filter((turn) => turn.to !== null);
    const linesOf = (turn: (typeof ended)[number]) =>
      seqs.filter((seq) => seq >= turn.from && seq <= (turn.to ?? 0));
    const ms = (iso: string) => Date.parse(iso);
    const stopped = ended.filter((turn) => turn.pretend && turn.stoppedAt !== null);
    const shared = ended.filter((turn) => turn.pretend && turn.stoppedAt === null);
    const stoppedMs = stopped.reduce(
      (sum, turn) => sum + Math.max(0, ms(turn.stoppedAt ?? turn.at) - ms(turn.at)),
      0,
    );
    const work = Math.max(0, seed.pretend.workMs - stoppedMs);
    const weights = shared.map((turn) => Math.max(1, linesOf(turn).length));
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    const times = new Map<number, string>();
    let previous = ms(record.run.startedAt);
    for (const turn of ended) {
      const start = Math.max(ms(turn.at), previous);
      let length: number;
      if (turn.stoppedAt !== null) length = Math.max(0, ms(turn.stoppedAt) - start);
      else if (turn.pretend) {
        length = Math.round((work * (weights[shared.indexOf(turn)] ?? 1)) / Math.max(1, total));
      } else length = Math.max(0, ms(turn.endedAt ?? turn.at) - start);
      if (turn.pretend) {
        const lines = linesOf(turn);
        lines.forEach((seq, k) => {
          times.set(
            seq,
            new Date(start + Math.round((length * (k + 1)) / lines.length)).toISOString(),
          );
        });
      }
      previous = start + length;
    }
    this.ctx.store.retimeLog(
      id,
      [...times].map(([seq, at]) => ({ seq, at })),
    );
    const inputs = [...record.run.inputs];
    for (const { input, seq } of seed.said) {
      const at = times.get(seq);
      const kept = inputs[input];
      if (at && kept) inputs[input] = { ...kept, at };
    }
    record.run = { ...record.run, inputs };
    return new Date(previous).toISOString();
  }

  private record(id: string): RunRecord {
    const record = this.ctx.store.run(id);
    if (!record) throw new HttpError(404, "No such run.");
    return record;
  }

  /** The latest run of each task, newest first. */
  private latest(): Run[] {
    const seen = new Set<string>();
    const runs: Run[] = [];
    for (const run of this.list()) {
      if (seen.has(run.taskId)) continue;
      seen.add(run.taskId);
      runs.push(run);
    }
    return runs;
  }

  private save(record: RunRecord): void {
    this.ctx.store.putRun(record);
    this.ctx.events.emit("run", record.run);
    this.ctx.publish();
  }

  /** Adds a line to the run's log, at `at` (a seeded move, unit S23) or now. */
  private line(id: string, kind: LogKind, text: string, at: string | null = null): LogLine {
    const line = this.ctx.store.addLog(id, kind, text, at ?? undefined);
    this.ctx.events.emit("log", { runId: id, line });
    return line;
  }

  /** Runs `work` after every earlier piece of work on the same run. */
  private locked<T>(id: string, work: () => Promise<T>): Promise<T> {
    const before = this.locks.get(id) ?? Promise.resolve();
    const next = before.then(work, work);
    const settled = next.then(
      () => {},
      () => {},
    );
    this.locks.set(id, settled);
    void settled.then(() => {
      if (this.locks.get(id) === settled) this.locks.delete(id);
    });
    return next;
  }

  private recheckAll(): void {
    for (const record of this.ctx.store.runs()) {
      if (record.run.state !== "needs-proof") continue;
      void this.locked(record.run.id, async () => {
        const now = this.record(record.run.id);
        if (now.run.state === "needs-proof") await this.proofs(now, now.run.summary ?? "");
      }).catch(() => {});
    }
  }
}

function failure(error: string): AgentEvent & { type: "turn-end" } {
  return {
    type: "turn-end",
    finalText: "",
    denied: [],
    costUsd: null,
    tokensIn: null,
    tokensOut: null,
    error,
  };
}
