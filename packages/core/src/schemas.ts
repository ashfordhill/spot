import { z } from "zod";
import { readOldDone, readOldKind, readOldProof } from "./old-kinds.ts";

/*
 * Every shape Spot passes around (design sections 4, 5 and 6), as zod schemas. Each schema has a
 * type of the same name, inferred from it.
 */

const id = z.string().min(1);
const time = z.string().min(1);
const cost = z.number().nonnegative().nullable();

// ── people ───────────────────────────────────────────────────────────────────

export const Colour = z.enum(["lilac", "yellow", "pink", "peach", "aqua", "mint", "sky"]);
export type Colour = z.infer<typeof Colour>;
export const colours: readonly Colour[] = Colour.options;

/** What a face is (unit S38): a person, or a robot ninja. A face without a kind is a person. */
export const AvatarKind = z.enum(["person", "robot"]);
export type AvatarKind = z.infer<typeof AvatarKind>;

export const Avatar = z.object({
  seed: z.string().min(1).max(200),
  colour: Colour,
  kind: AvatarKind.optional(),
});
export type Avatar = z.infer<typeof Avatar>;

/** 1..24 characters once trimmed. Unique on a hub without regard to case. */
export const Name = z.string().trim().min(1).max(24);

export const Person = z.object({ id, name: Name, avatar: Avatar, joinedAt: time });
export type Person = z.infer<typeof Person>;

// ── the task ─────────────────────────────────────────────────────────────────

/**
 * A kind of artifact (the code's "proof"; unit S22): something handed back that shows the work. The
 * kinds are not a fixed list (unit S27): each is registered on a desk, Spot's own (`file`, `link`,
 * `email`) and each extension's, which the desk names `<extension>:<name>`. A kind is lowercase
 * letters, digits and dashes, with one colon after an extension's id. A kind kept before S27 under
 * an old name reads as its new one (old-kinds.ts).
 */
export const KIND_ID = /^[a-z0-9-]+(?::[a-z0-9-]+)?$/;
export const ProofKind = z.preprocess(
  readOldKind,
  z.string().regex(KIND_ID, "A kind of artifact is name or extension:name, in lowercase."),
);
export type ProofKind = string;

/** What is handed back for a kind (unit S27): an address, a file, or one line of text. */
export const ArtifactAsk = z.enum(["link", "file", "text"]);
export type ArtifactAsk = z.infer<typeof ArtifactAsk>;

/** A kind's label: the words on its chip ("File", or an extension's own). */
export const KindLabel = z.string().trim().min(1).max(80);

/**
 * What it means for the task to be finished: 0..2000 characters and the kinds of artifact asked
 * for. It is required for a task sent to someone else; on a task of my own (from = to, unit S19) it
 * may be empty while the task only waits in my inbox, and is written before it is run or passed
 * on. `labels` (unit S27): the label of each kind asked for, as the sender's desk had it, so a desk
 * or a hub that does not have the kind can still say it in words.
 */
export const DefinitionOfDone = z.preprocess(
  readOldDone,
  z.object({
    text: z.string().trim().max(2000),
    proofs: z
      .array(ProofKind)
      .refine(
        (kinds) => new Set(kinds).size === kinds.length,
        "Each artifact may be asked for once.",
      ),
    labels: z.record(z.string(), KindLabel).optional(),
  }),
);
export type DefinitionOfDone = z.infer<typeof DefinitionOfDone>;

/** A file's name as it was uploaded: no folders in it. */
export const FileName = z
  .string()
  .trim()
  .min(1)
  .max(255)
  .refine(
    (name) => !/[/\\\0]/.test(name) && name !== "." && name !== "..",
    "A file name has no slashes in it.",
  );

export const FileRef = z.object({
  id,
  name: FileName,
  size: z.number().int().nonnegative(),
  mime: z.string(),
});
export type FileRef = z.infer<typeof FileRef>;

/**
 * An artifact handed back (unit S27: of any kind on the desk). `value` is what was handed back, as
 * its `ask` says: an http or https address ("link"), a file's id at the hub ("file", with `name`,
 * the file's name), or one line of text ("text": an email's "<who it went to> | <its subject>").
 * `ok`: it holds. `checked` false: nobody checked it, it holds when it is given (a kind with no
 * check) or not at all (a kind this desk does not have); "not checked" on the screens. `note`: a
 * few words the check said ("still open"). `label`: its kind's label, as the desk that checked it
 * had it. Artifacts kept before read as old-kinds.ts says.
 */
