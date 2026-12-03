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
| Desk | The app each person runs on their own machine: the screens, their agents, their plugins. |
| Task | What one person sends another. |
| The Definition of Done | What it means for the task to be finished: a sentence or two, plus proofs. |
| Proof | A thing that must exist before a task counts as done: a pull request (open or merged), a file handed back, a link. |
| Run | One execution of a task by the receiver's agent in a folder on their machine. |
| Agent | A coding agent the person already has installed (Claude Code, Codex). Spot drives its command line; it is not an agent itself. |
| Plugin | A folder a person adds to their desk. It can add a screen with its own rail icon, use everything the screens use, and use the agents. |
| The spot | The orange dot. It means "this needs you" and nothing else. |

## 3. Shape

```
 person A's machine                 anywhere                  person B's machine
┌──────────────────────┐      ┌──────────────────┐      ┌──────────────────────┐
│ desk  (127.0.0.1)    │◄────►│ hub              │◄────►│ desk  (127.0.0.1)    │
│  web screens         │ HTTP │  people, tasks,  │ HTTP │  web screens         │
│  agents (claude, …)  │ +SSE │  files           │ +SSE │  agents (claude, …)  │
│  plugins             │      └──────────────────┘      │  plugins             │
└──────────────────────┘                                └──────────────────────┘
```

Repository layout (pnpm workspace):

| Path | Package | What |
| --- | --- | --- |
| `packages/core` | `@spot/core` | Types, zod schemas, the task state machine, the agent report parser, the avatar drawing. No Node-only imports. |
| `apps/hub` | `@spot/hub` | The hub: Fastify and `node:sqlite`. |
| `apps/desk` | `@spot/desk` | The desk: Fastify, `node:sqlite`, the hub client, agents, runs, plugins; serves the built web app. |
| `apps/web` | `@spot/web` | The screens: React and Vite, plain CSS. |
| `plugins/tally` | (none) | The example plugin. |

