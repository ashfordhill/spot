# Spot: the design

Written 2026-12-02 from the owner's request and sketch
(`.docs/visual/2026-12-02-first-sketch.png`). Every unit brief in `docs/plan/units/` builds part of
this page. Where a brief and this page disagree, this page wins; say so in your handoff entry.

## 1. What Spot is

Today a person writes "hey, go do this in xyz repo" on Teams or Slack, and the other person pastes
that into their agent with a prompt of their own. Spot removes the middle: you send the task
straight to the other person's agent. They still own it. They read it, change the prompt or ask
their own agent about it, then run it or send it back with a reason.

One task has a title (required), a prompt (optional), **The Definition of Done** (required, always
written with those words and capitals) and attachments (optional).

## 2. Words

| Word | Meaning |
| --- | --- |
| Hub | The shared mailbox a team runs once. It holds people, tasks and files. It runs no agents. |
| Desk | The app each person runs on their own machine: the screens, their agents, their extensions. |
| Spot | What one person sends another (S33; "task" before). The owner: "the orange dot will represent a Spot! and that will be the task object" and "Spot should be used, never Task". In every word a person reads (the screens, what the desk and the hub say, what Spot writes to the agent, the extensions' pages and manifests, the guide, the rules, the mock) it is "a Spot", "the Spot", "Spots", always with a capital S, and never "task". Names in the code, of files, routes, events, stored data and the extension API keep `task` (`Task`, `/api/tasks`, `taskId`, the event `task`), and so does this design's prose where it speaks of them: "the task" here is the code's `Task`. Where a sentence would hold the product and the thing and read badly, it is turned to hold one ("Send a Spot", not "Spot sends a Spot"). |
| The Definition of Done | What it means for the task to be finished: a sentence or two, plus the kinds of artifact it asks for, if any. |
| Artifact | Something handed back that shows the work, of a kind the desk has (S27): Spot's own file, link and email, or an extension's (GitHub's pull request, open or merged). No task is done without one that holds (S22). The screens, the guide and this design say "artifact"; the code, the stored data and the routes keep the older word, proof (`Proof`, `proofs`, `ProofKind`, `needs-proof`), as they are (S22). |
| Review before done | A task's switch (S22): its sender signs the work off before it counts as done; until then the task is in review. |
| Run | One execution of a task by the receiver's agent in a folder on their machine. |
| Agent | A coding agent the person already has installed (Claude Code, Codex). Spot drives its command line; it is not an agent itself. |
| Extension | A folder a desk installs (S27; "plugin" from S6 to S26): one Spot ships (Tally, GitHub) or a person's own. It can add a page with its own menu item and count, kinds of artifact, agents, routes and events, use everything the screens use, and use the agents (section 9, `docs/extensions.md`). |
| The spot | The orange dot. Lit, it means "this needs you"; inside the two spot icons (S21) and, since S32, in every state's icon it is the task itself: what is drawn around it, or what it has become, says where the task stands. It is used for nothing else. |

## 3. Shape

```
 person A's machine                 anywhere                  person B's machine
┌──────────────────────┐      ┌──────────────────┐      ┌──────────────────────┐
│ desk  (127.0.0.1)    │◄────►│ hub              │◄────►│ desk  (127.0.0.1)    │
│  web screens         │ HTTP │  people, tasks,  │ HTTP │  web screens         │
│  agents (claude, …)  │ +SSE │  files           │ +SSE │  agents (claude, …)  │
│  extensions          │      └──────────────────┘      │  extensions          │
└──────────────────────┘                                └──────────────────────┘
```

Repository layout (pnpm workspace):

| Path | Package | What |
| --- | --- | --- |
| `packages/core` | `@spot/core` | Types, zod schemas, the task state machine, the agent report parser, the avatar drawing. No Node-only imports. |
| `apps/hub` | `@spot/hub` | The hub: Fastify and `node:sqlite`. |
| `apps/desk` | `@spot/desk` | The desk: Fastify, `node:sqlite`, the hub client, agents, runs, extensions and the registry of artifact kinds (Spot's own in `src/spot-artifacts/`); serves the built web app. |
| `apps/web` | `@spot/web` | The screens: React and Vite, plain CSS. |
| `extensions/tally` | (none) | The example extension Spot ships (S27; `plugins/tally` before): a page, a route, a count, an event of its own. |
| `extensions/github` | (none) | The GitHub extension Spot ships (S27): the two pull request kinds of artifact. |

Versions to pin (the same as the owner's other repositories): pnpm 12.16.1, Node >=24,
typescript 7.0.2, @biomejs/biome 2.5.15, vitest 5.0.0, @playwright/test 1.63.0, @types/node 24.19.2,
tsx 4.23.15, fastify 5.12.7, zod 4.5.4, react 19.2.8, react-dom 19.2.8, @types/react 19.2.18,
@types/react-dom 19.2.7, vite 8.2.2, @vitejs/plugin-react 6.1.1, @testing-library/react 16.3.3,
jsdom 29.1.1, zustand 5.0.15, and @tabler/icons-react 3.46.0. The dark theme's type (section 8)
comes from @fontsource-variable/space-grotesk and @fontsource-variable/jetbrains-mono, each 5.3.0
(S16b), and since unit S38 (the owner's F4) the content's type in both themes from
@fontsource-variable/figtree 5.3.0, which replaced @fontsource/ibm-plex-sans; the light theme's
headings use the system sans and both themes' code the monospace stacks. The database is
Node's built-in `node:sqlite` (`DatabaseSync`): no database package, and nothing needs Docker
(the demo also comes as an image, section 10).

Tooling is copied in shape from `/home/ash/github/munkee` (read-only reference):
`tooling/biome.config.json`, `tooling/tsconfig.base.json`, `tooling/vitest.config.ts`, and the root
scripts `lint`, `format`, `typecheck`, `test`, `check`, `test:e2e`.

## 4. The task

All of this lives in `@spot/core` as zod schemas with inferred types.

```ts
type Colour = "lilac" | "yellow" | "pink" | "peach" | "aqua" | "mint" | "sky";
type Avatar = { seed: string; colour: Colour };
type Person = { id: string; name: string; avatar: Avatar; joinedAt: string };

type ProofKind = string;            // S27: no fixed list. "name" (Spot's own: "file", "link", "email")
                                    // or "<extension>:<name>" ("github:pr-open", "github:pr-merged");
                                    // lowercase letters, digits and dashes
type ArtifactAsk = "link" | "file" | "text";                       // what is handed back (S27)
type DefinitionOfDone = { text: string; proofs: ProofKind[];       // text 0..2000 chars (S19); proofs unique
  labels?: Record<ProofKind, string> };                            // S27: each kind's label, 1..80, as
                                                                   // the sender's desk had it
type FileRef = { id: string; name: string; size: number; mime: string };
type Proof = { kind: ProofKind; value: string; ok: boolean;        // value: an address, a file's id at the
                                                                   // hub, or one line of text (S27)
  ask?: ArtifactAsk; label?: string;                               // S27: its form; its kind's label
  checked?: boolean;                                               // S27: false: "not checked"
  name?: string;                                                   // a file handed back: its name (S12)
  note?: string;                                                   // S27: what its check said, 0..200
  size?: number; by?: string; at?: string };                       // S31: a file handed back: its bytes,
                                                                   // who handed it back, when
type Usage = { workMs: number; turns: number;                     // whole numbers, none below zero (S12)
  tokensIn: number | null; tokensOut: number | null };             // null: the agent reports none
type InputKind = "message" | "answer" | "allow" | "refuse" | "by-hand" | "stop";   // unit S17
type Input = { at: string; by: string; kind: InputKind;           // by: the person who gave it
  text: string; about: string | null };                            // each 0..20000 (longer is cut, " …")
type TaskResult = { summary: string; proofs: Proof[]; costUsd: number | null; model: string | null;
  usage: Usage; agent: string;                                     // agent: its name as shown, "Claude Code"
  startedAt: string; endedAt: string;                              // the run's
  note: string;                                                    // the receiver's line: 0..200, one line
  inputs: Input[]; inputsCut: boolean;                             // what the receiver gave the agent (S17)
  byHand: boolean };                                               // done by hand, no agent ran it (S19)

type TaskStatus = "waiting" | "rejected" | "withdrawn" | "running" | "done" | "failed" | "stopped"
  | "in-review";                                                   // S22
type Need = "input" | "permission" | "proof" | "look";          // look: my own look at a file (S31)
type TaskEvent = { at: string; by: string; kind: "sent" | "revised" | "rejected" | "withdrawn"
  | "started" | "done" | "failed" | "stopped" | "passed"
  | "signed-off" | "returned"                    // passed: text = the new receiver's id; returned (S22): what should change
  | "restored"; text: string };                  // S36: put back from the bin

type Task = {
  id: string; from: string; to: string;          // person ids; from === to is allowed
  title: string;                                 // 1..120 chars, required
  prompt: string;                                // 0..20000 chars, may be empty
  done: DefinitionOfDone;                        // required, but empty on a task of my own while it waits (S19)
  files: FileRef[];
  status: TaskStatus;
  needs: Need | null;                            // only while running
  runPrompt: string | null;                      // what the receiver actually ran
  result: TaskResult | null;
  costUsd: number | null;
  events: TaskEvent[];                           // oldest first
  via: string[];                                 // who passed it on, oldest first (S13); [] until passed
  review: boolean;                               // review before done (S22); always false on a task of my own
  createdAt: string; updatedAt: string;
};
```

Names are 1..24 characters, trimmed, unique on a hub without regard to case. Ids are
`crypto.randomUUID()`. Times are ISO strings.

A task's `result` is set whenever its run ends (unit S12): done, failed or stopped. Its `summary` is
the agent's for done and "" otherwise (a failed run's reason stays the `failed` event's text); its
`proofs` are as far as they were checked. Tasks and runs kept before S12 read with `usage`
`{ workMs: 0, turns: 0, tokensIn: null, tokensOut: null }`, `agent` "" and `note` "" (zod defaults),
and the hub fills an old result's `startedAt` and `endedAt` from the task's last `started` event and
its last change. A task kept before S13 reads with `via` []. A result kept before S19 reads with
`byHand` false. A task kept before S22 reads with `review` false. What was kept before S27 is read
by one table, `packages/core/src/old-kinds.ts` (the only place in `apps/` and `packages/` outside
tests that names the old kinds): `pr-open` and `pr-merged` read as `github:pr-open` and
`github:pr-merged`, with their labels; an artifact with no `ask` as a file (`file`), a line of text
not checked (`email`) or a link (the rest); an email's `subject` as part of its value,
"<who> | <subject>".

**A task of my own** (unit S19): `from` = `to`. It is in my inbox, never on Sent (in no lane, and it
does not light Sent's spot). Its Definition of Done may be empty while it waits, and is needed
before it is run or passed on: the hub refuses a start (409) or a pass (409) with an empty one, and
the task box asks for it. A task sent to someone else needs one at sending (400), and a revise to
someone else too. I can run it, finish it by hand, pass it on or remove it (withdraw); there is no
send back (the hub answers 403). Passed on, it is an ordinary task from me, with `via` empty: I was
its sender, not someone who passed it on. Nobody else can read it.

**Done by hand** (unit S19): the receiver finishes a waiting task without running it, with an
artifact that shows what was done: a link (http or https), a file uploaded first, or a line of text
(S27; an email's "<who> | <subject>"), of the kind the receiver's desk finds for it and as its check
found it (section 6). The task is
`done`, with `result` `{ summary, proofs: [the artifact, held], costUsd: null, model: null, usage:
none, agent: "", startedAt = endedAt = now, note: "", inputs: [], inputsCut: false, byHand: true }`,
`costUsd` null and the event `done` with text "". Its receipt says "Done by hand" in the place of the
agent, model, time and tokens.

**An artifact always** (unit S22). No task becomes done, or goes to review, without at least one
artifact that holds, of any kind the desk has (S27: its registry, section 9): Spot's own link (an
http or https address: its form alone is checked; it is never fetched), file (handed back, at the
hub) and email (a line of text, a statement that it was sent, not checked), or an extension's
(GitHub's pull requests, open or merged, section 9). When The Definition of Done names kinds, each
of them must hold; when it names none, any one artifact will do (`artifactHolds`, `anyArtifact` and
`unheldKinds` in `packages/core/src/artifact.ts`). `@spot/core` and the hub know no kind (S27): an
artifact holds when the desk's check said so (`ok`) and its value is in the form its `ask` names.
`apply` refuses a `finish` as done, and a done by hand, with none that holds; the hub answers 422
"Hand back an artifact first: something that shows the work." whoever sends it. Tasks already done
in an old store stay done.

**Review before done** (unit S22). A task sent with `review` true does not become done when its run
ends with its artifacts holding, or when it is finished by hand: it becomes `in-review`, with its
result attached as for done. Then only its sender moves it, two ways: *sign-off* (the task is done;
event `signed-off`) and *return* with what should change (1..2000 characters; event `returned` with
it as text). A task an agent ran goes back to `running` with `needs` "input": the receiver's desk
puts that run into needs-input with the question "<sender's name> wants changes: <reason>", and the
same session carries on; when it ends again with its artifacts holding the task is in review again.
A task finished by hand goes back to `waiting`, in the receiver's "New". Nothing else can be done to
a task in review: no pass, no withdraw, no send-back, no note. A task of my own never has `review`
(the hub keeps it false; the switch is not shown); a revise keeps it, or changes it when the body
gives it.

**The counts** (unit S19): *sent back*, the number of `rejected` events of the task; *returned*
(S22), the number of its `returned` events. Both are in the receipt; a card shows "sent back ×2"
and "returned ×2" from 2 on. (S30: no *follow-ups*; the receipt lists the prompts instead.)

**Inputs** (unit S17). An input is something the person gave the agent during a run; the agent's
own words are not kept (they stay in the receiver's log), but for the question an answer answers.
`message`: what they typed while it ran, or to start a failed or stopped run again (`about` null).
`answer`: what they typed while the run waited for input; `about` is the agent's question, whole.
`allow`, `refuse`: a permission settled; `text` ""; `about` what was asked for, one line for each
thing as the run's screen shows it (the tool and its input). `by-hand`: a run accepted by hand
(S22: "Accept"; "done by hand" before); `text` ""; `about` the link, the file's name or the line of
text the person gave, else the labels of the kinds asked for that had not held, one a line ("Pull
request · merged"), or null.
`stop`: the run stopped by the person; `text` "", `about` null. `text` and `about` keep 20,000
characters each (longer is cut, with " …" at the end); a run keeps 500 inputs (later ones are
dropped and the result says `inputsCut: true`). The first prompt is not an input: it is the task's
`runPrompt`. Runs and results kept before S17 read with `inputs` [] and `inputsCut` false. They are
read by whoever reads the result (the sender and the person the task is with); a pass clears them
with the result.

**The receipt as data** (unit S17; `Receipt` in `packages/core/src/receipt.ts`): what the receipt
shows, as one JSON document, built from the task and its result.

```ts
type GivenPrompt = { at: string; by: string; text: string };
type Receipt = {
  task: { id: string; title: string; from: string; to: string; via: string[];
          done: { text: string; proofs: ProofKind[]; labels?: Record<ProofKind, string> } };
  status: "done" | "failed" | "stopped";                          // how the run ended (in review: "done")
  startedAt: string; endedAt: string;
  prompts: { sent: GivenPrompt;    // the task's prompt, by the sender, at the last "sent" or "revised"
             run: GivenPrompt | null };   // runPrompt, by the receiver, at the "started" event of the
                                          // run; null when done by hand (S19)
  inputs: Input[]; inputsCut: boolean;
  agent: string; model: string | null; costUsd: number | null;
  usage: { workMs: number; tokensIn: number | null; tokensOut: number | null }; // S30: no turns
  proofs: Proof[]; files: FileRef[];                                // files: the files handed back
  summary: string; note: string;
  byHand: boolean;                                                  // done by hand (S19)
  sentBack: number; returned: number;                               // the counts (S19; returned S22)
};
```

S30: a receipt has no `followUps` and its `usage` no `turns`; a receipt kept before, with them, is
read without them (zod drops what it does not name). The run keeps its turns (`Run.usage`).

A task passed on (unit S13) stays the sender's: only who it is with (`to`) changes, and the one
who passed it is added to the end of `via`. What a run of the one who passed it left on the task
before (a run that failed, then was sent back and revised) does not go with it to the next person:
its result (with their note to the sender and the files they handed back), the prompt they ran and
its cost are cleared (unit S14). A revise by the sender after a send-back leaves `to` and `via` as
they are.

### What may happen to a task

| Action | Who | From status | To status | Notes |
| --- | --- | --- | --- | --- |
| send | sender | (new) | waiting | event `sent`; to someone else only with a Definition of Done (S19) |
| revise | sender | waiting, rejected | waiting | replaces title, prompt, done, files; event `revised`; to someone else only with a Definition of Done |
| withdraw | sender | waiting, rejected | withdrawn | event `withdrawn` |
| restore | sender | withdrawn | waiting, or rejected when it had been sent back to the sender (S36) | where it was before it was withdrawn: the last event that is not `withdrawn` or `restored` says which (`restoresTo`); clears `needs`; nothing else changes; event `restored`. It can be withdrawn and restored again |
| reject | receiver | waiting, failed, stopped | rejected | reason required (1..2000); event `rejected` with the reason as text; never on a task of my own (S19) |
| start | receiver | waiting, failed, stopped | running | sets `runPrompt`; event `started`; only with a Definition of Done (S19) |
| progress | receiver | running | running | sets `needs` and `costUsd`; no event |
| finish | receiver | running | done, failed, stopped; in-review (S22) | sets `result` (every outcome, with the run's usage, agent, times and inputs; `note` ""), the event text (failed: the reason); clears `needs`. Done only with an artifact that holds (S22: 422 otherwise); in-review in place of done when `review` |
| done-by-hand | receiver | waiting | done; in-review when `review` (S22) | input `{ summary, artifact }` (S19; S27: the artifact as the receiver's desk made and checked it, of any kind): sets `result` (`byHand` true, the artifact its one entry in `proofs`, no usage, no cost), clears `needs` and `costUsd`; event `done` with text ""; only with a Definition of Done, but for a task of my own |
| note | receiver | done, failed, stopped | (the same) | sets `result.note` (0..200, one line; "" takes it away); no event; refused when the task has no result |
| pass | receiver | waiting | waiting | input `{ to }`: not the receiver, not the sender (the hub: someone on the hub); sets `to`, adds the receiver to `via`, sets `result`, `runPrompt` and `costUsd` to null (S14: an earlier run was the one who passed it's); event `passed` with the new receiver's id as text. The same person may get it again later. Only with a Definition of Done; a task of my own keeps `via` [] (S19) |
| sign-off | sender | in-review | done | event `signed-off` (S22) |
| return | sender | in-review | running (`needs` "input"); waiting for a task done by hand | input `{ reason }` (1..2000, required); event `returned` with the reason as text (S22) |

`@spot/core` exports `allowed(task, personId, action): boolean`,
`apply(task, personId, action, input, now): Task` (throws on a move the table forbids) and
`passRefusal(task, personId, to): string | null` (why a pass to `to` is refused, or null),
`ownTask(task)`, `doneMissing(task)` and `doneRefusal(done, action, from, to): string | null` (why
a move is refused for want of a Definition of Done, or null; S19), and `restoresTo(task)` (S36:
"waiting" or "rejected", where a restore puts a withdrawn task). The hub
is the only place that calls `apply` for real; the desk and the web app use `allowed` to decide
which controls to show.

## 5. The hub

Home folder: `SPOT_HUB_HOME`, default `~/.spot-hub`. Port `SPOT_HUB_PORT`, default 4500. Host
`SPOT_HUB_HOST`, default `127.0.0.1`. Database `hub.db`; file bytes at `files/<id>`.

Invite: one code for the whole hub. `SPOT_INVITE` if set, otherwise made on first start, kept in
`hub.json` and printed when the hub starts.

Seed mode (unit S23): started with `SPOT_SEED=1`, which `pnpm demo` sets (and, since S35, the e2e
tests on their hub, so a spec can date a move weeks back), the hub takes a
request's `x-spot-at: <ISO time>` header as "now" for whatever that request stamps (a person's
joining, a task's times, its events, a file); a time that is not one is a 400. Without seed mode
the header is ignored. It exists so the demo's examples have a believable history.

Tables: `people(id, name, name_key UNIQUE, avatar, token_hash, joined_at)`,
`tasks(id, from_id, to_id, status, body, updated_at)` where `body` is the whole task as JSON, and
`files(id, name, size, mime, by_id, created_at)`.

Every route but `POST /join` needs `Authorization: Bearer <token>`. A token is 32 random bytes in
hex; the hub stores its SHA-256. Errors are `{ error: string }` with 400 (bad input), 401, 403 (not
your task, or a move the table forbids; a receipt for anyone but its two people; a send-back of a
task of my own), 404 (a receipt before any run of the task has ended), 409 (name taken; a note
before the run has ended; a pass of a task that is not waiting; a start, pass or done by hand while
the Definition of Done is empty, S19), 422 (a finish as done with no artifact that holds, S22; an
artifact handed back by hand that does not hold, S27). A
task sent or revised to someone else with an empty Definition of Done is 400 (S19). A sign-off or a
return by anyone but the sender, or of a task that is not in review, is 403, as any move the table
forbids (S22). A move refused for the task's state says so in the screens' words (S25;
`moveRefusal` in `machine.ts`), as the person reads it in a slip: "You cannot pass this Spot on now:
it has been sent back.", never "rejected" or "in-review".

| Route | Body | Returns |
| --- | --- | --- |
| `POST /join` | `{ invite, name, avatar }` | `{ token, person }` |
| `GET /me` | | `Person` |
| `PATCH /me` | `{ name?, avatar? }` | `Person` |
| `GET /people` | | `Person[]` |
| `POST /tasks` | `{ to, title, prompt, done, fileIds, review? }` | `Task`; `review` (S22) false when left out, and on a task to myself; `done.labels` (S27) kept as given |
| `GET /tasks` | | every task I sent or received, newest first |
| `GET /tasks/:id` | | `Task` |
| `POST /tasks/:id/revise` | `{ title, prompt, done, fileIds, review? }` | `Task`; `review` left out keeps the task's own (S22) |
| `POST /tasks/:id/withdraw` | | `Task` |
| `POST /tasks/:id/restore` | | `Task` (S36): the sender's, from `withdrawn` only (403 otherwise); both people are sent the task event |
| `POST /tasks/:id/reject` | `{ reason }` | `Task` |
| `POST /tasks/:id/start` | `{ runPrompt }` | `Task` |
| `POST /tasks/:id/progress` | `{ needs, costUsd }` | `Task` |
| `POST /tasks/:id/finish` | `{ outcome: "done" \| "failed" \| "stopped", summary, proofs, costUsd, model, usage, agent, startedAt, endedAt, inputs, inputsCut }` | `Task`; a file proof's `name` is the hub's record of the file; `inputs` 500 at most (S17); done with no artifact that holds is 422, and with `review` the task is in review (S22); its times and the inputs' are ISO times (400 otherwise, S25) |
| `PUT /tasks/:id/note` | `{ note }` | `Task`: the receiver only (403 for the sender, 404 for anyone else), once the task is done, failed or stopped (409 otherwise) |
| `GET /tasks/:id/receipt` | | `Receipt` (S17): for the sender and the person the task is with (403 for anyone else; 404 for no such task, and while it has no result); `files` are the hub's records of the files handed back |
| `POST /tasks/:id/pass` | `{ to }` | `Task`: the receiver only (403 for the sender, 404 for anyone else, the one who passed it included), while it waits (409 otherwise); 400 for a `to` that is the receiver, the sender or nobody on the hub |
| `POST /tasks/:id/done-by-hand` | `{ summary, artifact }` | `Task` (S19): the receiver only (403 for the sender, 404 for anyone else), while it waits (409 otherwise, and while its Definition of Done is empty but on a task of my own); `summary` 0..2000. S27: `artifact` is a `Proof` as the receiver's desk made and checked it, of any kind (the hub knows none); one whose `ask` is "file" must be a file the receiver uploaded (400 otherwise) and gets the hub's name of it; one that does not hold is 422 "What was handed back does not hold: <its note>". It is the result's one proof |
| `POST /tasks/:id/sign-off` | | `Task` (S22): the sender only, while it is in review (403 otherwise; 404 for anyone else); it is done |
| `POST /tasks/:id/return` | `{ reason }` | `Task` (S22): the sender only, while it is in review (403 otherwise; 404 for anyone else); `reason` 1..2000 (400 otherwise); running with `needs` "input", or waiting for a task done by hand |
| `POST /files?name=<name>` | raw bytes, at most 25 MB | `FileRef` |
| `GET /files/:id` | | the bytes; allowed for the uploader and for both people of any task that lists the file in `files` or in `result.proofs` (its two people now: a task passed on is no longer the one who passed it, so its files are not either); the header `x-spot-by` says who uploaded it (S25) |
| `GET /events` | | server-sent events: `task` (the task, to its two people; a pass also to the one who passed it on) and `person` (to everyone); a comment line every 25 s |
| `GET /metrics?period=7d\|30d\|all` | | `Metrics` (S35): Prompt metrics for the period (`30d` when left out, 400 for any other): every person's numbers, and the asker's own most used words (`measure` in `packages/core/src/metrics.ts`; section 8, Prompt metrics). Everyone may read everyone's numbers; nobody another's words; no prompt or other text is in the answer |

## 6. The desk

Home folder: `SPOT_HOME`, default `~/.spot`. Port `SPOT_PORT`, default 4510. Always `127.0.0.1`.

- `config.json`: `{ hubUrl, token }`.
- `desk.db`: `runs`, `run_log`, `asks`, `settings`, `handled` (S16; S19 adds `summary` and
  `artifact`).
- `tasks/<taskId>/in/`: the task's attachments, downloaded when a run or an ask starts.
- `tasks/<taskId>/out/`: files the agent hands back.
- `extensions/`: extensions dropped here are found at start (S27; `plugins/` before).
- `extension-data/<id>/`: each extension's own data (`spot.home`), kept when it is removed.

A desk that starts on a home from before S27 carries it over once
(`apps/desk/src/extensions/carry.ts`): `plugins/` becomes `extensions/`, `plugin-data/` becomes
`extension-data/`, and `Settings.plugins` becomes `Settings.extensions`.

The desk keeps the hub's people and tasks in memory: it loads them when it starts and whenever the
event stream reconnects (retry every 3 s), then follows `GET /events`. A task I passed on is let go
(when the hub answers or tells of it, and when a reload no longer lists it); the screens hear of it
once more, so it leaves the inbox.

The desk keeps its own record of each task I sent back, passed on (S16) or did by hand (S19), so it
stays on my screens (S31: In's lists "Forwarded" and "Sent back"; the Dashboard's Done for one done
by hand): the hub no longer lets me read a task I passed on, and the desk asks it for no new right.
When the hub answers my send-back, pass or done by hand, the desk stores a `Handled` (below) from
the task's last `rejected`, `passed` or `done` event that is mine, in place of any earlier record of
that task. A pass of a task of my own keeps none: it is on Out, as any task I sent. A done task
keeps one only when it was done by hand. The record
goes when its task comes back into my In (revised and sent again, or passed back to me), whether
the desk hears of it at once or when it loads the hub's list again. A `desk.db` from before reads
as having none.

```ts
type Handled = { taskId: string; title: string; from: string;   // from: the sender
  what: "sent-back" | "forwarded" | "by-hand"; to: string | null;   // to: who I passed it to
  via: string[];                                                // S31: who passed it before me, oldest first
  reason: string | null;                                        // why I sent it back
  summary: string | null; artifact: Proof | null;               // by hand (S19): what I did, the artifact
  at: string };                                                 // when
```

### The desk's API (also the extension API)

Errors are `{ error: string }`. All bodies are JSON unless noted.

| Route | Body | Returns |
| --- | --- | --- |
| `GET /api/state` | | `{ me: Person \| null, hub: { url: string \| null, connected: boolean }, people: Person[], signals: { inbox: number, dashboard: number }, handled: Handled[] }` (S16: `handled` newest first; S31: `signals.inbox` is In's New, `signals.dashboard` the Dashboard's Needs action) |
| `POST /api/join` | `{ hubUrl, invite, name, avatar }` | the state |
| `PATCH /api/me` | `{ name?, avatar? }` | `Person` |
| `GET /api/tasks?box=inbox` | | tasks sent to me that are `waiting`, oldest first (In's New; the code keeps the name) |
| `GET /api/tasks?box=sent` | | tasks I sent to someone else, except `withdrawn`, newest first (Out; S19: a task of my own is not there) |
| `GET /api/tasks/:id` | | `Task` |
| `POST /api/tasks` | `{ to, title, prompt, done, fileIds, review? }` | `Task` (S22: `review`); the desk fills `done.labels` (S27): each kind's label from its registry, else the one given |
| `POST /api/tasks/:id/revise` | `{ title, prompt, done, fileIds, review? }` | `Task` (S22: `review` left out keeps it; S27: `done.labels` as for a send, else the task's own) |
| `POST /api/tasks/:id/withdraw` | | `Task` |
| `POST /api/tasks/:id/restore` | | `Task` (S36): passed on to the hub; the task is where it was before it was withdrawn, and the receiver's desk takes it up again from the hub's event |
| `POST /api/tasks/:id/reject` | `{ reason }` | `Task`; the desk keeps a `Handled` of it (S16) |
| `PUT /api/tasks/:id/note` | `{ note }` | `Task` (passed on to the hub) |
| `GET /api/tasks/:id/receipt` | | `Receipt` (S17): passed on to the hub once the hub has been told how this desk's run of the task ended; the receiver's desk answers from its own run when the hub cannot be reached |
| `POST /api/tasks/:id/pass` | `{ to }` | `Task` (passed on to the hub); the task leaves this desk's memory, since it is no longer mine; the desk keeps a `Handled` of it (S16) |
| `POST /api/tasks/:id/done-by-hand` | `{ summary, link?, fileId?, text? }` | `Task` (passed on to the hub, S19); exactly one of `link`, `fileId` (a file I uploaded) and `text` (S27: one line, 1..500; an email's "<who> \| <subject>"; S26's `email` is gone), else 400. The desk makes it an artifact of the first kind it holds for: the kinds the task asks for in that form (`ask`) that have not held yet, in the order asked, then the desk's kinds of that form, in the registry's order; when it holds for none, of the first tried (400 when the desk has no kind of that form). It checks it and gives the hub `{ summary, artifact }`; the desk keeps a `Handled` of it |
| `POST /api/tasks/:id/sign-off` | | `Task` (passed on to the hub, S22) |
| `POST /api/tasks/:id/return` | `{ reason }` | `Task` (passed on to the hub, S22) |
| `GET /api/handled` | | `Handled[]`: the tasks I sent back, passed on or did by hand, newest first (S16, S19); also in the state |
| `GET /api/artifacts` | | `ArtifactFile[]` (S31): every file handed back as an artifact in a task I can read, as its sender or as one who worked on it, from the tasks' results and my own latest runs, newest first |
| `GET /api/metrics?period=7d\|30d\|all` | | `Metrics` (S35): the hub's `GET /metrics`, passed on (the hub counts: it holds every task between its people) |
| `POST /api/tasks/:id/execute` | `{ prompt, folder, agent, model, permission }` | `Run` |
| `GET /api/runs` | | `Run[]`, newest first |
| `GET /api/runs/:id` | | `Run` |
| `GET /api/runs/:id/log?after=<seq>` | | `LogLine[]` |
| `POST /api/runs/:id/say` | `{ text }` | 204 |
| `POST /api/runs/:id/stop` | | `Run` |
| `POST /api/runs/:id/permit` | `{ allow: boolean }` | `Run` |
| `POST /api/runs/:id/check` | | `Run` (checks the artifacts again now; 409 unless it waits for one) |
| `POST /api/runs/:id/done` | `{ link?, fileId?, text? }` (or none) | `Run`: Accept (S22; "done by hand" before), in needs-proof, needs-input or needs-look (S31: with no body, 400 with one; no input kept; the run is done as it would have been at its end) (409 otherwise): a link (http or https; never fetched), a file already at the hub and uploaded by me (422 when it is not, S25) or a line of text (S27; `email` is gone) given by the person is an artifact of the kind found as for done by hand, in place of any of that kind that had not held, and counts with the run's artifacts; 422 "Hand back an artifact first: …" unless at least one then holds; 400 for more than one at once |
| `GET /api/tasks/:id/ask` | | `AskLine[]` |
| `POST /api/tasks/:id/ask` | `{ text, folder }` | 204; the answer arrives as events |
| `POST /api/files?name=<name>` | raw bytes | `FileRef` (passed on to the hub) |
| `GET /api/files/:id` | | the bytes |
| `GET /api/settings` | | `Settings` |
| `PATCH /api/settings` | part of `Settings` | `Settings` |
| `GET /api/folders?under=<path>` | | `{ path, parent, folders: string[] }`: the folders inside `under` (default: the home folder), hidden ones left out, for the folder picker |
| `GET /api/agents` | | `{ id, name, ok, version, reason, models }[]` |
| `PUT /api/agents/fake/delay` | `{ ms: number \| null }` (0 to 60000) | 204: the scripted agent's time between lines from now on; `null` gives it back its own (S18; the examples' seeding uses it). 404 when the desk has no scripted agent |
| `GET /api/extensions` | | `ExtensionInfo[]` (S27): those installed, in the order installed, then those Spot ships that are not |
| `POST /api/extensions` | `{ id }` or `{ path }` | `ExtensionInfo`: one Spot ships installed (404 when it ships none with that id), or the folder at that absolute path added; loaded at once; 409 when it is there already |
| `PATCH /api/extensions/:id` | `{ enabled }` | `ExtensionInfo` |
| `DELETE /api/extensions/:id` | | 204: removed; one Spot ships is available again; its data folder is kept; 403 for one in `<SPOT_HOME>/extensions/` |
| `GET /api/artifact-kinds` | | `ArtifactKindInfo[]` (S27): the kinds this desk has, in the order registered, Spot's own first |
| `GET /api/events` | | server-sent events: `state`, `task`, `run`, `log` (`{ runId, line }`), `ask` (`{ taskId, line }`), `extensions` (`ExtensionInfo[]`), `artifact-kinds` (`ArtifactKindInfo[]`, S27) |

```ts
type Permission = "ask" | "edits" | "full";
type RunState = "running" | "needs-input" | "needs-permission" | "needs-proof" | "needs-look"   // S31
  | "done" | "failed" | "stopped";
type Run = {
  id: string; taskId: string; title: string; from: string;      // from: the sender's person id
  folder: string; agent: string; model: string | null; permission: Permission;
  state: RunState;
  question: string | null;                          // set in needs-input
  denied: { tool: string; input: string }[];        // set in needs-permission
  proofs: Proof[]; summary: string | null; error: string | null;
  costUsd: number | null; usage: Usage;             // usage: what the run measured (section 7)
  inputs: Input[];                                  // what the person gave the agent, in order (S17)
  startedAt: string; endedAt: string | null;
  since: string;                                    // when it came to its state (S21); a run kept before: endedAt, else startedAt
};
type LogLine = { seq: number; at: string; kind: "agent" | "tool" | "out" | "me" | "note" | "ask" | "error"; text: string };
// out: what the tool just used gave back, drawn under its tool line (S18; only the scripted agent's acted way gives it)
type AskLine = { seq: number; at: string; who: "me" | "agent"; text: string; open: boolean };  // open: still being written
type Settings = { agent: string; model: string | null; permission: Permission; folders: string[];
  extensions: ({ id: string; enabled: boolean }                   // S27: one Spot ships, by its id
    | { path: string; enabled: boolean })[] };                    // or a folder, by its absolute path
// defaults: agent "claude-code", model null, permission "edits", folders [], extensions []
type ExtensionInfo = { id: string; name: string; version: string; description: string;
  path: string;
  shipped: boolean; installed: boolean; enabled: boolean;         // S27: Spot ships it; this desk has it
  icon: string | null; view: string | null;                       // URLs under /extensions/<id>/
  error: string | null;                                           // why it is not loaded
  adds: { kinds: number; agents: number; routes: number };        // S27: what it registered while on
  wouldAdd: { kinds: number; agents: number; routes: number } | null; // S37: what it added the last
                                                                  // time it was on, while the desk runs;
                                                                  // null when the desk does not know
  badge: number };                                                // S27: its item's count, 0 for none
type ArtifactFile = { id: string; name: string;                  // S31: one row of the Artifacts screen
  size: number | null; taskId: string; title: string;             // size: null when not kept (before S31)
  by: string | null; agent: string | null; byHand: boolean;       // who made it, with which agent
  at: string };                                                   // when it was handed back
type ArtifactKindInfo = { id: ProofKind; label: string;           // S27
  icon: string | null;                                            // an SVG's address, or null
  hue: number | null;                                             // S38: its colour's hue, or null
  ask: ArtifactAsk; hint: string;                                 // what is handed back; the field's words
  from: string };                                                 // the extension's id, or "spot"
```

Signals (S31): `inbox` = In's New (section 8): the tasks waiting for me, sent straight to me or
passed to me, the tasks I sent that came back, and the work I asked for that came for my review.
`dashboard` = the Dashboard's Needs action: my runs that wait for me (a question, a permission, an
artifact, my own look at a file), were stopped, or failed. They are the menu's two counts. S26 to
S30 had `inbox` alone, the whole todo set; before S26 there were `dashboard` and `sent` counts.

**A return** (S22). When the desk hears that a task sent to me was returned (the task's last event
is `returned`, by its stream or when it loads the hub's list on starting or reconnecting), it puts
the latest done run of that task into `needs-input` with the question "<sender's name> wants
changes: <reason>", clears its artifacts and summary for the new ending to be checked afresh, and
keeps the run's agent session, so `say` carries on where it ended. It does this once for each
return (the run remembers the return's time). A desk that was closed when the return came catches
up when it starts. A task done by hand has no run: it is in my In again, waiting.

The desk serves `apps/web/dist` at `/` when that folder exists, `/spot-client.js` (section 9),
`/extensions/<id>/…` (an extension's own files; `/extensions/spot/` the icons of Spot's own kinds)
and `/extensions/<id>/events` (an extension's own events, for its own page alone; S27).

## 7. Agents

An adapter drives one command-line agent. `apps/desk/src/agents/types.ts`:

```ts
type AgentPermission = "read" | "ask" | "edits" | "full";       // "read" is for asking, never for runs
type StartOptions = { cwd: string; prompt: string; extraDirs: string[]; permission: AgentPermission;
  model: string | null; resume: string | null; allow: string[] };  // allow: tools granted after a refusal
type AgentEvent =
  | { type: "session"; id: string; model: string | null }
  | { type: "text"; text: string }                    // the agent's own words
  | { type: "tool"; text: string }                    // one line: the tool and what it was given
  | { type: "out"; text: string }                     // what that tool gave back (S18); logged as "out"
  | { type: "turn-end"; finalText: string; denied: { tool: string; input: string }[];
      costUsd: number | null; tokensIn: number | null; tokensOut: number | null; error: string | null };
interface AgentSession {
  events: AsyncIterable<AgentEvent>;   // ends when the process has gone
  send(text: string): void;            // add a prompt while it works
  stop(): void;
}
interface AgentAdapter {
  id: string; name: string;
  check(): Promise<{ ok: boolean; version: string | null; reason: string | null }>;
  models(): string[];
  start(options: StartOptions): AgentSession;
}
```

`costUsd`, `tokensIn` and `tokensOut` in `turn-end` are totals for the session so far, not for the
turn; null when the agent reports none.

Adapters shipped: `claude-code` (Claude Code), `codex` (Codex) and `fake` (the scripted agent,
shown as "Demo agent" and listed last wherever agents are listed since S21, its id still `fake`;
registered only when `SPOT_SCRIPTED_AGENT=1` or `SPOT_FAKE_AGENT=1`; with the second, the GitHub
extension reads a pull request's state from `<SPOT_HOME>/extension-data/github/fake-pr-state`, S27).
They and any agent an extension adds are in one registry (`spot.agents.register`, section 9): the
rest of the desk knows no agent by name. Details are in the brief for unit S3; its marks, with
`[hold]` (S10), are in `docs/guide.md`. A mark may also be given as the run's model
(`"model": "hold"`), leaving the prompt as written (S11); its summary is The Definition of Done's
text. Several marks give one to each turn, in the order written, then the turns are done (S17:
`[ask] [fail] [deny]`, or the model `"ask,fail,deny"`). A mark may give its words (S23):
`[ask: …]`, `[deny: Tool input]`, `[fail: …]`, and for the done turn `[summary: …]` and, for each
report line, its word in small letters (S27; it knows no kind): `[file: …]` (the name of the file
handed back), `[link: …]`, `[email: who | subject]`, an extension's own (`[pr: <address>]`). A line
with no mark gets what it fills in itself: an address is `https://example.com/result` (no pull
request's), an email goes to the sender about the title. As the model they are written as in a
prompt (`"[ask: …] [file: notes.md]"`). Its model is `demo-1` (S23: "fake" no longer shows on a
receipt).

The scripted agent has two ways (S18), `fakeAgent({ acted })`:

- **Plain** (the default; every test): short, fixed and fast, 30 ms between lines, as above.
- **Acted** (`acted: true`; the registry gives it when `SPOT_SCRIPTED_ACTING=1`, which only
  `tools/demo.mjs` sets, for both desks): it acts like an agent at work, its lines 350 ms apart
  (`SPOT_FAKE_DELAY` still wins). Every line is made from what it was given (the title, the prompt,
  The Definition of Done, the artifacts asked for, the folder's name, what the person typed) and a seed from the
  title, so the same task always gives the same lines. The words are pure functions in
  `apps/desk/src/agents/acting.ts`.
  - A first turn, 8 to 14 lines: it restates the job; looks around (`Read README.md`,
    `Grep "<word>"`, `Read src/<name>.ts`, with an `out` line under some; `docs/<name>.md` for a
    title about documents, `migrations/<name>.sql` for one about the database (an index, a column,
    a backfill, a migration), the `Dockerfile` for one about the container image); says what it will change;
    works (`Edit`, `Write`, `Bash pnpm test` with "12 passed" or "1 failed: <test>", then another
    Edit); and ends as its mark says, in words that fit: `[ask]` asks one of four questions chosen
    by the seed (which branch; keep the old way behind a flag; which of two files its lines named;
    may it change a failing test), `[deny]` is refused the push, publish or write outside the folder
    its last step needs, `[fail]` says "The tests cannot pass: "<test>" expects …". A done turn ends
    with a closing sentence, then the report and the artifacts asked for (with none asked for, the
    plain way gives a link and the acted way hands back a notes file, S22).
  - A later turn, 3 to 7 lines, answers what began it, then works on and is done: "Using <answer>."
    after an answer; "Noted: <message>." and an Edit and test run carrying it out after a message;
    the refused tool run, with its output, after an allow; something else after a refusal (its
    summary says what was left out); after a failure or a stop it picks up where it was ("Carry
    on." alone needs nothing more; "Carry on, and <more>" takes in the more, S25).
  - What it remembers of its sessions it keeps in `<SPOT_HOME>/scripted-sessions.json` (S25;
    `fakeAgent({ keep })`, which the desk gives): a desk started again carries each on as a real
    agent carries on its own, and a turn the desk's closing cut off picks up where it was. Without
    the file (every test) it remembers them only while the desk runs.
  - A message said while it works is taken in after the line it is saying; a first turn carries it
    out once it has said what it will change. One ending in "?" is answered at once: what it has
    read and changed (the files it named), where it is, what is left.
  - `[hold]` adds a work line every 20 s (a Read, an Edit, a test run with its count, turn about),
    up to 150 lines, then waits; it never ends until stopped.
  - The ask panel's answer: a first line for the kind of question (what it wants, how long or how
    hard, what is unclear, anything else), then always "Before running I would check:" and what is
    missing (no prompt; no folder or file named in the prompt; an artifact asked for the prompt does
    not mention; a Definition of Done with no number or name to check it by; "fast", "better",
    "clean" and the like with no measure), or "Nothing is missing that I can see."

### What a run measures

A run's `usage` (unit S12) is counted by the desk the same way for every agent:

- `turns`: the turns handed to the agent (each start of its adapter; words taken in during a turn
  are not a turn).
- `workMs`: for each turn, from the moment the desk hands it to the agent until its `turn-end`
  arrives (or the run is stopped), added up. Time waiting for the person (an answer, a permission,
  an artifact) is not in it; "Start to end" on the receipt is `endedAt - startedAt`, which is.
- `tokensIn`, `tokensOut`: the agent's totals for the run, as its last `turn-end` gave them (a turn
  that reports none leaves them as they were).

Where the tokens come from, as seen with the real commands on 2026-12-03:

- Claude Code (2.1.332): a `result` record's `usage` is that turn's alone, while its `modelUsage`
  (one entry for each model) and `total_cost_usd` are the session's totals, carried over a
  `--resume`. `tokensIn` is input + cache written + cache read, `tokensOut` output, added over
  `modelUsage`. A Claude Code with no `modelUsage` has each result's `usage` added up instead.
- Codex (0.173.0): `turn.completed` has `usage` with `input_tokens` (the cached ones are part of
  it) and `output_tokens`, the thread's totals, carried over a resume. Codex gives no cost.
- The scripted agent: 1200 in and 300 out for each turn.

Pretend figures (unit S23, seed mode only: a desk started with `SPOT_SEED=1`): `execute` may carry
`pretend: { workMs, tokensIn, tokensOut, costUsd }` for the scripted agent (400 for any other
agent, or without seed mode), and `x-spot-at` gives each move its time. Such a run keeps its own
clock (`RunMemo.seed`): each turn begins at the time its request gave (or when the turn before
ended, if later); the pretend turns share the pretend work by their lines, and each one's lines,
and the messages said during it, are spread evenly over its share, the last at its end; a stop
ends its turn when it was given. Its `workMs`, tokens and cost are the pretend figures, plus what
any later turn given for real measures. The hub is told each move at the run's own times.

### What the agent is told

The run's first message is built by `buildRunPrompt` in `@spot/core`, which names no kind (S27):
the desk gives it the label and the `report` sentence of each kind asked for, from its registry.
Spot's own words around what the sender wrote call it a Spot (S33), and its second line says once
what a Spot is (`SPOT_IS`), for an agent that has never met the word; the title, the prompt and The
Definition of Done are given as they were written.

```
# Spot: <title>
From <sender's name>, sent through Spot. A Spot is a piece of work one person sends another.

<the prompt as the receiver left it; when empty: "No prompt was written. Work from the title and
The Definition of Done.">

## The Definition of Done
<text>
- Artifact asked for: <its label>         (one line for each kind asked for, S27)

## Attachments                            (only when there are some)
- <absolute path>

## How to finish
When The Definition of Done is met, end your last message with these lines:
SPOT: done
SUMMARY: <one or two sentences>
Put any file you hand back in <out folder>. Spot keeps each file handed back under Artifacts.  (S31)
<the kind's report sentence>              (one for each kind asked for, S27; for one this desk does
                                           not have: "This Spot also asks for <label>, which this
                                           desk cannot check: hand back what you can.")
Whatever the Spot, hand back at least one artifact that shows the work, a link or a file: LINK:
<address> (http or https), or FILE: <path>.     (always, S22; from Spot's own kinds, S27)
If you cannot go on without the person, end with:
SPOT: ask
QUESTION: <what you need from them>
If the Spot cannot be done, end with:
SPOT: failed
REASON: <why>
```

The sentences, as registered: File "This Spot asks for a file: hand each one back on a line of its
own, FILE: <its path>."; Link "This Spot asks for a link: give it on a line LINK: <address> (http or
https)."; Email "This Spot asks for an email: once it is sent, say so with EMAIL: <who it went to> |
<its subject> (the subject may be left out)."; GitHub's "This Spot asks for an open pull request:
once it is open, give its address on a line PR: <the pull request's address>." (and the merged
one's, "a merged pull request: once it is merged").

`parseReport(finalText)` in `@spot/core` reads the **last** `SPOT:` line of the agent's final
message and the lines after it:
`{ kind: "done"; summary; lines: { key; value }[] } | { kind: "ask"; question } | { kind: "failed"; reason } | { kind: "none" }`
(S27: `lines` are the report's fields after `SUMMARY:`, each a word in capitals and what follows its
colon; a kind's `line` says which word is its own, `FILE`, `LINK`, `EMAIL`, `PR`).

### How a run moves

1. Execute: download attachments to `tasks/<id>/in/`, make `tasks/<id>/out/`, tell the hub `start`
   with the prompt, start the agent in the folder with `extraDirs` = the two task folders.
2. While it works: `text` and `tool` events become log lines; `say` writes a `me` line and calls
   `send`.

   The person's moves are kept as the run's `inputs` (S17), in order, as they are made: `say` (a
   `message`, or an `answer` with the run's question while it is `needs-input`), `permit` (`allow`
   or `refuse`, with the refused tools and inputs), Accept (`by-hand`, with the link, file or line
   of text given, else the labels of the kinds that had not held; S22) and `stop` (`stop`). A run
   started again after it failed or was stopped keeps them and adds to them.
3. At `turn-end`, in this order:
   - `error` set: state `failed`, hub `finish failed`.
   - `denied` not empty: state `needs-permission`, hub `progress { needs: "permission" }`.
     `permit { allow: true }` starts the agent again (resume) with the denied tools added to
     `allow` and the message "You may use it now. Carry on."; `allow: false` resumes with
     "That was refused. Find another way, or say why you cannot."
   - report `ask`, or `none`: state `needs-input` with the question (for `none`, the final text);
     hub `progress { needs: "input" }`. `say` resumes the session.
   - report `failed`: state `failed`.
   - report `done`: check the artifacts (below). Each kind asked for holds and at least one
     artifact holds (S22): state `done`, hub `finish done` with the summary, artifacts, cost and
     model (the hub puts the task in review when it has `review`). S31: when a file (an artifact of
     the form `file`) holds among them, state `needs-look` instead, hub `progress { needs: "look"
     }`: the run waits for my own look; `done` (Accept) then finishes it as above. Something missing: state
     `needs-proof`, hub `progress { needs: "proof" }`, and the note "Waiting for an artifact: <the
     labels of the kinds missing>." or, with none asked for, "Waiting for an artifact." (S22).
   Every `finish` (done, failed, stopped) also carries the run's artifacts as far as they were
   checked, its `usage`, the agent's name as shown, its start and end, and its `inputs` (S17).
4. `stop`: kill the agent, state `stopped`, hub `finish stopped`.
5. `say` on a run that is `failed`, `stopped`, `needs-input`, `needs-proof` or `needs-look` (S31:
   "Ask for changes"; the run lets go of its artifacts and summary, to be checked afresh) resumes
   the agent's session with that text and puts the run back to `running` (the hub gets `start` again if the
   task had left `running`). `say` on a `done` run is refused.
6. `done` (Accept, S22; "done by hand" before) is allowed in `needs-proof` and `needs-input`
   (and in `needs-look`, S31, with nothing given: the hub gets `finish done` with what the run
   handed back; no input is kept). With a file I gave myself it goes to `done` at once. A
   link, a file or a line of text the person gives is an artifact of the run, of the kind found as
   for done by hand (section 6, S27), in place of any of its kind that had not held; with at least
   one artifact then holding the run becomes `done` with them (a kind asked for that still does not
   hold is accepted so), and the hub gets `finish done`; with none, 422 and the run waits as it was.
7. When the desk starts and finds a run marked `running`, the agent is gone: the run becomes
   `needs-input` with the question "Spot was closed while this was running. Say something to carry on."
8. A return (S22, section 6): the done run goes to `needs-input` with "<sender's name> wants
   changes: <reason>"; `say` resumes the same session (the hub's task is already `running`), and
   its next `done` is checked and finished as any.

Cost is sent to the hub with every `progress` and `finish`.

### Artifacts (`proofs` in the code)

The kinds are the desk's registry's (S27, section 9; `apps/desk/src/proofs.ts` names none). Each
kind has a `line`, the word its report line begins with, and an `ask`, the form it is handed back
in. For each kind The Definition of Done asks for, the desk reads its lines in the report, as its
`ask` says:

- `link`: the first address on its lines that is an http or https one (else the first given).
- `file`: every path on its lines that is a file inside the run's folder or the task's `out/` is
  uploaded to the hub; held when at least one was. Another path is noted in the log and left alone.
- `text`: the first line of the right form, one line of 1..500 characters (else the first given).

Then the kind's own `check(given, context)`, if it has one (10 s; a check that throws or takes
longer does not hold, `checked` false, with a note). Spot's own: File holds once uploaded; Link by
its form alone, never fetched; Email has no check: it holds when given, `checked` false, "not
checked" on every screen (Spot sends no mail and reads none). GitHub's (section 9):
`gh pr view <address> --json state`; open holds for OPEN or MERGED and when `gh` cannot say (with a
note), merged for MERGED only; an address not shaped like a pull request's holds for neither. A kind
asked for that this desk does not have is `checked` false and does not hold, with the label the task
carries.

What the report names beyond the kinds asked for counts too (S22), when it holds: a line of any
kind the desk has, each line once, the first kind (in the registry's order) that holds on it
taking it. With no kind asked for, any one of them is enough. One that does not hold is left out,
since nobody asked for it.

While any run is in `needs-proof`, the desk checks its artifacts again every two minutes, and at once
on `POST /api/runs/:id/check`. The kinds' checks are the registry's, so tests register their own.

### Asking my agent about a task

`POST /api/tasks/:id/ask` runs the person's agent with permission `read` in the chosen folder. Its
first message is the task (title, prompt, The Definition of Done, attachment paths) followed by
"The person who received this Spot asks you about it. Answer them; change nothing." and the
question. Later questions resume the same session. The transcript is kept in `asks`.

## 8. The screens

Follow `design/mockup.html` for the current screen examples and `design/tokens.css` for the palette
and typography. Where each state of a task shows, from both people's sides (screen, lane, inbox
group, tile, badge, time, what pressing opens, what each can do next), what lights the spot and what
the receipt holds: [the rules on one page](../rules.md) (unit S23). The functions that say where a
state belongs are `@spot/core`'s (`packages/core/src/places.ts` and `todo.ts`): the screens and the
demo's examples' test both use them. The app's routes are `#/create` (Create, S39), `#/inbox` (In, S31), `#/dashboard`,
`#/run/<id>`, `#/sent` (Out, S31), `#/artifacts` (S31), `#/settings` and `#/extension/<id>` (S27;
`#/plugin/<id>` before). It opens on `#/inbox`, or on `#/settings` when the desk has not joined a
hub. The screens are named In and Out (S31; Inbox and Sent before): the addresses, the API's
routes and the code's names keep the old words.

**Two themes** (unit S15). Spot has two looks on one layout; every screen, word and control is the
same in both, only the paint differs. `<html data-theme="dark">` or `"light"`:

- *Dark*, the default (unit S16b): a dark workspace a team would use at work: quiet surfaces, thin
  lines, plain shapes, careful type. Its character comes from a few things only, each used with
  restraint: the colour of the dark itself, a deep aubergine (`--desk` #15131f); the spot, orange,
  for "this needs you" (and, inside the two spot icons and every state's icon, the task itself;
  S21, S32) and nothing else; small pastel accents for state (the outcome badges, the chips, the
  faces' backgrounds; S32: no longer behind the state tiles); a heading typeface with some personality, Space Grotesk,
  for three things only since unit S38 (the menu, a screen's large title, a column's or lane's head,
  at weight 600); a faint dot grid on the page (1px dots, 24px apart). Everything else is plain:
  Figtree for the rest (S38; IBM Plex Sans before), a box's title and a row's title included,
  buttons included, JetBrains Mono for the log, the receipt's lines and code; panels and cards on
  `--panel`/`--card` and inset areas (the log, fields, the box's sections, the inbox's table body,
  the lanes) on `--well`, each with one 1px `--line-dim` line; no outline thicker than 1px, no hard
  shadow, no pastel fill on a card, box, button or rail tile. The rail is the redesign's (below) in
  its colours, with one line on its right; the screen you are on has `--rail-active` and a 2px
  `--accent` bar on its left edge. Page heads have no box: the name at 22px in the light theme's
  line. Cards: `--card`, under the mouse `--card-up` and the `--line` line, work that is over
  `--card-dim` with its title dim; the facts on a card's last line have no fill, dim words parted by
  a middle dot. State tiles (S32) are all one plain square: `--paper`, the `--line-dim` line, the
  icon's lines in `--text`. Buttons: the main one `--accent` with `--on-accent` words, the others `--paper` with the
  line, the one that throws something away with its icon in `--danger`; radius 8px; a little
  lighter under the mouse; nothing moves when pressed. A choice of a few: the chosen one
  `--accent-soft` with light words, the others dim. A box or pop-up: `--panel`, the line, `--r-box`,
  the one soft shadow (`--float`), on a shade that is the page's colour at 70%, so the screen behind
  still shows. The keyboard's place: a 2px `--line` outline, 2px away. Colours change over 100ms;
  nothing bounces, lifts or drops.
- *Light*: the redesigned workspace of 2026-12-03 as it was: a cool light workspace, white task
  surfaces, slate text, an indigo accent, the navy sidebar described below, the system's type for
  the three title places and Figtree for the rest (S38).

`design/tokens.css` holds both sets of tokens (`:root` dark, `:root[data-theme="light"]` light) and
the shared rules; `design/dark.css` paints what the dark theme draws differently (every rule under
`[data-theme="dark"]`; most of the dark comes from the tokens through app.css, as the light's does);
the web app keeps exact copies of both. A script in the head of `index.html` sets the theme from
localStorage `spot.theme` before the first paint (anything but "light" is dark). Settings' Theme
well changes it at once and remembers it in that browser; other windows of the desk, extension
pages included, follow.

**Sidebar** (both themes; the dark one in its own colours, above). The sidebar is 216px wide, the
full height of the window. Until S32 a banner at its head held the Spot mark and name (the mark the
theme's own); S32 took it away: the menu's head was Send a Spot (S32 to S38) and is Create since S39 (below).
Dashboard, In and Out come next, in that order (S39, the owner's "Create, Dashboard, In, Out, from
top to bottom"; In, Dashboard and Out from S31 to S38); then (S27), under a
thin line that shows only while some extension has an item, an item for each extension that is on
and has a page (its icon, or the puzzle piece, and its name). Prompt metrics (S35: the metrics
icon, `design/icons/metrics.svg`, a line rising over a base; no count), Artifacts (S31: the
artifacts icon, `design/icons/artifacts.svg`, no count) and Settings sit together at the bottom, in
that order.

**Create** (S39, the owner's M2, the mock's screen 85; the owner: "the Create New Spot should fit
in more with the other menu items, it's still in banner mode. Call it Create") is the first item
of the menu, on every screen. It is an item of the size and type of the others: the orange dot with
its sparkle as its icon (a new spot is a new task; `design/icons/spot-new.svg`, the owner's c-2)
and the word "Create", with a thin line round it (`--line-dim`, the item's own corners) that the
others do not have. Its `title` and `aria-label` are "Create a Spot". It is a link to the Create
page (`#/create`, below), marked as the others are while that page is open. In the 60px icon
layout it is the dot with its sparkle alone, in its line. Before the desk has joined a hub it is
there but off: no link, `aria-disabled`, in the menu's dim colour (S32). Before S39 it was the
menu's head, "Send a Spot" (S30, the mock's screens 45 and 52; S32, screen 62; "Send a task" until
S33): the dot 28px and the word "Spot" in the title face at 23px, a button that opened the new-task
box over whatever screen was open. The page's title, the favicon and `design/icons/mark.svg` stay as they were. The selected
screen has an indigo-tinted background. The three screens' icons (S26) are the spot coming in
(In: an arrow down into a tray, the spot above it), the stencil (Dashboard: four squares, the
top-left one in the spot's colour) and the spot going out (Out: an arrow up out of the tray, the
spot under it, always orange). S32: while at least one run of mine is running (the Dashboard's
Running holds a card; `boardRunning` in `places.ts`, the same list the lane shows), the orange
goes round the Dashboard's four squares clockwise (top left, top right, bottom right, bottom
left), one a second, four seconds a round, one square lit at a time, each fading in and out over
about a quarter of a second (`.dash.go`, keyframes `lit`, the numbers of the mock's
`.dash.go.p1.s1` in its opt.css). With nothing running, and for a person who asks for less motion,
it is still, the top-left square lit. It starts and stops without a reload, in the icon layout
too; the count is apart from it. Two items have a count (S31): In and the Dashboard. At the right edge
of the item, a small round chip in the spot's colour with a dark number, nothing at zero,
`role="img"`: on In the size of its New and its Review together (`signals.inbox`, `inCount`; S39, the owner:
"the tally for 'In' should include all stuff under New plus all stuff under Review"), named "<n>
under In: New and Review", beating when either rises; on the
Dashboard the size of its Needs action (`signals.dashboard`), named "<n> on the Dashboard need action". Each
beats for the first 10 seconds after its number increases. The In icon's dot is orange while In's count
is above zero and a hollow ring when it is nothing. Below 700px the sidebar uses a 60px icon layout
with accessible labels, and each chip sits on its icon's corner. An extension's item may carry a
count of its own (`spot.badge`, S27), drawn as In's chip but in the quiet colours, not the spot's,
and never beating; an extension never changes Spot's counts or In's dot. The quiet colours are the
menu's own (S28): a fill of `--rail-muted` mixed 35% into `--rail`, the number in `--rail-text`, so
the chip shows on the menu and on the item chosen in both themes and its number reads at 4.5:1 or
more (`apps/web/src/theme/theme.test.ts`).

**My face on Settings** (S40, the owner: "the settings menu option on the left should maybe
include the user's icon just so it's clear who 'you' are at all times. don't add any text, just
the icon. like right-aligned in that menu option"). Settings has my face at its right end, where
another item has its count: 24px, drawn by `avatarSvg` (the robot ninja if that is my kind), the
face's own colour behind it, `aria-hidden` (the item's `title` and `aria-label` stay "Settings";
no word is added). It follows my face at once when it changes (the dice, a colour, the kind). Before
the desk has joined there is none. In the 60px icon layout the item keeps its icon and the face,
16px, sits on its upper right corner as a count does. The item's pressable area and its mark when
Settings is open are as they were.

**The page area.** Create, Dashboard, In, Out, Artifacts and Settings start with a page heading and any
screen controls. Workspace headings are 30px (the title font). In, Dashboard, Out and Artifacts
have a short description beneath the heading. Controls sit at the right when there is room.
The page inset is 32px and narrows to 14px in the compact layout. A run and an extension supply
their own content above their pages.

**Every page scrolls to its foot** (S30). The page area has no padding at its bottom: on every
screen the part that scrolls runs down to the window's bottom edge, and the page's inset after the
last row is inside the scroll (the Create page's panel, In's columns, the lanes of the Dashboard and Out, Artifacts' list, which grow
with their cards and scroll as one, Settings, a run's side and conversation, an extension's
frame). Scrolled to its end, the last row is whole with the inset under it.

**Bins give back** (S36). Whatever a person can put in a bin, they can restore from it with one
press, to where it was. A new kind of bin comes with its Restore. There are two bins, one component
(`sent/Bin.tsx`): Out's ("Withdrawn") and In's ("Removed"), below. No bin is emptied and none has a
limit on how far back it reaches; both are the owner's to decide. One exception, the owner's (S37):
the GitHub extension's bin of comments marked Done, which a new comment empties (§9): its rows are
read, not pressed, and have no Restore; a conversation leaves it when someone writes in it again
(it is then in the feed, new) or when it is older than the feed reaches.

**The todo set** (S21; S26; S31). Everything that needs me, worked out by one rule (`todo` in
`packages/core/src/todo.ts`) that the screens and the desk's `signals` share, in two parts:

- In's New, in three groups (`TODO_GROUPS`, `newGroups`), each oldest first:
  - "Sent to you" (`direct`): the tasks sent straight to me that are `waiting`, from others or
    from myself.
  - "Forwarded to you" (`forwarded`): the same, when they reached me by a pass (`via` not empty).
  - "Sent back to you" (`sent-back`): the tasks I sent to someone else that are `rejected`.
- In's Review (`review`, `REVIEW`; S22; a group of New named "To review" until S39, a column of its
  own since, the owner: "Reviews from others would still live in the In menu"): the tasks I sent to
  someone else that are `in-review`, oldest first by when each came for review (its last `done`
  event).
- The Dashboard's Needs action (`action`), oldest first by `Run.since`: the latest run of each of my
  tasks that waits for me (`needs-input`, `needs-permission`, `needs-proof`, `needs-look`; a return
  for changes too), was `stopped` or `failed`, only while its task is still with me (sent to me,
  and running or stopped: not once it is sent back, revised, withdrawn or passed on). Each has a
  why (`actionWhy`): "question", "permission", "artifact", "stopped", "changes", "failed" or
  "look"; the chip's words are `ACTION_WORDS`.

Every task status and run state is in exactly one group or in none (the tests go through them
all). One place for each task (S26, S31): `placesOf` in `places.ts` says where each task is (In's
group or list, or a board's lane), and a test of the demo's examples checks that none is in two
places. The whole table is in [the rules](../rules.md).

**In** (S31; "Inbox" from S1 to S30; the mock's screens 18, 19, 51 and 66; S38's look, the mock's
screens 78 and 79; S39's columns, screens 87 and 88). The bar: "In", In's bin (S36, below) and "What others sent you."; no count
beside the name (S38, the owner's "Don't have the counts next to the headers"). Right under it, three
columns side by side (S39, the owner: "move items that need their own review into the Inbox, in its
own column"; two from S31 to S38), their widths 1.2 to 1 to 1: "New", "Review", and "Forwarded"
over "Sent back"; where three do not fit (In under 960px wide, as in a window 1100 wide), New at the
left and Review, Forwarded and Sent back one under another at the right; under 760px, one column:
New, Review, Forwarded, Sent back. Each column's head is a band (S38, the owner's H3; `parts/Band.tsx`):
the state's colour at 15% over `--well`, at least 56px tall, the state's icon at 23px, the name at
16px in the title type, the count in a pill of the state's colour at 24%, no dot.

- *New*: each group that holds anything is a section (S38, the owner's K1): its head on
  `--section-head`, darker than the rows on `--panel`, holds a chevron, its state's icon, its name
  in small caps and its count; pressing it folds the group away or opens it again, and the folded
  ones are kept in that browser (`spot.in.folded`). With nothing, "Nothing new.". A row has no tile
  (S38) and two lines: the title (400) and at the right the person's face and name; under it the
  chips (no line of text) and at the right a day and time in the one form ("12/05 16:10", S38),
  whose `title` says what the time is, alone (S40: no "via Priya · " before it).
  - Sent to you: "Needs:" (S38; "Requested artifact:" before) and a chip for each kind it asks
    for; the sender; "Received" (sent or sent again). Pressing it opens the task box.
  - Forwarded to you: the same, but the first line ends with the way it came in faces
    (`WayFaces`, 22px: the sender, the arrow with the spot, the first to get it, the Forwarded mark
    and so on to me) in place of the sender's face and name (S40); "Received" when passed to me.
  - Sent back to you: who sent it back; "Sent back", when. Pressing it opens the task box to
    revise it.
- *Review* (S39; New's "To review" from S22 to S38): its head a band in `--state-review` with the
  review icon and its count. A row as To review's was: "Handed back:" and a chip for each artifact
  that holds (a file's chip with its name); the person who did it; "Received", when it came for
  review. Pressing it opens the review box. Empty: "Nothing to review.". My own agent's work that
  waits for my look is not here: it is the Dashboard's Needs action (the owner: "it should really
  live in the Dashboards' Needs Action. since Review is an action").
- *Forwarded*: the desk's records of tasks I passed on (`recordLists`), newest first: the title,
  and at the right the way in faces (below): who sent it, the spot-to arrow, me, the spot-forward
  mark, the one I passed it to; no chip, no word of where it stands. Pressing it opens the record's
  small box. Empty: "Nothing forwarded."
- *Sent back*: the records of tasks I sent back, newest first: the title, the face of the one I
  sent it back to. Pressing it opens its small box, with my reason. Empty: "Nothing sent back."

No row shows an attachment mark (S26), a line of text, or a badge (S31).

**The way in faces** (S31; `WayFaces` in `parts/Lanes.tsx`, `sentWay` and `passedWay` in
`places.ts`). Three tiny faces in one line at the right of a forwarded row (In) or card (Out), in
the order the task went: the sender, the spot-to arrow (S38, the owner's "a little orange dot on
the left side"; `design/icons/spot-to.svg`), the first receiver,
the spot-forward mark (the dot is the task), the one who has it now. My own face stands for me.
Passed on more than once, the three are the sender, the first receiver and the one who has it now.
The whole way in words is the `title` and `aria-label` of the three together ("You sent it to Bob.
Bob passed it to Mo. Mo passed it to Priya."; `wayWords`).

**A task for myself** (S19; S30). It is sent to "You" from the Create page (S39; "Send a Spot" in the menu before). The quick
line S19 put above the queue ("A task for myself", and what it did with a paste) is gone since S30:
the new-task box offered "You" (the Create page since S39). In the queue, From says "You" with my face for a task of my
own; one with no Definition of Done yet cannot be picked up to pass it on. Removed, it is in In's
bin (S36), and can be restored from it to New.

**"You", not my name** (S37; the owner: "Instead of 'ASh' everything should be 'You' in reference
to the user's account"). Wherever a screen, a box, a title or a label names the person whose desk
it is, it says "You" ("you" inside a sentence), with their face as before: In, the Dashboard, Out
and its row of faces, a Spot's box, a run, the receipt, both bins, pass it on, the people to send
to, Artifacts' "Made by", Prompt metrics, Tally's cards. One helper says a person's name for the
reader of this desk: core's `called(person, me, inSentence)` (`places.ts`, with `YOU`), used by
`you()` in `parts/Face.tsx`, by the store's `usePerson` and `usePeople` (me as "You"), by
`wayWords`, and by every screen that names someone. My name stays where it is mine: the name field
in Settings, what another person's desk shows of me, what is written to the agent and to the hub,
and GitHub's own login on the GitHub page. `you.test.tsx` renders each screen as Ash with the
demo's content and fails where "Ash" is read.

**Passing a task on** (S13, the mock's screens 33 to 36). A row of In's Sent to you or Forwarded to
you can be picked up with the mouse (HTML drag and drop; the cursor stays the arrow) when anyone may get it: everyone on the hub
but me and the task's sender, in the order the Create page lists people. While it is dragged the
card uses a muted fill and the header shows, right after the screen's name (the nearest the header
comes to the cards), "pass to" and the target faces, each with its name under it (a `title` does
not show while something is dragged) and as its `title`. The face under the card grows and gains
the focus ring, its name in indigo. The row never makes the header taller, so nothing under the
pointer moves; in the compact layout it covers the header's name while the card is held (S14).
Dropping it there passes the task;
anywhere else does nothing. More faces than fit scroll sideways inside the bar; the card held within
40px of either end of the row scrolls it. The faces go when the drag ends, or when the card's task
leaves New meanwhile. The card leaves at once; a pass the hub refuses puts it back, and its
words show on a red-edged slip at the top of the panel. No question, no reason, no undo (the person
who got it can pass it back).

**The Create page** (S39, the mock's screens 85 and 86; `create/Create.tsx`, `#/create`; the
owner: "instead of a popup, we should just make the Create page its own page in the app, that way
adding more options and customizations won't feel like trying to squish a bunch of junk in there").
It took the place of the task box's compose (S30 to S38) and does all it did. The bar: "Create".
Under it one panel, as wide as the page allows up to 1060px, of rows, a thin line between them: at
the left the label, in a column 190px wide on `--section-head` (the owner: "I want the labels on the
left side, because clicking in the empty boxes is awkward right now"), at the right its control on
`--panel`. From the top:

- *To*: the faces to choose from, "You" first (S19).
- *Attachments* (the owner: "put the Attachments above the Title"): what is attached, each with its
  ✕, and the dashed `+`; files dropped anywhere on the page are attached too.
- *Title*, in a larger type; needed.
- *The Definition of Done*: needed but for a Spot to myself, when "optional for yourself" stands
  under the label.
- *Prompt*: the tallest field.
- *Needs* (the owner: "Requested artifact below the Prompt section"): the kinds' picker, Spot's own
  kinds on the first line, then for each extension that brings kinds a small head (its icon and its
  name in a section head's small capitals) over its own line, every line of chips from the same
  left edge (the owner: "GitHub as a sub header and then its options under it").
- *Review before done*: the switch, with the box's words beside it.
- At the foot, at the right: Send (the play icon and "Send", indigo), off until there is someone to
  send it to, a title, a Definition of Done (but for myself) and every file is uploaded; the hub's
  refusal on a red-edged slip at its left.

Each label is a real `<label>`: pressing it puts the caret in its field (Review before done's turns
the switch). After Send the page is empty again and the app goes to where the Spot now is: Out, or
In for a Spot to myself. What is typed stays while the app is open (the store's `draft`): another
screen and back finds the page as it was left; a reload starts empty. At 420 wide (under 700px)
each label stands over its control, the two grounds are one, and Send is as wide as the page.

**The task box.** A centered white dialog over a dim backdrop, with a 16px corner radius, a
light outline and elevation. Inset sections have compact field labels and a light border.
Pressing the shade or Escape closes the dialog. One component serves four uses (five until S39,
when its compose became the Create page, above):

| Use | Opened from | Title, prompt, Definition of Done | Buttons |
| --- | --- | --- | --- |
| receive | a row of In's Sent to you or Forwarded to you | title and Definition of Done read-only (a task of my own: The Definition of Done can be written, S19); prompt can be edited | red-tinted ✕ (send back; a task of my own: the bin, remove, S19), neutral spot-forward (pass it on, S13; the icon since S21), the chips, the neutral check (done by hand, S19), indigo ▶ (run) |
| revise | a row of In's Sent back to you (S31; the Inbox's Sent back, S26; a rejected card on Sent before) | all can be edited; the reason it came back is shown at the top on a red-edged slip | bin (withdraw, "Withdraw: moves it to the bin", S30) on the left, indigo ▶ (send again) |
| review (S22, the mock's screen 50) | a row of In's Review (S39; In's To review, S31; the Inbox's Review, S26) | read-only, as look: The Definition of Done, the prompt (and the prompt as run when it differs), the summary with the Receipt button beside its heading and under it every artifact, its chip (which opens it) and the link or the file's name | red-tinted ✕ "Send back" on the left, indigo check "Sign off" (the main button) on the right; Send back swaps in a slot "What should change?" and turns the check into a red spot-back "Send it back", dull until there are words; ✕, now "Keep it", puts the slot away |
| look | any card on Out; a file's task on Artifacts when I have no run or record of it (S31) | read-only; shows `runPrompt` when it differs from the prompt; once the run has ended the summary (done: the agent's, with its artifacts' chips; failed: the reason it failed; else "No summary" in the dim colour) with the Receipt button beside its heading (S17) | none (withdraw while it is `waiting`: the bin, "Withdraw: moves it to the bin", S30; S36: while it is `withdrawn`, opened from a bin, Restore at the right, a round quiet button with the icon alone, its `title` and `aria-label` the row's words) |

- Attachments: rounded squares with the file name under each. Pressing one opens it in a new tab. In
  revise (and on the Create page) a dashed tile with a `+` adds files (a file picker; dropping
  files on the box or the page works too) and each attachment tile has a small ✕.
- The Definition of Done: the text, then, 16px under it, "Needs:" (S38; "Requested artifact:"
  before) and a chip for each kind asked for (S26). On the Create page and in revise (and on a task of my own)
  the picker, labelled "Needs" (S38),
  has a toggle chip for each kind the sender's own desk has (S27, `GET /api/artifact-kinds`), in
  lines (S33, the mock's screen 63; `ArtifactPicker` and `pickLines` in `parts/Proofs.tsx`): the
  first holds Spot's own kinds alone, "File", "Link", "Email", in the desk's order; under it one
  line for each installed extension that brings kinds, in the order the menu lists the extensions
  (the order installed), starting with the extension's icon (its picture as a mask in the words'
  colour, or the puzzle piece) and its name in the label's dim type, then its kinds as chips (with
  GitHub installed, "GitHub", "Pull request · open", "Pull request · merged"; on the Create page,
  S39, the icon and the name are a small head over the line, so every line's chips start at the
  same left edge); in revise, a kind the
  Spot asks for that the desk does not have keeps its place on a last line of its own, dim and
  dashed as on a row, until it is turned off. A desk with no extension's kinds shows the one line. In a narrow window a line
  wraps inside itself; a new extension still starts a new line. How a chip turns on and off, how it
  looks and the order the kinds are kept in (the registry's) are as before, and wherever kinds are
  only shown (rows, cards, this card) they stay one run of chips. Any may be chosen together (S26's
  "never both pull requests" went with S27). With none chosen any one artifact will do (S22).
- A kind this desk does not have (S27): its chip is dim, in the label the task carries, with the
  puzzle piece and the title "From an extension this desk does not have". When the kind's prefix is
  an extension Spot ships, the row of chips ends with a quiet "Install <name>" (in the task box and
  on the run's screen); one press installs it and the chips are drawn as the extension's own.
- Review before done (S22; S30, the mock's screens 25 and 55): in revise, at the foot
  of the box, the last thing above the buttons (on the Create page a row of its own, S39), a switch (`role="switch"`, `aria-label` "Review
  before done", its `title` saying on or off), off by default, with "Review before done" beside it
  and under that the dim line "You sign off before it counts as done."; its words turn it too. For
  a task to myself it stays where it is, off and dim, and cannot be turned on; its line reads "Not
  for a Spot to yourself." (S33; and the task is never sent so). Choosing "You" or anyone else moves no
  field and keeps the box's height.
- Returned (S22): a task I finished by hand and its sender returned is in my In's New again; its receive
  box shows "<sender's name> wants changes: <reason>" on a red-edged slip above The Definition of
  Done.
- The chips between the buttons (receive): folder (opens the folder picker: the saved folders
  first, then browsing from the home folder; choosing a folder saves it), agent (cycles through
  the agents that are installed), permission (cycles lock = ask, pencil = edits, bolt = full), and
  ask (opens the ask panel). ▶ is dull until a folder is chosen.
- Send back: pressing ✕ swaps the prompt slot for a "Why?" slot and turns ▶ into a red send-back
  button with the spot-back icon (S21) that is dull until a reason is written; ✕ again goes back.
- Pass it on (S13): beside ✕ a neutral button of the same size, the spot-forward icon (S21),
  "Pass it on" (shown only when anyone may get it). Pressed, it stays pressed in and the slot under
  The Definition of Done (the prompt's, the size it has) holds the caption "Pass to" and the
  faces as the Create page has them, each with its name under it; pressing one passes the task and
  closes the box. Pressing the button again puts the row away. ✕ and ↪ each put the other's slot
  away; ▶ runs as before.
- A task of my own (S19, the mock's screen 46): "from" and "You" with my face. The Definition of
  Done is a field with its artifact toggles; while it is empty its slot has the `--accent` line
  and its caption says "needed to run it or pass it on", and ▶ and ↪ are dull. What I write is kept
  (a revise: I am its sender) before it is run, passed on or done by hand. There is no send back:
  the bin (`IconTrash`, "Remove"; its `title` "Remove: moves it to the bin", S36) takes ✕'s place;
  pressed, the chips go and the row asks once,
  "Remove this Spot?" (S33), with a red bin ("Remove it", withdraw) in ▶'s place, and the left bin, now
  "Keep it", puts the question away.
- Done by hand (S19, the mock's screen 47): for any waiting task, a round neutral button with
  `IconCheck` beside ▶, `title` and `aria-label` "Done by hand". Pressed, it stays pressed in and
  the slot under The Definition of Done (the prompt's, the size it has, as Why? and Pass to take it)
  holds the caption "Done by hand" and two rows: a field for a link (its words the `hint` of the
  link kind the task asks for, "The pull request's address", else "A link to what you did"), a
  field "Sent to" for a line of text (the desk's text kind's hint, Email's; S26), or, once a file is
  attached, its name with a small ✕, and the paperclip ("Attach a file instead": a file picker; the
  file is uploaded at once); each field only when the desk has a kind of that form (S27); then a
  one-line field "What you did (optional)" and the round arrow (`IconArrowUp`, "Finish by hand"),
  dull until there is one good link, line of text or uploaded file. Enter in any field or the arrow
  finishes the task; the box closes. Pressing the check again puts the row away. What was given is
  the artifact, of the kind the desk finds (section 6).
- The way (S40; "via" and the small faces from S13 to S39): a task that was passed on (`via` not
  empty), to me or one I sent, has at its head, in every use, the way it went in faces in place of
  "from" or "to" and the person (`WayFaces large`, `useWay` in `parts/Passed.tsx`): the sender's
  face, the arrow with the spot (`spot-to`), the first receiver, then for each pass the Forwarded
  mark and who got it; faces 32px, the arrow and the mark 19px; the whole way in words ("Mo sent it
  to Priya. Priya passed it to you.") its `title` and `aria-label`, no face titled by itself. At
  the right of the title while both fit; a way of four faces (`long`), or a window 520 wide or
  less, under it at the left. A task nobody passed on keeps "from" or "to" and the person. The
  same at a run's head (in the sender's place, but for "Under review by") and at the head of a
  record's box (`recordWay`: who sent it → … → me ⤳ the one I passed it to).
- The ask panel: a second box attached to the right edge of the task box, 360px wide, a well with
  the transcript and a field at the bottom. Each agent answer has a small "use" arrow that puts
  that answer into the prompt slot.

**Lanes and views (Dashboard and Out).** Lanes have a pale slate fill, rounded corners and a
light border. A lane's head: its name, and its count at the right end (0 too; S31; on Out, with a
face chosen, "2 of 7", S34). Out's lanes may have a row of faces between the head and the cards
(S34, below); the Dashboard's have none. Empty lanes
say "No Spots" (S33; the Dashboard's Needs action, "Nothing needs action."). There is no "Todo" lane
(S26): what needs me is in In's New and the Dashboard's Needs action. The three icon buttons in
the view switch (`parts/ViewSwitch.tsx`) highlight the selected view in pale indigo. Each board
remembers its selection in `localStorage` (`spot.view.dashboard`, `spot.view.sent`) and starts in
Large.

- *Large*: equal-width lanes sit side by side, then wrap as space narrows. Cards remain in their
  lanes and long lists can scroll. A card is one line (S31, the owner's "just leave the titles"):
  the title (S38: no state tile; the lane's head says the state), and at the right the clock (only on a card in the Dashboard's
  Running), then the face (the person it is from on the Dashboard, the person it is with on Out;
  the way in faces on a forwarded card), with no name beside it: the name is the face's `title`
  and `aria-label`. Chips, when there are any, sit on a second line under the title: why a run of
  mine needs action, the files a run made, "Under review" with the sender's face. A card with no
  chip is as tall as its title. No line of text, no cost, no time worked, no badge, no agent's name:
  the run's screen and the receipt say them.
- *Thumbnails*: the same lanes; a card is a 76px square holding the state tile with the face over
  its lower right corner, no words; its `title` is "<title> · <name>" (S16).
- *List*: one list as wide as the page area; each lane is its head and its rows (an empty one, its
  head and a dashed row saying "No Spots"). A row is a 48px strip with columns in line down the
  whole list: the title, the chips, the clock and the face (S31; S38: no state tile).
- S38 (the owner's R0): a card's title is in the content's type at 400, its chips 18px; only a
  Thumbnails square keeps the state tile, since it has no words.

**The time on a card** (S16; the clock since S21; S31). A card shows a time in one case only: in the
Dashboard's Running, the clock, the minutes and seconds since the run started, counting each
second, "02:41", and "1:02:41" from an hour, from the task's last `started` event (S25: so both
people's clocks agree on a run's screen; `runClock` in `places.ts`: while the desk's copy of the
task has not yet heard that a failed or stopped run went again, from the run's `since`; with no
task known, from the run's `startedAt`); the same clock stands in the run screen's head. It goes the
moment the run stops running. One ticking source serves the whole screen (`parts/Clock.tsx`: one
interval while any clock shows). No other card shows a time (S31): not Out's, not a done one, not
one done by hand. In's rows give a day and time, not a card's time.

**The day and time** (S16; S38, the owner's "MM/DD hh:mm format"), one form everywhere, in the
viewer's own time: month and day, then the hour and minute on the 24-hour clock, "12/05 16:10";
with the year where it is a record (the receipt, the box of a task I handled, a bin row's `title`),
"12/05/2026 16:10" (`when` in `parts/ago.ts`). Until S38 it was "Dec 3, 2:05 PM".

No row or card has a second line of text (S31): not The Definition of Done, a summary, a reason,
"by hand", the time worked or the cost. Pressing a card, square or row opens what a card opens,
where all of that is.

**Dashboard** (S31, the mock's screens 20 to 23). My own work. The bar: "Dashboard", "The work you
are doing." and the view switch. Three lanes, always shown (`dashboardLanes`):

- "Running": my running runs, the latest of each task, with the clock and the sender's face.
- "Needs action": my runs that stopped (a question, a permission, an artifact, stopped by me,
  returned for changes), that failed, or that wait for my own look (below); oldest first. A stop
  and a failure are told by the chip under the title (S38: no tile on the card; the lane's head
  carries Failed's icon), which says why: "Has a question", "Needs a permission", "Needs an artifact",
  "Stopped by you", "Wants changes" (its sender returned it) or "Failed". A run waiting for my look
  has the chip "Review" (S38; the Review tile before), then a chip for each file it made, with the file's name (`IconPaperclip`);
  pressing a chip opens the file in a new tab, pressing elsewhere on the card the run. No clock.
  Empty: "Nothing needs action." The menu's Dashboard count is this lane's size.
- "Done": my own done work and nothing else (S31): done runs and the tasks I did by hand, newest
  first by when each ended. Work waiting for its sender's sign-off (S22) is here too, with the chip
  "Under review" holding the sender's tiny face (`title` "Under review by <name>"); signed off, the
  chip goes; returned, it leaves for Needs action ("Wants changes"; a task done by hand is in my
  In's New again).

What I passed on and what I sent back are not on the Dashboard (S31): they are In's lists. A run
whose task has moved on since it ended (back in my In, withdrawn, sent back or passed on) leaves
the board. Pressing a run's card opens the run's screen; a task I did by hand opens its small box
(no buttons; the shade or Escape closes it): the title, "from" and the sender, "I did it by hand",
the day and time with the year, then under "What I did" my words and the artifact (its chip, which
opens it, and the link or the file's name); while under review, "Under review by" and the sender.
The same small box opens from In's Forwarded and Sent back: "I passed it on" or "I sent it back",
when, to whom, and under "Why?" my reason. It is kept in the desk's own record (`Handled`).

State tiles (S26: one icon for each state, `TileKind` and `TILE_NAMES` in `places.ts`, drawn by
`parts/StateTile.tsx`; the mock's screens 52 and 62). The tile has a `title` and an `aria-label`,
the state's name. S32: every state is drawn on the orange dot, the task itself, from one table
(`DRAWINGS` in `StateTile.tsx`, a file each in `design/icons/`): lines in the text's colour, 2
wide, round ends; the dot in `--spot`; anything drawn on the dot in `--on-spot` (#15131f in both
themes), 2.2 wide. Every tile is one plain square, 34px, radius 8px: `--paper`, the `--line-dim`
line, the icon 20px in `--text` (the ring 24px), in both themes; no pastel behind any state.

| State | Where | Icon (S32; the owner's id) |
| --- | --- | --- |
| New | a task sent straight to me, waiting | the spot coming into the tray (`design/icons/spot-in.svg`, as S26 drew it) |
| Review | work that came for my review; my run waiting for my own look (S31) | the dot under a magnifying glass (`spot-review.svg`, r-c) |
| Sent back | a task sent back to me; one I sent back | a round hook back, the dot at its tail (`spot-back.svg`, bk-2) |
| Stopped | a run that waits for me (a question, a permission, an artifact, changes asked for) or that I stopped | drawn as Failed; named "Stopped" (the button that stops an agent keeps its filled square) |
| Failed | a run that failed | the big dot with an exclamation mark on it (`spot-failed.svg`, f-2) |
| Awaiting | someone else has to act and has not started: Out's Waiting | the hourglass, the dot the sand still at the top (`spot-awaiting.svg`, w-1) |
| Running | an agent works on it; on Out (S31), named "In progress": the receiver has started it | a ring at a third of the text's strength, the dot riding on it, once round in 2.4 s, even, for ever; still, the dot at the top, for less motion (`spot-running.svg`) |
| Done | done, signed off, or done by hand | the big dot with a check on it (`spot-done.svg`, d-a) |
| Forwarded | a task passed to me; one I passed on; on Out, one its receiver passed on | Sent back's mirror image, the hook going on (`spot-forward.svg`, fw-2) |

The ring takes the place of the hopping dots wherever they stood for a state (In's group heads, the
cards); the ask panel's three dots, while an agent writes, are not a state and stay. Done and
Failed are the same big dot, told apart by the check and the mark; at the smallest size they show
(17px, a row of the List view) both read. In's group heads draw their state at 15px.

**The two spot icons** (S21; `design/icons/spot-back.svg` and `spot-forward.svg`, the mock's
screen 49). The task itself being moved: on a 24px grid, 2px round strokes, the spot a 5px filled
circle in `--spot`, the hook in `currentColor`. Since S32 (the owner's bk-2 and fw-2) they are
mirror images: spot-back an arrow to the left that turns round and down into a hook, the spot at
its tail, lower left; spot-forward the same to the right, the spot lower right. They are the icon of In's Forwarded and Sent back heads and Out's Forwarded lane (the tile of
sent-back and forwarded cards and rows until S38), stand before the words in the receipt's Sent back and Forwarded badges, on the task box's send-back and
pass-on buttons, in the way in faces (S31; wherever a task was passed on since S40), on In's
Forwarded and Sent back heads.

**A run.** As drawn: back, state tile, title, the clock while it runs (S21), folder chip, model
chip, cost chip (coin and dollars to two places; left out when the agent gives no cost), the Receipt
button once the run has ended and it is its task's latest run (S17), the sender's face with the name
beside it (S16; under review, S22: "Under review by" before it (S31), and the Done tile in the
state tile's place), stop (while it can be stopped; not while it waits for my look).

*Waiting for my look* (S31, the mock's screen 58; `needs-look`): the Review tile; under the title
"Look at what the agent made"; at the right of the bar two buttons, "Ask for changes" and "Accept"
(the main one, `--accent`); under the bar, "The agent made:", a chip for each file it handed back
(its name, opening it in a new tab) and the dim words "Kept under Artifacts.". "Accept" finishes
the run as its end would have (done, or into its sender's review). "Ask for changes" opens the
field at the foot ("What should the agent change?", focused); what is sent goes to the agent in the
same session and the run is running again. The field is not shown otherwise while it waits for my
look. The summary shows under the cards, as for a done run. The white log follows the bottom unless the person has
scrolled up. The text uses plain agent lines, muted tool lines with a `›`, neutral user bubbles
(S30: in the agent's own face, size, weight and line height; the bubble stays), tinted question
panels, italic notes and red errors. Scrolled up more than a third of its height from the end, a
round down-arrow button, "Jump to the latest" (S30, the mock's screen 56), shows at the
conversation's foot, above the field; at the end it goes. While the person reads higher up, new
lines do not pull the view down, and the button carries a small `--accent` dot when something new
came. In `needs-permission` a tinted panel lists what
was refused with ✓ (allow) and ✕ (refuse) buttons. On the right, in a column as wide as the receipt
(360px) where the window has room (290px at least; it scrolls when it holds more than fits): The
Definition of Done with one row for each artifact (S26: its chip with its words, yellow while
missing, mint when met, dim for a kind this desk does not have (S27, with "Install <name>" after the
rows for one Spot ships), then the state in a dim word: "missing", "met", or for one nobody checked
(an email; S27: a kind with no check, one whose check failed, one this desk does not have) "not
checked", a check's note as that word's title; a met link or file opens in a new tab; no badge since
S21; while in `needs-proof` the artifact row, S22, the mock's screen 31: a field for a link on its
own line (its words the hint of the link kind asked for, else "A link that shows the work"; S27),
then a field "Sent to" (S26: who an email went to; the desk's text kind's hint), the paperclip "Hand
back a file instead" (a file picker; the file is uploaded at once and its name with a small ✕ takes
the fields' place), each field only when the desk has a kind of that form, "Check again", and
"Accept" (`IconCheck`, mint while it can be pressed), off until, counting what was just given (one
of a link, a line of text and a file at most), at least one artifact holds; Enter in either field
accepts too), then the prompt that was run, then the summary when done (the receipt is not drawn
here since S17: the button in the head opens it). Then (S30, the mock's screens 4 and 56) what I
sent in this run after its first prompt (`laterPrompts`: my follow-ups, my answers, a sender's
"wants changes" passed on): a list under the caption "Your prompts", nothing at all (not even the
caption) before the first; each a small bubble set to the right, its first three lines at most and
an ellipsis, then its time, the newest last. The list takes the room left in the column and scrolls
itself, keeping the newest in view. Pressing one scrolls the conversation to that message and
marks it with a thin `--accent` outline that fades. Where the column goes under the conversation
(narrow windows) the list goes with the cards, at most 320px high. While the run is going nothing more shows: the
chips at the top say its cost. The field at the bottom sends with the button or with Enter
(Shift+Enter makes a new line); it is hidden on a `done` run. On a run returned for changes (S22) it
starts holding the sender's reason, to be sent as it is or rewritten; any other question leaves it
empty.

**The receipt** (S12; a pop-up since S17, mock screens 29, 30, 14, 41 and 42). Once a run has
ended, one button opens it, the icon `IconReceipt` and the word "Receipt": on a run's screen in the
head with the chips for folder, agent and cost; in the box opened from Out beside the summary's
heading. Cards on the boards have no button of their own (the card, then "Receipt"). Both people see
the same receipt, the receipt as data (`GET /api/tasks/:id/receipt`), but for the note's field.

It opens over the screen the way the task box does: a box in the middle on the shade (over the box
from Out, the lighter second shade), closed by its close button (`IconX`, "Close"), by Escape and by
pressing the shade. Up to 760px wide and the window less 48px high, its body scrolling inside; on a
window narrower than 700px it fills the window. Its head: "Receipt", then at the right one icon
button, `IconCopy`, `title` and `aria-label` "Copy as JSON", which copies the receipt's JSON (indented
by two spaces) and shows a check for a second, and the close button. Its body has two parts, side by
side when the box is at least 640px wide, otherwise one under the other:

- *The numbers* (300px): the title, the day and time it ended, agent and model when given, the time
  worked and from start to end, one line "Tokens" (S30: what the agent read and wrote added up; its
  `title` "Everything the agent read and wrote: <in> read, <out> written."; "-" when the agent
  reports neither; the JSON keeps both numbers), the artifacts (each its icon and its words,
  then a check or a cross; one nobody checked, an email, "not checked", in dim words, S26), the
  files handed back (each opens from its row), the cost and the outcome badge (Done; Under review
  for work under review, S22, S31; none for a stopped or failed run since S21; still, as it is opened, not
  come), and the receiver's note: the receiver's field ("A line for <sender>", Enter or the arrow;
  the edit tile changes it) while the task's result is theirs to write on, else the note under "from
  <receiver>" (in review, S22: no field; nothing else is done to it). Artifact or file rows appear
  when there is something to show. A time under a second reads "<1 s"; a cost above zero that two
  places would show as "$0.00" reads "<$0.01", here, on the cards and on the run's cost chip (S14).
  Light lines part its blocks; its lines are in the mono font in the dark theme. After the token
  line, "Sent back" and "Returned" (S22), each a number (0 shows as 0); no "Turns" and no
  "Follow-ups" since S30. A task done by hand (S19) has none of the agent's lines (agent, model,
  worked, start to end, tokens): "Done by hand" in their place, then what was done in the body font,
  then the counts; its artifact is among the artifacts, held.
- *Prompts* (its caption; S30, "What the agent was given" before), in order of time. Each entry has
  a head line (the kind in words, the person's small face (20px) and name, the day and time with the
  year) and then its words in full in a well, kept as typed (line breaks kept, the mono font); one
  longer than 12 lines shows its first lines and a small chevron, and a press opens it whole
  (another closes it): "Prompt as sent" (the sender's prompt; "No prompt" in the dim colour when empty),
  "Prompt as run" (the receiver's; when it is the same text as the one sent the two are one entry,
  "Prompt, run as sent", with the sender and the time it was sent), "Said", "Answered" (the agent's
  question in the dim colour, then the answer), "Allowed" and "Refused" (what was asked for),
  "Accepted by hand" (the link, file or line of text given, else the kinds that had not held;
  S22), "Stopped"
  (no words). Nothing more when there
  are no inputs; when `inputsCut`, a last dim line: "More than 500 inputs: the rest were not kept."
  A task done by hand (S19): the caption "What was asked", and "Prompt as sent" alone.

**The outcome badge** (S16; question 5 answered: the badge, larger; S31: on receipts only). It
shows on the receipt, beside the cost (still, since S17: it is opened, not come). Rows and cards
have none since S31: the tile says it. Sent back and Forwarded to have the spot icon before their
words (S21). Its words are at 14px, with room around them to match; in the dark theme a flat pill,
the state's pastel with `--ink` words in the body font at weight 600, no outline (S16b), in the
light the redesign's pill in the title font; never turned.

| Badge | When | Colour |
| --- | --- | --- |
| Done | a task that was actually done (the run's state is done; signed off, for one in review, S22) | mint |
| Under review | the receipt of work waiting for its sender's sign-off, for either person (S22; "In review" until S31) | sky |
| Sent back | a task I sent back | pink |
| Forwarded to, the person's small face (20px) and name | a task I passed on | sky |

Since S21 there is no "Not done" and no "Stopped" badge.

**Out** (S31; "Sent" from S4 to S30; the mock's screens 24, 28 and 35). What I asked of others.
The heading is "Out", with "What you asked of others.". Right after the title (S30), the bin: a
quiet square button with `IconTrash` and, while it holds anything, a small quiet count; its `title`
and `aria-label` "The bin: <n> withdrawn Spots" (S33). The view switch is at the right. My sent tasks in
two lanes, always shown, sharing the width equally, one under the other at 420 wide (`sentLanes`;
S40, the owner: "rm the 'forwarded' section from Out. this is covered by the In page already"):

- "Waiting", newest sent first: the other person has it and has not finished. Its tile says one
  thing about their work (`sentTile`; the owner: "that way it'll seem less like surveillance
  software"): nothing while they have not started it (the lane's head has the hourglass), the chip
  "In progress" once they have (S38; the Running tile before), whatever their run does (running,
  stopped, failed, waiting for their look, or the changes I asked for). No clock, no chip, no word of their run. At the right the face
  of the person it is with; for one its receiver passed on (`via` not empty; the lane "Forwarded"
  until S40), the way in faces in its place (me, the first receiver, the Forwarded mark, … the one
  who has it now; `taskWay`), their words as the `title` and `aria-label`; a Thumbnails square
  keeps one face and says the way in its `title`.
- "Done", newest first by when each ended: the title, the face.

**Out's rows of faces** (S34, the owner's way A, "faces alone"; the options board of
`design/mock-2026-12-04/Options.tpl.html`, its `.strip`; the mock's screens 24, 64 and 65;
`laneFaces`, `laneChoice`, `laneShown`, `laneCount`, `faceWords`, `keepChoices` in `places.ts`;
`sent/Whose.tsx`). Each lane is filtered by teammate by itself, in every view:

- Between the lane's head and its cards, a row: "All" (a pill, 34px high, `--paper`, the dim line,
  the dim words; its `title` "Everyone: <n> Spots"), then one face for each person who has a card
  in the lane, most cards first, then by name. Faces alone, 32px (`Face mini`), each a button with
  2px round it and a 2px ring; no names and no counts in the row: a face's `title` and
  `aria-label` say both ("Bob: 3 Spots", "Mo: 1 Spot"). The row is a group named "<lane> by
  teammate".
- Whose face stands for a card (`outFaceOf`): the one who has it now, `to` (in Done the one who
  did it); a task passed on counts under its way's last face.
- Pressing a face shows only that person's cards in that lane (in the lane's order) and marks it:
  the ring in `--accent`, `aria-pressed`; the other faces are grey (`filter: grayscale`) until the
  pointer is on them. Pressing "All", or the chosen face again, brings everyone back. One person at
  a time. "All" is chosen at the start and marked the same way: the `--accent` line, 2px, on
  `--accent-soft` with light words.
- With a face chosen, the lane's count says "<shown> of <all>".
- A lane whose cards are all one person's, or that has none, has no row. When the chosen person's
  last card leaves the lane, or the row goes, the lane is back at "All" (the store lets the choice
  go whenever Out's tasks change, whichever screen is open).
- The choice is the store's (`outChosen`, by the lane's name; `chooseOut`): it holds while the app
  is open, on every screen; it is kept nowhere, so a reload starts at "All".
- When the faces do not fit, they move sideways beside "All", which stays at the row's start: the
  mouse wheel over the row ("All" too) moves them, and while they can still move that way the page
  does not scroll (the row hears the wheel itself, not passively, and stops it; a turn the page has
  already begun to scroll with, which a browser will not let be stopped, is left to the page, so the
  two never move at once); a wheel or a pad that scrolls sideways moves them too. No scrollbar; an
  end where faces are hidden fades over 28px (a mask). By keyboard each face is a button; the one
  in focus is brought into view, 28px clear of the fade.
- Not on the Dashboard, not on In, not in the bin; no search; no choosing two people.

Work that came for my review and a task sent back to me need me: they are in In (Review, Sent
back to you), not here. A task I passed on is never on Out (it was sent to me: In's Forwarded); a
task of my own is never here, and one of mine passed on is an ordinary task from me (Waiting).
Signed off, a task is in "Done"; returned, in "Waiting". Pressing a card opens the task's box
(look; revise is In's): it still shows more of the other person's run than the card does
(follow-up 109).

| Status | Lane | Tile (`sentTile`) |
| --- | --- | --- |
| waiting | Waiting | Awaiting |
| running (any `needs`), failed, stopped | Waiting | Running, named "In progress" |
| any of those with `via` not empty | Waiting, the way in faces (S40) | Awaiting, or Running named "In progress" |
| done | Done | Done |
| in-review, rejected | none: In's Review, Sent back to you | Review, Sent back |
| withdrawn | none: the bin (S30) | none |

**The bin** (S30, the mock's screen 57; `binOf` in `places.ts`). A task I sent to someone else and
withdrew goes to the bin: in no lane and on no other screen. Pressing the bin's button opens the
pop-up "Withdrawn" (a box, the close button, Escape and the shade close it): a row for each task,
newest first by when it was withdrawn, each its title, who it was sent to (the small face and the
name) and when it was withdrawn ("12/04 20:40"; the `title` with the year). Pressing a row opens
the task's box to read, as Out opens any task. Empty, it says "Nothing withdrawn." No emptying. A
task of my own that I removed is not in it: it is in In's bin.

**Restore** (S36, the mock's screens 57 and 66; `restoreWords` in `places.ts`). Each row of a bin
is two buttons side by side, never one inside the other: the row's own press, which opens the task,
and at its right end Restore, a small quiet square with the `restore` icon alone (a circle arrow
turning back), whose `title` and `aria-label` say where the task goes: "Restore: sends it to Bob
again" (it was waiting with Bob), "Restore: back to your In, to change and send again" (it had been
sent back to me), "Restore: back to your In" (a task of my own). One press restores it and asks
nothing (it can be put in the bin again): `POST /api/tasks/:id/restore`; the row leaves the list,
the box stays open, the bin's count goes down. The task is where it was: in Out's Waiting (or
Forwarded) and in its receiver's New, whose count goes up and beats, with no reload on their desk;
in my In's "Sent back to you"; a task of my own in New, "Sent to you". When the hub cannot be
reached, the box says so on its slip (the desk's words, "The hub at <url> cannot be reached.", or
"… did not answer in time."), as the app's other moves do, and nothing moves. The task's box opened from a row has the same Restore,
a round quiet button at the right, the icon alone with the same words; restored, the box closes.

**In's bin** (S36, the mock's screen 66; `removedOf` in `places.ts`). The same button as Out's, on
In's bar after the title (S38: 28px, its icon 15px, 20px from the title, its count at its corner); its `title` "The bin: 2 removed Spots". It holds the tasks
of my own that I removed ("Remove: moves it to the bin", asked once): in no group and on no other
screen. Its box is "Removed": each task's title and when it was removed (the `title` "Removed 12/04/2026 16:05"), newest first, no face; empty, "Nothing removed.". A row opens the task to read;
Restore, "Restore: back to your In", puts it in New under "Sent to you".

**Prompt metrics** (S35, the mock's screens 71 to 73; `metrics/Metrics.tsx` and `Words.tsx`,
`GET /api/metrics`). The bar: "Prompt metrics", and under it "How prompts are working, for you and
the people you work with. Counts and single words: nobody's prompts are shown."; at its right end
the period, three pills ("Last 7 days", "Last 30 days", "All time"; the one chosen as the theme
choice is drawn, `--accent-soft` with the accent's words), in a `fieldset` labelled "Period". The
screen opens at 30 days; the choice is held in the store while the app is open and scopes
everything under it. No filter by person. Under the bar, each part in a box (`--panel`, a line of
`--line-dim`, 12px corners; `--well` in the dark, inset as the inbox's tables), 16px apart:
- *You*: a 4px `--accent` edge at its left; my face (44px) and "You" (the title face, 700, 34px),
  then three numbers, large (the title face, 600, 30px), each over its words in `--text-dim`
  (12.5px), apart by a thin line: handled (the dot, then "handled"), sent (the dot, then "sent")
  and "Tokens spent" ("514K"). Each has a `title`: "You handled 43 Spots in the last 30 days: 34
  done, 6 sent back, 3 forwarded", "You sent 25 Spots to others in the last 30 days", "Your
  agents read and wrote 514K tokens in the last 30 days".
- *Three boxes* side by side, their widths 3:2:2, each a small table with a row for everyone on
  the hub, me first as "You", the others by name (each with a 24px face): "● handled" (Forwarded,
  Sent back, Done), "For each ● ran" (Prompts/●, Tokens/●) and "Sent ●" (Came back, Prompt
  changed). The box's head is small capitals in `--text-dim` with the dot where the words have it;
  its `title` and label in words ("Spots handled", "For each Spot ran", "Of the Spots sent"). A
  column's head has a `title` that says what it counts (docs/rules.md, Prompt metrics). A cell is
  form B1 of the owner's choices: the number (the title face, 600, 14px, right-aligned in 44px),
  then its bar (4px, rounded at its end), as long as the number over the column's largest; number
  and bar in `--accent` in my row, `--rest` in everyone else's (S35's token: #7e7e8b in the dark,
  #6b7488 in the light). A 0 has no bar; a number that cannot be had (no task ran) reads "-". A
  cell's `title`: "Bob · Sent back: 1". Prompts per task with one decimal, tokens as "64K" or
  "2.5M". Where they do not fit side by side (a page under 1128px) the boxes stand one under the
  other; between 1128 and 1400px, and under 560px, their insides are tighter (the heads 11px). The
  page never scrolls sideways.
- *Your most used words*, the head alone: a cloud in an oval, centred. The words and their counts
  are the hub's (core's `usedWords`: up to 30 words and short phrases, each in at least three of my
  prompts in the period, the commonest words left out); core's `oval` places them, the most used
  in the middle, each measured with the canvas once the fonts are in. Sizes run from 15 to 54px in
  even steps of the count, in the title face, 600 from 22px and 500 below; the top 5 in
  `--accent`, the next 11 in `--text`, the rest in `--text-dim`. SVG text, drawn at its own size;
  under 700px of room it is nearly round (stretch 1.1) and holds the top 18. The box has a fixed
  height (S37: `clamp(170px, 29vh, 260px)`, 260px in a window 900px tall) and the cloud is laid
  out to fit the room under its head (core's `fitOval`): every size scaled down together until the
  oval's box is inside, every word whole and none touching; while the smallest would be under
  11px, the least used is left out and the rest tried again. A word's `title`:
  "“maybe”: 14 times in your prompts in the last 30 days". Fewer than five words: "Not enough
  prompts yet."
- *It fits the window* (S37, the mock's screen 77). Where the three boxes sit side by side (the
  page at least 780px wide: a window from 1060px), the screen is as tall as the window and never
  scrolls: the bar, You and the words keep their height, and the three boxes share what is left
  (at least 140px), as tall as the tallest's rows and no taller. Each box's rows (`.rows`) scroll
  inside it, by the wheel or a thin scrollbar in `--line-dim`, the columns' names sticky at its
  top (on `--panel`; `--well` in the dark). Between 780 and 1128px the names column is narrower
  and every column's name is as tall as two lines (26px), so the rows of the three boxes stay
  level. One under another, the page scrolls as before and the words keep their fixed height.
Nothing at all in the period (no words, and nobody handled or sent anything): "Nothing to count in
this period yet." and none of the boxes. Only two colours carry meaning, mine and everyone else's;
the dot alone besides.

**Artifacts** (S31, the mock's screens 59 and 60; S39, the owner's A2, screens 89 to 91;
`artifacts/Artifacts.tsx`, `artifacts/files.ts`, `GET /api/artifacts`). The bar: "Artifacts" and
the count as a quiet pill, and nothing else (S37: no words under the name, nothing in their place).
A row for each file handed back as an artifact in a task I can read, as its sender or as one who
worked on it; only files handed back: not links, emails, an extension's kinds, or a task's
attachments. Since S39 (the owner: "make it more like a Linux or Windows file listing system") one
panel is a file manager's details listing: the columns' names at its head (Name, Spot, Kind, Size,
From, Handed back; S33's File, Size, Spot, Made by, When before), staying at the top while the
listing scrolls, then the folders, newest first: Today, Yesterday, Earlier this week, Last week
(a week starts on Monday; Yesterday wins over the week), then a month at a time ("November 2026");
a folder with nothing in it is not shown; a file whose time is not known is under "Earlier", last.
Each folder's head is a section head as In's groups have (the chevron, the name, the count, on
`--section-head`; the owner: "I like the collapsible sectiosn on theGitHub extension, we should
adopt it"): pressing it folds the folder or opens it; all are open at first, and one folded stays
so while the app is open (the store's `filesFolded`). A row, newest first:

- *Name*: the type's icon, tinted, then the file's name in the mono type; pressing it opens the file
  in a new tab. Four types (`typeOf`): a picture (`design/icons/file-picture.svg`, hue 310), a table
  (`file-table.svg`, 150), text (`file-text.svg`, 262) and any other (`file-other.svg`, the dim
  words' colour), tinted as a kind's square is (`oklch(0.80 0.12 <hue>)` in the dark,
  `oklch(0.50 0.13 <hue>)` in the light).
- *Spot*: the task's title, a press of its own, opening the task as Spot opens it elsewhere (my run
  of it, my record of a task I did by hand, else the task's box).
- *Kind*: in words, from the extension ("PNG image", "CSV table", "Markdown text", "Excel table",
  "ZIP file"; "File" with none).
- *Size*: at the right ("820 B", "14 KB", "1.4 MB"; a dash when not known).
- *From*: the tiny face and the name, with the agent's name when an agent made it ("Bob, with
  Claude Code"; mine "You, with Claude Code", S37).
- *Handed back*: in Today and Yesterday the time ("16:10"), else the day ("12/03"); its `title`
  the day and time in full.

No search, sorting or deleting. Empty: "No files yet. A file handed back as an artifact shows
here.", with no head and no folder. Under 640px (a container query) the kind, the size and the
maker's name go: the name with the Spot under it, the face, the time.

**Settings.** The bar: "Settings". Under it the wells, each with a small title in the title font,
filling the page area's width: in three columns from a page area of 1300px (You and Hub; Agent;
Folders and Extensions), in two from 860px (You, Hub and Agent; Folders and Extensions); narrower,
one column of 520px at most, centred (as is the Hub well alone, before joining):
- *You*: the face (large), the name field, seven colour dots, a dice button that draws a new face
  of the kind chosen; under the face (S38, the owner's N2) two choices, icons alone drawn as the
  theme's chips, `IconUser` and `IconRobot`, their `title` and `aria-label` "A person" and "A robot
  ninja", the one shown checked. The hub keeps the kind with the face.
- *Theme* (S15): two choices, Dark (`IconMoon`) and Light (`IconSun`), drawn as the permission's
  chips; the one shown is checked. Once joined, it stands after You (You, Theme and Hub in the first
  column).
- *Hub*: the address, a dot (mint when connected, red when not). Before joining: address, invite
  and name fields and a join button.
- *Agent*: a tile for each agent (dimmed with the reason when not installed), the model (a
  select; "default" first), the permission (the three icons).
- *Folders*: the saved folders, each with a ✕, and a `+` that opens the folder picker.
- *Extensions* (S27; *Plugins* before): "Installed", each with its icon, name and version, its
  description, in dim words what it adds while on ("a page · 2 artifact kinds", made from what it
  registered), an on/off switch and ✕ (remove), and its error in red when it failed to load (or
  "None yet."). The line of what it adds is always there (S37, the mock's screen 76): switched off,
  the same words dimmer still when the desk knows them (`wouldAdd`, kept in the desk's memory from
  the last time it was on; a switched-off extension is never started to find out), else "Off". The
  row is drawn from its top: the switch, ✕ and Install level with the name, so a press moves
  nothing, not the switch, the row's height or the rows under it; an error makes its row taller
  under the name; "Available", each extension Spot ships that is not installed, with its icon, name,
  description and a quiet "Install" (shown only when there is one); "Add from a folder", a path
  field ("/path/to/an/extension") and `+` ("Add the extension"), and under it the warning "An
  extension runs with your own rights: it can use your agents, read and write your files and start
  programs. Add only one you would run yourself."

**Faces.** `avatarSvg(avatar)` in `@spot/core` returns the inside of a 40×40 SVG, the same for the
same seed, so everyone sees the same face for a person. Since S16 (the owner: "give the people
proper fake icons, not that scribble") it is a small flat portrait, head and shoulders, the kind a
product shows for a person with no photo; only the drawing changed (the `Avatar` type, the seed,
the colour, the dice in Settings and every place a face is shown are as they were):

- A seeded generator: `mulberry32(fnv1a(seed))`; `faceParts(seed)` takes, in this order, the
  skin (six tones, each with a shade for the neck and a mouth colour), the hair (nine shapes: bald,
  shaved, short, fringe, side, long, curly, bun, afro), the hair colour (six, each with a darker
  colour for the brows), the shirt (six colours, none orange), the mouth (smile, grin, small,
  flat), and glasses, a beard and earrings, each for about one face in four.
- Drawn back to front: long hair, a bun or an afro behind; the neck; the shoulders in the shirt
  and the neck's opening; ears, earrings; the head; a beard; the hair in front; brows, eyes,
  glasses; the mouth. Clean closed shapes with solid fills: no lines, no gradients, no text,
  nothing from outside; under 4 KB. The whole is drawn 10% larger than its 40×40 box, so it reads
  at 28px.

The face sits in a circle filled with the avatar's colour token, which cuts the shoulders; in the
dark theme the circle has the `--line-dim` line (S16b), in the light the redesign's thin line.
A new person's seed is their name; their colour is picked from the seven by the same hash.
`/spot-client.js`'s `spot.face(avatar)` is a plain-JS copy, kept the same by a test.

*A robot ninja* (S38, the owner's N2: "a robot ninja instead", so that a face need not have a colour
of skin). `Avatar` has `kind?: "person" | "robot"` (none is a person; the hub keeps it with the
face, `PATCH /api/me` and join; any other kind is refused). For "robot", `avatarSvg` draws a steel
head with a black ninja mask whose two tails fly to one side, two glowing eyes, a small grille for a
mouth, and none, one or two antennas; the seed picks, in this order (`robotParts`), the eyes' glow
(the spot's orange, aqua, mint, pink), the antenna, the side of the tails, one of three steels and
the grille (round, half round, three slots). The seed "Ash" draws the owner's choice. The person's
drawing is as it was, stroke for stroke.

**Icons.** The rail's icons are one set of line icons for both themes, drawn in the text's colour:
`design/icons/spot-in.svg` (In, S26: the spot coming in; its dot drawn as a hollow ring while
New is empty), `dashboard.svg` (the stencil; S26: its top-left square in the spot's colour),
`spot-out.svg` (Out, S26: the spot going out), `metrics.svg` (S35: a line rising over a base, an
arrow at its end), `artifacts.svg` (S31: a page with a folded corner and
lines), `settings.svg` (S16b; S15's second set is gone; S26
replaced `inbox.svg` and `sent.svg`). The mark at the top of the rail was the theme's own
(`spot.svg` in the dark, `mark.svg` in the light) until S32 took the banner away; both files stay.
The two spot icons (S21, above) and, since S32, every state's icon (`spot-review`, `spot-failed`,
`spot-awaiting`, `spot-running`, `spot-done`), the menu's head (`spot-new`) and, since S36,
Restore (`restore`) are drawn for Spot and inlined from `design/icons/` (copied into the app). Every other icon comes from `@tabler/icons-react` at `stroke={2.4}`:

| Use | Icon |
| --- | --- |
| a New task (S26) | spot-in (`design/icons/spot-in.svg`) |
| send back, refuse, remove; close the receipt (S17) | `IconX` |
| run, send | `IconPlayerPlayFilled` |
| send back (confirm); a task sent back (S21) | spot-back (`design/icons/spot-back.svg`, S21) |
| pass it on; a task passed on; via (S13, S21) | spot-forward (`design/icons/spot-forward.svg`, S21) |
| withdraw; remove a task of my own (S19); the bin on Out's bar (S30) and on In's (S36) | `IconTrash` |
| restore, from a bin and from the box of a task opened from one (S36) | restore (`design/icons/restore.svg`) |
| Create, the menu's first item (S39; Send a Spot, the menu's head, S30 to S38) | spot-new (`design/icons/spot-new.svg`): the dot with its sparkle (c-2) |
| a file's type on Artifacts: a picture, a table, text, any other (S39) | `design/icons/file-picture.svg`, `file-table.svg`, `file-text.svg`, `file-other.svg`, tinted by the hues 310, 150 and 262, the other dim |
| jump to the latest, in a run (S30) | `IconArrowDown` |
| say | `IconArrowUp` |
| stop (S31: no longer a tile; Stopped is drawn as Failed) | `IconPlayerStopFilled` |
| back | `IconArrowLeft` |
| add | `IconPlus` |
| folder | `IconFolder` |
| agent, model | `IconRobot` |
| cost | `IconCoin` |
| ask my agent; the agent's question in the log | `IconMessageQuestion` |
| use this answer | `IconArrowBarToLeft` |
| permission: ask, edits, full | `IconLock`, `IconPencil`, `IconBolt` |
| artifact (S26; S27: each kind's own SVG, drawn in the words' colour, from the registry; S38: in `--on-kind` on a square of the kind's hue) | Spot's File, Link and Email: the shapes of `IconPaperclip`, `IconLink`, `IconMail`, served from `/extensions/spot/`; GitHub's mark from its folder |
| check, allow; done by hand (S19); Accept, sign off (S22) | `IconCheck` |
| attach a file as the artifact (S19); hand back a file instead (S22); a file's chip (S31) | `IconPaperclip` |
| an artifact that held, did not (the receipt) | `IconCheck`, `IconX` |
| the Review tile (S22; a run waiting for my look, S31) | S32: spot-review (`design/icons/spot-review.svg`) |
| save the note, change the note (the receipt) | `IconArrowUp`, `IconEdit` |
| open the receipt; copy it as JSON (S17) | `IconReceipt`, `IconCopy` |
| check again | `IconRefresh` |
| the Awaiting tile (S26) | S32: spot-awaiting (`design/icons/spot-awaiting.svg`) |
| the Failed tile; the Stopped tile (S31) | S32: spot-failed (`design/icons/spot-failed.svg`) |
| the Running tile; Out's In progress (S32) | spot-running (`design/icons/spot-running.svg`) |
| the Done tile (S32) | spot-done (`design/icons/spot-done.svg`) |
| what was refused (the run's permission panel) | `IconKey` |
| the note's edit tile (the receipt) | `IconEdit` |
| new face | `IconDice5` |
| theme: dark, light | `IconMoon`, `IconSun` |
| an extension with no icon; a kind this desk does not have (S27) | `IconPuzzle` |
| view: Large, Thumbnails, List | `IconLayoutGrid`, `IconGridDots`, `IconListDetails` |
| the arrow in the way in faces (S31) | S38: spot-to (`design/icons/spot-to.svg`), the spot on its left and an arrow |
| face: a person, a robot ninja (S38) | `IconUser`, `IconRobot` |
| fold or unfold a group of In (S38) | `IconChevronDown` |

## 9. Extensions

An extension (S27; a "plugin" from S6 to S26, and the word is gone from the screens, the code, the
docs and what is stored) is a folder with a `spot-extension.json`.
[docs/extensions.md](../extensions.md) is the handbook a person builds one from: what it is and that
it is trusted code, installing, switching off and removing, the manifest, `activate` and
`deactivate`, each thing it can add with real code from Tally, GitHub or Spot's own kinds,
`/spot-client.js`, and the whole desk API. A test (`apps/desk/src/extensions/handbook.test.ts`)
reads each of its examples from the file it quotes, and runs the agent's, so the page cannot drift
from the code.

```ts
type ExtensionManifest = { id: string;        // lowercase letters, digits and dashes; not "spot"
  name: string; version: string;
  description: string;                        // S27: one line, 0..200; "" when left out
  icon?: string; view?: string; main?: string;     // files of its folder; none leads out of it
  onByDefault?: boolean };                    // S40: one Spot ships that a new desk starts with
```

**Installed by choice** (S27). Spot ships its extensions in the repository's `extensions/` folder:
Tally and GitHub. A new desk (its home has no `desk.db` yet) starts with GitHub installed and on
(S40, the owner: "take out Tally so it's not enabled by default (but GitHub should be enabled by
default)"; its manifest's `onByDefault`, read for the extensions Spot ships by `firstExtensions` in
`apps/desk/src/extensions/first.ts`, so Spot names none; written into its settings the first time
it starts); a desk from before keeps what it has, and GitHub switched off or removed
stays so across restarts. Every other one Spot ships, Tally among them, is available, not
installed, until it is installed by choice. Settings'
Extensions well (section 8) lists "Installed" and "Available" and adds one from a folder. Installing
loads it at once; switching it off or removing it calls its `deactivate` and takes away all it
added; removing one Spot ships puts it back under "Available" and keeps its data folder.
`Settings.extensions` keeps what is installed, in that order: `{ id, enabled }` for one Spot ships,
`{ path, enabled }` for a folder. A folder in `<SPOT_HOME>/extensions/` is found at start. An
extension that cannot be read, or whose `main` throws or takes too long, is listed with its error
and does not stop the desk.

**What an extension has.** `main` is an ES module that exports `activate(spot)` (10 s) and may
export `deactivate()` (5 s). `spot` is (`Spot` in `apps/desk/src/extensions/api.ts`):

- `spot.api(method, path, body?)`: the desk API (section 6), in-process, same routes and results.
- `spot.on(event, fn)`: the events the screens get. Returns a function that stops it.
- `spot.route(method, path, handler)`: a route at `/extensions/<id>/api/<path>`.
- `spot.badge(count)`: the count on its menu item (S27; 0 takes it away), in the quiet colours.
- `spot.emit(name, data)`: an event of its own (S27), heard as `<id>:<name>` by its own page alone,
  with `spot.on` from `/spot-client.js` (its stream `/extensions/<id>/events`; 403 for any other
  page).
- `spot.artifacts.register(kind)`: a kind of artifact (S27, below).
- `spot.agents.list()`, `spot.agents.start(options)`, `spot.agents.register(adapter)`: the agents
  (section 7), used or added.
- `spot.home`: its data folder, `<SPOT_HOME>/extension-data/<id>`, kept when it is removed.
- `spot.log(text)`: a line in the desk's output, `[<id>] text`.

With a `view`, it has a menu item (its `icon`, or the puzzle piece) under the menu's thin line, and
a screen `#/extension/<id>`: an iframe on `/extensions/<id>/<view>` filling the main area. The page
is served by the desk, so it can call the whole desk API; `/spot-client.js` wraps it
(`spot.get`, `post`, `patch`, `del`, `on`, `tokens`, `face`) and puts the person's theme on the
page, and `/spot-tokens.css` carries both themes and the dark theme's fonts.

**One registry** (S27). Everything an extension can add, Spot's own parts add the same way, through
the same call, and the rest of Spot reads the registry and knows no kind or agent by name. Agents
were so already: the built-in adapters and `spot.agents.register` (section 7). Artifact kinds are so
now: Spot's own File, Link and Email are registered by `apps/desk/src/spot-artifacts/main.ts`,
written as an extension's `main` and activated before any extension, ids `file`, `link`, `email`
with no prefix; an extension's are `<extension id>:<id>`. Nothing else in the desk, the hub,
`@spot/core` or the screens names a kind: `packages/core/src/no-kind.test.ts` fails if "github",
"pull request", "pr-open", "pr-merged" or "gh pr" appears in `apps/` or `packages/` outside tests
and the one table that reads old stores (`packages/core/src/old-kinds.ts`); the demo's examples, in
`tools/`, may name them.

```ts
type ArtifactKind = {                     // apps/desk/src/extensions/kinds.ts
  id: string;                             // its name inside the extension; the whole id is <ext>:<id>
  label: string;                          // the chip's words, 1..80 ("Pull request · merged")
  icon?: string;                          // an SVG of the extension, served as its other files
  hue?: number;                           // S38: its colour as a hue, 0..360; Spot sets the rest
  ask: "link" | "file" | "text";          // what is handed back
  hint: string;                           // the words of its field by hand
  report: string;                         // one sentence for the run prompt
  line?: string;                          // its report line's word ("PR"); the id in capitals else
  check?: (given: { value: string; name?: string; path?: string },
           context: { task: Task | null; folder: string | null })   // folder: the run's; null by hand
    => { holds: boolean; note?: string } | Promise<{ holds: boolean; note?: string }>;
};
```

A kind's colour (S38, the owner's C3): its icon is drawn in `--on-kind` on a 12px square, radius
4px, of `oklch(0.80 0.12 <hue>)` in the dark and `oklch(0.50 0.13 <hue>)` in the light; the chip
itself is neutral, 18px tall (26px in the picker, the chosen one with the accent's line). Spot's
File is 262, Link 195, Email 75; GitHub's open pull request 150, merged 310. A kind with no hue has
its square in the dim words' colour; a kind the desk does not have, no square (the puzzle piece).

`register` returns a function that takes the kind away; the desk does so itself when the extension
is switched off or removed. The same whole id twice is refused. The check runs in the desk when the
kind is handed back and on "check again", with 10 s; without one the kind holds when given and is
"not checked"; one that throws or takes longer does not hold and is "not checked", with a note.
`GET /api/artifact-kinds` lists `ArtifactKindInfo` (section 6), and the screens draw every chip, the
Create page's picker and the hand-back fields from that list alone. A task carries each kind's
label (`done.labels`), so a desk that does not have a kind draws its chip dim in that label, and
offers "Install <name>" when the kind's prefix is an extension Spot ships (section 8).

**The two Spot ships.**

- Tally (`extensions/tally`): a page that shows, for each person, how many Spots they sent me and
  what my runs for them cost; a `main` that adds `GET /extensions/tally/api/totals`, counts again on
  `task`, `run` and `state`, sets its item's count (every Spot sent to me) and sends the rows to its
  page as `tally:totals`.
- GitHub (`extensions/github`): a page, the comments on GitHub that concern me read inside Spot
  and answered there (S28 and S29, below); and `github:pr-open` ("Pull request · open") and
  `github:pr-merged` ("Pull request · merged"), with the GitHub mark, handed back on
  `PR: <address>`, checked with
  `gh pr view <address> --json state` (9 s, under the desk's 10). Open holds when it is open or
  merged, and when `gh` cannot say (no `gh`, not signed in, another host), with a note; merged only
  when it is merged; an address not shaped like a pull request's (`<host>/<owner>/<repo>/pull/<n>`)
  holds for neither. With `SPOT_FAKE_AGENT=1` it asks nobody and reads the state from
  `fake-pr-state` in its data folder (OPEN when there is none). Its tests are
  `extensions/github/main.test.js`, with a stand-in `gh`.

**GitHub's page (S28).** Everything it does uses only what `docs/extensions.md` gives. Its `main`
makes every call to GitHub, in the desk, through one module (`github.js`, given the `fetch` it
uses); the page talks to the extension's own routes alone and never learns a token, only
`{ connected, login, how }` and the account's picture. github.com only.

- Connecting. Not connected, the page says "Connect GitHub" and offers the ways this machine has:
  "Use the GitHub CLI's sign-in" (when `gh auth token` gives a token; it names the account; one
  press; the token asked of `gh` each time, never kept); "Sign in with GitHub" (GitHub's device
  flow, offered once a client ID is set, by the desk's `SPOT_GITHUB_CLIENT_ID` or "Client ID" under
  "Advanced"; a code, a copy button, the link to github.com/login/device; it waits, slows down when
  GitHub says so, and connects by itself; a code run out or turned down ends with words); "Paste a
  token" (classic, `repo`; one GitHub does not take is refused with GitHub's reason). A token is
  kept in the data folder in a file only the person can read (0600): never in the repository, sent
  to the hub, in a log line, an event or a route's answer. Connected, the head shows the picture
  and login, Refresh, the gear and a quiet "Disconnect" (it forgets the token and the feed). When
  GitHub no longer takes the token, the page goes back to "Connect GitHub" with the reason. The
  demo (`SPOT_SEED=1`) starts on the made-up GitHub, said in the head, with "Connect a real
  account", which leads to the ways and switches that desk to a real one.
- The settings (the gear): "Repositories", "All I can see" (at first) or "Only these", the
  account's repositories newest pushed first, ticked, with a field that narrows them by name; "Show
  comments by bots", off at first. Kept in the data folder; the feed holds only what is chosen.
- The feed, in two columns as In's. "Comments": two groups that fold (a chevron on the head;
  folded is remembered), "Replies to my comments", "Mentions of me", each head with its count
  (S37; "On what I opened" was the first until then, the owner: "remove the 'On What I opened'
  section"). A conversation is one review thread, or the new comments on one pull request or issue
  (its text, comments and reviews with words), and is in the first group that holds: a mention,
  then a reply (another's comment after mine, in a thread or on a pull request or issue, mine or
  someone else's). A conversation whose only claim is that I opened it (someone wrote there, did
  not answer a comment of mine and did not name me) is not in the feed, its count or the bin. My
  own comments never make an item. Newest first in each group.
  "Review requests": the open pull requests asking my review, with the title, the repository, who
  opened it and when. An item's head: the state's mark (open, merged, closed, with a title), the
  title, the short link `repo#123` (opens the newest comment on GitHub in a new tab), a review
  thread's file by its last part in the mono font (S29's review: a thread and its pull request's
  own comments share the title and the link), and how long ago; pressed, it opens in place: a review thread's file, line and last four lines of its diff in
  the mono font, then the comments (the picture, the login, when, the text), up to three earlier
  ones dimmer for context; "resolved" and "outdated" in a word. A new item has a small accent dot
  (never the spot's colour) until it is opened or its link pressed. "Done" (a check: "Done: moves
  it to the bin. Nothing changes on GitHub.", S37) takes it away until someone writes in it again,
  and into the bin; a thread resolved on GitHub goes by itself, and not into the bin.
- The bin (S37, the mock's screen 75; `view/bin.js`; the owner: "'done' on a comment can go in the
  trash for the GitHub Extension, no restoration though"). In the head before Refresh, the same
  button as In's and Out's bins (the bin's icon, a small quiet count while it holds anything), its
  title and label "The bin: 3 conversations done" ("1 conversation done"; "The bin: nothing
  done"). It opens the box "Done" over the extension's page, drawn as `BinBox` with the page's own
  copy of its styles: a line for each conversation put away, newest done first, its mark (pull
  request or issue), its title, the repository and number (and a review thread's file), and when
  it was done ("Done 12/05 11:42" in its title, S38's form); "Nothing done." when empty; a cross, Escape
  or the shade closes it. A line is read, not pressed, and has no Restore: the one bin in Spot
  that does not give back, by the owner's word (section 8). A conversation leaves it when someone
  writes in it again (it is then in the feed, new) or when it is older than the feed reaches (two
  weeks). The marks (`marks.json`) keep when a conversation was done (`doneAt`); a mark kept
  before S37 has none and is shown without a time. The feed's route and event carry it (`bin`). The count on its item is the new items; review requests are not
  counted. Empty: "No comments for you in the last two weeks."; GitHub away: "GitHub did not
  answer. Trying again in a minute."; its limit: "GitHub's limit is reached. Trying again at …".
- Answering in place (S29). An open conversation ends with a field and a row: "@" (a square
  button: "Mention someone"), one dim line of where the words go, "Resolve" where it may be, and
  "Send" (the accent; Ctrl+Enter; off while the field is empty). The field's placeholder says what
  Send does: "Reply in this thread" (a review thread: `addPullRequestReviewThreadReply`), or
  "Comment on this pull request" / "Comment on this issue" (their own comments have no threads:
  `addComment`, a new comment, and the dim line says so: only a review thread can be resolved).
  Sent as written, GitHub's markup, no preview; while it goes the field and its buttons are off;
  the comment GitHub made is in the conversation at once, the field empties and the item counts
  as read; refused, the words stay and one line under the row says GitHub's reason. "Resolve" (a
  circle with a check; title "Resolves the thread on GitHub") shows only on a review thread GitHub
  says I may resolve (`viewerCanResolve`): `resolveReviewThread`, and the thread leaves the feed.
  Done stays the check in the row: it moves the conversation to the bin, nothing on GitHub. Typing @ (or pressing "@")
  opens, under the caret and over the page, up to eight people who can be named in the repository
  (`mentionableUsers`, me left out), each with the picture, the login and the name, narrowed as I
  type and asked a quarter of a second after the last key; the arrows and Enter (or Tab) or the
  mouse pick one and write `@login `; Escape closes it; when GitHub cannot be asked, nothing opens.
  A locked conversation (`locked`, `activeLockReason`) or a thread GitHub takes no reply in
  (`viewerCanReply`) has the field and its buttons off, and the dim line says why ("Locked on
  GitHub as resolved: it takes no new comments."). A write kept while a look that began before it
  ends is put back, so the comment never goes and comes again. Writes happen only when a person
  presses Send or Resolve on their own desk.
- A comment's text is GitHub's `bodyHTML`, never put in the page as it comes: read by a DOMParser
  and built again from an allow-list of the tags of written text and a few attributes (a link's
  http, https or mailto address, opening in a new tab; a picture through the extension's own
  route); the page's Content-Security-Policy allows no script but its own, no frame, no form.
- Asking. GraphQL at `api.github.com/graphql`: `search(type: ISSUE)` for `author:@me`,
  `commenter:@me` and `mentions:@me` (`author:@me` stays since S37 though "On what I opened" went:
  a reply to my comment on my own pull request may be found by it alone), each `updated:>=` two
  weeks back at first and then the last look (less ten minutes), and `is:open is:pr review-requested:@me`; then `nodes(ids:)` for the
  comments, reviews and review threads of what changed, ten at a time. Every minute while on, at
  once when the page opens, and on Refresh; GitHub's limit is waited out to the time it gives. What
  it learnt is kept in the data folder, so the page fills at once; changes reach the page as
  `github:feed`. Limits: 50 conversations a group, 50 review requests, the last 30 comments of a
  conversation and 30 threads of a pull request.
- The made-up GitHub (`made-up.js`, `made-up/made-up.json`): a second `fetch` that answers the
  same questions in GitHub's shapes, used by the demo and every test (`SPOT_FAKE_AGENT=1` asks
  nobody: its ways and its account are made-up too). The demo's people (Ash, Bob, Priya, Mo) and a
  bot, its repositories (shop-web, billing, feed-service, and two more to tick): three or more
  conversations in each group, a review thread on a file with lines, a resolved thread, an issue
  naming me, a bot's comment, two review requests, a merged pull request with a reply after the
  merge; a conversation on what I opened that answers no comment of mine and names nobody (S37:
  the tests see it is not shown). Comments listed in `made-up-incoming.json` in its data folder are
  written in as by its people, each once, the next time it is asked (S37: a done conversation
  leaves the bin). It takes the three writes as GitHub would (a reply or a comment shows in what it answers,
  a resolved thread is resolved, `@login` becomes a mention), refuses one locked issue, lists the
  demo's people to mention (Bob, Priya, Mo, Cleo, Femi, Jun, Rosa), keeps a record of what it was
  sent (`made-up-sent.json`, read by the tests) and does not answer while `made-up-away` is in its
  data folder. No test reaches past this machine: `tooling/no-network.js` fails the one that does.

Extensions run with the person's own rights, like an editor's extension: there is no sandbox, and
`docs/extensions.md` and the Settings well say so.

## 10. Running it

- `pnpm hub`: the hub. `pnpm desk`: a desk. `pnpm dev`: hub, desk and the Vite server (4520,
  passing `/api`, `/extensions`, `/spot-client.js` and `/spot-tokens.css` on to the desk).
- `pnpm demo`: builds the web app, then starts one hub and two desks with homes under `.spot-dev/`
  (ports 4500, 4510, 4511), joined as Ash and Bob, all three in seed mode (`SPOT_SEED=1`, sections 5
  and 7). Each start begins from fresh homes (it deletes `.spot-dev/hub`, `ash` and `bob`, nothing
  else) and fills them with examples (`tools/examples.mjs`, rewritten in S23): one small shop with
  three repositories (`shop-web`, `billing`, `feed-service`, small projects in `.spot-dev/work/`,
  saved as both desks' folders) and four people, Ash (backend), Bob (frontend), Priya (data and
  payments) and Mo (operations); Priya and Mo join the hub directly. S34 adds four teammates who
  join it directly too and are only sent things, Cleo (support), Femi (testing), Jun (design) and
  Rosa (the shop's words), so that Ash's Out has seven people's Spots in Waiting (its row moves in a
  window 420 wide) and three people's in Done (Priya's and Mo's done by hand at the hub). The tasks are the small things
  a team asks for in chat: every prompt names its folder, every Definition of Done can be checked,
  and the texts the brief gives (a question, a refusal, an error, a summary, a file's name, a link)
  are said word for word, given to the scripted agent as marks with words in the run's model
  (section 7). Each request gives its own time: the history is spread over the two working days
  before the demo, in working hours, in order, and the tasks that wait arrived this morning; each
  run has pretend figures. Every group of the inbox and every lane of both boards holds something on
  both desks. The two held runs start when the demo starts, so their clocks count from then. Nothing
  goes outside 127.0.0.1: links are on the made-up hosts `shop-web.example.test` and
  `git.example.test`, never fetched, and no example that runs asks for a pull request. S40: both
  desks start as every new desk does, with GitHub installed and on (on a made-up GitHub; Bob has a
  made-up account of his own) and no Tally (`seed-demo` and the tests install it where they want
  it). Every example is made as the Create page makes a Spot (`spotBody` in `tools/seed-lib.mjs`,
  the fields the page sends: `to`, `title`, `prompt`, `done { text, proofs }`, `fileIds`,
  `review`): a title, a Definition of Done, a prompt and at least one kind, shown with "Needs:";
  File, Link, Email and both of GitHub's pull requests each several times (GitHub's only on Spots
  nothing checks: waiting, sent back, passed on, or done by hand at the hub); eight with files
  attached (a picture, a CSV, a PDF, Markdown, a log); eleven with Review before done, waiting,
  running, in In's Review and signed off. People with no desk send each kind's label as a desk
  would. Both desks' scripted agent acts (`SPOT_SCRIPTED_ACTING=1`); the seeding drives the routes
  at 20 ms a line, then gives both desks back their 350 ms. Each desk's own agent stays Claude Code,
  so a task the person runs uses the real agent. `--keep` keeps the last homes and adds nothing;
  `--empty` starts fresh with nothing in them; `--fake` makes the scripted agent each desk's agent.
  Before those two days, S35 adds eight weeks of tasks already ended (`tools/history.mjs`, 44
  of them, between the eight people, in each sender's manner: Ash hedges, Bob insists, Priya and
  Mo are brief), so Prompt metrics has numbers and words in every period: done by an agent or by
  hand, sent back (some sent again), passed on, some run with a changed prompt. Each asks for one
  kind and is finished with it (S40: a link, a pull request's address, an email's line, or a file
  its receiver uploads at the hub); two are sent with review and signed off. Ash's and Bob's runs
  of them are made on their desks (the scripted agent's marks give what they ask for, so each ends
  done); everyone else's at the hub. A day that falls on a weekend moves to the
  Friday before or the Monday after.
  A test (`apps/desk/src/examples.test.ts`) makes the examples on the test ports and checks them
  against the rules with the app's own placement functions, and the history's numbers and words;
  since S40 it also reads every example Spot from the hub and fails on one with no title,
  Definition of Done, prompt, kind or label.
- The demo as a Docker image (S41; the guide's "The demo, with Docker"): the `Dockerfile` at the
  root, Node 24.21.0 on Debian's slim image, the screens built once on the builder's own platform,
  the hub's and the desks' dependencies without dev ones, tini, the user `node`. Its entry
  (`tools/docker-entry.mjs`) runs `tools/demo.mjs --fake --no-build` (`--no-build`: the screens as
  built) with the homes in `/home/node/demo`, fresh each start, and says one line a step; once the
  examples are in, `tools/docker-forward.mjs` listens on the container's own address at 4510 and
  4511 and passes each connection to 127.0.0.1, where the desks still listen (the hub's 4500 is not
  forwarded), and it prints the two addresses. `docker run --rm -p 127.0.0.1:4510:4510 -p
  127.0.0.1:4511:4511 <image>`; any host port works; Ctrl-C and `docker stop` stop it in about a
  second; it is healthy when both desks answer through the forwarder (`tools/docker-health.mjs`).
  `.github/workflows/docker.yml` publishes it as `ghcr.io/<owner>/<repository>` on a push to main
  (not one of Markdown or `.docs/` alone) and by hand, for amd64 and arm64: tagged with the commit,
  started from that digest and checked by `tools/docker-smoke.sh`, then `latest`.
- Tests (`pnpm test:e2e`) start a hub and two desks of their own (not the demo) on ports 4501,
  4512 and 4513 with temporary homes and the scripted agent; the hub in seed mode (S35), the desks
  not.

## 11. Decisions made without the owner

The owner asked for the plan to be written and run overnight, so these were decided for them.
Each can be overruled.

1. A hub and a desk, rather than one hosted app: the receiver's agent must run on the receiver's
   machine, with their folders and their extensions.
2. Spot drives the agent the person already has (Claude Code, Codex) through its command line. It
   holds no model keys of its own.
3. The receiver chooses the folder the task runs in. The sender can only name it in the prompt.
4. The receiver's edited prompt is kept (`runPrompt`) and the sender can read it.
5. The Definition of Done is given to the agent as its finishing rule, and its artifacts are
   checked by Spot before a task counts as done. A missing artifact holds the task at "needs you".
6. Permissions are settled between turns (the agent stops, the person allows or refuses, the
   agent carries on), not in the middle of a tool call.
7. An extension (a plugin before S27) is trusted code with the whole API and the agents, as asked.
   There is no sandbox.
8. Joining a hub takes one invite code for the whole hub. There are no roles, teams or passwords.
9. The local repository is not pushed anywhere and has no GitHub remote.

## 12. The owner's feedback, 2026-12-03

The owner tried Spot on 2026-12-03 and said (their words, the whole message):

> If no tasks exist, should have a placeholder message saying like 'no tasks exist'. No tasks.
> Let's have examples in there as well that have completed or have errors so that I don't have to
> create my own each time. it's fine cuz this is in prototype land rn. And then same for the create
> a task for someone else page, that could be a little better like maybe a toolbar at the top? a
> small one and like 'Send a task' or something and then the dashboard should have placeholder
> outlines maybe as well so it isn't just a random spot on the page? maybe could add a top menu as
> well to like show diff views of the dashboards kinda like how Windows Explorer you can view
> things as large w details, thumbnails only. the edit icon should prob have a white bg or
> something so it doesn't blend into the task option. I think the page space for all just isn't
> getting utilized well. maybe fit or stretch stuff better cause a lot of empty space can be..eh.
> weird and barebones seeming. But we don't wanna clutter the UI with useless options at all.

What was done (unit S10; section 8 and 10 say the whole of it):

- "No tasks": the empty inbox says "No tasks" and "Tasks sent to you land here."; every empty lane
  of the Dashboard and Sent says "No tasks".
- Examples: `pnpm demo` starts from fresh homes filled with examples, done and failed among them,
  each time; `--keep` and `--empty` for the other two wishes.
- A small bar at the top of Inbox, Dashboard, Sent and Settings; on Sent it has "Send a task",
  which replaces the dashed `+` card, and the new task's box has that heading.
- Outlines on the dashboard: the lanes, always all shown, give the page its shape when empty.
- Views like Windows Explorer's: Large, Thumbnails and List on the Dashboard and Sent, each kept.
- The edit icon sits on a paper tile with an ink outline.
- The page used: the lanes fill the page area's width and height; the inbox is as wide as the page
  up to 1100px with fuller cards; Settings stands in two columns on a wide window.
- Nothing else added: no search, filters, sort control, counts in the rail or new settings.

Looked at again (unit S11, `docs/plan/look-review-2.md`), against the owner's words, at 1920×1080,
1440×900 and 1100×700:

- The bar spans the page area on every screen, so it no longer moves between the Inbox, the
  Dashboard, Sent and Settings; the inbox's panel and Settings' wells fill the page area (Settings in
  three columns on a wide window), where they had stood in a column in the middle.
- Lanes that wrap (Sent at 1100×700) are as tall as their cards: no card is cut while the page has
  room for it. A card's names give way, so no chip on it is cut through.
- The examples read as written (no `[mark]` in a prompt), a done example says what was done instead
  of "Did it.", Bob's desk holds every state as Ash's does, and both have the work folders saved.

### The receipt and the stamp, 2026-12-03 (unit S12)

The owner picked these from a list of ideas offered on 2026-12-03. The ideas as offered:

> "A stamp: when The Definition of Done is proven, a big 'DONE' rubber stamp lands on the card,
> and a red 'NOT DONE' when the proof fails."
> "A receipt: a done task hands back a small paper slip with cost, time, files, the proof and a
> one-line note from the receiver."

And their answer:

> "I like #1. and #3 would be good for both viewers - it would be useful to know how much
> time/tokens/cost the agent executing the task took."

What was done (sections 4 to 8 say the whole of it):

- What a run measures: the desk counts the time the agent worked (waiting for the person left out)
  and the turns; the agents give their tokens (Claude Code from `modelUsage`, Codex from
  `turn.completed`, the scripted agent 1200 and 300 a turn); the cost as before.
- The task carries them to the sender: every ending (done, failed, stopped) has a result with the
  usage, the agent's name, the start and the end, and the proofs as far as they were checked.
- The receipt: a paper slip with a zigzag edge, the same for both people, on the run's screen and in
  the sender's box: the agent, model, time worked, start to end, turns, tokens, proofs, files handed
  back (named), cost.
- The note: the receiver writes the sender one line on it once the run has ended (`PUT
  /tasks/:id/note`, `PUT /api/tasks/:id/note`); the sender reads it under "from <name>".
- The stamp: DONE (mint) on a done receipt and a done card; NOT DONE (red) on The Definition of Done
  and the card while a proof is awaited; it lands once when it comes while the screen is open.
- A file handed back has its name (follow-up 9).
- The demo's done example with a file has Ash's line to Mo.

### Pass it on, 2026-12-03 (unit S13)

The owner picked this from a list of ideas offered on 2026-12-03. The idea as offered:

> "Pass it on: drag a task onto another face to forward it."

And their answer:

> "And I like #6".

What was done (sections 4 to 8 and 10 say the whole of it):

- The move `pass`: the receiver of a waiting task hands it to someone else on the hub (not
  themselves, not its sender); it stays the sender's and stays waiting; `via` keeps who passed it on;
  an event `passed`; it may go round.
- The hub: `POST /tasks/:id/pass` (403, 409, 400 as the table says); the sender, the new receiver and
  the one who passed it are told; the files go with the task (the new receiver reads them, the one
  who passed it no longer does).
- The desk: `POST /api/tasks/:id/pass`, also for plugins through `spot.api`; a task passed on leaves
  its memory.
- By dragging: an inbox card picked up shows "pass to" and the faces in the bar; the face under it
  lights; dropping it there passes it.
- By pressing: the box's third round button and its row of faces in the prompt's place.
- At once: the card leaves the inbox before the hub answers, and comes back with the hub's words if
  it refuses.
- Who passed it: "via" and small faces in every box; the forward arrow on the inbox card and on
  Sent's cards, which show the person it is with now.
- The examples: Mo sent "Bump the SDK to 4.2" to Priya, who passed it on to Ash.

Looked at again in the redesigned workspace (unit S14, `docs/plan/look-review-3.md`), by use at
1920×1080, 1440×900, 1100×700 and 420×800 and with Claude Code and Codex:

- A pass no longer hands the next person what an earlier run of the one who passed it left (its
  result with their note and files, its prompt, its cost); a failed run no longer lights the
  Dashboard's spot once its task has moved on; a turn's time survives the desk closing mid-check.
- The receipt says "<1 s" and "<$0.01" rather than "0 s" and "$0.00"; a run's right column is as
  wide as the receipt where there is room.
- The faces to drop a card on stand right after the screen's name, named, the one under the card
  with the focus ring; the box's top keeps the person and "via" together under a long title.
- The big stamp the owner liked, or the redesign's badge: question 5 in `look-questions.md`.

### A dark theme by default, 2026-12-03 (unit S15)

The owner looked at the redesigned workspace that evening and said:

> "I think the app is looking a little too generic again and we should have a dark theme by
> default."

What was done (section 8 says the whole of it):

- Two themes on the one layout: dark, the default, is the first look's skin (stickers and wells,
  the dotted desk, the owner's rail icons on their tiles, Lilita One, Nunito and JetBrains Mono);
  light is the redesign as it was. Every screen, word and control is the same in both.
- `design/tokens.css` holds both; `design/dark.css` paints the dark one; the mock shows the dark
  theme with a switch at its top.
- The theme is set before the first paint, chosen in Settings (Theme, after You) and kept in the
  browser; plugin pages follow it, and Tally is drawn in both.

### What the boards and the inbox say, 2026-12-03 (unit S16)

The owner, that evening, about the Dashboard, Sent and the inbox:

> "'Finished' should be 'done' so we don't need 'Done' badge. if something is error'd, it should
> be in the 'needs you' column. The assigner icon should also have the assigner name."
> "If a task was sent back or forwarded, it should go into the finished column, for the assignee
> anyway. Maybe instead of the 'done' badge (which should be larger) it should show like 'sent
> back' or 'forwarded to [badge/name]' when its in the finished column and done is only used when
> it was actually done. Also not sure why there's minutes/timers on non-running and non-finished
> tasks...that should not be the case. The badge/assigner and name should be together, not their
> icon and name at the bottom. Inbox received column should show date and time received (no year,
> just month, day, hour, minute and AM/PM), not whatever the hell is there right now."

And a little later: "give the people proper fake icons, not that scribble, that's just leftover
from my Excalidraw sketch".

What was done (sections 6 and 8 say the whole of it):

- "Finished" is "Done" on the Dashboard and on Sent.
- A failed run is in the Dashboard's "Needs you", with its red tile and its error; on Sent a failed
  task is in "Waiting". The lane and the Dashboard's spot count the same runs.
- A task I send back or pass on stays on my Dashboard, in "Done": the desk keeps its own record
  (`handled` in `desk.db`, `GET /api/handled`, `handled` in the state) until the task comes back to
  me; its card has the arrow of what I did, and opens a small box saying what I did, when, to whom
  and why.
- One larger outcome badge in all places: "Done" only when actually done, "Not done", "Stopped",
  "Sent back", "Forwarded to" and the person's face and name; none on a failed card. Question 5
  answered: the badge.
- The person on a Large card is one unit at its top right, the face with the name under it; a
  Thumbnail's `title` has the name; a run's screen names its sender.
- A time only on running cards (from the start, kept current) and on done and stopped ones (how
  long the agent worked); none elsewhere.
- The inbox's Received is the day and time the task reached me, "Dec 3, 2:05 PM"; the receipt says
  "Dec 3, 2026, 2:05 PM": one form, one function.
- Faces are flat portraits, head and shoulders, drawn from the seed as before.
- The examples: each desk's person has sent one task back and passed one on.


### The dark theme made calm and professional, 2026-12-03 (unit S16b)

The owner saw S15's dark theme (the first look's sticker skin on the redesign's layout) and said:

> "oh god the styling is too unprofessional now. so it was too professional and after your edits
> it's too unprofessional. needs a balance, it can't look like a video game, though I do appreciate
> it on a personal level lol"

What was done (sections 3 and 8 say the whole of it): the dark theme is remade between the two looks
the owner turned down: a calm aubergine dark with thin lines, plain shapes and careful type (Space
Grotesk for headings, IBM Plex Sans for the rest), its character kept to the spot, small pastels for
state and the faint dots; the sticker look (Lilita One and Nunito, ink outlines, hard shadows, pastel
cards, the sketch icons on tiles, buttons that sink, turned stamps, the solid shade) is gone and is
not to come back. The light theme, the layout, the words and the behaviour are as they were.

### The receipt as a pop-up, with what the agent was given, 2026-12-03 (unit S17)

The owner, that evening:

> "The receipt looks a little awkward, maybe it could be a button you can pop-up instead of a
> longass box in the finished task. I would say, for tasks that are sent off, the receipt can
> include the initial prompts and any other user inputs from their agents. It doesn't need the
> agent replies, just the inputs maybe? that way there's an audit trail of the executed work and
> it could also be scraped by another tool for room for improvements."
> "I want to explore the whole 'reviewing the prompt that was done' thing."

What was done (sections 4 to 8 say the whole of it):

- The inputs: a run keeps what the person gave its agent, in order (`Run.inputs`): what they said,
  their answers with the question, permissions allowed or refused, a proof accepted by hand, a stop;
  not the agent's words. 20,000 characters a text, 500 a run (then `inputsCut`).
- The hub gets them with the result whenever a run ends; a run started again keeps them; whoever
  reads the result reads them; a pass clears them with it.
- The receipt as data: `GET /tasks/:id/receipt` on the hub and `GET /api/tasks/:id/receipt` on the
  desk (the receiver's own run when the hub is away), `Receipt` in core: the task, the prompt as sent
  and as run, the inputs, the numbers, the files handed back, the summary and the note.
- A button in place of the box: "Receipt" on a run's screen among its chips, and beside the
  summary's heading in the box from Sent; the long receipt is gone from both.
- The pop-up: the numbers beside what the agent was given (one under the other when narrow; the
  whole window under 700px), the same for both people; "Copy as JSON" in its head.
- The scripted agent gives each turn the next of several marks, so one test run can ask, fail and be
  refused.

### The demo's agent made semi-functional, 2026-12-03 (unit S18)

The owner, that evening:

> "even though it's a demo I think the agent text and outputs and chatbox should be
> semi-functional since I want to explore the whole 'reviewing the prompt that was done' thing."

What was done (sections 6, 7 and 10 say the whole of it):

- The scripted agent has two ways: plain, as it was, for the tests; acted, for the demo
  (`acted: true`, `SPOT_SCRIPTED_ACTING=1`, which `tools/demo.mjs` sets for both desks).
- The acted way's lines are made from the task and a seed from its title, 350 ms apart: the same
  task always goes the same way.
- A first turn restates the job, looks around, says what it will change, works and ends as its
  mark says, with a question, refusal or failure that fits the task.
- A later turn answers what began it ("Using …", "Noted: …", the allowed tool run, something else
  after a refusal) and is done; a question ending in "?" gets where it is and the files it named.
- A held run adds a work line every 20 s, up to 150, and takes in what it is told.
- The ask panel answers the kind of question and lists "Before running I would check:" what is
  really missing, or "Nothing is missing that I can see."; each check is a small pure function.
- A new log kind, `out`: what a tool gave back, drawn under its tool line, dim and mono, in both
  themes (`AgentEvent` `out`; the mock's run screen shows two).
- `PUT /api/agents/fake/delay` sets the scripted agent's pace; the examples' seeding runs at 20 ms
  with it and gives the desks back their 350 ms.
- The examples, on both desks: a done run straight through, a done run with the full trail on its
  receipt, the file handed back (kept), and every other state with acted lines; the failed run was
  told one thing first.

### Tasks for myself, finishing by hand, the counts, 2026-12-03 (unit S19)

The owner, that evening, about why Spot exists:

> "Teams will often have questions from random people asking for things. Sometimes they are quick
> answers that can be replied to but other times it might turn into a 'let me look at this'.
> Because Jira tickets are tedious to create [...], for tasks that take like an hour or less,
> they can pile up in Teams chats. on top of that I need to look at tickets on my Jira board,
> remember to come back to my pull request comments and do merging or more testing. Spot should
> also have self-assignment to help keep track of this stuff. It's not a LARGE amount of work and
> the work itself still needs reviewing/human effort yes, but it feels like it's pulling in all
> directions. [...] At the end of the day, why write Jira tickets when we could be writing
> prompts."

> "keep metrics like 'how many times did this have to get sent back? I have to send back a lot of
> things..' and now you have more data for metrics. maybe the assigner needs to write better
> definitions of done. maybe the assignee needs to prompt better."

And later the same evening:

> "the work would always need some sort of artifact, even if it's just a URL, when done. [...] So
> we can say an artifact is always required."

What was done (sections 4 to 6, 8 and 10 say the whole of it):

- A task may be from me to me: in my inbox, never on Sent, never lighting Sent's spot; nobody else
  reads it.
- Its Definition of Done may be empty while it waits; the hub refuses a start or a pass without one
  (409), and a task to someone else still needs one at sending (400).
- No send back on a task of my own (403): the task box has the bin, "Remove", asked once ("Remove
  this task?"); passed on, it is an ordinary task from me with `via` empty.
- The quick line at the top of the inbox: a task for myself in a line, Enter or the plus; several
  lines pasted add one at once (the first its title, cut to 120, the rest its prompt); it shows
  last, scrolled to, from "You".
- The new-task box puts "You" first; for myself The Definition of Done is optional.
- In the task box of a task of my own, The Definition of Done is a field, marked while empty, with
  run and pass off until it is written; it is kept before the task runs, is passed on or is done by
  hand.
- Done by hand, for any waiting task: the check beside ▶, then a link (or a file, by the
  paperclip) and a line of what was done, and the arrow; `POST /tasks/:id/done-by-hand` and
  `POST /api/tasks/:id/done-by-hand`; the result says `byHand`, with the artifact as its one proof.
- The Dashboard shows it in "Done", "by hand", with the Done badge; its small box says what I did,
  when, and the artifact; the desk keeps it in its own record (`Handled` "by-hand").
- The sender sees it in Sent's "Done"; its receipt says "Done by hand" in place of the agent's lines,
  then what was done.
- The counts: "Sent back" and "Follow-ups" on every receipt (`sentBack`, `followUps` in its JSON),
  and a dim "sent back ×2" chip on a Large card or List row from two send-backs on.
- The examples give each desk two tasks of its own waiting and one done by hand; the mock gains
  screens 45 to 47.

### One list of what needs me ("Todo"), 2026-12-04 (unit S21)

The owner, late on 2026-12-03, after seeing the remade dark theme ("UI does look a lot better"):

> "instead of 'needs you' it should be 'todo'. the orange dots on the left for the icons should
> only be lit up for the inbox..I think. Umm..not sure why 'scripted agent' is everywhere. take
> that crap out. If a task is in a 'stopped' or paused state, it shouldnt' be in 'finished'. it
> should be in todo. for forward and sent back icons, you could have like the orange dot in a
> custom icon or something, kinda showing the that 'spot' was sent back (or forward for
> forwarding). For running tasks, the mm:ss should be increasing since it's running. so it should
> be 'live' I guess is what I'm saying."

> "In the todo task list I suppose you could categorize the types. Some will be errors/stopped/
> paused tasks, some will be new tasks from others, some will be reviewing others work"

> "Also not sure why 'Not done' is marked for a todo item in the dummy data."

What was done (sections 2, 6 to 8 say the whole of it; unit S22 adds reviewing):

- The todo set: one pure rule in `@spot/core` (`todo`), in groups "New", "Paused or failed" and
  "Sent back" ("To review" left for S22); every task status and run state is in one group or none.
- The desk counts it for the rail with the same rule: `signals.inbox` is the whole set,
  `signals.dashboard` its "Paused or failed" (stopped included now), `signals.sent` its "Sent back".
- A run says `since`, when it came to its state, for the inbox's "Since".
- The inbox is the todo set: one table, a head line for each group that holds anything, "Since" for
  paused or failed runs (opening the run), the reason and who for those sent back (opening revise);
  the count beside "Inbox" is the set's size; "Everything that needs you."
- The rail's spot is on Inbox alone; a "Todo" lane's head keeps its small spot.
- The Dashboard's lanes are "Todo" (the set, by group), "Running", "Done"; a stopped run is in
  "Todo", not "Done".
- Sent's lanes are "Todo" (sent back), "Waiting" (with failed and stopped over there), "Running",
  "Done" (done only).
- No "Not done" and no "Stopped" badge anywhere; the outcome badge only in "Done" lanes and on
  receipts.
- No agent's name on a card or row; the scripted agent is shown as "Demo agent" and listed last.
- A running run's clock counts each second, "02:41", "1:02:41", on its card, its row and its
  screen's head, from one ticking source.
- The two spot icons, spot-back and spot-forward, in `design/icons/` and the app: the tiles of
  sent-back and forwarded cards, the Sent back and Forwarded badges, the task box's send-back and
  pass-on buttons, beside "via".
- The mock shows it in both themes (screens 18, 20 to 24, 28, 32, 35 changed; 48, the run's clock,
  and 49, the two icons, are new).

### An artifact always, and review before done, 2026-12-04 (unit S22)

The owner, late on 2026-12-03 (their words):

> "There should be an option when creating a task that is like 'review before done?' and it would
> basically make a task for the assigner to require 'signing off' on the work themselves. I
> suppose, the work would always need some sort of artifact, even if it's just a URL, when done.
> Like even creating a meeting would have . So we can say an artifact is always required. In the
> todo task list I suppose you could categorize the types. Some will be errors/stopped/paused
> tasks, some will be new tasks from others, some will be reviewing others work (if you assigned
> a task to someone else and had it require the assigner review before 'done'). from the
> assignee's POV, if they send a completed task to the assigner to get the final 'done' stamp,
> then it should show 'in review' state."

What was done (sections 2 and 4 to 8 say the whole of it):

- The word: every screen, the mock, the guide and this design say "artifact"; the code, the stored
  data and the routes keep `proof` (section 2).
- The rule: no task is done, or goes to review, without at least one artifact that holds; the kinds
  named must each hold, and with none named any one will do (`packages/core/src/artifact.ts`).
- The hub refuses a finish as done with no artifact that holds (422), whoever sends it.
- The run prompt says in one sentence to hand back at least one artifact, a link or a file.
- The desk counts what a report names beyond the kinds asked for (a pull request, files, a link);
  a run with none waits, "Waiting for an artifact".
- The waiting run's row: a field for a link, the paperclip for a file, "Check again" and "Accept"
  (was "done by hand"), off until an artifact holds; what was given is a `by-hand` input with the
  link or the file's name in `about`.
- The scripted agent gives a link (plain) or hands back a notes file (acted) when nothing is asked.
- `Task.review` (old tasks read false) and the switch "Review before done" in the new-task box,
  with "You sign off before it counts as done."; not for a task to myself; a revise keeps it.
- The status `in-review`; the sender's moves `sign-off` (event `signed-off`) and `return { reason }`
  (event `returned`); nothing else can be done to a task in review.
- Hub `POST /tasks/:id/sign-off` and `/return`; the desk's the same under `/api`; `docs/plugins.md`
  (now `docs/extensions.md`).
- A return reopens the receiver's run in needs-input with "<sender> wants changes: <reason>", its
  answer field holding the reason, the same session; a desk closed at the time catches up on start.
- A task done by hand and returned waits in the receiver's New, its box saying what is wanted.
- The Dashboard's lane "In review" between "Running" and "Done": the review tile, the summary, the
  badge "In review", no clock; its run's head says "In review by" the sender.
- The todo set's "To review", between "Paused or failed" and "Sent back": in the inbox, the
  Dashboard's Todo and Sent's Todo; `signals.sent` counts it.
- The review box: what came back with every artifact and the Receipt button; "Sign off", and "Send
  back" with "What should change?".
- The count "Returned" on the receipt under "Sent back", `returned` in its JSON, and the chip
  "returned ×2".
- The mock: the switch (25), the In review lane (20), To review (18), the artifact row (31) and the
  review box (50, new), in both themes.

### The rules on one page, and demo tasks that follow them, 2026-12-04 (unit S23)

The owner, late on 2026-12-03 (their words):

> "Some of these examples don't make sense, maybe try to do better demo tasks."
> "Also not sure why 'Not done' is marked for a todo item in the dummy data. really need to have
> better dummy data that follows the rules. let me know if any rules are unclear or I need to
> decide"

What was done:

- `docs/rules.md`: for each state, from both sides, where it shows, its tile, badge and time, what
  pressing opens and what each person can do next; the spot, artifacts, review, a task for myself,
  the receipt; and "Not decided". Linked from the guide and section 8.
- Where each state belongs is `@spot/core`'s (`places.ts`: the boards' lanes, badges and times),
  used by the screens and by the examples' test.
- Fixed where the code and the S21 brief disagreed: a sent task whose run waits for its receiver
  shows no clock (the run is not running), and its tile has no spot (the spot is "this needs you").
- Seed mode (`SPOT_SEED=1`, only `pnpm demo`): `x-spot-at` gives a request's time at the hub and
  the desks; `pretend` figures for a scripted run, its lines and inputs spread between its start
  and end (sections 5 and 7).
- The scripted agent's marks may give their words; its model is `demo-1`.
- `tools/examples.mjs` rewritten: a shop's two working days, the 24 examples of the brief on Ash's
  desk and Bob's side of them, plus Ash's "Add a dark mode to the docs site", Bob's own "Ask Mo
  for the new staging URL" and Priya's "Show the refund status on the order page" (needs input).
- `apps/desk/src/examples.test.ts`: the examples made on the test ports in seed mode and checked
  against the rules: the counts, each thing's place, badges, clocks and times, artifacts, review,
  who can read what, the receipts' inputs in order, and no "[", "fake", "scripted" or "lorem".
- Read as the owner will: a runbook is a document; a message that says what is wrong is fixed, not
  repeated as done; a run that fails in its own words counts no tests first.

### One place for each task, the inbox in two columns, one icon for each state, artifacts with a label, 2026-12-04 (unit S26)

The owner, on 2026-12-04, with a marked-up picture of the inbox
(`.docs/visual/2026-12-04-owner-inbox-icons-artifacts.png`; the circles are on the pencil tile of
a row, on the "merged" chip, and on the orange paperclip tile). Their words:

> "First, it's not clear what the artifact icons are for for like attachment, merged. It should be
> Requested Result: or something labelled like that so it's clear to a new user. If it's something
> like 'reply to Dana' like in the example, we need a messaging artifact or an email artifact,
> depending on what the request is. So we can add a new Artifact name. if it's open/merged for PR
> we should also include a GitHub icon as well just so that's a bit clear. Maybe put them in an
> array if the request has multiple things, idk that seems a bit more organized in some way. The
> icons next to the tasks aren't helpful. Let's just have icons that represent: New (not worked on
> yet, fresh task. It should show an incoming dot similar to the forward/backward icons we use
> with the orange dot except the dot is coming in from a downward direction just like a download
> icon kinda, if that makes sense). Paused, Stopped, Failed, Awaiting (for awaiting action from
> someone else), Sent Back (the icon we have for this is great already), Review. In the LEFT SIDE
> MENU, for Sent, we should have a upload icon that's like th eopposite of the new download icon
> where the orange dot is 'leaving'. For dashboard, make the icon a little more fun with maybe
> some colors int he boxes [...] (only adjust the colors, the stencil is great). The dashboard
> should not show todo items, it should just show the running, in review and done columns. [...]
> Inbox could have 2 columns instead of 1. And one column can be for the "incoming request, more
> info request, anything to do with someone else" and the other column can be for pointing out
> running tasks that have not entered a proper review or done state (as in, stopped, failed. Let's
> disregard pause since its the same as stopped so ignore the pausing comments I used earlier.
> stopped covers a lot like stopped bc needs perms, stopped bc the agent has questions, stopped
> because manually stopped etc.) we value simplicity and self-explanatory options here. The sent
> page should not have a todo; anything that was sent goes to 'waiting' and then when the person
> is executing or done, we show it. We don't want redudancy between Inbox/Dashboard/Sent
> responsibilities because that can create confusion and disorganiztion for the human. Humans
> like simplicity and self-explanatory tools."

A mock was then made (`design/mock-2026-12-04/`) and the owner chose from it:

> "do Artifact, sent dot orange adn the dashboard icon I'm still not happy with the other 2 colors
> picked. maybe just leave the top left square orange [...] and just revert the blue/green boxes
> to be transparent again. [...] I did like when the running icon has the animation [...] we
> should def keep that though. [...] let's just kil lMessage and only support Email. the Email
> would be like 'sent the email' for completion"
> "we also don't need 'attached file'. When the person opens the request they'll see the
> attachment so that's just unnecessary clutter."
> "I think we could benefit from like a counter chip or something on right alignment of the menu
> options so that you can see like 'oh there's 3 items in todo'. for the inbox, anyway."

What was done (sections 4 to 8 and `docs/rules.md` say the whole of it):

- One place for each task: the Inbox holds what needs me, the Dashboard my work that does not
  (Running, In review, Done), Sent what I asked of others that does not (Waiting, Running, Done);
  the Todo lanes are gone (`placesOf` in `places.ts`; the examples' test checks no task is in two
  places).
- A sent task whose run over there waits, stopped or failed is in Sent's Waiting, its second line
  why in the other person's name ("Bob's run has a question", "Bob's run failed: …"); after a
  return, "You asked Bob for changes: …" (follow-up 93 answered).
- Work that came for my review and a task sent back to me are in the Inbox (Review, Sent back),
  not on Sent.
- The Inbox in two columns, "Requests" (New, Review, Sent back) and "Stopped or failed" (Stopped,
  Failed), each with its head and count, a dim line when empty; side by side, one under the other
  under 640px, Requests first.
- "Paused or failed" is now "Stopped" and "Failed"; "Paused" leaves the screens. A stopped row says
  which kind of stop in words ("Has a question: …", "Needs a permission before it can go on.",
  "Needs an artifact: a file.", "Stopped by you.", "<Name> wants changes: …").
- One icon for each state, the tile named by its title: New (the spot coming in), Review, Sent
  back, Stopped, Failed, Awaiting, Running (the dots still hop), Done, Forwarded.
- The menu: the spot coming in for Inbox (its dot a ring when it is empty), the stencil with only
  its top-left square orange for Dashboard, the spot going out for Sent (always orange); one count,
  a chip at the right of Inbox; `signals` is `{ inbox }`.
- Artifacts labelled "Requested artifact:" (and "Handed back:" on a Review row), the same chips
  everywhere: "Pull request · open" and "· merged" with the GitHub mark, "File", "Link", "Email".
- The email artifact, and no message: an agent says `EMAIL: <who> | <subject>`; by hand, "Sent to"
  beside the link and the paperclip; Spot does not check it ("not checked"); the hub takes it.
- No attachment mark on rows and cards.
- The examples: "Reply to Dana about the staging outage" asks for an email, and the release notes
  for 3.1 are done with a file and an email handed back.
- The mock: screens 18 and 19 (the Inbox), 51 (the Inbox 420 wide) and 52 (the tiles, the menu,
  the chips); every board without Todo, every tile its state's icon; both themes.

### Extensions installed by choice, one registry of artifact kinds, GitHub the first extension, 2026-12-04 (unit S27)

The owner, on 2026-12-04 (their words):

> "We need to make sure Spot offers a detailed, flexible API or plugin system of some sort so
> people can develo and add their own extensions. Then as a first extension I would like to add a
> GitHub extension. In fact, for the merged/PR tags, that can be a 'GitHub plugin' option, if
> that makes sense. Basically, the core of the app wouldn't know about GitHub type stuff at all,
> but with this extension 'installed' (I suppose it'd be like VS Code extensions kinda) then
> you'd have those options for like Requested Artifact. Again, keep this stuff decoupled, the
> spot core app should support extensions and its own built-in features for extendable elements
> should utilize this extension system (internally), where possible so that we aren'th aving like
> 2 different ways of doing shit. [...] the extension itself will have an icon on the dashboard,
> maybe with a divider separating the core icons from extension install icons."

Asked what happens when a task that asks for a GitHub artifact reaches someone without the
extension, the owner said:

> "let's have a 'install this extension' option so that people can opt-in to these features.
> that way, teams that don't code (like admin work for example) don't need to be bogged down by
> features they'll never use."

What was done (sections 2 to 10, `docs/extensions.md` and `docs/rules.md` say the whole of it):

- The word: "extension" everywhere, "plugin" gone: `spot-extension.json`, `/extensions/<id>/`,
  `/api/extensions`, `#/extension/<id>`, `<SPOT_HOME>/extensions/` and `extension-data/`,
  `Settings.extensions`, `extensions/tally`, `docs/extensions.md`; a desk on an old home carries
  the two folders and the settings' list over once, when it starts.
- Installed by choice: Spot ships Tally and GitHub in `extensions/`, available, not installed; the
  manifest has `description`; Settings' Extensions well lists "Installed" (what each adds in dim
  words, a switch, ✕) and "Available" ("Install"), then "Add from a folder" with its warning;
  installing loads at once; removing one Spot ships keeps its data. The demo: Ash's desk has both,
  Bob's none.
- The menu: a thin line under Spot's own items, then the extensions' items, only when some
  extension has one; an extension's count (`spot.badge`) in the quiet colours, never beating, never
  changing the Inbox's count or dot (Tally's: every task sent to me).
- One registry for artifact kinds, as for agents: `spot.artifacts.register`; Spot's own File, Link
  and Email through it (`apps/desk/src/spot-artifacts/main.ts`); `ProofKind` a string, `name` or
  `extension:name`; a task carries each kind's label (`done.labels`), an artifact what its check
  said (`ok`, `checked`, `note`); the hub knows no kind; `GET /api/artifact-kinds`, from which the
  screens draw every chip, the picker and the hand-back fields; the pull request kinds moved into
  `extensions/github` with the `gh pr view` check and its tests; old stores read through
  `packages/core/src/old-kinds.ts`; `packages/core/src/no-kind.test.ts` fails if "github", "pull
  request", "pr-open", "pr-merged" or "gh pr" appears in `apps/` or `packages/` outside tests and
  that table (the demo's examples, in `tools/`, ask for GitHub's kinds with their labels). A kind
  the desk lacks: a dim chip in the task's label, "From an extension this desk does not have", and
  "Install <name>" for one Spot ships, in the task box and on the run's screen.
- What an extension has, in one place: a page and its item, the count, kinds of artifact, routes,
  the desk API in-process, the desk's events, agents, a data folder, a log line, and `spot.emit`,
  heard as `<id>:<name>` by its own page alone.
- The handbook: `docs/extensions.md` written again as the page a person builds an extension from,
  each example real code from Tally, GitHub or Spot's own kinds;
  `apps/desk/src/extensions/handbook.test.ts` reads each from the file it quotes and runs the
  agent's.

### Pages to their foot, no quick line, my prompts beside a run, the receipt's numbers, a bin, 2026-12-04 (unit S30)

The owner, on the evening of 2026-12-04, after using what S26 made (their words):

> "Move the send a task to the left instead of the right side. [picture] I made a purple line
> where the scrolled content tucks under. I don't want that at all. why not the full length of
> the page? and also remove the A Task for myself option and instead we can scoot up the main
> bit so its height matches the Dashboard and Sent topmost heights. "You" is already an option
> when sending a task so that's redundant anyway. And move the 'Review before done' to the bottom
> so that switching between You and others doesn't jump the menu boxes. In the chat menu for
> viewing a task, change the font of our sent messages (the agent font is good as-is) and when
> [picture] a user sents a prompt, it should start to record on the side. and when clicking an
> old prompt on that side, it should jump to that prompt in the chat (and the chat should have
> like a 'jump to bottom' as well when it's scrolled up to a point. And thenn. yeah those prompts
> can be part of the read receipt that's sent back to the assigner. "Follow Ups" in the Read
> Receipt doesn't make sense. Neither does Turns, so remove those. Not sure what 'tokens in,
> tokens out' means. I guess I would care about total tokens spent and total tokens in..? [...]
> "Withdraw" a sent task should send it to a garbage can, which can sit next the the Send a Task
> button."

A little later the same evening:

> "I think the Send a Task can be done a little more clever - let it live above the Inbox menu
> option on the left and try to use dot symbolism to 'Create'."

The two pictures are `.docs/visual/2026-12-04-owner-inbox-scroll-line.png` and
`.docs/visual/2026-12-04-owner-run-prompts-on-the-side.png`. The new state icons and the filter by
teammate on Sent, asked for in the same message, are a later unit's.

What was done (section 8 and `docs/rules.md` say the whole of it):

- Every page scrolls to its foot: the page area has no bottom padding; the inset after the last row
  is inside each scroller (the Inbox's columns, the lanes, which grow with their cards and scroll as
  one, Settings, a run's side, its conversation, an extension's frame).
- The Inbox's quick line ("A task for myself", and its paste) is gone; the columns' tops are the
  lanes' tops on the Dashboard and Sent at 1440×900, 1100×700 and 420×800.
- "Send a task" is the first thing in the menu on every screen: the spot with a dark plus
  (`spot-new.svg`) and the words; it opens the new-task box over the screen and lights no item.
- Sent's bar: the title, the bin after it, the view switch at the right; no Send a task.
- The new-task box: "Review before done" at its foot, above the buttons; for "You" it stays, off,
  dim, "Not for a task to yourself."; choosing You or anyone moves nothing.
- A run: my messages in the agent's type, in their bubble; "Your prompts" beside the conversation
  (under it when narrow), three lines each, newest last, pressing one finds it in the conversation
  with a fading outline; "Jump to the latest" at the conversation's foot once scrolled up a third,
  with a dot when something new came, and no pulling down while I read.
- The receipt: "Prompts" (was "What the agent was given"), each in full, a long one opening with a
  press; one "Tokens" line, their sum, with each in its title; no "Turns", no "Follow-ups" on any
  screen or in the JSON (`Receipt.usage` is `{ workMs, tokensIn, tokensOut }`; an old receipt is
  read without them).
- The bin: a withdrawn task I sent is in no lane, only in the bin on Sent's bar ("Withdrawn",
  newest first, each opening to read; "Nothing withdrawn." when empty); Withdraw's title is
  "Withdraw: moves it to the bin".

### In and Out, Needs action, my own look, Under review inside Done, Artifacts, 2026-12-04 (unit S31)

The owner, on the evening of 2026-12-04, after using what S26 made (their words, whole):

> "Instead of stopped or failed, have a Needs Action column to the left. Get rid of the 'Running'
> section in the Sent menu and add a Forwarded option instead showing who sent to who (with their
> icons and an arrow and the orange thing, if we pretend the orange dot is the task. one is
> passing to another. Make sure the dummy data has extensions for each file type in their name so
> it's more self explanatory. In the Definition of Done on the Running obvservation page, it
> should say requested artifact. Oh yknow what, we should also have an Artifacts option, maybe
> just above the Settings options. And thats where files can go. So anything requesting a file
> artifact can go into there. Umm for now I'm not sure how that should be organized but I suppose
> it should have file details include who created the artifact. Can figure out organization
> later. Yeah okay and then that'd be good for the agents because they would be able to have a
> place to put stuff when they're done and creating the artifact. I suppose, maybe, for an
> assignee, if they are creating an artifact (so not Mail and not GitHub and not URL) then when
> the agent is done creating the artifact, there's a Review column in the Dashboard and it would
> be like Needs Review and then the person can click the artifact(s) created. And instead of
> showing items that are getting reviewed by others in the In Review column, that column should
> go away and it should go to done and tehre should be a chip for Under Review (user icon)."

Later the same evening, on seeing a mock of those screens (their words, whole):

> "for forwarded it should show You -> Person 1 (fwded) Person 2 so it's clear. If You forwarded
> to someone else, it shouldn't show up in your Sent menu, it should show as Fowarded. Oh alright
> I see what's confusing here. Rename Inbox to Incoming and then it should have New (for Spots
> from others), Forwarded (for Spots You forwarded onto others), and Sent Back (for Spots you
> sent back to others). Dashboard Done should only show your own Spots that were done (or under
> review per the under Review chip. Don't show the fwded and sent back stuff there since it will
> show in the Incoming. and Sent should be renamed to Outgoing. Actually instead of
> Incoming/Outgoing just do In and Out. In can show just new Spots from others, can separate by
> directly sent vs someone forwded to you (show icons) vs someone rejected something you sent.
> Priya is Reviewing their agent should be to the left of the user icon, just like the timer.
> ummm and I suppose the timer for Sent stuff should just show whether its running and not
> whether they're reviewing it. so it'll show spinning or the hourglass (for something that
> hasn't been started). that way it'll seem less like surveillance software. No need to show the
> Waiting/Running chips on the Forwarded thing; you don't care about tracking a forwarded task
> anymore (though you could maybe open it to click for more details). in the In section, I
> described what it would look like but just to clarifying, the Needs action section would go.
> the Dashboard can show the Needs Actions as it does, while either using the excalamation (this
> could count for stopped items AND errored items) and the review icon. so we don't need a stop
> icon there anymore but I suppose one would still be used within the agent chat"

And on the first mock of the rows and cards:

> "In the Needs Review 'Your agent is done. Look at what it made" shouldn't be in the task box,
> it should just be at the top next to Needs Review. might need to move the number count to the
> right side. oh and it should be more concise like "Your agent is done". oh and the user icon
> should be on the right, not underneath everything, that way it takes up less height in the
> box. I'm thinking we should take out the descriptive text in all tasks and just leave the
> titles. so no "After a deploy..blah blah" or "You sent it back:" blah blah. the chips and
> other things explain what's going on. it could be too much text on a screen"

What was done (section 8 and `docs/rules.md` say the whole of it):

- The Inbox is "In" and Sent is "Out" in every word a person reads; addresses, routes and code
  names stay (`#/inbox`, `#/sent`, `box=inbox`).
- A new table of places (`places.ts`, `todo.ts`): In's New in four groups (Sent to you, Forwarded
  to you, Sent back to you, To review), In's records Forwarded and Sent back; the Dashboard's
  Running, Needs action, Done; Out's Waiting, Forwarded, Done.
- In: two columns (New; Forwarded over Sent back), small group heads with icon, name and count,
  "Nothing new.", "Nothing forwarded.", "Nothing sent back."; its count is New alone.
- The Dashboard: "Needs action" between Running and Done, oldest first, every stop and failure
  with Failed's tile (named Stopped or Failed) and a chip saying why; "Nothing needs action."; the
  menu's Dashboard has a count (`signals.dashboard`) that beats when it rises.
- My own look: a new run state, `needs-look` (hub `needs: "look"`), when an agent hands back a
  file that holds; the Review tile and file chips on the card; the run's screen says "Look at what
  the agent made", lists the files, and has Accept and Ask for changes; the sender's card does not
  change; a desk closed meanwhile catches up; the receipt's time worked leaves the wait out.
- Done holds only my own done work; "In review" is gone as a lane, and work waiting for sign-off
  has the chip "Under review" with the sender's face; "In review" reads "Under review" everywhere.
- Out: "Running" is gone; Waiting shows the hourglass or "In progress" (the Running tile) and no
  clock; "Forwarded" with the way in faces and their words; a task I passed on is never on Out.
- Artifacts: a screen at the menu's foot above Settings, every file handed back in a task I can
  read, newest first, with type mark, size, task, maker ("Bob, with Claude Code") and time;
  `GET /api/artifacts`; each file handed back keeps `size`, `by` and `at`; the run prompt says
  files are kept under Artifacts.
- A run's Definition of Done ends with "Requested artifact:" and its chips.
- The demo's files have names with their extensions, of several types (`runbook-api-keys.md`,
  `checkout-p95.csv`, `load-test-report.pdf`, `build.log`, `cart-estimate.png`), and the scripted
  agent writes each as its name says; a handed-back file's chip shows its name.
- Rows and cards: a title and no line of text, chips under it, the face at the right with its name
  as its label, no badges; a lane's head with its count at the right; the way in faces on
  forwarded rows and cards.

### Every state drawn on the orange dot, the menu's head, the Dashboard's icon while something runs, 2026-12-04 (unit S32)

The owner, on the evening of 2026-12-04, after using what S26 made (their words):

> "For Done items, instead of giving them the green checkmark icon, give them a large orange dot
> icon to match the theme of the app and maybe like a checkmark inside it..? idk, something with
> the orange dot to indicate done. actuallly...let's make every icon something to do with the
> orange dot to represent its state. Give me several optiosn for each icon in a mockup"

and later, with a picture of the options they pressed (`.docs/visual/2026-12-04-owner-icon-picks.png`):

> "I picked these options, although I don't like the Failed and Awaiting ones. the hourglass is
> nice but maybe the dot could be in the middle instead of the bottom? or at the top? or maybe
> just not an hourglass. not sure. and for the forwarded, can we make it curvy like the send back
> one is. and for both can the arrow curve a little more circular to complement the Running
> circular symbol."

and after a second round of options:

> "for Failed I want an exclamation so give me some different styles with that. for Awaiting, I
> like 1. [...] For the Arrows, I chose 2. and Send a task I choose 2."

> "for Send a task just have the orange dot (with the sparkly to represent new) and Spot (then we
> would remove the dot spot banner). Because the orange dot will represent a Spot! and that will
> be the task object."

and, when the screens were named "In" and "Out" and "Needs action" went to the Dashboard (S31):

> "the Dashboard can show the Needs Actions as it does, while either using the excalamation (this
> could count for stopped items AND errored items) and the review icon. so we don't need a stop
> icon there anymore but I suppose one would still be used within the agent chat"

and, from the third round of options (the stopped-or-failed drawing, option 1; the Dashboard's
icon, way 1 at pace 1):

> "for A, I want 1. For the dashboard icon. 1 clockwise and once a second. I think for the
> running icon it could slow down a little too. it's a little fast."

> "If the Dashboard has something running, it should have a slow, non-distracting animation where
> the orange color moves between boxs"

What was done (section 8 and `docs/rules.md` say the whole of it):

- Every state is drawn on the orange dot, from one table (`DRAWINGS` in `parts/StateTile.tsx`):
  New as it was; Review the dot under the glass (r-c); Sent back and Forwarded round hooks, mirror
  images, the dot at the tail (bk-2, fw-2); Stopped and Failed the big dot with the exclamation
  mark (f-2); Awaiting the hourglass with the dot at the top (w-1); Running the faint ring with
  the dot riding on it; Done the big dot with the check (d-a).
- A token for the ink on the dot, `--on-spot` (#15131f in both themes); the app writes no colour.
- A file for each drawing in `design/icons/` (`spot-review`, `spot-failed`, `spot-awaiting`,
  `spot-running`, `spot-done`; `spot-back` and `spot-forward` redrawn; `spot-new` the dot with
  its sparkle, c-2), copied into the app and kept the same by a test.
- One plain tile behind every state: the paper, the dim line, the icon in the text's colour; the
  pastels behind tiles are gone in both themes; badges and chips keep theirs, and the marks in
  the Sent back and Forwarded badges and the way in faces are the new hooks.
- Running's ring turns once in 2.4 s, evenly, for ever, and stands still (the dot at the top) for
  less motion; it takes the hopping dots' place on tiles, cards, strips and In's heads; the ask
  panel's writing dots stay.
- The menu's banner is gone; its head is Send a task as the dot with its sparkle and "Spot" in
  the banner's type (the dot alone in the icon layout), titled "Send a task", lit by the pointer
  as an item is, opening the new-task box over any screen; before joining it shows, off.
- The menu's Dashboard icon: while a run of mine is running (`boardRunning`, the lane's own list),
  the orange goes round the four boxes clockwise, a box a second (`.dash.go`, keyframes `lit`);
  still, top left, with nothing running and for less motion; it starts and stops with no reload.
- The mock: every tile redrawn on its plain square in both themes, no banner on any screen, the
  menu's head "Spot", the Dashboard's icon moving on the screens where a run of mine runs, and a
  new screen 62 with the eight drawings on their tile, large and small, the menu's head, and the
  Dashboard's icon still and moving.

### What is sent is called a Spot; the kinds of artifact in lines, 2026-12-04 (unit S33)

The owner, on the evening of 2026-12-04, when the menu's head became the orange dot and the word
"Spot" (their words):

> "the orange dot will represent a Spot! and that will be the task object."

and, asked whether "task" becomes "Spot" in every word of the app or only in the menu's head:

> "Spot should be used, never Task."

and, of the box for a new Spot:

> "In the Requested artifact for Create a Spot, the core ones should be on their own line and
> additinal types beneath that. Since GitHub is a plugin/extension (or will be) then just show
> that on its own lines"

What was done (sections 2, 5, 7, 8 and 9 say the whole of it):

- The rule (section 2): what one person sends another is "a Spot" in every word a person reads,
  always with a capital S, never "task"; where a sentence would hold the product and the thing, it
  is turned to hold one. Names in the code, the routes, the events, what is stored and the
  extension API keep `task`, so no extension and no desk's store breaks.
- The screens: the menu's head and the box it opens are "Send a Spot"; "Not for a Spot to
  yourself."; "Remove this Spot?"; an empty lane says "No Spots"; the bin is "The bin: <n>
  withdrawn Spots"; the Artifacts screen's column is "Spot", its titles "Open the Spot: <title>";
  every refusal ("You cannot pass this Spot on now: it has been sent back.").
- What the desk and the hub say (their errors), and the scripted agent's lines.
- What Spot writes to the agent (section 7): "# Spot: <title>", then "From <sender>, sent through
  Spot. A Spot is a piece of work one person sends another." once; "If the Spot cannot be done";
  every kind's sentence ("This Spot asks for a file: …"). The sender's words are as written.
- The extensions kept here: Tally's description and its page's counts; GitHub's sentences.
- The documents: the guide, the rules, the handbook's prose (which says once that a Spot is a
  `task` in the API), the mock, AGENTS.md. A test (`packages/core/src/no-task.test.ts`) reads what
  a person reads in the web app, @spot/core, the desk, the hub, the extensions, the demo's tools,
  the guide and the rules, and fails on the word.
- "Requested artifact" in lines (section 8; the mock's screen 63): Spot's own kinds alone on the
  first; a line for each installed extension that brings kinds, under its icon and name; last, dim,
  a kind asked for that this desk does not have. Nothing else about the chips changed.
- Asked back to the owner (`docs/follow-ups.md`): whether the code and the API should be renamed
  too, and what that would break.

### Each lane of Out filtered by teammate: a row of faces, 2026-12-05 (unit S34)

The owner, on the evening of 2026-12-04 (their words; the screen was then called Sent and had a
lane "Running"):

> "'Running' should have a like slider (scrollable) picker where mouse scrolls moves the
> selections horizontally. And this would be for selecting a teammate to filter by (by their
> icons) and an 'all' option as well, to go back to the default. This should be a filter
> do-able by each of the 3 sections (Waiting, Running, Done)."

They were shown three ways to do it in a mock and chose the first:

> "For the filter you can do the Faces alone (a)."

What was done (section 8 and `docs/rules.md` say the whole of it):

- A row under the head of each of Out's lanes (Waiting, Forwarded, Done; S31's names): "All", then
  a face for each person with a card in the lane, most cards first, then by name.
- Faces alone, 32px: no names and no counts in the row; a face's title and label say both ("Bob: 3
  Spots").
- Whose face: in Waiting and Done the one it was sent to, in Forwarded the one who has it now (the
  face each card shows).
- A face pressed: only that person's cards, the face in the accent's ring, the others grey; again,
  or "All", everyone. One at a time; "All" chosen at the start, marked the same way.
- The lane's count with a face chosen: "2 of 7".
- Each lane by itself; no row for a lane of one person or none; back to "All" when the person's
  last card leaves.
- The choice held in the app's memory across screens, gone after a reload.
- The wheel over the row moves the faces sideways and keeps the page still while they can move; a
  pad's sideways scroll too; no scrollbar, a faded end where faces are hidden; "All" stays put; by
  keyboard the face in focus comes into view.
- In all three views; not on the Dashboard, on In or in the bin.
- The demo: four more teammates, so Ash's Waiting holds seven people's Spots and Done three
  people's.
- The mock: screen 24 with its rows, 64 with Waiting filtered, 65 at 420 wide with the row moved;
  both themes.

### Bins give back, 2026-12-05 (unit S36)

The owner (their words):

> "In every type of trash you should be able to cclick an option to restore the item"

What was done (section 8 and `docs/rules.md` say the whole of it):

- The rule, in `docs/rules.md`, section 8 and AGENTS.md: whatever a person can put in a bin, they
  can restore from it with one press, to where it was; a new kind of bin comes with its Restore.
- A new move, restore: the sender's, from withdrawn only, back to where the task was (waiting with
  whoever had it, or sent back to me), nothing else changed; a new event, `restored`. It can be
  withdrawn and restored again.
- The hub's `POST /tasks/:id/restore` and the desk's `POST /api/tasks/:id/restore`;
  `docs/extensions.md` has it.
- Out's bin: Restore at each row's right end, an icon alone, beside the row's own press; one press,
  nothing asked; the row leaves, the box stays open, the count goes down.
- Its words say where the task goes: "Restore: sends it to Bob again", or "Restore: back to your
  In, to change and send again".
- The receiver's desk takes a restored task up again from the hub's event, with no reload: in New,
  the count up and beating.
- In's bin, the same component: the tasks of my own I removed, "Removed", "Nothing removed."
  empty; Restore puts one back in New under "Sent to you".
- The box of a task opened from a bin has the same Restore.
- Remove's title is "Remove: moves it to the bin"; it still asks "Remove this Spot?".
- When the hub cannot be reached, the bin's box says so and nothing moves.
- A new icon, `design/icons/restore.svg`.
- The demo: one removed task of Ash's own, so In's bin has something in it.
- The mock: screen 57 with Restore on each row, 66 for In's bin; both themes.
- Not done: emptying a bin, or a limit on how far back it reaches (the owner's to decide).

### GitHub's page: connecting, the repositories, the feed of comments read inside Spot, 2026-12-05 (unit S28)

The owner (their words):

> "the extension itself will have an icon on the dashboard, maybe with a divider separating the
> core icons from extension install icons. And then on the GitHub page you could have umm
> configuration options like which repos to see. Obviously the user needs some sort of utility to
> 'setup' and connect their GitHub accounts and desired repos, etc. to it. Then a sleek list of
> stuff..but I'm not sure what yet. My intent is to basically have maybe a live feed of incoming
> relevant GitHub comments; sometimes people reply or ping on comments but the GitHub notification
> inbox basically sucks ass and setting up email alerts just leads to spam. Seeing comment replies
> on owned PRs or from self-comments. Like if the PR gets merged and no one pings each other on
> Teams, I think comment replies get overlooked, then you miss information potentially. Within
> the extension there should be a user-friendly way to view the comments themselves (no linking to
> the comments) tied to the PR title and repo (keep it minimalist) and then an option to
> reply/resolve in-line as well as @/ping options to pingable users. [...] the comments should
> render inside the GitHub extension so the person doesn't have to open their browser just to
> read/review comments."

> "Replies on PRs opened. Replies to comments I left and @mentions of me. We can make these 3
> categories collapsible so that it stays a bit organized. We can also add Review requests as its
> own column since that's not related to comments. Umm and yeah I guess @mentions for Issues as
> well and comments to existing issues. for each item it can include the original link somewhere
> (short link it tho so it's not hideous)"

> "signin yeah sure. for our demo purposes can set up whatever. I'm guessing we'd need to use
> GitHub's sign in API to connect real users to their GitHub accounts though"

> "no the GitHub extensions doesn't interact with the Inbox light."

What was done (section 9 says the whole of it; `docs/extensions.md` and
`extensions/github/README.md` too):

- GitHub has a page, so an item in the menu under the line, with its count (the new items).
- Connecting: the GitHub CLI's sign-in, GitHub's device sign-in with a client ID (the desk's
  `SPOT_GITHUB_CLIENT_ID` or "Advanced"), or a pasted token; the token kept in a 0600 file and
  nowhere else; Disconnect; back to "Connect GitHub" with the reason when GitHub stops taking it.
- The demo starts on a made-up GitHub, said in the head, with "Connect a real account".
- The settings: "All I can see" or "Only these" repositories, ticked and narrowed by name; bots'
  comments shown or not.
- The feed in two columns: "Comments" in three folding groups ("On what I opened", "Replies to my
  comments", "Mentions of me"), folded remembered; "Review requests" its own column.
- Each comment read in place, with the title, repository and state; a review thread with its file,
  line and lines of the diff; the short link `repo#123`; new marked with a small accent dot; Done.
- Its count never touches In's count or dot; the extension count's chip mended for every
  extension: its colours made from the menu's own, readable in both themes.
- A comment's text made safe: an allow-list rebuilt node by node, and the page's own
  Content-Security-Policy.
- Every call to GitHub in one module in the desk; GraphQL searches, then the comments of what
  changed; every minute, on opening, on Refresh; GitHub's limit waited out; what it learnt kept.
- The made-up GitHub, for the demo and every test.
- The mock: screens 67 to 70 (Connect GitHub, the feed, an open review thread, the settings), both
  themes.
- Not done: replying, resolving and @ to ping (S29, the foot of an open conversation is left for
  it); anything that writes to GitHub.

### Prompt metrics: everyone's numbers, the boxes, a person's most used words, 2026-12-05 (unit S35)

The owner (their words):

> "I think we should have a Prompt Metrics included as well, uhh maybe above the Artifacts button
> that's coming. And it should show metric graphs on users that would help show any key findings
> in Prompts that are reduced in number of tokens, compared to different users. like also some
> things like..idk. Average prompts sent per Spot. Total number of Spots completed. Total number of
> Spots forwarded. Total number of Spots sent back (from them to you. and also from you to them.
> and also from others to them and them to others..umm I guess and total. that's a lot of info so
> maybe a fancy, minimalist filter to toggle between like total, you vs them. idk could even have a
> graph view as well for some metrics). anything else you can think of that is related to prompt
> quality/strategies could be good."

> "I think that should be a manager sort of thing but since we are prototyping don't worry about
> that. everyone can see everyone for now. including the self."

> "I guess the Metrics page maybe could use some complimentary colors to help there be less chaos.
> Kill Prompts per Spot box and Sent back Box at the bottom. Kill the Tokens and Asking for An
> Artifact. The Spots completed, Spots forwarded, etc. at top should all be 'You'. Don't mention
> others in the boxes. just like maybe a large YOU: and then your Spots Completed. Spots Sent. and
> maybe total tokens spent. I don't want the other boxes like Done first try, etc. instead, the
> main graph (which shoudl be the option B) should should You, etc. everyone And no need for the
> people filter at all. But I do like the Last 7 days, etc. so keep that. Umm maybe a box like a
> word cloud thing lol that shows the person's most used non-common phrases in the box (like don't
> include "a" or "the" but you would include "but", "maybe", "also", etc.). That'd be cool."

> "Can you shape the word cloud into an oval or something so it's not just..lines? maybe there's a
> library for that already somewhere. C6 · Y1 · T1 · W1 · P2 · L2 are my choices for the metrics
> mockup. In the 'Your Most Used Words" don't include that text to the right of it. Remove the'In
> all" metric section as well. Remove the "Everyone" and subtitle. jsut leave the box unlabelled.
> kill the color legend too, unnecessary"

> "and no I don't like "Length of the first Prompt". kill that"

> "instead of the bars like this, can we try to move the number to the left of the bar and be the
> same color as the bar? maybe give me some different options to choose from here to make it
> really sleek. like an option to look like they're connected to the bar sort of cursive like. oh
> and let's rename it to like prompts/(dot icon) and tokens/(dot icon) and kill Done first try.
> Umm. Sent (dot icon) and the came back vs prompt additions..should be counts instead of
> percents. Spots handled should replace Passed Along and then add a third subcategory for
> Completed."

> "Oh and we should stop conflating Completed with Done. On the You main metric to Dots Handled
> instead of Dots Completed. And then move the Dots Handled category in the middle menu from the
> last section to become the first section (instead of like prompt and the token stuff, that can
> get further to the right)."

> "Metrics board great. just remove "they" from "they ran". and just split the boxes up instead 3
> boxes so it's not one long line, that's harder to read otherwise"

What was done (section 8 says the whole of it; docs/rules.md, "Prompt metrics", says each
measure; docs/extensions.md the route):

- A screen, Prompt metrics, in the menu just above Artifacts, with its own icon and no count.
- The hub counts (`GET /metrics`, core's `measure`); the desk passes it on (`GET /api/metrics`);
  the screen asks the desk, as an extension could.
- The period: Last 7 days, Last 30 days (where it opens), All time, held while the app is open; no
  filter by person.
- "You", large: Spots handled (not "completed"), Spots sent, tokens spent; nobody else in it.
- Three boxes, not one long line: Spots handled first (Forwarded, Sent back, Done), then For each
  Spot ran (Prompts/●, Tokens/●), then Sent ● (Came back, Prompt changed, as counts); "ran", not
  "they ran".
- Everyone in each box, me first as "You"; the number left of its bar, in the bar's colour (form
  B1); two colours only, mine (`--accent`) and everyone else's (`--rest`, a new token in both
  themes); no legend, no "Everyone", no "In all", no first prompt's length, no done first try.
- Your most used words: the words and short phrases of my own prompts, common words left out
  ("but", "maybe", "also" kept), in an oval, the most used largest and in the middle; the head
  alone; nobody else's words, ever.
- Everyone sees everyone's numbers, their own included, for now.
- The demo: eight weeks of history before its two days, each sender in their own manner.
- The mock: screens 71 to 73 (the screen, 420 wide, an empty period), both themes.
- Not done: who reads whose numbers (a manager's view); a tighter packing of the cloud (d3-cloud);
  words in other languages (docs/follow-ups.md).

### GitHub: reply, resolve and mention in place, 2026-12-05 (unit S29)

The owner (their words):

> "Within the extension there should be a user-friendly way to view the comments themselves (no
> linking to the comments) tied to the PR title and repo (keep it minimalist) and then an option to
> reply/resolve in-line as well as @/ping options to pingable users. Hopefully the GitHub API allows
> for all this but if it doesn't then idk."

What was done (section 9 says the whole of it; `docs/extensions.md` and
`extensions/github/README.md` too):

- GitHub's API allows all three: a reply in a review thread, a new comment on a pull request or an
  issue, a review thread resolved, and the people who can be named in a repository.
- A field at the foot of an open conversation, with Send; sent as written; the comment shows at
  once; the words kept and GitHub's reason said when it is refused.
- The field says plainly where the words go: "Reply in this thread", or "Comment on this pull
  request" / "issue", whose own comments have no threads, so a reply there is a new comment.
- Resolve, only on a review thread GitHub lets me resolve; it leaves the feed. Done stays local.
- @ (typed, or the "@" button for the mouse alone): a small list under the caret of the people who
  can be named in that repository, narrowed as I type; mouse, or arrows and Enter; Escape closes.
- A locked conversation, or a thread that takes no reply: the field off, one dim line says why.
- The made-up GitHub takes the writes, keeps a record, lists the demo's people, refuses one locked
  issue; no test reaches the real GitHub.
- An extension's own 5xx answers with its words (the desk said "Something went wrong" when GitHub
  was not answering).
- The mock: screen 74 (the reply, the mention list, Resolve beside Done), both themes.
- Not done: editing or deleting a comment, reactions, a preview of the markup, unresolving
  (docs/follow-ups.md).

### GitHub without "On what I opened", a bin for Done, a switch that stays, "You", Artifacts' bar, Prompt metrics that fits, 2026-12-05 (unit S37)

The owner (their words):

> "For the GitHub extension, remove the 'On What I opened' section."
>
> "And 'done on a comment can go in the trash for the GitHub Extension, no restoration though.
> And that's fine if a fresh comment on the chain puts it back into the list, that's expected
> behavior."
>
> "In the Extensions toggle in the Settings page, when I toggle them, the option jumps because
> the descriptive text for the Extension expands. That's uhh..bad. lol."
>
> "Instead of 'ASh' everything should be 'You' in reference to the user's account, seeing that
> this is not utilized in Artifacts so fix that."
>
> "Don't say "Every file handed back, newest first" at the top. that's weird."
>
> "Prompt metrics should not scroll so easily on my full page screen..we can reduce height of
> the Your most used words section if necessary. For sections on the page that do actually need
> more room (I think the Your most used words should have a fixed size which will force the
> content of the word cloud to shrink) like the Handled section if someone had a lot of
> teammates, then it can have it's own sub-scrollbar. but not the Prompt metrics page itself."

What was done (sections 6, 8 and 9 say the whole of it; docs/rules.md, `docs/extensions.md` and
`extensions/github/README.md` too):

- GitHub's feed in two groups, "Replies to my comments" and "Mentions of me"; a conversation whose
  only claim is that I opened it is not shown, counted or binned; the search by `author:@me` stays.
- GitHub's bin: "Done" moves a conversation to it ("Done: moves it to the bin. Nothing changes on
  GitHub."); its button before Refresh with a quiet count; its box "Done", newest first, a line to
  read with no Restore; a new comment or the feed's two weeks take a conversation out; a thread
  resolved on GitHub is never in it. The rule "Bins give back" has this one exception, the
  owner's (AGENTS.md, section 8, docs/rules.md).
- Settings: an installed extension's line of what it adds is always there, dimmer still or "Off"
  when switched off (`wouldAdd`, in the desk's memory); the row drawn from its top, so a press
  moves neither the switch nor the row nor the rows under it.
- "You" for me on every screen, box, title and label, by one helper (core's `called`); my name
  stays in Settings' field, on other desks, to the agent and the hub, and as GitHub's login.
- Artifacts' bar: its title and its count, nothing under them.
- Prompt metrics as tall as the window where the boxes sit side by side: the words' box of a fixed
  height with the cloud fitted to it (`fitOval`), the three boxes sharing what is left, each
  scrolling its own rows under sticky column names; stacked, the page scrolls as before.
- The mock: screens 68 to 70 and 74 in two groups with the bin's button, 75 (the bin open), 76
  (an extension on and one off), 77 (thirty people, a box scrolled); 60 names my files "You";
  both themes.
- Not done: what an extension adds is not kept across a desk's restart (it says "Off" until it is
  on again); the cloud's stretch is unchanged (docs/follow-ups.md).

### Figtree, heads as bands, rows without tiles, sections, kinds in colour, a robot ninja, 2026-12-05 (unit S38)

The owner chose, on the board of `design/mock-2026-12-05` (its README holds the whole of it):

> "F4, S0, T1, H3, R0, K1, C3, M2, A2 V1, N2"

and after looking again (their words):

> "I don't like that brown color"
>
> "a little too bold/thick"
>
> "a lot of color and icons going on"
>
> "Swap "Requested" for Needs [...] Change the timestamp to be MM/DD hh:mm format, maybe shrink it
> a bit too. Don't have the counts next to the headers for In/Dashboard [...] the -> arrow should
> have a little orange dot on the left side"

S38 builds the look; S39 the menu (M2), the Create page, In's "Review" column and Artifacts' folders
(A2). What was done (sections 3, 8 and 9 say the whole of it; `docs/rules.md`, `docs/guide.md` and
`docs/extensions.md` too; the mock's screens 78 to 84):

- F4, S0: the content's type is Figtree (`@fontsource-variable/figtree` 5.3.0) at 14px in both
  themes; IBM Plex Sans is gone. Tabular figures stay.
- T1: the title type only for the menu, a screen's large title and a column's or lane's head; a
  box's title (600), a row's and a card's (400, the owner's B2), a slot's caption and every other
  title in the content's type, with no letter spacing; a name beside a face 12px at 500.
- H3: a column's or lane's head is a band in its state's colour (`--state-*`, a pair for each theme;
  New mint, the owner's W2): the colour at 15% over `--well`, at least 56px, the state's icon 23px,
  the name 16px, the count in a pill at 24%, no dot (`parts/Band.tsx`). GitHub's two heads are plain,
  in the title type, with a neutral pill.
- R0: no state tile on a row or a card (Thumbnails' squares keep it; so does a run's screen); the
  Dashboard's look says "Review" in a chip before its files; Out's started Spot says "In progress"
  in a chip. In's rows are two lines, the title and the person over the chips and the time.
- K1: In's groups are sections, their head on `--section-head` (darker in the dark, a pale blue grey
  in the light), the rows on `--panel`; a head folds its group, remembered in the browser.
- C3: each kind's icon in `--on-kind` on a 12px square of its hue (`hue` on `ArtifactKind`; File
  262, Link 195, Email 75, GitHub's open 150 and merged 310), the chips neutral and smaller (18px,
  the owner's Z2; the picker's 26px); with no hue, a dim square; a kind the desk lacks, none.
- "Needs:" for "Requested artifact:" everywhere a person reads (a test keeps it so), 16px under the
  Definition of Done's text; the time "12/05 16:10", "12/05/2026 16:10" with the year (Spot's and
  GitHub's pages); no count beside "In"; the way's first arrow is spot-to, the spot at its left.
- The bins 28px with a 15px icon, their count at their corner, 20px from the title; GitHub's three
  buttons 28px.
- N2: a face may be a robot ninja (`Avatar.kind`), chosen in Settings' You ("A person", "A robot
  ninja"); the dice draws one of the kind chosen; the hub keeps it; the demo's Ash is one.
- Contrast: a test reads the tokens and checks every band's words and count (4.5:1), a section's
  head (4.5:1 for words, 3:1 for its chevron) and a kind's icon on its square (3:1), in both themes.

### Create, the menu's order, In's Review, Artifacts in folders by day, 2026-12-05 (unit S39)

The owner, on 2026-12-05 (their words), about what they saw in the app:

> "Umm, I hope that the Create New Spot should fit in more with the other menu items, it's still
> in banner mode. Call it Create instead of 'Spot' as the menu option."
>
> "For the Spot creation, I think I want the labels on the left side, because clicking in the
> empty boxes is awkward right now. we have the screen space to spread out with wide so why not
> do that. Actually, instead of a popup, we should just make the Create page its own page in the
> app, that way adding more options and customizations won't feel like trying to squish a bunch
> of junk in there. That will give us more freedom as we continue building out features of this
> app. Ummm, let's also move Dashboard above In, so it goes Create, Dashboard, In, Out, from top
> to bottom of those top-left menu options."
>
> "I like the collapsible sectiosn on theGitHub extension, we should adopt it for On the
> Artifacts page, make it more like a Linux or Windows file listing system (?)."
>
> ""Needs action" should only include self agent stuff. let's move items that need their own
> review into the Inbox, in its own column."

After the mock (`design/mock-2026-12-05`):

> "And then for the 'Review from your agent', it should really live in the Dashboards' Needs
> Action. since Review is an action. Though Reviews from others would still live in the In menu.
> [...] the tally for 'In' should include all stuff under New plus all stuff under Review."
>
> "On the Create page, put the Attachments above the Title. And Requested artifact below the
> Prompt section. For the Requested artifact extension items (like GitHub) it should maybe have
> GitHub as a sub header and then its options under it, that way all the clickable icons are
> left-aligned and it looks more organized that way."

What was done (section 8 says the whole of it; `docs/rules.md`, `docs/guide.md` and
`docs/extensions.md` too; the mock's screens 85 to 91):

- M2: the menu from the top is Create, Dashboard, In, Out; then the line, the extensions, Prompt
  metrics, Artifacts and Settings. Create took the head's place: an item of the others' size with
  the dot and its sparkle, the word "Create" and a thin `--line-dim` line round it; "Create a Spot"
  its title and label; a link to `#/create`, marked while its page is open, off before joining.
- The Create page (`create/Create.tsx`) took the place of the box's compose: one panel up to
  1060px, the labels in a 190px column on `--section-head`, real labels, in the order To,
  Attachments, Title, The Definition of Done, Prompt, Needs, Review before done, then Send. Needs'
  extensions each a small head over their own line. After Send the page is empty and the app is on
  Out (In for a Spot to myself); what is typed stays while the app is open (the store's `draft`).
  At 420, label over control, one ground, Send full width. The box's compose and its tests went.
- In has three columns, 1.2 to 1 to 1: New (three groups), Review (`REVIEW`, a band in
  `--state-review`; "To review" under New before), Forwarded over Sent back; at 1100 wide New at
  the left and the other three stacked at the right; at 420 one column. `todo()`'s `review` is no
  longer one of `TODO_GROUPS`; `placesOf` says "In, Review"; the menu's count on In is
  `inCount` (New and Review; the desk's `signals.inbox`), and beats when either rises.
- The Dashboard's Needs action was checked, as asked: it held nothing that waits for another
  person. Every item is the latest run of a task still with me (`stillWithMe`), my own agent's
  work or a stop; work handed back to me for sign-off was never in it (it was In's To review, now
  In's Review). `todo.test.ts` says so (a Spot of mine in review is in Review, never in Needs
  action); nothing in it changed.
- A2: Artifacts is a details listing with a sticky head (Name, Spot, Kind, Size, From, Handed back)
  in folders by day (Today, Yesterday, Earlier this week, Last week, then months), each a section
  head that folds, kept folded while the app is open; four tinted icons for a file's type
  (`design/icons/file-*.svg`); the name and the Spot two presses; at 420 the name with the Spot
  under it, the face and the time.

### The way a Spot came in faces, examples as the Create page makes them, GitHub from the start, my face on Settings, Out in two lanes, 2026-12-05 (unit S40)

The owner, on 2026-12-05 (their words), with a picture of the head of a Spot's box that read
"from", Mo's face, "Mo", the Forwarded mark, "via", Priya's face
(`.docs/visual/2026-12-05-owner-forwarded-from-via.png`):

> "so like for a view in the task in an inbox or something, for forwarded, maybe make this more
> clear? just use icons? like Priya -> Mo (fwd) -> You. Also the dummy data doesn't have the
> latest Spot creation format for the tasks when I click of them. So maybe revise that. And take
> out Tally so it's not enabled by default (but GitHub should be enabled by default). and the
> settings menu option on the left should maybe include the user's icon just so it's clear who
> 'you' are at all times. don't add any text, just the icon. like right-aligned in that menu
> option or something."

Asked what "the latest Spot creation format" meant: "I mean an opened spot should have like..the
needed artifact type shouldn't it?" Later the same day: "rm the 'forwarded' section from Out. this
is covered by the In page already. shove those changes in an existing plan"

What was done (section 8 says the whole of it; `docs/rules.md`, `docs/guide.md` and
`docs/extensions.md` too; the mock's screens as `design/mockup.html` lists them):

- The way a passed-on Spot came is one drawing wherever the app says it (`WayFaces`, `useWay`,
  `taskWay`, `recordWay`): the sender, the arrow with the spot, the first receiver, then the
  Forwarded mark and who got it for each pass; the whole way in words its title and label. At the
  head of a box, a run and a record's box, 32px faces and 19px marks in place of "from"/"to", the
  person and "via"; at the end of the first line of In's "Forwarded to you" rows, whose time now
  stands alone; under the title for four faces or a window 520 wide or less. `ViaWords` and `Via`
  went; `Passed` keeps its one mark with the whole way as its title; a square's title says it.
- Every demo example is made as the Create page makes a Spot (`spotBody`): a title, a Definition
  of Done, a prompt and a kind at least, with files on eight and review before done on eleven;
  the history the same; the examples' test reads each Spot from the hub.
- A new desk starts with the extensions Spot ships whose manifest says `onByDefault` (GitHub), on;
  Tally is installed by choice; removed or off stays so; a desk from before keeps what it has. The
  demo's desks both have GitHub (Bob a made-up account of his own) and no Tally.
- The menu's Settings has my face at its right end, 24px (16px on the icon's corner where the
  menu is icons alone), following my face at once; none before joining; no word added.
- Out has two lanes, Waiting and Done, sharing the width; a Spot its receiver passed on waits in
  Waiting with its way in faces ("In progress" once started), counts under whoever has it now in
  the row of faces, and goes to Done when finished. In's Forwarded is unchanged.

### The demo as a Docker image, 2026-12-05 (unit S41)

The owner (their words):

> "Ummm I need you to make these demos runnable via Docker image and that might mean pushing
> stuff up to my repo so it can get published similar to other Docker images. So yeah. And
> basically in my README in the Demo Usage section I want a snippet of like docker pull image.
> and then to run 1 line as 'Ash' and another as 'Bob' or something so they can use it locally.
> MAke sense? So add that to more work; actually that could be executed in parallel to be
> honest"

What was done (section 10 and the guide's "The demo, with Docker" say the whole of it):

- One image: `docker pull` and one `docker run` start the hub and Ash's and Bob's desks with the
  examples; Ash at localhost:4510, Bob at localhost:4511, in two windows.
- One command and two addresses, not a line each for Ash and Bob: the examples are made by driving
  both desks at once on one hub, and two containers would need a network made first.
- It runs what `pnpm demo --fake` runs, `tools/demo.mjs` (given `--no-build`): the Demo agent, the
  made-up GitHub; no agent, key, token or sign-in in it; nothing leaves the machine.
- The desks still bind 127.0.0.1: a small forwarder passes the two published ports on; the hub's
  is not published; every command the docs give publishes on the host's loopback.
- Not root, under tini; Ctrl-C and `docker stop` stop it in about a second; each start is fresh; a
  health check through the forwarder.
- `tools/docker-smoke.sh <image> [<port> <port>]`: the image's checks, the same here and in the
  workflow.
- `.github/workflows/docker.yml`: published to ghcr.io as the owner's other images are; it has not
  run yet (the repository has no remote).
- The snippet for the README's "Demo Usage" is at the head of S41's handoff entry.