export const Proof = z.preprocess(
  readOldProof,
  z.object({
    kind: ProofKind,
    value: z.string(),
    ok: z.boolean(),
    ask: ArtifactAsk.optional(),
    label: KindLabel.optional(),
    name: z.string().optional(),
    checked: z.boolean().optional(),
    note: z.string().max(200).optional(),
    /**
     * A file handed back (unit S31), as the hub keeps it: its size in bytes, who handed it back and
     * when. The hub fills them from its record of the file; an artifact kept before has none.
     */
    size: z.number().int().nonnegative().optional(),
    by: id.optional(),
    at: time.optional(),
  }),
);
export type Proof = z.infer<typeof Proof>;

const count = z.number().int().nonnegative();

/**
 * What a run measures (design section 7). `workMs`: the time the agent spent working, turn by
 * turn, from the moment the desk handed it the turn until the turn ended (or the run was stopped);
 * waiting for a person is not in it. `turns`: the turns handed to the agent. `tokensIn` and
 * `tokensOut`: the run's totals, or null when the agent reports none.
 */
export const Usage = z.object({
  workMs: count,
  turns: count,
  tokensIn: count.nullable(),
  tokensOut: count.nullable(),
});
export type Usage = z.infer<typeof Usage>;

/** The usage of a run or result kept before unit S12, which measured nothing. */
export const noUsage = (): Usage => ({ workMs: 0, turns: 0, tokensIn: null, tokensOut: null });

/** The line the receiver writes to the sender once the run has ended: one line, 200 at most. */
export const Note = z
  .string()
  .trim()
  .max(200)
  // Any line break, the Unicode ones too (U+0085, U+2028, U+2029), and vertical tab and form feed.
  .refine((note) => !/[\n\v\f\r\u0085\u2028\u2029]/.test(note), "A note is one line.");

// ── what a person gave the agent during a run (unit S17) ────────────────────

/**
 * - "message": what the person typed to the agent while it ran, or to start a failed or stopped run
 *   again. `about` null.
 * - "answer": what they typed when the run waited for input; `about` is the agent's question, whole.
 * - "allow", "refuse": a permission settled; `text` ""; `about` what was asked for, one line for
 *   each thing (the tool and its input).
 * - "by-hand": a proof accepted by hand; `text` ""; `about` the proofs that had not held.
 * - "stop": the run stopped by the person; `text` "", `about` null.
 */
export const InputKind = z.enum(["message", "answer", "allow", "refuse", "by-hand", "stop"]);
export type InputKind = z.infer<typeof InputKind>;

/** The most characters an input's `text` or `about` keeps: longer is cut, with " …" at its end. */
export const MAX_INPUT_TEXT = 20_000;
/** The most inputs a run keeps: later ones are dropped, and the result says `inputsCut`. */
export const MAX_INPUTS = 500;

/**
 * Something a person gave the agent during a run (unit S17). The agent's own words are not kept,
 * but for the question an answer answers. `by` is the person who gave it: the receiver.
 */
export const Input = z.object({
  at: time,
  by: id,
  kind: InputKind,
  text: z.string().max(MAX_INPUT_TEXT),
  about: z.string().max(MAX_INPUT_TEXT).nullable(),
});
export type Input = z.infer<typeof Input>;

/** The text as an input keeps it: at most 20,000 characters, cut with " …" at the end. */
export function cutInputText(text: string): string {
  if (text.length <= MAX_INPUT_TEXT) return text;
  let end = MAX_INPUT_TEXT - 2;
  // A character made of two code units is not split.
  const last = text.charCodeAt(end - 1);
  if (last >= 0xd800 && last <= 0xdbff) end -= 1;
  return `${text.slice(0, end)} …`;
}

/**
 * The inputs with one more at the end, its text and `about` cut to the limit; past 500 it is
 * dropped and `cut` becomes true.
 */
export function addInput(
  inputs: readonly Input[],
  cut: boolean,
  input: Input,
): { inputs: Input[]; cut: boolean } {
  if (inputs.length >= MAX_INPUTS) return { inputs: [...inputs], cut: true };
  const kept: Input = {
    ...input,
    text: cutInputText(input.text),
    about: input.about === null ? null : cutInputText(input.about),
  };
  return { inputs: [...inputs, kept], cut };
}

/**
 * A task's result: set when its run ends, done, failed or stopped (the summary is "" but for done).
 * `agent` is the agent's name as shown ("Claude Code"); `note` is "" until the receiver writes one.
 * `inputs` are what the receiver gave the agent during the run, in order (unit S17); `inputsCut`
 * says some were dropped past 500. Results kept before unit S12 read with no usage, agent "" and
 * note "" (and the times of the task's events, filled in by the hub's store); before unit S17,
 * with no inputs.
 */