Versions to pin (the same as the owner's other repositories): pnpm 12.16.1, Node >=24,
typescript 7.0.2, @biomejs/biome 2.5.15, vitest 5.0.0, @playwright/test 1.63.0, @types/node 24.19.2,
tsx 4.23.15, fastify 5.12.7, zod 4.5.4, react 19.2.8, react-dom 19.2.8, @types/react 19.2.18,
@types/react-dom 19.2.7, vite 8.2.2, @vitejs/plugin-react 6.1.1, @testing-library/react 16.3.3,
jsdom 29.1.1, zustand 5.0.15, @tabler/icons-react 3.46.0, @fontsource/lilita-one 5.3.0,
@fontsource-variable/nunito 5.3.0, @fontsource-variable/jetbrains-mono 5.3.0. The database is
Node's built-in `node:sqlite` (`DatabaseSync`): no database package, no Docker.

Tooling is copied in shape from `/home/ash/github/munkee` (read-only reference):
`tooling/biome.config.json`, `tooling/tsconfig.base.json`, `tooling/vitest.config.ts`, and the root
scripts `lint`, `format`, `typecheck`, `test`, `check`, `test:e2e`.

## 4. The task

All of this lives in `@spot/core` as zod schemas with inferred types.

```ts
type Colour = "lilac" | "yellow" | "pink" | "peach" | "aqua" | "mint" | "sky";
type Avatar = { seed: string; colour: Colour };
type Person = { id: string; name: string; avatar: Avatar; joinedAt: string };

type ProofKind = "pr-open" | "pr-merged" | "file" | "link";
type DefinitionOfDone = { text: string; proofs: ProofKind[] };     // text 1..2000 chars; proofs unique
type FileRef = { id: string; name: string; size: number; mime: string };
type Proof = { kind: ProofKind; value: string; ok: boolean };      // value: a URL, or a file id for "file"
type TaskResult = { summary: string; proofs: Proof[]; costUsd: number | null; model: string | null };

type TaskStatus = "waiting" | "rejected" | "withdrawn" | "running" | "done" | "failed" | "stopped";
type Need = "input" | "permission" | "proof";
type TaskEvent = { at: string; by: string; kind: "sent" | "revised" | "rejected" | "withdrawn"
  | "started" | "done" | "failed" | "stopped"; text: string };

type Task = {
  id: string; from: string; to: string;          // person ids; from === to is allowed
  title: string;                                 // 1..120 chars, required
  prompt: string;                                // 0..20000 chars, may be empty
  done: DefinitionOfDone;                        // required
  files: FileRef[];
  status: TaskStatus;
  needs: Need | null;                            // only while running
  runPrompt: string | null;                      // what the receiver actually ran
  result: TaskResult | null;
  costUsd: number | null;
  events: TaskEvent[];                           // oldest first
  createdAt: string; updatedAt: string;
};
```

Names are 1..24 characters, trimmed, unique on a hub without regard to case. Ids are
`crypto.randomUUID()`. Times are ISO strings.

### What may happen to a task

| Action | Who | From status | To status | Notes |
| --- | --- | --- | --- | --- |
| send | sender | (new) | waiting | event `sent` |
| revise | sender | waiting, rejected | waiting | replaces title, prompt, done, files; event `revised` |
| withdraw | sender | waiting, rejected | withdrawn | event `withdrawn` |
| reject | receiver | waiting, failed, stopped | rejected | reason required (1..2000); event `rejected` with the reason as text |
| start | receiver | waiting, failed, stopped | running | sets `runPrompt`; event `started` |
| progress | receiver | running | running | sets `needs` and `costUsd`; no event |
| finish | receiver | running | done, failed, stopped | sets `result` (done) or event text (failed); clears `needs` |

`@spot/core` exports `allowed(task, personId, action): boolean` and
`apply(task, personId, action, input, now): Task` (throws on a move the table forbids). The hub
is the only place that calls `apply` for real; the desk and the web app use `allowed` to decide
which controls to show.

## 5. The hub

Home folder: `SPOT_HUB_HOME`, default `~/.spot-hub`. Port `SPOT_HUB_PORT`, default 4500. Host
`SPOT_HUB_HOST`, default `127.0.0.1`. Database `hub.db`; file bytes at `files/<id>`.

Invite: one code for the whole hub. `SPOT_INVITE` if set, otherwise made on first start, kept in
`hub.json` and printed when the hub starts.

Tables: `people(id, name, name_key UNIQUE, avatar, token_hash, joined_at)`,
`tasks(id, from_id, to_id, status, body, updated_at)` where `body` is the whole task as JSON, and
`files(id, name, size, mime, by_id, created_at)`.

Every route but `POST /join` needs `Authorization: Bearer <token>`. A token is 32 random bytes in
hex; the hub stores its SHA-256. Errors are `{ error: string }` with 400 (bad input), 401, 403 (not
your task, or a move the table forbids), 404, 409 (name taken).

| Route | Body | Returns |
| --- | --- | --- |
| `POST /join` | `{ invite, name, avatar }` | `{ token, person }` |
| `GET /me` | | `Person` |
| `PATCH /me` | `{ name?, avatar? }` | `Person` |
| `GET /people` | | `Person[]` |
| `POST /tasks` | `{ to, title, prompt, done, fileIds }` | `Task` |
| `GET /tasks` | | every task I sent or received, newest first |
| `GET /tasks/:id` | | `Task` |
| `POST /tasks/:id/revise` | `{ title, prompt, done, fileIds }` | `Task` |
| `POST /tasks/:id/withdraw` | | `Task` |
| `POST /tasks/:id/reject` | `{ reason }` | `Task` |
| `POST /tasks/:id/start` | `{ runPrompt }` | `Task` |
| `POST /tasks/:id/progress` | `{ needs, costUsd }` | `Task` |
| `POST /tasks/:id/finish` | `{ outcome: "done" \| "failed" \| "stopped", summary, proofs, costUsd, model }` | `Task` |
| `POST /files?name=<name>` | raw bytes, at most 25 MB | `FileRef` |
| `GET /files/:id` | | the bytes; allowed for the uploader and for both people of any task that lists the file in `files` or in `result.proofs` |
| `GET /events` | | server-sent events: `task` (the task, to its two people) and `person` (to everyone); a comment line every 25 s |

## 6. The desk

Home folder: `SPOT_HOME`, default `~/.spot`. Port `SPOT_PORT`, default 4510. Always `127.0.0.1`.

- `config.json`: `{ hubUrl, token }`.
- `desk.db`: `runs`, `run_log`, `asks`, `settings`.
- `tasks/<taskId>/in/`: the task's attachments, downloaded when a run or an ask starts.
- `tasks/<taskId>/out/`: files the agent hands back.
- `plugins/`: plugins dropped here are found at start.

The desk keeps the hub's people and tasks in memory: it loads them when it starts and whenever the
event stream reconnects (retry every 3 s), then follows `GET /events`.

### The desk's API (also the plugin API)

Errors are `{ error: string }`. All bodies are JSON unless noted.

| Route | Body | Returns |
| --- | --- | --- |
| `GET /api/state` | | `{ me: Person \| null, hub: { url: string \| null, connected: boolean }, people: Person[], signals: { inbox: number, dashboard: number, sent: number } }` |
| `POST /api/join` | `{ hubUrl, invite, name, avatar }` | the state |
| `PATCH /api/me` | `{ name?, avatar? }` | `Person` |
| `GET /api/tasks?box=inbox` | | tasks sent to me that are `waiting`, oldest first |
| `GET /api/tasks?box=sent` | | tasks I sent, except `withdrawn`, newest first |
| `GET /api/tasks/:id` | | `Task` |
| `POST /api/tasks` | `{ to, title, prompt, done, fileIds }` | `Task` |
| `POST /api/tasks/:id/revise` | `{ title, prompt, done, fileIds }` | `Task` |
| `POST /api/tasks/:id/withdraw` | | `Task` |
| `POST /api/tasks/:id/reject` | `{ reason }` | `Task` |
| `POST /api/tasks/:id/execute` | `{ prompt, folder, agent, model, permission }` | `Run` |
| `GET /api/runs` | | `Run[]`, newest first |
| `GET /api/runs/:id` | | `Run` |
| `GET /api/runs/:id/log?after=<seq>` | | `LogLine[]` |
| `POST /api/runs/:id/say` | `{ text }` | 204 |
| `POST /api/runs/:id/stop` | | `Run` |
| `POST /api/runs/:id/permit` | `{ allow: boolean }` | `Run` |
| `POST /api/runs/:id/check` | | `Run` (checks the proofs again now) |
| `POST /api/runs/:id/done` | | `Run` (the person declares it done by hand) |
| `GET /api/tasks/:id/ask` | | `AskLine[]` |
| `POST /api/tasks/:id/ask` | `{ text, folder }` | 204; the answer arrives as events |
| `POST /api/files?name=<name>` | raw bytes | `FileRef` (passed on to the hub) |
| `GET /api/files/:id` | | the bytes |
| `GET /api/settings` | | `Settings` |
| `PATCH /api/settings` | part of `Settings` | `Settings` |
| `GET /api/folders?under=<path>` | | `{ path, parent, folders: string[] }`: the folders inside `under` (default: the home folder), hidden ones left out, for the folder picker |
| `GET /api/agents` | | `{ id, name, ok, version, reason, models }[]` |
| `GET /api/plugins` | | `PluginInfo[]` |
| `POST /api/plugins` | `{ path }` | `PluginInfo` |
| `PATCH /api/plugins/:id` | `{ enabled }` | `PluginInfo` |
| `DELETE /api/plugins/:id` | | 204 |
| `GET /api/events` | | server-sent events: `state`, `task`, `run`, `log` (`{ runId, line }`), `ask` (`{ taskId, line }`), `plugins` |

```ts
type Permission = "ask" | "edits" | "full";
type RunState = "running" | "needs-input" | "needs-permission" | "needs-proof" | "done" | "failed" | "stopped";
type Run = {
  id: string; taskId: string; title: string; from: string;      // from: the sender's person id
  folder: string; agent: string; model: string | null; permission: Permission;
  state: RunState;
  question: string | null;                          // set in needs-input
  denied: { tool: string; input: string }[];        // set in needs-permission
  proofs: Proof[]; summary: string | null; error: string | null;
  costUsd: number | null; startedAt: string; endedAt: string | null;
};
type LogLine = { seq: number; at: string; kind: "agent" | "tool" | "me" | "note" | "ask" | "error"; text: string };
type AskLine = { seq: number; at: string; who: "me" | "agent"; text: string; open: boolean };  // open: still being written
type Settings = { agent: string; model: string | null; permission: Permission; folders: string[];
  plugins: { path: string; enabled: boolean }[] };
// defaults: agent "claude-code", model null, permission "edits", folders [], plugins []
type PluginInfo = { id: string; name: string; version: string; path: string; enabled: boolean;
  icon: string | null; view: string | null; error: string | null };   // icon and view are URLs under /plugins/<id>/
```

Signals: `inbox` = waiting tasks sent to me. `dashboard` = my runs in `needs-input`,
`needs-permission`, `needs-proof` or `failed`. `sent` = tasks I sent that are `rejected`.

The desk serves `apps/web/dist` at `/` when that folder exists, `/spot-client.js` (section 9) and
`/plugins/<id>/…` (a plugin's own files).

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
  | { type: "turn-end"; finalText: string; denied: { tool: string; input: string }[];
      costUsd: number | null; error: string | null };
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

`costUsd` in `turn-end` is the total for the session so far, not for the turn.

Adapters shipped: `claude-code` (Claude Code), `codex` (Codex) and `fake` (the scripted agent,
registered only when `SPOT_SCRIPTED_AGENT=1` or `SPOT_FAKE_AGENT=1`; the second also reads pull
requests from `<SPOT_HOME>/fake-pr-state`). Details are in the brief for unit S3; its marks, with
`[hold]` (S10), are in `docs/guide.md`. A mark may also be given as the run's model
(`"model": "hold"`), leaving the prompt as written (S11); its summary is The Definition of Done's
text.

### What the agent is told

The run's first message is built by `buildRunPrompt` in `@spot/core`:

```
# Task: <title>
From <sender's name>, sent through Spot.

<the prompt as the receiver left it; when empty: "No prompt was written. Work from the title and
The Definition of Done.">

## The Definition of Done
<text>
<one line for each proof:>
- A pull request must be open.            (pr-open)
- A pull request must be merged.          (pr-merged)
- A file must be handed back.             (file)
- A link must be given.                   (link)

## Attachments                            (only when there are some)
- <absolute path>

## How to finish
When The Definition of Done is met, end your last message with these lines:
SPOT: done
SUMMARY: <one or two sentences>
PR: <the pull request's address>          (when a pull request is asked for)
FILE: <path>                              (one line for each file handed back; put the files in <out folder>)
LINK: <address>                           (when a link is asked for)
If you cannot go on without the person, end with:
SPOT: ask
QUESTION: <what you need from them>
If the task cannot be done, end with:
SPOT: failed
REASON: <why>
```

`parseReport(finalText)` in `@spot/core` reads the **last** `SPOT:` line of the agent's final
message and the lines after it:
`{ kind: "done"; summary; prs: string[]; files: string[]; links: string[] } | { kind: "ask"; question } | { kind: "failed"; reason } | { kind: "none" }`.

### How a run moves

1. Execute: download attachments to `tasks/<id>/in/`, make `tasks/<id>/out/`, tell the hub `start`
   with the prompt, start the agent in the folder with `extraDirs` = the two task folders.
2. While it works: `text` and `tool` events become log lines; `say` writes a `me` line and calls
   `send`.
3. At `turn-end`, in this order:
   - `error` set: state `failed`, hub `finish failed`.
   - `denied` not empty: state `needs-permission`, hub `progress { needs: "permission" }`.
     `permit { allow: true }` starts the agent again (resume) with the denied tools added to
     `allow` and the message "You may use it now. Carry on."; `allow: false` resumes with
     "That was refused. Find another way, or say why you cannot."
   - report `ask`, or `none`: state `needs-input` with the question (for `none`, the final text);
     hub `progress { needs: "input" }`. `say` resumes the session.
   - report `failed`: state `failed`.
   - report `done`: check the proofs (below). All there: state `done`, hub `finish done` with the
     summary, proofs, cost and model. Something missing: state `needs-proof`, hub
     `progress { needs: "proof" }`.
4. `stop`: kill the agent, state `stopped`, hub `finish stopped`.
5. `say` on a run that is `failed`, `stopped`, `needs-input` or `needs-proof` resumes the agent's
   session with that text and puts the run back to `running` (the hub gets `start` again if the
   task had left `running`). `say` on a `done` run is refused.
6. `done` (by hand) is allowed in `needs-proof` and `needs-input`: the run becomes `done` with the
   proofs it has; the hub gets `finish done`.
7. When the desk starts and finds a run marked `running`, the agent is gone: the run becomes
   `needs-input` with the question "Spot was closed while this was running. Say something to carry on."

Cost is sent to the hub with every `progress` and `finish`.

### Proofs

For each kind The Definition of Done asks for:

- `pr-open`, `pr-merged`: the first `PR:` address. If it is a GitHub pull request address and `gh`
  is installed, `gh pr view <address> --json state` gives OPEN, MERGED or CLOSED. `pr-open` is met
  by OPEN or MERGED; `pr-merged` by MERGED. Without `gh`, or for another host, `pr-open` is met by
  any address and `pr-merged` is not met (the person uses "done by hand").
- `file`: every `FILE:` path that exists is uploaded to the hub; met when at least one was.
- `link`: met by the first `LINK:` address that starts with `http://` or `https://`.

While any run is in `needs-proof`, the desk checks its proofs again every two minutes, and at once
on `POST /api/runs/:id/check`. The checker is an object passed in (`checkPullRequest(address)`), so
tests give their own.

### Asking my agent about a task

`POST /api/tasks/:id/ask` runs the person's agent with permission `read` in the chosen folder. Its
first message is the task (title, prompt, The Definition of Done, attachment paths) followed by
"The person who received this task asks you about it. Answer them; change nothing." and the
question. Later questions resume the same session. The transcript is kept in `asks`.

## 8. The screens

Follow `design/mockup.html` and `design/tokens.css` (screens 18 to 28, drawn after the owner's
feedback of 2026-12-03, win where they differ from the earlier ones). The app's routes are
`#/inbox`, `#/dashboard`, `#/run/<id>`, `#/sent`, `#/settings`, `#/plugin/<id>`; it opens on
`#/inbox`, or on `#/settings` when the desk has not joined a hub.

**Rail.** As drawn: Inbox, Dashboard, Sent at the top; one tile for each plugin that has a view
below them; Settings at the bottom as the quiet tile. The tile of the screen you are on is mint.
The spot shows on Inbox when `signals.inbox > 0` (inside the gap of the icon, as in the sketch),
and at the top right corner of Dashboard and Sent when their signal is above zero. A spot beats
(the `beat` animation) for the first 10 seconds after its number goes up.

**The page area** keeps 14px from the window's edges, as the rail does. Inbox, Dashboard, Sent
and Settings each begin with one small bar across its top (`parts/Bar.tsx`): 52px high, as wide as
the page area (so it stays in place from screen to screen), `--panel` with a 2px `--line-dim` line,
radius `--r-tile`. At its left the
screen's name (title font, 24px); at its right the screen's controls. A run's screen and plugin
screens have no such bar.

**Inbox.** The bar: "Inbox" and, when anything waits, a small paper pill with the number. Under it
the panel, filling the page area down to 14px above the bottom (more cards than fit scroll inside
it), with one card (104px), as wide as the panel, for each waiting task, oldest first. A card has two lines: the edit icon on a paper tile (`state paper`), the title
and the sender's face and name; then The Definition of Done's text (one line, cut, ink at 80%), the
proofs it asks for as the task box's chips, a paperclip with the number of attachments when there
are any, and how long ago it was sent. Pressing a card opens the task box. With nothing waiting,
the panel holds one dashed card outline with the words "No tasks" (title font, 22px) over "Tasks
sent to you land here." (14px), both `--text-dim`.

**The task box.** The centre box over a shade; pressing the shade or Escape closes it. One
component, four uses:

| Use | Opened from | Title, prompt, Definition of Done | Buttons |
| --- | --- | --- | --- |
| receive | an inbox card | title and Definition of Done read-only; prompt can be edited | red ✕ (send back), the chips, green ▶ (run) |
| compose | "Send a task" on Sent's bar | the heading "Send a task" at the top left; all can be edited; a row of faces to choose who it is for | green ▶ (send); it is dull and does nothing until there is a receiver, a title and a Definition of Done |
| revise | a rejected card on Sent | all can be edited; the reason it came back is shown at the top on a red-edged slip | bin (withdraw) on the left, green ▶ (send again) |
| look | any other card on Sent | read-only; shows `runPrompt` when it differs from the prompt, and the result with its proofs when done | none (withdraw while it is `waiting`) |

- Attachments: the diamonds, with the file name under each. Pressing one opens it in a new tab. In
  compose and revise a dashed diamond with a `+` adds files (a file picker; dropping files on the
  box works too) and each diamond has a small ✕.
- The Definition of Done: the text, then the proof chips. In compose and revise the four chips are
  toggles: pull request open, pull request merged (choosing one clears the other), file, link.
- The chips between the buttons (receive): folder (opens the folder picker: the saved folders
  first, then browsing from the home folder; choosing a folder saves it), agent (cycles through
  the agents that are installed), permission (cycles lock = ask, pencil = edits, bolt = full), and
  ask (opens the ask panel). ▶ is dull until a folder is chosen.
- Send back: pressing ✕ swaps the prompt slot for a "Why?" slot and turns ▶ into a red send-back
  arrow that is dull until a reason is written; ✕ again goes back.
- The ask panel: a second box attached to the right edge of the task box, 360px wide, a well with
  the transcript and a field at the bottom. Each agent answer has a small "use" arrow that puts
  that answer into the prompt slot.

**Lanes and views (Dashboard and Sent).** The cards are sorted into lanes, always all shown. A lane
is an outline, not a surface (2px dashed `--line-dim`, radius `--r-card`, padding 12px); its head
is its name (title font, 16px, `--text-dim`), the count when it holds anything, and the orange
spot (10px) before "Needs you" and "Sent back" when they hold anything. An empty lane says "No
tasks". The bar's view switch (`parts/ViewSwitch.tsx`: three icon buttons joined as one sticker,
the chosen one mint) picks one of three views, kept for each screen in `localStorage`
(`spot.view.dashboard`, `spot.view.sent`), Large until chosen:

- *Large*: the lanes side by side, equal widths, filling the page area down to 14px above the
  bottom; a lane with more cards than fit scrolls inside itself. Too narrow for every lane to be
  250px wide, they wrap: two to a row (an odd last one across the row), or one, each at least
  160px high. A row is as tall as its fullest lane, the rows sharing whatever room is left, so a
  card is cut only when its lane holds more than the room under the bar: that lane is then as high
  as the room and scrolls inside, and the rows that do not fit scroll the page area. A card is as wide as its lane, with three lines: the state tile, the title (17px, two
  lines at most) and the face; what matters for its state (below; one line, ink at 80%); small
  chips with no outline (12px, ink at 70%): the person's name, for a run the agent's name, the
  cost as $0.00 when above zero, and how long ago ("now", "5 min", "2 h", "3 d"; from a run's
  start, a task's last change). The two names give way (cut with "…") when the card is narrow, so
  the cost and how long ago always show whole and no chip is cut through. Done cards are dimmed.
- *Thumbnails*: the same lanes; a card is a 76px square holding the state tile with the face over
  its lower right corner, no words; its `title` and name are the task's title.
- *List*: one list as wide as the page area; each lane is its head and its rows (an empty one, its
  head and a dashed row saying "No tasks"). A row is a 48px strip with columns in line down the
  whole list: the state tile (30px), the title, the second line, face and name, the agent (runs
  only), the cost, how long ago.

What matters, the second line: for a run, needs-input the question; needs-permission the tool and
input of the first thing refused; needs-proof "Waiting for proof"; running the last name of its
folder; done the summary; failed the error; stopped nothing. For a sent task, sent back the
reason; done the summary; failed the reason it failed; waiting, running and stopped The Definition
of Done's text. Pressing a card, square or row opens what a card opens.

**Dashboard.** The bar: "Dashboard" and the view switch. My runs, the latest of each task, in three
lanes: "Needs you" (needs-input, needs-permission, needs-proof), "Running", "Finished" (failed
and stopped first, then done; newest first within each). State tiles:

| State | Tile colour | Icon |
| --- | --- | --- |
| running | sky | the three hopping dots |
| needs-input | spot | message with a question mark |
| needs-permission | spot | key |
| needs-proof | spot | pull request (or paperclip, link) of the proof that is missing |
| failed | red | warning triangle |
| stopped | paper | filled square |
| done | mint | check |

**A run.** As drawn: back, state tile, title, folder chip, model chip, cost chip (coin and dollars
to two places; left out when the agent gives no cost), the sender's face, stop (while it can be
stopped). The log well follows the bottom unless the person has scrolled up. Line kinds: `agent`
plain, `tool` dim with a `›`, `me` as the orange slip, `ask` as the cream slip, `note` dim italic,
`error` red. In `needs-permission` a cream slip lists what was refused with ✓ (allow) and ✕
(refuse) buttons. On the right: The Definition of Done with one row for each proof (yellow tile
while missing, mint when met; a met pull request or link opens in a new tab; "check again" and
"done by hand" as icon buttons while in `needs-proof`), then the prompt that was run, then the
summary when done. The field at the bottom sends with the button or with Enter (Shift+Enter makes
a new line); it is hidden on a `done` run.

**Sent.** The bar: "Sent", the view switch, then a mint sticker button with the plus and the words
"Send a task" (title font, 16px), which opens the task box to write a new task. My sent tasks,
newest first, in four lanes: "Sent back" (rejected), "Waiting", "Running", "Finished" (failed and
stopped first, then done), each with a state tile, the title and the receiver's face:

| Status | Tile colour | Icon |
| --- | --- | --- |
| waiting | yellow | hourglass |
| rejected | red | arrow turning back |
| running | sky | the hopping dots (with a small spot on the tile when `needs` is set) |
| done | mint | check (card dimmed) |
| failed, stopped | red, paper | warning triangle, filled square |

**Settings.** The bar: "Settings". Under it the wells, each with a small title in the title font,
filling the page area's width: in three columns from a page area of 1300px (You and Hub; Agent;
Folders and Plugins), in two from 860px (You, Hub and Agent; Folders and Plugins); narrower, one
column of 520px at most, centred (as is the Hub well alone, before joining):
- *You*: the face (large), the name field, seven colour dots, a dice button that draws a new face.
- *Hub*: the address, a dot (mint when connected, red when not). Before joining: address, invite
  and name fields and a join button.