export const TaskResult = z.object({
  summary: z.string(),
  proofs: z.array(Proof),
  costUsd: cost,
  model: z.string().nullable(),
  usage: Usage.default(noUsage),
  agent: z.string().default(""),
  startedAt: time,
  endedAt: time,
  note: z.string().max(200).default(""),
  inputs: z.array(Input).default([]),
  inputsCut: z.boolean().default(false),
  /** Finished by hand by the receiver, with no run (unit S19); results kept before read false. */
  byHand: z.boolean().default(false),
});
export type TaskResult = z.infer<typeof TaskResult>;

/**
 * "in-review" (unit S22): the receiver's work is finished, with its artifacts, and waits for the
 * sender to sign it off (a task sent with `review`).
 */
export const TaskStatus = z.enum([
  "waiting",
  "rejected",
  "withdrawn",
  "running",
  "in-review",
  "done",
  "failed",
  "stopped",
]);
export type TaskStatus = z.infer<typeof TaskStatus>;

/**
 * What a running task waits for its receiver for: an answer, a permission, an artifact, or (unit
 * S31) their own look at the files their agent made.
 */
export const Need = z.enum(["input", "permission", "proof", "look"]);
export type Need = z.infer<typeof Need>;

export const TaskEventKind = z.enum([
  "sent",
  "revised",
  "rejected",
  "withdrawn",
  "started",
  "done",
  "failed",
  "stopped",
  "passed",
  /** The sender signed the work off (unit S22): the task is done. */
  "signed-off",
  /** The sender sent the work back for changes (unit S22); `text` is what should change. */
  "returned",
  /** The sender took it out of the bin, back to where it was when withdrawn (unit S36). */
  "restored",
]);
export type TaskEventKind = z.infer<typeof TaskEventKind>;

export const TaskEvent = z.object({ at: time, by: id, kind: TaskEventKind, text: z.string() });
export type TaskEvent = z.infer<typeof TaskEvent>;

export const Title = z.string().trim().min(1).max(120);
export const Prompt = z.string().max(20000);

export const Task = z.object({
  id,
  from: id,
  to: id,
  title: Title,
  prompt: Prompt,
  done: DefinitionOfDone,
  files: z.array(FileRef),
  status: TaskStatus,
  needs: Need.nullable(),
  runPrompt: Prompt.nullable(),
  result: TaskResult.nullable(),
  costUsd: cost,
  events: z.array(TaskEvent),
  /**
   * The people who have passed the task on, in order, oldest first (unit S13). [] until it is
   * passed; a task kept before then reads as [].
   */
  via: z.array(id).default([]),
  /**
   * Review before done (unit S22): the sender signs the work off before it counts as done. Never
   * on a task of my own; a task kept before then reads as false.
   */
  review: z.boolean().default(false),
  createdAt: time,
  updatedAt: time,
});
export type Task = z.infer<typeof Task>;

// ── what I did with a task that is no longer mine (unit S16) ─────────────────

export const HandledWhat = z.enum(["sent-back", "forwarded", "by-hand"]);
export type HandledWhat = z.infer<typeof HandledWhat>;

/**
 * The desk's own record of a task I sent back or passed on (unit S16), or finished by hand (unit
 * S19), so it stays on my Dashboard: the hub no longer lets me read a task I passed on, and a task
 * done by hand has no run. `to`: who I passed it to (null otherwise); `reason`: why I sent it back
 * (null otherwise); `summary` and `artifact`: what I did by hand, and the link or file that shows it
 * (null otherwise; records kept before read null); `at`: when I did it. It goes when the task comes
 * back into my inbox.
 */
export const Handled = z.object({
  taskId: id,
  title: Title,
  from: id,
  what: HandledWhat,
  to: id.nullable(),
  /**
   * Who passed it on before it reached me, oldest first (unit S31: the way it went, in words);
   * [] but for a task I passed on, and for a record kept before.
   */
  via: z.array(id).default([]),
  reason: z.string().nullable(),
  summary: z.string().nullable().default(null),
  artifact: Proof.nullable().default(null),
  at: time,
});
export type Handled = z.infer<typeof Handled>;

// ── the hub's request bodies (design section 5) ─────────────────────────────