- *Agent*: a tile for each agent (dimmed with the reason when not installed), the model (a
  select; "default" first), the permission (the three icons).
- *Folders*: the saved folders, each with a ✕, and a `+` that opens the folder picker.
- *Plugins*: each plugin with its icon, name, an on/off switch and a ✕; a field and `+` to add one
  by its folder path; a plugin that failed to load shows its error in red.

**Faces.** `avatarSvg(avatar)` in `@spot/core` returns the inside of a 40×40 SVG, the same for the
same seed, so everyone sees the same face for a person:

- A seeded generator: `mulberry32(fnv1a(seed))`.
- Stroke: one of `#16131f`, `#1971c2`, `#f08c00`, `#6741d9`; width 2.2; round caps and joins; no fill.
- 30% of seeds draw a smile: a mouth curve from about (12,23) to (28,22) bowing down 4 to 8, two
  eyes of radius 1.8 at about (15,15) and (25,14), and for 35% of those one eye is a short stroke.
- The rest draw a scribble: 6 to 8 points around (20,21), point *i* at angle
  `i / n × 2π × 1.6 + random × 0.8` and distance `5 + random × 10`, joined as one smooth open curve
  (Catmull-Rom through the points, written as cubic Béziers); 45% of those add one filled dot of
  radius 2.6 in the upper half, 11 to 14 from the centre.