/** `avatar` may be left out: the hub then draws the default face for the name. */
export const JoinBody = z.object({ invite: z.string(), name: Name, avatar: Avatar.optional() });
export type JoinBody = z.infer<typeof JoinBody>;

export const JoinResult = z.object({ token: z.string(), person: Person });
export type JoinResult = z.infer<typeof JoinResult>;

export const PatchMeBody = z.object({ name: Name.optional(), avatar: Avatar.optional() });
export type PatchMeBody = z.infer<typeof PatchMeBody>;

const fileIds = z.array(id).max(100).default([]);

/** No Definition of Done written: a task of my own may wait so (unit S19). */
const noDone = (): DefinitionOfDone => ({ text: "", proofs: [] });

/**
 * `done` may be left out, or its text empty, only for a task to myself (unit S19): the hub
 * refuses that for anyone else. `review` (unit S22): the sender signs the work off before it
 * counts as done; it is never kept on a task to myself.
 */
export const SendBody = z.object({
  to: id,
  title: Title,
  prompt: Prompt.default(""),
  done: DefinitionOfDone.default(noDone),
  fileIds,
  review: z.boolean().default(false),
});
export type SendBody = z.infer<typeof SendBody>;

/** `review` left out keeps the task's own (unit S22). */
export const ReviseBody = z.object({
  title: Title,
  prompt: Prompt.default(""),
  done: DefinitionOfDone.default(noDone),
  fileIds,
  review: z.boolean().optional(),
});
export type ReviseBody = z.infer<typeof ReviseBody>;

export const RejectBody = z.object({ reason: z.string().trim().min(1).max(2000) });
export type RejectBody = z.infer<typeof RejectBody>;

/** `POST /tasks/:id/return` (unit S22): what should change, 1..2000 characters. */
export const ReturnBody = z.object({ reason: z.string().trim().min(1).max(2000) });
export type ReturnBody = z.infer<typeof ReturnBody>;

export const StartBody = z.object({ runPrompt: Prompt });
export type StartBody = z.infer<typeof StartBody>;

export const ProgressBody = z.object({ needs: Need.nullable(), costUsd: cost.default(null) });
export type ProgressBody = z.infer<typeof ProgressBody>;

export const Outcome = z.enum(["done", "failed", "stopped"]);
export type Outcome = z.infer<typeof Outcome>;

/** A time as the desk gives it: ISO, "2026-12-03T14:00:00.000Z" (an offset is taken too). */
const isoTime = z.iso.datetime({ offset: true });

/**
 * `summary` is the done summary, or the reason a run failed (the event's text). `usage`, `agent`
 * and the times are the run's; times left out are the task's start and the moment of finishing.
 * `inputs` and `inputsCut`: what the receiver gave the agent during the run (unit S17). The times
 * given, the inputs' too, are ISO times.
 */
export const FinishBody = z.object({
  outcome: Outcome,
  summary: z.string().default(""),
  proofs: z.array(Proof).default([]),
  costUsd: cost.default(null),
  model: z.string().nullable().default(null),
  usage: Usage.default(noUsage),
  agent: z.string().max(200).default(""),
  startedAt: isoTime.nullable().default(null),
  endedAt: isoTime.nullable().default(null),
  inputs: z
    .array(Input.extend({ at: isoTime }))
    .max(MAX_INPUTS)
    .default([]),
  inputsCut: z.boolean().default(false),
});
export type FinishBody = z.infer<typeof FinishBody>;

/** `POST /tasks/:id/pass` (and the desk's `POST /api/tasks/:id/pass`): who it goes to now. */
export const PassBody = z.object({ to: id });
export type PassBody = z.infer<typeof PassBody>;

/** An address of what was done: http or https, well formed. */
export const Link = z
  .string()
  .trim()
  .pipe(
    z.url({
      protocol: /^https?$/,
      hostname: z.regexes.hostname,
      error: "A link is an http:// or https:// address.",
    }),
  );

/** One line: no line breaks. */
const oneLine = (text: string) => !/[\r\n]/.test(text);

/**
 * Text handed back (unit S27: for a kind whose `ask` is "text", as an email's "<who it went to> |
 * <its subject>"): one line of 1 to 500 characters.
 */
export const GivenText = z
  .string()
  .trim()
  .min(1, "Say it in a line of text.")
  .max(500, "A line of text is 500 characters at most.")
  .refine(oneLine, "A line of text is one line.");

/** How many of a link, a file and a line of text are given. */
const given = (body: { link?: string; fileId?: string; text?: string }) =>
  [body.link, body.fileId, body.text].filter((one) => one !== undefined).length;