The face sits in a circle filled with the avatar's colour token, with the ink edge. A new person's
seed is their name; their colour is picked from the seven by the same hash.

**Icons.** The four rail icons are `design/icons/*.svg`, used as they are. Every other icon comes
from `@tabler/icons-react` at `stroke={2.4}`:

| Use | Icon |
| --- | --- |
| open a task | `IconEdit` |
| send back, refuse, remove | `IconX` |
| run, send | `IconPlayerPlayFilled` |
| send back (confirm) | `IconArrowBackUp` |
| withdraw | `IconTrash` |
| say | `IconArrowUp` |
| stop | `IconPlayerStopFilled` |
| back | `IconArrowLeft` |
| add | `IconPlus` |
| folder | `IconFolder` |
| agent, model | `IconRobot` |
| cost | `IconCoin` |
| ask my agent | `IconMessageQuestion` |
| use this answer | `IconArrowBarToLeft` |
| permission: ask, edits, full | `IconLock`, `IconPencil`, `IconBolt` |
| proof: pull request open, merged, file, link | `IconGitPullRequest`, `IconGitMerge`, `IconPaperclip`, `IconLink` |
| check, allow | `IconCheck` |
| check again | `IconRefresh` |
| waiting | `IconHourglassEmpty` |
| failed | `IconAlertTriangle` |
| needs permission | `IconKey` |
| new face | `IconDice5` |
| a plugin with no icon | `IconPuzzle` |
| view: Large, Thumbnails, List | `IconLayoutGrid`, `IconGridDots`, `IconListDetails` |