/** Why a body that gives more than one artifact is refused. */
export const ONE_ARTIFACT = "Give one artifact: a link, a file or a line of text, not more.";

/**
 * The desk's `POST /api/tasks/:id/done-by-hand` (unit S19): what the receiver did, and the artifact
 * that shows it: exactly one of a link, a file they uploaded and a line of text (unit S27: its kind
 * is found by the desk, among the kinds the task asks for first, then among the desk's own).
 */
export const DoneByHandBody = z
  .object({
    summary: z.string().trim().max(2000).default(""),
    link: Link.optional(),
    fileId: id.optional(),
    text: GivenText.optional(),
  })
  .refine((body) => given(body) === 1, ONE_ARTIFACT);
export type DoneByHandBody = z.infer<typeof DoneByHandBody>;

/**
 * The hub's `POST /tasks/:id/done-by-hand`: what the receiver did, and the artifact as the
 * receiver's desk made it, of whatever kind (the hub knows none, unit S27).
 */
export const HubDoneByHandBody = z.object({
  summary: z.string().trim().max(2000).default(""),
  artifact: Proof,
});
export type HubDoneByHandBody = z.infer<typeof HubDoneByHandBody>;

/**
 * `POST /api/runs/:id/done` (unit S22: "Accept"): the run is done as it stands, with what the
 * person gives: a link, a file they uploaded or a line of text (unit S27; its kind found as for
 * done by hand), or none when an artifact already holds.
 */
export const AcceptBody = z
  .object({ link: Link.optional(), fileId: id.optional(), text: GivenText.optional() })
  .refine((body) => given(body) <= 1, ONE_ARTIFACT);
export type AcceptBody = z.infer<typeof AcceptBody>;

/** `PUT /tasks/:id/note` (and the desk's `PUT /api/tasks/:id/note`). */
export const NoteBody = z.object({ note: Note });
export type NoteBody = z.infer<typeof NoteBody>;

/**
 * The header of the hub's `GET /files/:id` that says who uploaded the file (unit S25): a file is
 * handed back as an artifact only by the one who uploaded it.
 */
export const UPLOADER_HEADER = "x-spot-by";

/** The query of `POST /files`. */
export const UploadQuery = z.object({ name: FileName });
export type UploadQuery = z.infer<typeof UploadQuery>;

/** Every error the hub and the desk answer with. */
export const ErrorBody = z.object({ error: z.string() });
export type ErrorBody = z.infer<typeof ErrorBody>;

// ── the desk (design section 6) ─────────────────────────────────────────────

export const Permission = z.enum(["ask", "edits", "full"]);
export type Permission = z.infer<typeof Permission>;

/**
 * "needs-look" (unit S31): the agent is done and handed back at least one file; the run waits for
 * the person's own look at what it made, then "Accept" (done) or "Ask for changes" (running again).
 */
export const RunState = z.enum([
  "running",
  "needs-input",
  "needs-permission",
  "needs-proof",
  "needs-look",
  "done",
  "failed",
  "stopped",
]);
export type RunState = z.infer<typeof RunState>;

export const Denied = z.object({ tool: z.string(), input: z.string() });
export type Denied = z.infer<typeof Denied>;

const RunShape = z.object({
  id,
  taskId: id,
  title: z.string(),
  /** The sender's person id. */
  from: id,
  folder: z.string(),
  agent: z.string(),
  model: z.string().nullable(),
  permission: Permission,
  state: RunState,
  /** Set in needs-input. */
  question: z.string().nullable(),
  /** Set in needs-permission. */
  denied: z.array(Denied),
  proofs: z.array(Proof),
  summary: z.string().nullable(),
  error: z.string().nullable(),
  costUsd: cost,
  /** Runs kept before unit S12 read with no usage. */
  usage: Usage.default(noUsage),
  /** What the person gave the agent, in order (unit S17); runs kept before then read as []. */
  inputs: z.array(Input).default([]),
  startedAt: time,
  endedAt: time.nullable(),
  /** When the run came to its state (unit S21): the inbox's "Since" for a run that waits for me. */
  since: time,
});

/** A run kept before unit S21 reads with `since` its end, or its start while it has none. */
const sinceOfOld = (body: unknown): unknown => {
  if (typeof body !== "object" || body === null || "since" in body) return body;
  const run = body as { startedAt?: unknown; endedAt?: unknown };
  return { ...body, since: run.endedAt ?? run.startedAt };
};