## 9. Plugins

A plugin is a folder with `spot-plugin.json`:

```json
{ "id": "tally", "name": "Tally", "version": "0.1.0",
  "icon": "icon.svg", "view": "view/index.html", "main": "main.js" }
```

`id` is lowercase letters, digits and dashes. `icon`, `view` and `main` are each optional.

- `view`: the plugin gets a rail tile (its `icon`, or the puzzle piece) and a screen: an iframe on
  `/plugins/<id>/<view>` filling the main area. The page is served by the desk, so it can call the
  whole desk API. `/spot-client.js` is a small module that wraps it:
  `import { spot } from "/spot-client.js"` then `spot.get(path)`, `spot.post(path, body)`,
  `spot.patch(path, body)`, `spot.del(path)`, `spot.on(event, fn)` (the event stream), and
  `spot.tokens` (the address of the tokens stylesheet, so a plugin can look like Spot).
- `main`: an ES module the desk imports when it starts and when the plugin is switched on. It
  exports `activate(spot)` and may export `deactivate()`. Here `spot` is:
  - `spot.api(method, path, body)`: the desk API, called in-process, same routes and results.
  - `spot.on(event, fn)`: the same events the screens get. Returns a function that stops it.
  - `spot.agents.list()`, `spot.agents.start(options)`: the adapters themselves (section 7).
  - `spot.agents.register(adapter)`: add an agent of the plugin's own; it shows up in Settings.
  - `spot.route(method, path, handler)`: add a route at `/plugins/<id>/api/<path>`.
  - `spot.home`: a folder of the plugin's own for its data (`<SPOT_HOME>/plugin-data/<id>`).
  - `spot.log(text)`.