export const Run = z.preprocess(sinceOfOld, RunShape);
export type Run = z.infer<typeof Run>;

/**
 * A log line's kind: the agent's words (`agent`), a tool it used (`tool`), what a tool gave back
 * (`out`, under its tool line; unit S18), what the person said (`me`), what Spot did (`note`), the
 * agent's question (`ask`), an error (`error`).
 */
export const LogKind = z.enum(["agent", "tool", "out", "me", "note", "ask", "error"]);
export type LogKind = z.infer<typeof LogKind>;

export const LogLine = z.object({
  seq: z.number().int(),
  at: time,
  kind: LogKind,
  text: z.string(),
});
export type LogLine = z.infer<typeof LogLine>;

export const AskLine = z.object({
  seq: z.number().int(),
  at: time,
  who: z.enum(["me", "agent"]),
  text: z.string(),
  /** Still being written. */
  open: z.boolean(),
});
export type AskLine = z.infer<typeof AskLine>;

/** An extension's id: lowercase letters, digits and dashes. "spot" is Spot's own. */
export const ExtensionId = z
  .string()
  .regex(/^[a-z0-9-]+$/, "id is lowercase letters, digits and dashes.");

/**
 * An extension installed on this desk (unit S27), as `Settings.extensions` keeps it: one Spot ships
 * by its `id`, or a person's own by its folder's `path`; and whether it is on.
 */
export const ExtensionSetting = z
  .object({
    id: ExtensionId.optional(),
    path: z.string().min(1).optional(),
    enabled: z.boolean(),
  })
  .refine((one) => (one.id === undefined) !== (one.path === undefined), "Give an id or a path.");
export type ExtensionSetting = z.infer<typeof ExtensionSetting>;

/** `Settings.parse({})` gives the defaults. */
export const Settings = z.object({
  agent: z.string().min(1).default("claude-code"),
  model: z.string().nullable().default(null),
  permission: Permission.default("edits"),
  folders: z.array(z.string()).default([]),
  extensions: z.array(ExtensionSetting).default([]),
});
export type Settings = z.infer<typeof Settings>;

export const defaultSettings = (): Settings => Settings.parse({});

/** What an extension registered: kinds of artifact, agents, routes. */
export const ExtensionAdds = z.object({
  kinds: z.number().int().nonnegative(),
  agents: z.number().int().nonnegative(),
  routes: z.number().int().nonnegative(),
});
export type ExtensionAdds = z.infer<typeof ExtensionAdds>;

/**
 * One extension in `GET /api/extensions` (unit S27): each installed, then each Spot ships that is
 * not. `icon` and `view` are URLs under `/extensions/<id>/`. `adds`: what it registered while on;
 * `wouldAdd` (unit S37): what it registered when it was last on while the desk has run, so it is
 * known without starting it (Settings says it, dim, while it is off); null when the desk has not
 * had it on. `badge`: its item's count (`spot.badge`), 0 for none.
 */
export const ExtensionInfo = z.object({
  id: ExtensionId,
  name: z.string(),
  version: z.string(),
  description: z.string(),
  path: z.string(),
  /** One Spot ships, in its own `extensions/` folder. */
  shipped: z.boolean(),
  installed: z.boolean(),
  enabled: z.boolean(),
  icon: z.string().nullable(),
  view: z.string().nullable(),
  error: z.string().nullable(),
  adds: ExtensionAdds,
  wouldAdd: ExtensionAdds.nullable(),
  badge: z.number().int().nonnegative(),
});
export type ExtensionInfo = z.infer<typeof ExtensionInfo>;

/** One of an extension's files, named from its folder (`icon.svg`, `view/index.html`): no way out. */
export const ExtensionFile = z
  .string()
  .min(1)
  .refine(
    (path) =>
      !path.startsWith("/") &&
      !/[\\\0]/.test(path) &&
      !/^[a-z]:/i.test(path) &&
      !path.split("/").includes(".."),
    "An extension's file is named from its own folder, with no way out of it.",
  );

/**
 * An extension's `spot-extension.json`. `description` (unit S27): one line saying what it does.
 * `icon`, `view` and `main` are optional.
 */
export const ExtensionManifest = z.object({
  id: ExtensionId.refine((one) => one !== "spot", "spot is Spot's own id."),
  name: z.string().trim().min(1),
  version: z.string().trim().min(1),
  description: z.string().trim().max(200).default(""),
  icon: ExtensionFile.optional(),
  view: ExtensionFile.optional(),
  main: ExtensionFile.optional(),
  /**
   * Unit S40: an extension Spot ships that a new desk starts with, installed and on. Read only for
   * those in Spot's own `extensions/` folder; one added from a folder is never installed by it.
   */
  onByDefault: z.boolean().default(false),
});
export type ExtensionManifest = z.infer<typeof ExtensionManifest>;

/** The error of an extension listed after another with the same id. */
export const DUPLICATE_EXTENSION = "another extension has this id";

/** `POST /api/extensions`: one Spot ships, by its id, or a folder, by its absolute path. */
export const ExtensionAddBody = z
  .object({ id: ExtensionId.optional(), path: z.string().trim().min(1).optional() })
  .refine((one) => (one.id === undefined) !== (one.path === undefined), "Give an id or a path.");
export type ExtensionAddBody = z.infer<typeof ExtensionAddBody>;

/** `PATCH /api/extensions/:id`: on or off. */
export const ExtensionPatchBody = z.object({ enabled: z.boolean() });
export type ExtensionPatchBody = z.infer<typeof ExtensionPatchBody>;

/**
 * One kind of artifact this desk has, in `GET /api/artifact-kinds` (unit S27). `id`: Spot's own
 * have no prefix, an extension's are `<extension>:<name>`. `icon`: the address of an SVG, or null.
 * `hue` (unit S38): its colour as a hue alone, 0 to 360, or null; the screens set the lightness and
 * the strength, one for every kind in a theme. `ask`: what is handed back; `hint`: the field's dim
 * words. `from`: the extension's id, or "spot".
 */
export const ArtifactKindInfo = z.object({
  id: ProofKind,
  label: z.string(),
  icon: z.string().nullable(),
  hue: z.number().min(0).max(360).nullable().optional(),
  ask: ArtifactAsk,
  hint: z.string(),
  from: z.string(),
});
export type ArtifactKindInfo = z.infer<typeof ArtifactKindInfo>;

/**
 * How much needs me (unit S21: the todo set, `todo` in todo.ts), counted for the menu (unit S31):
 * In's "New", and the Dashboard's "Needs action". In's dot goes hollow at zero. Out holds nothing
 * that needs me, so it has none.
 */
export const Signals = z.object({
  /** In's "New" and "Review" together (unit S39; New alone before): the count on In in the menu. */
  inbox: z.number().int().nonnegative(),
  /** The Dashboard's "Needs action": my runs that stopped, failed or wait for my look. */
  dashboard: z.number().int().nonnegative().default(0),
});
export type Signals = z.infer<typeof Signals>;

/** `GET /api/state`. Before joining: `me` null, `hub.url` null. */
export const DeskState = z.object({
  me: Person.nullable(),
  hub: z.object({ url: z.string().nullable(), connected: z.boolean() }),
  people: z.array(Person),
  signals: Signals,
  /** The tasks I sent back or passed on (unit S16), newest first: `GET /api/handled`. */
  handled: z.array(Handled).default([]),
});
export type DeskState = z.infer<typeof DeskState>;

/**
 * One file on the Artifacts screen (unit S31; `GET /api/artifacts`): a file handed back as an
 * artifact of a task I can read, as its sender or as one who worked on it. `size` is null when it
 * is not known (an artifact kept before S31); `by` is who made it (null when not known); `agent`
 * the agent's name as shown when an agent made it, null by hand or when not known; `byHand` true
 * when it was handed back by hand, with no run; `at` when it was handed back (else when its run
 * ended).
 */
export const ArtifactFile = z.object({
  id,
  name: z.string(),
  size: z.number().int().nonnegative().nullable(),
  taskId: id,
  title: z.string(),
  by: id.nullable(),
  agent: z.string().nullable(),
  byHand: z.boolean(),
  at: time,
});
export type ArtifactFile = z.infer<typeof ArtifactFile>;

/** `POST /api/join`: the hub's join body and the hub's address (http or https). */
export const DeskJoinBody = JoinBody.extend({
  hubUrl: z
    .string()
    .trim()
    .pipe(
      z.url({ protocol: /^https?$/, error: "hubUrl is the hub's address, http:// or https://" }),
    ),
});
export type DeskJoinBody = z.infer<typeof DeskJoinBody>;

/** `PATCH /api/settings`: part of `Settings`; any other key is refused. */
export const SettingsPatch = z.strictObject({
  agent: z.string().min(1).optional(),
  model: z.string().min(1).nullable().optional(),
  permission: Permission.optional(),
  folders: z.array(z.string()).optional(),
  extensions: z.array(ExtensionSetting).optional(),
});
export type SettingsPatch = z.infer<typeof SettingsPatch>;