Plugins are found in `<SPOT_HOME>/plugins/*/` and at the paths in `Settings.plugins`. They run with
the person's own rights, like an editor extension: `docs/plugins.md` says so in its first lines.
A plugin that throws while loading is listed with its error and does not stop the desk.

The example, `plugins/tally`: a view that shows, for each person, how many tasks they sent me and
what my runs for them cost, and a `main` that adds the route `GET /plugins/tally/api/totals` the
view reads.

## 10. Running it

- `pnpm hub`: the hub. `pnpm desk`: a desk. `pnpm dev`: hub, desk and the Vite server (4520,
  passing `/api`, `/plugins` and `/spot-client.js` on to the desk).
- `pnpm demo`: builds the web app, then starts one hub and two desks with homes under
  `.spot-dev/` (ports 4500, 4510, 4511), joined as Ash and Bob. Each start begins from fresh homes
  (it deletes `.spot-dev/hub`, `ash` and `bob`, nothing else) and fills them with examples
  (`tools/examples.mjs`): Priya and Mo join the hub; Ash has tasks waiting, a run in every state
  and Sent in every status; Bob has runs, Sent and a task waiting. The examples run with the
  scripted agent (`SPOT_SCRIPTED_AGENT=1`) in small projects in `.spot-dev/work/`, and nothing goes
  outside 127.0.0.1; each desk's own agent stays Claude Code, so a task the person runs uses the
  real agent. `--keep` keeps the last homes and adds nothing; `--empty` starts fresh with nothing
  in them; `--fake` makes the scripted agent each desk's agent. Since S11 Bob's desk holds every
  state too (a run in each state, Sent in each status), both desks have the three work folders
  saved, and the examples' prompts carry no mark (it goes as the run's model).
- Tests (`pnpm test:e2e`) start a hub and two desks of their own (not the demo) on ports 4501,
  4512 and 4513 with temporary homes and the scripted agent.

## 11. Decisions made without the owner

The owner asked for the plan to be written and run overnight, so these were decided for them.
Each can be overruled.

1. A hub and a desk, rather than one hosted app: the receiver's agent must run on the receiver's
   machine, with their folders and their plugins.
2. Spot drives the agent the person already has (Claude Code, Codex) through its command line. It
   holds no model keys of its own.
3. The receiver chooses the folder the task runs in. The sender can only name it in the prompt.
4. The receiver's edited prompt is kept (`runPrompt`) and the sender can read it.
5. The Definition of Done is given to the agent as its finishing rule, and its proofs are checked
   by Spot before a task counts as done. A missing proof holds the task at "needs you".
6. Permissions are settled between turns (the agent stops, the person allows or refuses, the
   agent carries on), not in the middle of a tool call.
7. A plugin is trusted code with the whole API and the agents, as asked. There is no sandbox.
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