/** `GET /api/folders`: the folder, its parent (null at the top) and the names of its folders. */
export const FolderList = z.object({
  path: z.string(),
  parent: z.string().nullable(),
  folders: z.array(z.string()),
});
export type FolderList = z.infer<typeof FolderList>;

/** The events of the desk's stream (`GET /api/events`). */
export const DeskEventName = z.enum([
  "state",
  "task",
  "run",
  "log",
  "ask",
  "extensions",
  "artifact-kinds",
]);
export type DeskEventName = z.infer<typeof DeskEventName>;

// ── seed mode (unit S23) ─────────────────────────────────────────────────────

/*
 * Seed mode is for the demo's seeding alone: a hub or a desk honours it only when it was started
 * with SPOT_SEED=1, which tools/demo.mjs sets and nothing else does. Then a request may carry
 * `x-spot-at: <ISO time>`, used as "now" for whatever that request stamps (a task's times and
 * events, a run's start and end), and a run of the scripted agent may be started with pretend
 * figures. Without seed mode the header is ignored and pretend figures are refused.
 */

/** The header that gives a request's "now" in seed mode. */
export const SEED_HEADER = "x-spot-at";

/**
 * The time an `x-spot-at` header gives, as an ISO string; null when there is none. Throws, saying
 * why, for one that is not a time.
 */
export function seedTimeOf(header: string | string[] | undefined): string | null {
  if (header === undefined) return null;
  const text = Array.isArray(header) ? header[0] : header;
  if (text === undefined || text.trim() === "") return null;
  const ms = Date.parse(text);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(text.trim()) || Number.isNaN(ms)) {
    throw new Error(`${SEED_HEADER} is an ISO time, such as 2026-12-02T09:30:00.000Z.`);
  }
  return new Date(ms).toISOString();
}

/**
 * Pretend figures for a run of the scripted agent (seed mode only): how long it worked in all, its
 * tokens and its cost. The desk records them in place of what it measured, and spreads the run's
 * log lines and inputs over its turns (design section 7).
 */
export const Pretend = z.object({
  workMs: count,
  tokensIn: count,
  tokensOut: count,
  costUsd: z.number().nonnegative(),
});
export type Pretend = z.infer<typeof Pretend>;

// ── runs, asking, agents (design sections 6 and 7) ──────────────────────────

/**
 * `POST /api/tasks/:id/execute`. `folder` is an absolute path. `agent`, `model` and `permission`
 * may be left out: the settings' are used. `model` null is the agent's own default.
 */
export const ExecuteBody = z.object({
  prompt: Prompt,
  folder: z.string().min(1),
  agent: z.string().min(1).optional(),
  model: z.string().min(1).nullable().optional(),
  permission: Permission.optional(),
  /** Seed mode only (unit S23): the scripted agent's figures, in place of what the run measures. */
  pretend: Pretend.optional(),
});
export type ExecuteBody = z.infer<typeof ExecuteBody>;

/** `POST /api/runs/:id/say`. */
export const SayBody = z.object({ text: z.string().trim().min(1).max(20000) });
export type SayBody = z.infer<typeof SayBody>;

/** `POST /api/runs/:id/permit`. */
export const PermitBody = z.object({ allow: z.boolean() });
export type PermitBody = z.infer<typeof PermitBody>;

/**
 * `PUT /api/agents/fake/delay` (unit S18): the scripted agent's time between its lines, in ms; null
 * puts back its own (SPOT_FAKE_DELAY, else 350 acted or 30 plain). Used by the demo's seeding.
 */
export const DelayBody = z.object({ ms: z.number().int().min(0).max(60_000).nullable() });
export type DelayBody = z.infer<typeof DelayBody>;

/** `POST /api/tasks/:id/ask`. `agent` and `model` may be left out: the settings' are used. */
export const AskBody = z.object({
  text: z.string().trim().min(1).max(20000),
  folder: z.string().min(1),
  agent: z.string().min(1).optional(),
  model: z.string().min(1).nullable().optional(),
});
export type AskBody = z.infer<typeof AskBody>;

/** One agent in `GET /api/agents`. `ok` is false, with the reason, when it is not installed. */
export const AgentInfo = z.object({
  id: z.string(),
  name: z.string(),
  ok: z.boolean(),
  version: z.string().nullable(),
  reason: z.string().nullable(),
  models: z.array(z.string()),
});
export type AgentInfo = z.infer<typeof AgentInfo>;
