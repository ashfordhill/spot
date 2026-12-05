# Handoff

Newest entry last. Add your own at the end; don't edit earlier ones.

## 2026-12-02 · Plan and look (planner)

- The repository starts with the owner's sketch (`.docs/visual/2026-12-02-first-sketch.png`), the
  design (`docs/plan/design.md`), the look (`design/tokens.css`, `design/icons/`,
  `design/mockup.html`) and nine unit briefs (`docs/plan/units/`). No code yet.
- `design/mockup.html` was opened in headless Chromium and looked at; nothing else was run.
- `tools/run-plan.sh` runs the units one after another, each with a fresh agent.
- The design's decisions were made without the owner (they asked for an overnight run). They are
  listed at the end of `docs/plan/design.md` for the owner to overrule.

## 2026-12-02 · S1: the workspace, @spot/core and the hub

What changed
- The pnpm workspace: root `package.json` (scripts `hub`, `lint`, `format`, `typecheck`, `test`,
  `check`), `pnpm-workspace.yaml`, `.nvmrc`, `tooling/` in Munkee's shape. No dependencies beyond
  the design's list: zod (core, hub), fastify and tsx (hub).
- `packages/core` (`@spot/core`): `schemas.ts` (every type of sections 4 and 6 and the hub's request
  bodies; each schema and its type share a name, so `Task` is both), `machine.ts` (`allowed`,
  `apply`, `ForbiddenMove`), `report.ts` (`buildRunPrompt`, `parseReport`), `avatar.ts`
  (`avatarSvg`, `defaultAvatar`, and the `fnv1a`/`mulberry32` they use).
- `apps/hub` (`@spot/hub`): section 5. `app.ts` (`buildHub`, `readInvite`, `HttpError`,
  `MAX_FILE_BYTES`), `store.ts` (`node:sqlite`), `events.ts` (the stream), `main.ts`.
- `docs/guide.md` begins with the hub. The faces are in the visual record.

How it was checked
- `pnpm check`: Biome clean, both type checks, 193 unit tests (core 165, hub 28).
- A fresh `git clone` into /tmp: `pnpm install --frozen-lockfile` and `pnpm check` pass.
- `SPOT_HUB_HOME=/tmp/… pnpm hub` started on 4500 and printed the invite; with curl: two people
  joined, a file was uploaded, a task sent with it, read back by the receiver (task, list, file),
  a wrong invite gave 403, a name in another case 409, no token 401, and the event stream showed a
  `person` event. Stopped with SIGINT; the port was freed.
- 32 faces drawn in headless Chromium and looked at (`.docs/visual/2026-12-02-faces.png`).

Decided here (the design says nothing)
- `allowed(task, …)` takes `null` for `send`: anyone may send a new task; a task that exists can
  never be sent. `apply`'s send input carries the new id, so `apply` stays pure.
- Event texts: `rejected` holds the reason; `failed` and `stopped` hold the finish `summary`; the
  rest are "". A failed or stopped task keeps `result: null`.
- Names, titles, The Definition of Done's text and reasons are trimmed, so blank counts as empty.
  Prompts are kept as written.
- Bodies: `POST /join` may leave out `avatar` (the hub uses `defaultAvatar(name)`); `prompt`
  defaults to "" and `fileIds` to [] (at most 100, repeats dropped); `progress.costUsd` defaults to
  null; `finish` defaults `summary` "", `proofs` [], `costUsd` and `model` null. An empty JSON body
  counts as no body, so `withdraw` needs none.
- On a move the hub answers 404 (not your task), then 403 (the table), then 400 (the body).
- A `file` proof in `finish` with a value must be a file the receiver uploaded (400 otherwise), so
  a receiver cannot open someone else's file to the sender through a proof.
- Files: the name is 1..255 characters with no slashes; `mime` is the upload's `content-type`, or
  `application/octet-stream`; any content type, JSON included, is stored as raw bytes. A download
  is sent `inline` with `nosniff` and `content-security-policy: sandbox`. An unknown file id is
  404; a file that exists and is not yours is 403.
- `GET /tasks` is newest first by `createdAt`; `GET /people` is in joining order.
- The invite is 16 hex characters, kept in `hub.json` (mode 600). `SPOT_INVITE` is never written.
- The event stream opens with a `: connected` comment and sends `: ping` every 25 s.
- `buildRunPrompt`: the `PR:` line is there only when a pull request is asked for, `FILE:` only for
  a file, `LINK:` only for a link. The `FILE:` line keeps "(one line for each file handed back; put
  the files in <out folder>)" on it, as the agent needs to know where. The prompt is trimmed; the
  text has no trailing newline.
- `parseReport`: the `SPOT:` word is read without regard to case; the first `SUMMARY`, `QUESTION`
  and `REASON` and every `PR`, `FILE` and `LINK` count; a field missing is "".
- `avatarSvg` wraps the strokes in `<g fill="none" stroke=… stroke-width="2.2" round caps>`. The
  smile's mouth is a quadratic (`Q`) whose middle is `bow` below its ends; "about" means ±1; which
  eye becomes a stroke is random; the scribble is `M` and `C` only; the dot is measured from
  (20,20). Numbers have two places at most.

For the next person
- `buildHub({ home })` never reads the environment (only `main.ts` does), so tests cannot touch
  `~/.spot-hub`. The hub tests' fetch-based reader of the event stream (`readUntil` in
  `apps/hub/src/app.test.ts`) can be copied for the desk.
- For a client's types, use `z.input<typeof SendBody>` (fields with defaults may be left out).
- `pnpm test` runs every `apps/*` and `packages/*` folder as a Vitest project; each needs its own
  `vitest.config.ts`.
- `ss -ltnp | grep -E ':45[0-9][0-9]'` also matches a Codex process on 45483 on this machine; it
  is not Spot's.

## 2026-12-02 · S2: the desk, without agents and plugins

What changed
- `apps/desk` (`@spot/desk`), design section 6 less runs, ask, agents and plugins: `app.ts`
  (`buildDesk({ home, webDist?, hubRetryMs?, log? })`), `main.ts`, `config.ts`, `store.ts`
  (`desk.db` with `runs`, `run_log`, `asks`, `settings`), `hub-client.ts` (`HubClient`, `HubLink`,
  `readEvents`), `events.ts`, and three helpers: `mirror.ts` (people and tasks in memory),
  `folders.ts`, `static.ts`. Routes: state, join, me, tasks (inbox, sent, one, send, revise,
  withdraw, reject), files (both), settings (both), folders, events.
- `@spot/core`: `Signals`, `DeskState`, `DeskJoinBody`, `SettingsPatch`, `FolderList`,
  `DeskEventName`.
- Fixed in the hub (S1), with a test: `hub.close()` could hang for 72 s (Fastify's keep-alive)
  when a desk's request was still being answered as it began; a test run caught it. Both servers
  now use `forceCloseConnections: true`. The hub also exports its app (the desk's tests use
  `buildHub`) and has a `dev` script.
- Root scripts `desk` and `dev` (`pnpm --parallel` over the hub's and desk's `dev`, i.e.
  `tsx watch`, as in Munkee). No new dependency; `@spot/hub` is a dev dependency of the desk.
- `docs/guide.md`: the desk, its variables, joining and using it with curl. `docs/plugins.md` is
  new: the trust warning and the desk API as it is now.

How it was checked
- `pnpm check`: Biome clean, type checks, 212 tests (core 165, hub 29, desk 18); the desk's suite
  passed three runs in a row.
- By hand, a hub on 4500 and desks on 4510 (Ash) and 4511 (Bob), homes under /tmp, all with curl:
  joined; a task sent, sent back with a reason (Ash's sent box: rejected, the reason in its
  events, `signals.sent` 1) and revised (back in Bob's inbox), seen from both desks; Bob's event
  stream had 3 `task` and 3 `state` events. A file through both desks with the same bytes (403
  before a task listed it). A foreign `Host` or `Origin`: 403. The hub stopped (SIGINT, 5 ms):
  both desks `connected: false`, a send 502; started again: a task sent at once reached Bob's
  inbox. Bob's desk started while the hub was down: still Bob, connected once the hub was back.
  `config.json` is mode 600. `pnpm dev` started both, a join worked. Everything was stopped.
- No web app yet: no e2e, no web build, nothing to look at in a browser.

Decided here (the design says nothing)
- `config.json` is `{ hubUrl, token, me }`: `me` (the person as last seen) lets a desk started
  while the hub is away still know who it is, instead of showing the join screen.
- `POST /api/join` works once (`409 already joined` after); to change hubs, use another home.
  `hubUrl` must be http(s); a trailing slash is dropped. `avatar` may be left out, as on the hub.
- `GET /api/tasks` with no `box` gives every task I sent or received, newest first (the tally
  plugin needs more than waiting tasks); another `box` is 400. `GET /api/tasks/:id` reads memory,
  then asks the hub.
- Bodies are checked with core's schemas before going to the hub. The hub's errors are passed on
  with their status; a hub that cannot be reached or takes over 15 s (files: no limit) is 502.
- The desk refuses (403) any request whose `Host` or `Origin` is not `127.0.0.1`, `localhost` or
  `[::1]` (any port): binding to 127.0.0.1 alone does not stop a web page elsewhere (DNS
  rebinding, cross-site posts) from driving the desk, and from S3 on the desk runs agents.
- `state` is sent only when it differs from the last one sent; `task` only when the task changed,
  so a move's own answer and the hub's echo of it are told once. A late, older copy of a task
  (`updatedAt` earlier) is ignored. The stream sends nothing on connect: open it, then read
  `GET /api/state` and the boxes.
- The link opens the hub's `/events` first, then loads people and tasks, so nothing in between is
  missed. Nothing on the stream for 60 s (the hub pings every 25 s) counts as lost.
- Settings: one row a key, the value as JSON; a stored value that no longer fits falls back to
  the default. The patch is strict; `model` may be null; each folder must be absolute and exist,
  and is normalised, repeats dropped; `plugins` is taken as a plain value for S6.
- Folders: names, not paths; `localeCompare` order; a link to a folder counts; a relative
  `under` is read from the home folder; an unreadable folder is 400.
- Downloads are read whole (25 MB at most) and then answered, with the hub's content type,
  length, disposition, `nosniff` and `sandbox` headers.
- Screens: any GET or HEAD outside `/api` and `/plugins` gets the file or index.html; a path that
  leaves the folder (symbolic links included) is 403; `no-cache` on everything; the folder is
  looked at on each request, so building the web app after starting the desk works. Without it,
  `/` is 404.
- Tables for S3: `runs(id, task_id, state, session, body, started_at)` with the `Run` as JSON in
  `body`; `run_log(run_id, seq, at, kind, text)`; `asks(task_id, seq, at, who, text, open,
  session)`. Nothing writes them yet, so S3 may change them freely.

For the next person
- S3: `signals.dashboard` is 0 in `state()` in `app.ts`, marked. In `buildDesk`, `hub()` gives a
  `HubClient` (it has `start`, `progress`, `finish`), `took(task)` keeps a hub answer and tells the
  screens, `events.emit("run" | "log" | "ask", data)` sends on the stream, and `events.on(fn)`
  hears every event in-process (for S6's `spot.on`).
- The desk tests (`apps/desk/src/app.test.ts`) have `joined(name)`, `send`, `box`, `eventually`
  (polls for 2 s) and `rawGet`. Give desks a small `hubRetryMs`. `app.inject` tidies `/../` out
  of a path, so path-leaving tests need `rawGet` over a real socket.
- `pnpm dev` runs each package's `dev` script; S4 adds `--filter @spot/web` to it.

## 2026-12-02 · S3: agents and runs

What changed
- `apps/desk/src/agents/`: `types.ts` (design section 7), `registry.ts` (`AgentRegistry`,
  `builtInAgents`), `fake.ts` (the scripted agent, as the brief has it), `claude-code.ts`,
  `codex.ts`, and two helpers: `process.ts` (start a command, read it a line at a time, SIGTERM
  then SIGKILL after 3 s) and `channel.ts` (the async queue a session's `events` is).
- `runs.ts` (`Runs`: execute, say, stop, permit, check, done; the restart rule; the two-minute
  proof check; telling the hub), `proofs.ts` (`checkProofs`, `ghChecker`, `fileChecker`),
  `ask.ts` (`Asks`). `store.ts` writes `runs` (new column `memo`), `run_log` and `asks` (new
  columns `agent`, `folder`); missing columns are added to an older `desk.db` when it opens.
- `app.ts`: `buildDesk` options `agents` and `proofs`; routes execute, runs (all), ask (both),
  agents; `signals.dashboard`; runs the hub missed are told again when the link is back; agents
  are stopped when the desk closes.
- `@spot/core`: `ExecuteBody`, `SayBody`, `PermitBody`, `AskBody`, `AgentInfo`,
  `buildAskPrompt`, `askLead`.
- `docs/guide.md`: agents, the three permissions for each, speaking mid-turn, proofs, the scripted
  agent, a run by hand, what was tried. `docs/plugins.md`: the new routes and events.
- No new dependency.

How it was checked
- `pnpm check`: Biome clean, type checks, 247 tests (core 167, hub 29, desk 51: runs and asking
  through a real hub and desks with the scripted agent, every case the brief lists; the adapters'
  parsers on lines recorded in the trials; their process handling against a stand-in command).
  The desk's suite passed five runs in a row.
- The trials, through the desk's API (a hub on 4500, one desk on 4510, tasks sent to myself, a
  new git repository under /tmp, model `haiku`; written up in `docs/guide.md`):
  (a) Claude Code, full: done in 4 s, $0.0033, `hello.txt` holds "spot", model
  `claude-haiku-5-5`. Its sign-in works with every `CLAUDE*` variable removed: none is kept.
  (b) Claude Code, ask, `git status`: done with no refusal. Claude Code counts `git status` as
  read-only (`permission_decision: subcommandResults`) and allows it even in `manual` mode.
  (c) Claude Code, ask, `sleep 15 && date > when.txt`: refused at once, listed as `denied`, run
  `needs-permission`; allowed (resumed with `--allowedTools Bash`); a `say` during the sleep was
  taken into the same turn (repeated back after the tool's result, one `result`,
  `queued_turn_count` 0) and answered. So `send` is not held for Claude Code. The cost after the
  resume was the session's total (0.00312623 + 0.00182497 = 0.0049512).
  (d) Ask (plan mode): answered from the repository, changed nothing. Plan mode answered with
  `claude-sonnet-5-5` although `haiku` was asked, so it cost $0.066.
  Codex (a), full, its default model: done in 13 s, the file there, no cost.
- By hand with `SPOT_FAKE_AGENT=1 pnpm desk`: `[ask]` → needs-input (dashboard signal 1) → say
  → needs-proof (pr-merged, OPEN) → `MERGED` in `fake-pr-state` → check → done, $0.02.
- Nothing visible changed: no screens yet.

Decided here (the design says nothing, or the installed command differs)
- Claude Code: "ask" is `--permission-mode manual` (2.1.332 lists `manual`, not `default`; its
  init line reports it as `default`). Added `--permission-prompts none` (anything that would ask is
  refused and listed, never left waiting) and `--replay-user-messages`: a `result` ends the turn
  when no turn is queued and every message sent was repeated back (or each had its own result),
  with a 30 s fallback. `bypassPermissions` needed no other flag.
- Codex: `codex exec --json --skip-git-repo-check --sandbox … [--add-dir …] -`, the message on its
  input. `exec resume` has no `--sandbox` or `--add-dir`, so a resume passes
  `-c sandbox_mode=…` and `-c sandbox_workspace_write.writable_roots=[…]`. `--add-dir` only for
  workspace-write. `send` is held and the session resumed inside the same `AgentSession`, so the
  run sees one `turn-end`. Its models come from `~/.codex/models_cache.json`: `codex debug models`
  goes to the network.
- Tool lines are `<Tool> <what>`: Bash's command on one line, cut at 300; Read, Edit, Write the
  path; others JSON cut at 120. Codex's `/bin/bash -lc '…'` is unwrapped. A helper agent's own
  steps (`parent_tool_use_id` set) are left out.
- `execute`: `agent`, `model`, `permission` may be left out (the settings'); `folder` must be
  absolute. Checks in this order: task (404), `start` allowed (403), folder (400), agent (400).
  `runPrompt` is the prompt in the body, not the whole first message. `ask` takes `agent` and
  `model` too.
- `Run.model` becomes the model the agent names (`claude-haiku-5-5`, `fake-1`); the chosen one is
  kept for resuming.
- The hub is told by comparing the run with the task: start again if the task left running,
  `progress` when `needs` or the cost differ (needs null when running again), `finish` when the
  run ended (summary: done → the summary, failed → the reason, stopped → ""). Only the latest run
  of a task speaks for it. A failed call is an `error` line and is tried again when the link is
  back. say, stop, permit, check and done answer once the hub has been told.
- `say` in needs-permission also carries the session on (the tools stay refused). On a failed or
  stopped run that is not the task's latest: 409; on a task that cannot start: 403. A run with no
  session (the agent never gave one) starts again with the whole first message and the text.
- Log kinds: `note` for what Spot did (Refused: …, Allowed: …, Stopped., Done by hand., Handed
  back: …, Waiting for a proof: …, the restart sentence), `ask` for the agent's question (for a
  report of `none`, its final text), `error` for errors and reasons for failing.
- Done by hand: the report's summary, or "Done by hand."; every proof sent with its `ok`.
- A file is handed back only from inside the run's folder or `tasks/<id>/out/` (real paths): a
  prompt could otherwise lead the agent to hand any file of the receiver's to the sender. Others
  are noted in the log. Proofs met once are kept on a re-check, so nothing is uploaded twice.
- Two attachments of one name: the later is prefixed with the first 8 characters of its id.
- `signals.dashboard`: the latest run of each task in a needs-* state, or failed unless the task
  has since been sent back.
- Asks: the agent's line is open and grows as its words arrive (joined by blank lines), then
  holds the final text. A later question carries the session on only with the same agent and
  folder. 409 while answering; lines left open are closed when the desk starts.
- Closing the desk stops its agents and leaves runs as they are, so a run that was going is
  needs-input at the next start.
- The scripted agent reads proof lines from the session's first message, says "Heard: …" for a
  `send` in any turn, and treats a session it never saw (after a restart) as a later turn.

For the next person
- S4/S5: the run screen reads `Run`, `GET /api/runs/:id/log?after=` and the `run` and `log`
  events; `needs-permission` shows `run.denied` with permit ✓/✕; the proofs come from `run.proofs`
  with `ok`; the ask panel reads `AskLine.open`. Chips: `GET /api/agents` (`ok`, `models`).
- e2e: start desks with `SPOT_FAKE_AGENT=1` (and `SPOT_FAKE_DELAY`); a merged pull request is
  `MERGED` in `<SPOT_HOME>/fake-pr-state`.
- Not tried with a real agent: Claude Code in `edits`; Codex in `ask` and `edits`, Codex resumes
  and a `say` to Codex (tested only against the stand-in).
- An agent started in a folder that does not exist reports ENOENT for the command itself; execute
  and ask check the folder first.
- The adapters take their command's path (`claudeCode(path)`, `codex(path)`), which is how the
  tests use a stand-in.

## 2026-12-02 · S4: the screens, part one (shell, inbox, task box, Sent)

What changed
- `apps/web` (`@spot/web`): Vite and React, plain CSS. `theme/tokens.css` (a copy of
  `design/tokens.css`), `theme/app.css` (the mock's rules and numbers, then the parts the mock
  did not have), `icons/` (`design/icons/*.svg` copied; `icons/index.tsx` makes each a component,
  the file's own `<svg>` attributes and inside unchanged), `api.ts`, `store.ts` (zustand),
  `App.tsx` (the hash routes), `shell/Rail.tsx`, `parts/` (Face and Who, Card, StateTile with
  TaskTile and Dots, Chip, RoundButton, Box, Slot, Diamond and AddDiamond, FolderPicker, and two
  small ones: `I` for Tabler icons at stroke 2.4, Slip), `inbox/Inbox.tsx`, `taskbox/TaskBox.tsx`
  (receive, compose, look), `sent/Sent.tsx`, `settings/Join.tsx`. `#/dashboard`, `#/run/<id>` and
  `#/plugin/<id>` show an empty main area.
- `tools/demo.mjs`; root scripts `demo`, `test:e2e`, and `dev` now runs the Vite server too.
  `tooling/playwright.config.ts`, `apps/web/e2e/` (global setup and teardown, three specs).
- `design/mockup.html`: screens 6 to 9 (compose; sending back; the folder picker; nothing waiting
  and joining) with their rules, for what this unit built that the mock did not show.
- `tooling/biome.config.json`: the copies `apps/web/src/theme/tokens.css` and
  `apps/web/src/icons/*.svg` are left out (Biome would reformat or lint them and they must stay
  identical to `design/`); `noDescendingSpecificity` is off for CSS (it flagged ordinary
  component rules).
- `docs/guide.md`: `pnpm demo` and `.spot-dev/`, `pnpm dev` with the Vite server, the e2e and
  the build under Checks. `docs/plugins.md` unchanged: the screens use only routes it lists.
- Dependencies, all from the design's list: react, react-dom, zustand, @tabler/icons-react, the
  three fontsource packages, vite, @vitejs/plugin-react, @testing-library/react, jsdom, @types/react,
  @types/react-dom; @playwright/test at the root; @types/node in the web app (vite config, e2e).

How it was checked
- `pnpm check`: Biome clean, type checks, 272 tests (web 26: the copies of design/, the rail's
  spots and beat, compose's dull ▶ and the request, open/merged, attaching and dropping files,
  send back, run with a chosen folder, the store's events, routes, the app on the stream).
- `pnpm test:e2e`: the three specs of the brief, by mouse, passed on four runs in a row (about
  5 s each); the demo, hub and desks stop and the temporary folder is removed.
  Playwright's Chromium starts here without Docker.
- `pnpm --filter @spot/web build`.
- By mouse in Chromium against `pnpm demo --fake`, seeded with three senders and one sent task in
  each status: the inbox, the task box, the folder picker, send back, compose with files, Sent,
  the read-only box, the empty inbox, joining (a wrong invite shows the hub's error, then a right
  one opens the inbox). The Vite server at 4520 passes the API and the event stream on.
  `pnpm dev` started hub, desk and Vite and stopped. SIGINT to the demo stops all three servers.
- Measured against the mock in the same browser: rail, tiles, dot, panel, cards, faces, the box
  (560×677 in both), slots, captions, diamonds, chips, round buttons, the grid, cards and state
  tiles have the same sizes, borders, radii and shadows. Screenshots are in the visual record.

Decided here (the design says nothing)
- Fonts: the mock's own Lilita file is hinted and draws wider at small sizes ("Attachments" at
  14px is 89px in the mock, 76px with fontsource's file). The app uses fontsource's file, as the
  brief says, at the mock's sizes, with no letter-spacing of its own.
- Cards are buttons and rail tiles are links, so titles are spans (`.task .title`,
  `.run .title`), not h3/h4. Long titles: one line with an ellipsis in the inbox, two lines on a
  grid card. Names under faces are cut with an ellipsis.
- The spot does not beat for the number the rail first shows (a reload does not beat), only when
  it goes up after; it stops if the number goes down.
- Receive: no folder is chosen when the box opens. The agent is the saved one when installed,
  else the first installed; the chip cycles through installed agents and is dull only with none.
  The model is left out (the desk's saved one) when the agent is the saved one, and null for
  another agent. In send-back mode the chips are hidden. Labels: ✕ "Send back" (then "Keep it"),
  the arrow "Send it back", ▶ "Run" or "Send".
- The Attachments slot is left out when there are none (receive, look); look shows the prompt
  slot only when there is a prompt.
- Compose: the word "to" before the faces, as "from" in receive; the chosen face sits on a mint
  tile, as the rail's tile of the screen you are on. The title is a slot captioned "Title". Proof
  chips: pull requests with "open" and "merged", file and link as icons alone; chosen ones sky.
  Proofs are sent in the chips' order. A file uploads as soon as it is added; ▶ stays dull while
  one is on its way; a failed upload drops its diamond and says why.
- What went wrong is said in the box on a paper slip with a red edge (`.slip.bad`).
- Folder picker: home is written `~`; a saved folder is chosen at once; a browsed one is gone into,
  and ✓ chooses the folder being shown; the list is 260px tall whatever it holds, so ✓ does not
  move; its shade is lighter than the task box's.
- Before joining, every route leads to `#/settings`. Once joined, until S6, `#/settings` shows
  the hub's address and my name.
- The empty inbox's dimmed spot is `design/icons/spot.svg` at 35%. No favicon: the only icon that
  would fit is the spot, and it means "needs you".
- A rejected task's tile is named "sent back".
- The store remembers when each task it has seen was updated, so an older copy (a load racing an
  event) is let go.
- Boxes are put at the end of the page (a portal): the task box's transform would otherwise hold
  the folder picker's fixed shade inside it. Escape closes the top box only.
- demo.mjs: homes `<home>/hub`, `ash`, `bob`, kept between runs; it joins only desks that have not
  joined; `--fake` also sets each desk's agent setting to `fake` (Claude Code is installed here
  and must not be run by a test), and without it a desk left on `fake` goes back to
  `claude-code`. Children run as `node --import tsx`, so a signal reaches the server itself.
- E2E: the demo and its desks get a temporary `HOME` holding `projects/feed-service`, so the
  picker browses the same folders on every machine and never the person's own. One worker; the
  specs run in order and share the desks.

For the next person
- S5: reuse StateTile (tones `going`, `you`, `bad`, `ok`, `wait`, `paper`) and Dots, Card
  `kind="run"`, Slip, Chip, RoundButton and Box. TaskBox has `compose`, `receive` and `look`; add
  `revise` and finish `look` (withdraw, "Prompt as run", the result). Sent opens `look` for every
  card, rejected ones too. The ask chip is in Receive, dull. The small spot on a running Sent tile
  is not done. The store holds no runs; App.tsx renders nothing for `dashboard` and `run`.
- E2E: `compose()` and `spotOn()` in `apps/web/e2e/tasks.spec.ts`; the addresses in
  `e2e/desks.ts`; `SPOT_E2E_BASE` is the temporary folder (it holds `limits.txt` and `home/`).
- Unit tests: `fakeDesk(answers)` and the people and task makers in `src/testing.ts`;
  `FakeEventSource.last.emit(name, data)` speaks for the desk's stream (`src/test-setup.ts`).
- S6: `settings/Join.tsx` is the stand-in to replace; the rail has no plugin tiles yet.
- The screenshots were taken with a seed script outside the repository: two more people joined
  through the hub's `POST /join` and sent and moved tasks with their tokens.

## 2026-12-03 · S5: the screens, part two (dashboard, a run, the ask panel, the rest of Sent)

What changed
- `apps/web/src/dashboard/Dashboard.tsx` (`dashboardOrder`), `run/Run.tsx` (`RunScreen` at
  `#/run/<id>`), and in `parts/`: `Proofs.tsx` (the four proofs' icons and words, moved out of the
  task box; `proofRows`, `proofHref`), `useBottom.ts` (keeps a well at its bottom unless scrolled
  up), `RunTile` and the small spot on a running `TaskTile` in `StateTile.tsx`, and `Box`'s
  `aside` (a second box on the right edge; the two are one dialog, `.pair`).
- `taskbox/TaskBox.tsx`: the ask panel in receive; `revise`; look's "Prompt as run", the result
  with its proof chips and the bin. Compose and revise share `useDraft` and `DraftFields`.
- `sent/Sent.tsx`: a sent-back card opens revise, any other look; running tiles show `needs`.
- `store.ts`: `runs`, `tasks` (every task heard of), `logs` and `asks` (for each run or task a
  screen opened, read again when the stream reconnects), `putRun`, `loadLog`, `loadAsks`.
  `api.ts`: the run, ask, revise and withdraw routes.
- `design/mockup.html`: screens 10 to 15 (a run's refusal; proofs with check again and done by
  hand; the ask panel; revise; look when done; no runs and the small spot on Sent). Fixed in the
  mock: S4's `.field` rule had pushed screen 4's say-field text to the top centre.
- E2E: `e2e/runs.spec.ts`; the helpers moved to `e2e/helpers.ts`. `chooseFolder` matches names
  exactly, since a saved folder's row (`~/projects/feed-service`) also matched the old names.
- `docs/guide.md`: following a run in the screens. `docs/plugins.md` unchanged: every route the
  screens use is in it. No new dependency.

How it was checked
- `pnpm check`: Biome clean, type checks, 311 tests (web 64: the dashboard's order, latest run
  per task, every state's tile, the missing proof's icon, the empty outline; the run's log loading
  and following, the bar, proof rows yellow and mint and opening, check again and done by hand,
  allow and refuse, Enter and Shift+Enter, the field hidden when done, the error when failed, a
  late answer not undoing a newer event; the ask panel; revise sending the changed fields and
  withdrawing; look; Sent's spot; the store's runs, logs and asks).
- `pnpm test:e2e`: 10 tests (7 new, by mouse) passed on three runs in a row, about 14 s each.
- `pnpm --filter @spot/web build`.
- By mouse in Chromium at 1440×900 against `pnpm demo --fake` (homes and `HOME` under /tmp),
  seeded through the hub and desk APIs with one run in each state: every screen of the brief.
  Measured against the mock's screen 4: bar, chips, tiles, face, log well, side column, slots,
  proof rows and say field have the mock's sizes. Two things differed and were changed: the say
  button was dull with an empty field (the mock draws it bright) and the field was 51 px, not 54.
- 2,000 lines: 2,000 rows put into a run's log in `desk.db`. The run screen showed them in
  140 ms with no long task, scrolled at 60 frames a second, stayed where it was when scrolled up
  while lines came, and followed the bottom of a `[slow]` run's 2,000-line log.
- Screenshots are in the visual record under 2026-12-03.

Decided here (the design says nothing)
- The brief's `[noproof]` with "pull request merged" cannot become done by "check again": the
  scripted agent names no pull request then, so there is nothing to check. The e2e uses no mark
  (it names one; the checker reads OPEN until `MERGED` is written), as S3's test does. Done by
  hand is covered by a unit test.
- Dashboard: the latest run of each task (as `signals.dashboard` counts); newest first within
  each part of the order. The empty outline is a dashed `.run` with no spot, named "No runs" for
  screen readers only. A needs-proof tile shows the first missing proof's chip icon.
- A run: the model chip shows the agent's id when no model is known. The refusal slip sits at the
  end of the log well (it is not a log line), with round ✓ "Allow" and ✕ "Refuse". Proof rows come
  from the task's Definition of Done, one for each proof (a row for each file handed back); a
  proof not given yet is a yellow row. A met file opens through `/api/files/<id>`. Check again
  and done by hand are small paper squares (refresh, check) under the rows. The prompt that was
  run is under "Prompt", left out when empty; the summary is under "Summary"; the error is on a
  red-edged slip. Stop shows until the run is done, failed or stopped. What the desk refuses is
  said on a slip above the field; the words stay in it.
- Log lines from the stream are added once an animation frame. A move's answer (stop, allow, check,
  done by hand) is put in the store only when no `run` event changed the run meanwhile: the desk
  answers after telling the hub, by which time the run may have gone on.
- The ask panel: 360 px, 26 px shorter than the box at each end, its left edge under the box's;
  my lines are orange slips on the right, answers plain text in the well with the hopping dots
  while written and a small "use" square once finished. "Use" puts the answer under the prompt
  after a blank line (it does not replace what was written). It asks with the chosen agent, by the
  run's model rule; its send button ("Send the question") is dull while an answer is written. It
  closes while sending back.
- Revise: the top row is the reason slip and the receiver's face. The bin is a red round button;
  withdrawing asks nothing. ▶ is dull only without a title or Definition of Done, or while a file
  uploads.
- Look: "Prompt as run" and "Summary" are plain slots; the result's proofs are mint chips (yellow
  when not met, as after done by hand) that open the pull request, link or file.
- Sent's running tile is named "running: needs input" (or permission, proof) when it has the spot.

For the next person
- S6: Settings is still `settings/Join.tsx`; no plugin tiles yet. The run screen and the ask
  panel use only routes in `docs/plugins.md`.
- Not built, as the design names no control for it: the receiver sending back a failed or stopped
  task (the table allows it). After the desk restarts, a needs-input run's question is a `note`
  line (the desk writes it so), not the cream slip.
- `testing.ts` has `run()`; `useDesk.getState().take("log" | "ask" | "run", …)` speaks for the
  stream in unit tests (log lines land on the next frame: use `waitFor`).
- E2E files run in name order (`runs` before `tasks`) on the same desks: each test leaves Ash's
  inbox empty and nothing of Bob's sent back. Ash's `fake-pr-state` holds `MERGED` after `runs`.

## 2026-12-03 · S6: Settings and plugins

What changed
- `@spot/core`: `PluginManifest` (with `PluginFile`: a file named from the plugin's folder, no
  way out), `PluginAddBody`, `PluginPatchBody`, `DUPLICATE_PLUGIN` ("another plugin has this id").
- `apps/desk/src/plugins/`: `loader.ts` (`Plugins`: finds, loads, switches, adds, removes, one
  change at a time), `api.ts` (the `spot` object, `PluginRuntime`, `callDesk` = `app.inject`),
  `page.ts` and `spot-client.js` (`/spot-client.js`, `/spot-tokens.css`). Routes: the four
  `/api/plugins` routes, `/plugins/<id>/api/*` (a plugin's routes), `/plugins/<id>/*` (its files),
  `/spot-client.js`, `/spot-tokens.css`; a `plugins` event. `PATCH /api/settings` with `plugins`
  loads and drops plugins to match. `AgentRegistry.register` returns a function that takes the
  agent away again (the one it replaced comes back). `static.ts`: `sendFileIn`, `sendFile`.
- `plugins/tally`: manifest, `icon.svg`, `main.js` (`GET /plugins/tally/api/totals`), `view/`.
- `apps/web`: `settings/Settings.tsx` (replaces `Join.tsx`), `shell/PluginScreen.tsx`, plugin
  tiles on the rail (`tiled`), the store keeps `plugins` (loaded with the state, then the event),
  `api.ts` (`patchMe`, the plugins routes), `Face large`, the Settings and plugin rules in
  `app.css`; the Vite server passes `/spot-tokens.css` on too.
- `design/mockup.html`: screens 16 (Settings, joined) and 17 (a plugin's tile and screen), their
  rules and symbols.
- `docs/plugins.md`: the trust warning, a plugin, the two halves, the `spot` object,
  `/spot-client.js`, the routes and events, a walk through Tally. `docs/guide.md`: running a hub
  for a team, joining, choosing an agent, adding a plugin; the rest is under "Reference".
- Dependencies: `@fontsource/lilita-one` and `@fontsource-variable/nunito` (5.3.0, the design's)
  now also in the desk: `/spot-tokens.css` carries the two fonts as data, so a plugin's page that
  links it has Spot's type with nothing else to load.

How it was checked
- `pnpm check`: Biome clean, type checks, 344 tests (core 171, hub 29, desk 66, web 78). New: the
  manifest schema; in the desk, every case of the brief (a good plugin and its routes and files;
  a bad manifest, a missing main, a throwing and a missing `activate` listed while the desk
  starts; duplicates; off calls `deactivate` and drops the route, on brings it back, off is kept
  over a restart; add, 400/409, remove, 403 for the plugins folder; settings patched; a registered
  agent in `GET /api/agents` running a task, gone when off; `spot.api` equal to HTTP, its error and
  status, `/api/events` refused; `spot.on` hearing a `task`; `spot.home`, `spot.log`; path-leaving
  refusals over a real socket, links included; the client's methods, stream and faces (equal to
  `avatarSvg` for 400 seeds); Tally's totals with two desks); in the web app, the wells in jsdom,
  the rail's plugin tiles, the plugin screen and the `plugins` event.
- `pnpm test:e2e`: 13 tests (3 new, by mouse: Tally added by path, its tile, a run counted on its
  screen, switched off; a new name and face seen by the other desk without reloading; the
  permission on the next task box's chip). Three runs in a row, about 17 s each.
- `pnpm --filter @spot/web build`.
- By hand: `pnpm desk` (tsx) loading Tally; `pnpm hub` with `SPOT_INVITE`; `pnpm dev` with Tally
  through the Vite server on 4520; `pnpm demo --fake` and `pnpm demo` (started and stopped only;
  no task was run with a real agent). Screenshots at 1440×900 against `pnpm demo --fake` (homes
  and `HOME` under /tmp, seeded through the hub and desk APIs) are in the visual record under
  2026-12-03; the mock's new screens were drawn in Chromium and compared with them.

Decided here (the design says nothing)
- The list: the plugins folder's plugins by folder name, then the added paths in the order added.
  An id belongs to the first listed with a good manifest. `PATCH` goes to that one; `DELETE`
  removes the last one listed with the id that was added by path (so a second copy goes first);
  a second copy's switch is dull in Settings. A plugin whose manifest cannot be read is listed
  with its folder's name made into an id.
- Switching a plugin of the plugins folder is kept in `Settings.plugins` under its path; it is on
  until switched. Adding a path inside the plugins folder is 409 (it is listed already).
- A plugin's files are served while it owns its id, on or off (Settings shows its icon); its routes
  only while it is on. `activate` may take 10 s, `deactivate` 5 s; `deactivate` is called before
  the routes, listeners and agents are taken away. `main` is imported afresh (`?load=<n>`) each
  time it is switched on. A plugin that failed is tried again only when switched (or the desk
  starts again), not on every change to the list.
- `spot.route`: Fastify's request and reply; `:name` parts in `request.params`; what it returns is
  the answer, nothing is 204, a thrown error's `statusCode` is the status. `spot.api`: JSON or
  bytes in; JSON, nothing or a Buffer out; throws with `status`. `spot.agents.start` fills what is
  left out from the settings. The `plugins` event carries the whole list, when it changed (once at
  start too).
- `/spot-client.js` has one member the design does not list: `spot.face(avatar)`. Tally's cards
  need faces and a page cannot import `@spot/core`; it is a plain-JS copy of `avatarSvg`, kept the
  same by a unit test. `spot.tokens` is the full address of `/spot-tokens.css`.
- Settings: wells 480 px, 18 px apart. You: a 96 px face with the dice on its edge, the name saved
  when the field is left (an empty one goes back), seven colour dots as radios with a check on the
  chosen one. Hub: a dot mint or red (orange means "needs you", so not that). Agent: tiles (the
  chosen mint, as the rail; one not installed dull with its reason); choosing another agent sets
  the model back to default; permission chips sky when chosen, as compose's proof chips. Folders:
  rows with ✕, and `+` as a dashed row (Sent's `+` card). Plugins: the icon on a small paper tile,
  name and version, a switch (new: card-dim track off, mint on, a paper knob), ✕, the error in red
  under the row; the path field with a round mint `+` beside it, as the say field has ↑.
- Plugin tiles show only once joined (every route leads to Settings before). A plugin screen shows
  nothing for a plugin that is off or gone. The frame sits 2 px to the left, so its dots fall on
  the desk's.
- Tally: everyone on the hub but me (me too once I sent myself something); tasks counted unless
  withdrawn; cost = my runs whose `from` is them; most tasks first; it reads again on `task`,
  `run` and `state`. Cards as Sent's (330 px, 84 px); the count on a paper chip with the edit icon,
  the dollars on a mint chip with the coin, as the run's cost chip; "Nobody yet" is the dashed
  outline. Its icon: a sky sheet with four strokes and a slash; it has a `<title>` because Biome
  lints SVG files.
- The store's `load` reads the plugins with the state; a desk that cannot list them shows no tiles.
  `setState`'s load after joining now catches its error, as `follow` already did (a unit test
  showed the unhandled rejection).

For the next person
- E2E: `settings.spec.ts` runs between `runs` and `tasks`. Tally is added on Bob's desk (the
  earlier specs send him nothing, so "1 task" holds) and removed again; Bob's name and Ash's
  permission are put back.
- Not done: the desk does not stop agent sessions a plugin started itself when it is switched off
  (its `deactivate` should). Settings reads the settings when it opens; a change made in another
  window shows on the next visit (there is no settings event). A plugin route shadows a file of
  the plugin under `api/`. A settings patch and a plugins route at the same moment could each
  write `Settings.plugins`.
- Only a hub on 127.0.0.1 was tried; the guide says a networked hub needs TLS in front of it.

## 2026-12-03 · S7: review of the code

What changed
- `docs/plan/review.md`: the review. Every rough edge the units handed on, marked dealt with or
  open; five defects verified, each with a test that failed before; the design against the code
  (what was added without the design naming it); the hub's privacy, the desk's paths, agents'
  processes, the tests and the docs; one whole path with Claude Code.
- `docs/follow-ups.md`: what was too large to do safely here, with where and how.
- Fixed, each with its test: the desk now writes attachments only inside `tasks/<id>/in/`,
  whatever names and ids the hub gives (502 otherwise) (`1d8897d`); a desk closing while a run
  is being started no longer leaves the task `running` on the hub with no run, and starts no agent
  (runs or asks) once it is closing (503) (`455e14a`); a plugin's own agent sessions are stopped
  when it is switched off or the desk closes (`caaa562`); proofs of waiting runs are checked again
  as soon as the hub is back, so a file handed back while it was away reaches the sender then
  (`455e14a`); a desk test that read a passing state (`a615fe6`).
- New tests (desk 66 → 76): also `FILE:` paths outside the run's folders, two executes at once,
  two says at once, the hub away as a run ends.
- `docs/plugins.md`: the 503, proofs checked when the hub is back, a plugin's sessions stopped.
  `docs/guide.md`: the same proof check; Claude Code's "edits" is now tried (the run below).
- No dependency, route or setting added. The body `Runs.execute` had is now `startRun`, which
  `execute` runs under a lock (`execute:<taskId>`), so closing waits for it.

How it was checked
- `pnpm check`: Biome clean, type checks, 354 unit tests. The desk's suite five times in a row
  after the last change.
- `pnpm test:e2e`: 13 passed. `pnpm --filter @spot/web build`: built.
- The real path: `pnpm demo --home /tmp/s7-real/spot`, a new git repository under /tmp; by the
  API Bob sent Ash "Add a hello script" (The Definition of Done "hello.sh prints hello", proof
  file); Ash ran it with Claude Code, `haiku`, permission edits. It was refused one Bash command
  (`needs-permission`), allowed, and ended done in 22 s ($0.0063) with `hello.sh` handed back;
  Bob's desk read the file. No agent process was left; the demo stopped on Ctrl-C.
- While the e2e ran, `ss` showed the hub and desks on 127.0.0.1 only. Tokens in the demo's
  `hub.db` are SHA-256 hashes.

Decided here
- Fixes went in only where a test showed the defect; a hub that lies about names was counted as
  a defect (the brief names attachment names), with the hub's own check left as it was.
- The 503 for a desk that is closing (the design lists no status for it).
- Two says at once may give one more turn after the first instead of none; the test now checks
  that no two turns are ever going at once and that both messages reach the agent.
- The review marks the look's decisions "open for S8" rather than judging them.

For the next person
- S8: every look decision the units made is listed in the review's tables as "open for S8".
- S9: follow-up 6 lists what the design does not say (sending back a failed task, the restart
  question as a note line) and the additions the owner may keep or drop.
- `runs.test.ts` has `reporting(id, finalText)` (an agent with any report), `sendTo(who)`,
  `onHub(who, taskId)` (the hub's own view with the desk's token) and `hubAway()`.
- Still open: follow-ups 1 to 5 (a narrower stuck-task window, hub moves retried only on
  reconnect, `execute` and `say` on an older run at once, tests starting `claude --version`,
  Codex and a networked hub not tried).

## 2026-12-03 · S8: review of the look

What changed
- `tools/seed-demo.mjs`: fills a running `pnpm demo --fake` (fresh `--home`) with every state:
  ten more people joined to the hub directly (twelve, one named with 24 characters), tasks to and
  from Ash in every status, runs in every state (the scripted agent's marks), a title of 120
  characters, 20 attachments, a 300-line prompt, a 500-line log, an asked question, saved folders,
  Tally and a plugin that fails to load; Bob has nothing. In the guide under `pnpm demo`.
- Fixed, each seen in screenshots before and after (all in `docs/plan/look-review.md`):
  - Every `agent` line of a run's log was drawn as a cream Settings agent tile, unreadable: S6's
    `.agent` and `.me` rules were not scoped and a log line's class is its kind. Now
    `.agents .agent`, `.settings .me`; a test fails if app.css names a log kind's class on its own,
    or names `.fill` (the class filled icons carry; my first box wrapper had it, now `.middle`).
  - Orange only for "needs you": the focus ring is the lilac line on the dark and ink inside a
    sticker (tokens.css); what I said is a lilac slip.
  - Nothing see-through but the shade (a test checks app.css): dull is a solid `--card-dim` fill,
    the empty inbox's spot a solid `--line-dim` dot, a pending file's diamond `--card-dim`.
  - Icons ink on paper tiles: the `+` of the new-task card and of Folders, the folder rows.
  - Contrast: placeholders `--text-dim`; the words from/to a new token `--hand` (4.63:1).
  - The task box keeps its top and buttons in view: the slots between scroll (`.middle`),
    attachments sit in even 84 px columns and scroll past two rows, long read-only text scrolls in
    its slot, compose's faces wrap into rows of six; compose and revise's prompt starts at 120 px
    as the mock. Boxes are centred on the main area (`left: calc(50% + 46px)`), so the ask panel no
    longer covers the rail at 1100 px.
  - Grids (and Tally's) take as many 330 px columns as fit; `.main` uses `safe center`. At
    1100 px cards had run under the rail and off the edge.
  - Names take two lines under a face; the inbox title has its `title`.
  - Thin scroll bars in the look's colours (tokens.css).
  - A run's proof rows say what the task box's chips say ("open", "merged"; paperclip and link
    alone); the full name is the tile's label.
- `design/tokens.css` (and the copy), `design/mockup.html`: the rules above.
- `docs/plan/look-review.md` (every finding, by screen, with its shot's name; contrast numbers),
  `docs/plan/look-questions.md` with pictures in `docs/plan/look-questions/`.
- The visual record: 23 screens at 1440×900, `2026-12-03-reviewed-*.png`.

How it was checked
- `pnpm check`: Biome clean, type checks, 357 unit tests (web 81: three new theme tests; the run's
  proof-row test now expects the chips' words).
- `pnpm test:e2e`: 13 passed (one title said "orange slip"; one locator now finds the row by
  "merged"). `pnpm --filter @spot/web build`: built.
- Screens: 39 shots at 1440×900 and 1100×700 in each of six rounds under `/tmp/s8/shots/`, every
  one opened and looked at, against the mock's 17 screens photographed the same way; from round
  three with scroll bars shown. By mouse in Chromium: a face on compose's second row chosen, the
  box's middle and the attachments scrolled by wheel, the 20th file opened, ▶ dull until a folder
  is chosen. Every element of every screen scanned for a pointer cursor: none. No Spot process is
  left running.

Decided here
- Orange in the design's own text ("`me` as the orange slip") was overruled by its word table and
  the owner's rule; the slip is lilac, which means nothing else. The faces' `#f08c00` strokes stay
  (drawing colours from the sketch).
- Dull is the dim card colour, solid, everywhere, rather than a see-through fade.
- The focus ring: lilac line on the dark, ink inside a sticker.
- Two questions are left as they are for the owner: the see-through shade behind a box, and the
  orange circle of the Sent icon (both from the mock and the sketch).

For the next person
- To look again: `SPOT_FAKE_DELAY=1000 pnpm demo --fake --home /tmp/x`, then
  `node tools/seed-demo.mjs --home /tmp/x`; a desk on 4512 with a fresh `SPOT_HOME` shows the join
  screen. The screenshot script was kept under /tmp (`/tmp/s8/shoot.mjs`), not in the repository.
- The seed refuses a hub that has more than two people (seed a fresh home).
- `/spot-tokens.css` is read once when the desk starts: restart a desk to see tokens changes in a
  plugin.

## 2026-12-03 · S9: review by use, and the morning page

What changed
- `docs/plan/use-review.md`: the story (a to f) used as Bob and Ash by mouse, Playwright driving
  the two desks of `pnpm demo` (real agents) at 1440×900, with Claude Code and `haiku` in a new
  git repository under /tmp; 18 findings by kind; the two numbers: **9** presses from opening Spot
  to "task sent", **14** from the inbox to "task running" (6 with the folder saved).
- Fixed, each with a test that failed before:
  - Send back: the Why? slot takes the focus after ✕. It was the prompt's field reused, so its
    `autoFocus` never ran; the focus stayed on ✕ and every space typed pressed ✕ again. The two
    slots are keyed apart. TaskBox unit test; the e2e send-back now types straight after ✕
    (`a9172ad`).
  - A file handed back that the desk has no type for goes to the hub as
    `text/plain; charset=utf-8` when it is UTF-8 with no NUL (`mimeOf` in `runs.ts`); `hello.sh`
    went as `application/octet-stream` and the sender's browser saved it instead of showing it.
    Desk test (`98c2ffb`).
  - A run's log shows the agent's words without its report: `withoutReport` in `@spot/core`,
    beside `parseReport`, takes out the last `SPOT:` line and the report's field lines after it
    and keeps every other word (Claude Code asked a question after its `FILE:` lines). A run
    waiting for a permission had said "SPOT: failed". Core and run-screen tests (`9cc684a`,
    `ca14dad`).
- `docs/follow-ups.md` 7 to 10 (folder picker, plugin path, names of files handed back, Markdown).
- `docs/morning.md`: the page for the owner.
- The visual record: eight shots of the story, `2026-12-03-story-*.png`.
- No dependency, route or setting added; the desk's only change is the type a file handed back is
  sent with.

How it was checked
- `pnpm check`: Biome clean, type checks, 364 unit tests. `pnpm test:e2e`: 13 passed (the changed
  send-back spec failed with the fix taken out). `pnpm --filter @spot/web build`: built.
  `pnpm demo --fake --home /tmp/s9/fake-demo`: started, both addresses opened in Chromium (no
  console error), stopped with Ctrl-C (SIGINT); no Spot port left open.
- The story twice with Claude Code 2.1.332 (`/tmp/s9/spot`, then fresh homes and repository in
  `/tmp/s9/final` after the fixes): edits, one Bash refusal allowed, done in 18 s ($0.0064); ask,
  Write and Bash refused together, allowed, done in 15 s; the ask panel answered in 6 s; a word
  said mid-run was taken. Codex 0.172.0, edits, through the screens: done in about 2 minutes.
- The folder picker on `/tmp` (22,140 folders): shown 1.3 s after the press, measured in the page.

Decided here
- A press is one mouse press, pressing into a field included; choosing a file in the file dialog
  counts one; typing does not.
- The report is hidden by the screens only: `desk.db`'s log and the plugin API keep the agent's
  whole text.
- Left as questions on the morning page, not changed: go to the run after ▶; "$0.00" for a cost
  under a cent; why ▶ is dull; the lock icon; a model chip; the ask field has no placeholder.
- The c shot was retaken after the last fix, so Tally's tile (added in f) is on its rail.

For the next person
- The Playwright scripts are under `/tmp/s9/drive` (not in the repository): `lib.mjs` counts
  presses, `final.mjs` is the whole story. Playwright's `getByRole` over a 22,140-row list takes
  about 20 s; locate rows with `.row` and `hasText` instead.
- Claude Code on this machine loads the owner's own MCP tools; an agent mentioned them in a run.
  It did no harm.
- Still open: follow-ups 1 to 10 and the questions in `docs/morning.md`.

## 2026-12-03 · S10: the owner's first feedback

What changed
- `design/mockup.html`: screens 18 to 26 first (the inbox with the bar and fuller cards, the inbox
  with no tasks, the dashboard in Large, Thumbnails and List, the dashboard with no runs, Sent in
  Large with "Send a task", the new task's box with its heading, Settings in two columns), drawn,
  screenshotted and looked at before the app was changed (`ae0c850`).
- The desk: `SPOT_SCRIPTED_AGENT=1` adds the scripted agent and nothing else; `SPOT_FAKE_AGENT=1`
  keeps meaning both (the agent, and pull requests read from a file: `deskChecker` in
  `proofs.ts`). The scripted agent's new mark `[hold]`: two lines, then the turn never ends until
  the run is stopped ("Heard: …" for what it is told) (`174a348`).
- `pnpm demo` starts from fresh homes with examples each start (`9f4fc6b`): it deletes
  `<home>/hub`, `ash` and `bob` only, makes `<home>/work/{shop-web,billing,feed-service}` with a
  README each, and runs `seedExamples` (`tools/examples.mjs`, the set a to q of the brief, Priya and
  Mo joined to the hub directly). `--keep` keeps the homes and adds nothing; `--empty` starts fresh
  with nothing; both together is a one-line error. The desks always get
  `SPOT_SCRIPTED_AGENT=1`; their own agent stays Claude Code unless `--fake`. `call` and `until`
  moved to `tools/seed-lib.mjs`; `tools/seed-demo.mjs` uses them and now says to start the demo
  with `--empty`. The mouse tests start their own hub and desks (`e2e/global-setup.ts`), not the
  demo.
- The screens (`9c7c973`): `parts/Bar.tsx` (the bar on Inbox, Dashboard, Sent, Settings),
  `parts/ViewSwitch.tsx` (Large, Thumbnails, List, kept in `spot.view.dashboard` and
  `spot.view.sent`), `parts/Lanes.tsx` (the lanes in the three views), `parts/ago.ts` (`ago`,
  `useNow`, `dollars`), `parts/agents.ts` (the agents' names). Dashboard: `runLanes`, `runLine`
  (`dashboardOrder` kept and used). Sent: `sentLanes`, `sentLine`, "Send a task" on the bar (the
  dashed `+` card and `parts/Card.tsx` are gone). Inbox: cards of two lines, the edit icon on a
  `state paper` tile, the pill with the number waiting, "No tasks" and "Tasks sent to you land
  here." in place of the dot. The compose box has the heading "Send a task" (and that is now the
  dialog's name). Settings: the bar, and two columns from a page area of 1000px (a container
  query). `.main`'s padding is now 14px 14px 14px 0, so the bars meet the rail's top.
- Docs (`10bdb9d`): design sections 7, 8, 10 and a new 12 (the owner's message and one line for
  each thing done); the guide (the demo, the screens, the scripted agent's marks in a table,
  `SPOT_SCRIPTED_AGENT`, the e2e); the morning page's start; `docs/plugins.md` (which variables
  list the scripted agent); AGENTS.md's ports (4530 to 4532, an agent's own demo); follow-ups 11 to
  15; eleven screens in the visual record under 2026-12-03 (`2026-12-03-s10-*.png`).
- No dependency added; no route, setting or event added. The icons are Tabler's `IconLayoutGrid`,
  `IconGridDots`, `IconListDetails` (all in 3.46.0).

How it was checked
- `pnpm check`: Biome clean, type checks, 399 unit tests (new: the registry with each variable
  alone, both and neither, and the pull request checker for each; `[hold]` twice; the examples on
  a hub and two desks on 4501, 4512 and 4513: Ash's inbox 3, Ash's runs one in each of the seven
  states and a second done one with its file, Ash's Sent one of each of sent back, running, done
  and failed (and two waiting, below), Bob's inbox 1; in the web app the lanes (place, order,
  counts, spot, No tasks), the second line for every run state and every sent status, how long
  ago, the cost, the view switch (default Large, each screen its own, kept), squares and rows
  opening, the inbox's second line and empty inbox, Send a task opening the box, the box's
  heading, Settings' columns).
- `pnpm test:e2e`: 14 passed (one new: the Dashboard switched through the three views by mouse, a
  run opened from a card, a square and a row, the choice kept over a reload; the specs that used
  the `+` card and the old empty mark changed).
- `pnpm --filter @spot/web build`: built.
- By mouse in Chromium (Playwright) on `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s10`, both
  desks at 1440×900 and 1100×700: every screen, each view of the Dashboard and Sent with a run or
  task opened from each, the task box from the inbox, Send a task, Settings; no console error, no
  pointer cursor anywhere. With `--empty`: the empty inbox and dashboard, a task sent by mouse from
  Bob reached Ash's inbox (pill 1); then `--keep` kept it and added nothing; `--keep --empty` said
  its line and stopped; a file of mine in the demo's home survived the fresh start. A lone desk on
  4531 with an empty home showed Settings before joining with its bar. Everything I started is
  stopped; only the owner's demo is on 4500, 4510 and 4511.

Decided here (the design said nothing, or what I saw changed a size)
- Faces: Ash, Bob, Priya and Mo all draw yellow from their names. The demo joins Bob with lilac,
  and the examples give Priya pink and Mo aqua; Ash keeps yellow.
- q is sent by Ash, so Ash's Sent holds two waiting tasks (m and q); the test counts them so.
- Prompts: each example with a prompt has two or three sentences; a mark ends it after a blank
  line, so the run's Prompt slot and the sender's look show it on its own line. Waiting tasks' times
  and the done examples' "Did it." are what the hub and the scripted agent give (follow-up 11).
- Inbox "how long ago" counts from the task's last change (for a waiting task, when it was sent
  or sent again).
- Large lanes wrap two to a row (the odd last one across the row), then one, instead of three and
  one; at 1100 px Sent is 2×2 and the Dashboard three across.
- List columns: the title wider than the second line (3fr to 2fr), the person 130px, the agent
  110px; the brief's start (2fr to 3fr, 150px, 120px) cut every title at 1100px. The mock follows.
- The bar's controls use the small drop (`--drop-small`) and a 2px edge, so they sit inside a 52px
  bar; the joined view switch changes colour on hover instead of moving, and its focus ring is ink
  inside the button.
- Line 3's chips and "ink at 80%/70%" are `color-mix` of ink with the card's own colour
  (`--under`), so nothing is see-through (the theme test still holds).
- The lane's spot is aria-hidden (the lane's name says it); lanes are `section`s named by their
  name (role region); the bar's name is the page's h1, lane heads h2.
- The agent's name on cards comes from `GET /api/agents` once per visit; the id until it answers.
- The compose dialog is named "Send a task", as its heading.

For the next person (S11)
- Your demo: `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s11` (add `--empty` for the empty
  screens). Seeding takes about five seconds; with `SPOT_FAKE_DELAY` it takes longer (60 s is the
  limit for each state).
- My walk and screenshot scripts are in `/tmp/s10/` (`walk.mjs`, `shoot.mjs`, `mock.mjs`), not in
  the repository.
- `tools/show.sh` (added meanwhile by the planner) runs `pnpm demo` from a copy, so it too now
  starts from fresh homes with examples.
- Follow-ups 11 to 15 are what I saw and left (thin example words, folders not saved, one-colour
  faces, a build changing a demo of the same checkout, small things about the lanes).

## 2026-12-03 · S11: review of the look after the owner's first feedback

What changed
- `docs/plan/look-review-2.md`: the owner's words a to i answered one by one with the pictures,
  and the checks by use. Found and fixed:
  - The bar moved between screens (Inbox 1100px and Settings 1058px wide and centred; Dashboard and
    Sent across the page area), and at 1440 and 1920 the inbox and Settings stood in a column in the
    middle with the rest bare. Every bar now spans the page area; the inbox's panel fills it down to
    14px above the bottom (its cards as wide as it, more than fit scroll inside); Settings' wells
    fill its width in three columns from a page area of 1300px (You, Hub; Agent; Folders, Plugins),
    two from 860px, one of 520px at most below (`114f7d7`).
  - Sent at 1100×700 (lanes two to a row) gave each row half the room and cut a lane's second card
    through its chips. A row is now as tall as its fullest lane (`grid-auto-rows:
    minmax(max-content, auto)`, a lane at most `100cqh` of `.lanes`, which is a size container); the
    rows share what room is left, a lane taller than the room scrolls inside, and the rows that do
    not fit scroll the page area. Side by side nothing changed (`114f7d7`).
  - With a name of 24 characters at 1100, a card's facts cut the last chips in half. The person's
    and the agent's names now give way (`fact name`: shrink, "…"); the cost and how long ago stay
    whole (`114f7d7`).
  - The examples (`7431c33`): the scripted agent's mark ended every prompt that ran ("[hold]" on
    the run's Prompt and the sender's look box); it now goes as the run's model, which the scripted
    agent also reads (first turn only, as before), so every prompt reads as written and the run's
    model is still `fake-1`. Its summary is The Definition of Done's text instead of "Did it."
    (`summaryOf` in `fake.ts`). Bob's desk now holds every state as Ash's does: three runs that
    need him (from Mo and Priya: "Tidy the docs sidebar" [ask], "Tag the 2.8 release" [deny],
    "Write the on-call notes" [noproof]), one stopped ("Rebuild the search index"), a task of his
    Ash sent back ("Clean up the old feature flags"), and h and k now come from Bob, so his Sent has
    a done and a stopped one. Both desks have the three work folders saved (follow-ups 11, 12).
- `design/mockup.html`: screens 18, 19 and 26 follow the fixes; new 27 (Settings in three columns,
  a 1600px window) and 28 (Sent at 1100×700, rows as tall as their cards, a long name giving way).
  `docs/plan/design.md` sections 7, 8, 10 and 12 say the same. `docs/guide.md`: the examples, the
  scripted agent's mark as the model and its summary, Settings' columns.
- `docs/plan/look-questions.md` 3 ("Send a task" on every bar or on Sent's alone) and 4 (the
  scripted agent shown among the agents in the demo, or hidden unless chosen), with A and B pictures
  in `.docs/visual/2026-12-03-question-*.png`. Not built.
- Records: S10's pictures retaken where the fixes made them stale (inbox, inbox empty, the
  Dashboard's and Sent's three views, the new task, Settings; same names), eight new
  `2026-12-03-s11-*.png` under today's heading; `docs/morning.md` begins with "After your first
  feedback" (one line for each thing the owner said, each with its picture) and questions 14 and 15;
  follow-ups 11 and 12 marked done, 16 to 18 added.
- No dependency, route, setting or control added.

How it was checked
- `pnpm check`: Biome clean, type checks, 404 unit tests (new: the examples read as written, a done
  run's summary is its Definition of Done, the model each run names is `fake-1`, the folders saved,
  Bob's every state and signals; the mark given as the model holds a run and only on its first turn;
  `summaryOf`; Settings' three groups; the summaries the desk tests expect).
- `pnpm test:e2e`: 20 passed. New `window.spec.ts` (runs last): at 1920×1080, 1440×900 and
  1100×700, every screen's bar spans the page area, the inbox's panel ends 14px above the bottom, no
  lane shorter than the room scrolls, no fact chip is cut, with a name of 24 characters and a title
  of 120. Against S10's app.css it fails 4 of its 6 tests (the bars at every size, the lanes and
  facts at 1100). `runs.spec.ts` reads the summary from its slot now.
- `pnpm --filter @spot/web build`: built.
- By mouse in Chromium (Playwright) on `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s11`,
  `--empty`, a `--fake --empty` demo filled by `tools/seed-demo.mjs` and 30 more runs in one lane,
  and a lone desk before joining: every screen of the brief on both desks at the three sizes, before
  and after, every picture looked at. 42 presses on each desk opened the right run or box from every
  card, square and row; the view kept over a reload on each screen; a wheel over a 31-run lane
  scrolled that lane alone at every size; no element scrolls sideways, none has a hand cursor, no
  console error; the keyboard's ring shows on the view switch, Send a task, cards, squares and rows.
  Everything I started is stopped; only the owner's demo is on 4500, 4510 and 4511.

Decided here (the design said nothing, or what I saw changed a size)
- The mark as the model rather than a hidden mark in the prompt: the execute body already takes any
  model, the run shows the model the agent names, and a resumed session never re-reads it.
- The summary from The Definition of Done rather than a `[summary: …]` mark: every scripted run gets
  words of its own with nothing more to write.
- Settings' thresholds (860px and 1300px of page area) are where each well still has room for the
  You well's face, name and seven colours (about 420px).
- Bob's missing states came from changing two senders (h, k) and adding five examples, not from
  copying Ash's set: his Sent and Dashboard each show every state once, and Ash's stay as they were.
- The inbox's cards are as wide as the panel at every size (one column, as the sketch); the
  empty-inbox outline stays one card high at the panel's top.
- The question pictures live in `.docs/visual/` (the brief) and are not listed in
  `VISUAL_IMPROVEMENTS.md`: they are questions, not improvements.

For the next person
- My scripts are in `/tmp/s11/` (`shoot.mjs` every screen at three sizes, `walk.mjs` every card,
  `sideways.mjs`, `wheel.mjs`, `focus.mjs`, `mock.mjs`, `record.mjs` the pictures, `stop.sh` stops
  only my demo), not in the repository. `pkill -f` with a pattern that is also in your own command
  line kills your own shell.
- `window.spec.ts` renames Bob to 24 characters and back, and leaves two tasks in Ash's inbox: keep
  it the last spec by name, or have it clean up.
- Open: follow-ups 13 to 18, and the morning page's questions 14 and 15.

## 2026-12-03 · S12: the receipt and the stamp

What changed
- What a run measures (`8293115`). `@spot/core`: `Usage` (`workMs`, `turns`, `tokensIn`,
  `tokensOut`), `noUsage`, `Run.usage`; `TaskResult` gains `usage`, `agent`, `startedAt`, `endedAt`
  and `note`; `Proof.name` (a file handed back); `NoteBody`; `FinishBody` gains `usage`, `agent`,
  `startedAt`, `endedAt` (all may be left out); `apply("finish")` gives every ending a result (the
  summary only for done; a failed run's reason stays the event's text); `note` is a move of the
  receiver's on a done, failed or stopped task that has a result; `lastStart(task)`.
  The adapters' `turn-end` gains `tokensIn`/`tokensOut`, session totals: Claude Code from the
  result's `modelUsage`, Codex from `turn.completed`'s `usage`, the scripted agent 1200/300 a turn.
  `runs.ts` counts `turns` (each start of the adapter) and `workMs` (handing over to `turn-end`, or
  to a stop, a resume or the desk closing; once per turn), keeps the last tokens the agent gave, and
  sends proofs, usage, the agent's name and the times with every `finish`. The hub: `PUT
  /tasks/:id/note`; a file proof's `name` from its own record at `finish`; `readTask` fills an old
  result's times from its events, then the schema's defaults. The desk: `PUT /api/tasks/:id/note`
  (`HubClient.note`). `tools/examples.mjs`: Ash's line to Mo on the done example with a file.
- The mock first (`f435f29`): screens 29 to 32 (the receipt on a done run with DONE and the note
  field; the sender's box on a failed task, numbers, no stamp, the line under "from"; NOT DONE on a
  run waiting for a proof; the Dashboard in Large with both stamps), photographed and looked at
  before building. Later fixes there too (the title as plain words, more room under DONE).
- The screens (`5cc5085`): `parts/Receipt.tsx` (`receiptLines`, `proofLines`, `handedBack`,
  `costOf`, the zigzag `Edge`, the note's `Write`), `parts/Stamp.tsx` (`runStamp`, `taskStamp`,
  `Stamp`, `useLanding`), `duration`/`thousands`/`dayAndTime` in `parts/ago.ts`, `api.note`. The run's
  screen: the receipt under the Prompt slip once ended, DONE beside its cost; NOT DONE in The
  Definition of Done's checks row. The sender's look box: the receipt after the summary; file chips
  gone, pull request and link chips kept. `Lanes`: `Shown.stamp`, the third line is `.tail` (facts,
  then the small stamp). `app.css`: the receipt and stamp rules; `.side` has 18px of room on its
  right for a stamp over a corner.
- Docs and records: design sections 4 to 8 and 12 (the owner's words, one line for each thing
  done); the guide (the receipt, the stamp, cost, time and tokens, the note by hand);
  `docs/plugins.md` (the note route, `result`, `usage`); follow-up 9 marked done, 19 to 23 added;
  four pictures in the visual record (`2026-12-03-s12-*.png`).
- No dependency, setting or event added. New routes: the two note routes.

How it was checked
- `pnpm check`: Biome clean, type checks, 479 unit tests (new: core's finish for each ending, the
  note move, the schema defaults; the hub's note rules (who: receiver 200, sender 403, anyone else
  404; when: 409 waiting, running, sent back; 400 over 200 characters or two lines), the event to
  both, an old `hub.db` row loading, a file proof's name; the desk's usage with two turns and a
  1 s wait (`workMs` under 1000 for two 200 ms turns, start to end over 1300), a stopped and a failed
  run's results, the proofs as far as checked, a run carried on after failing, the note through the
  desk, an old `desk.db` run loading, the examples' note; each adapter's tokens from recorded lines;
  the web app's formats, the receipt's lines (full, null tokens and cost, old), the note for each
  side, when each stamp shows and lands, the run screen, the look box, the Dashboard's and Sent's
  cards).
- `pnpm test:e2e`: 22 passed, three runs in a row. New `receipt.spec.ts`: a run to done by mouse,
  the receipt's numbers and DONE, Ash writes Bob a line, Bob's Sent box shows the same numbers and
  the line under "from Ash"; a `[noproof]` run shows NOT DONE on its slip and Bob's card, then done
  by hand, DONE lands. Five lookups of the state tile "done" in older specs are now `exact` (the
  stamp's "Done" matched them as a substring), and the compose helper's proof chip too ("file"
  matched "Add files").
- `pnpm --filter @spot/web build`: built.
- By mouse in Chromium on `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s12`, at 1440×900
  and 1100×700: every ended run's receipt, NOT DONE, the Dashboard and Sent in Large, the sender's
  box (failed, done); Bob wrote Ash a line on a done run's receipt with the arrow and changed it with
  the edit tile and Enter, and Ash's box showed each; Bob ran his waiting task with the scripted
  agent and `[ask]`, answered on the run's screen, and DONE came down while it was open (measured
  in the page: scale 2.01 → 0.96 → 0.99 at -8°; with reduced motion the animation is `none`). No
  element scrolls sideways, no pointer cursor, no console error. Everything I started is stopped;
  only the owner's demo is on 4500, 4510 and 4511.
- The real commands, in a folder under /tmp, Claude Code 2.1.332 with `haiku` (permission
  acceptEdits; plan mode answers with sonnet): three turns of one session, the second and third
  resumed, the third told something mid-turn. Each `result`'s `usage` was that turn's alone (the
  resumed turn: 2 + 534 + 25,399 in, 4 out), while `modelUsage` and `total_cost_usd` were the
  session's running totals (6 + 14,094 + 60,309 in, 176 out; then 10 + 16,592 + 112,227, 381). So
  the tokens come from `modelUsage`. Codex 0.173.0, two turns of one thread, the second resumed:
  `turn.completed`'s `usage` went 17,067/5 then 34,151/10: a running total; `input_tokens` holds
  the cached ones (13,824). Those lines are recorded in `adapters.test.ts`.

Decided here (the brief said nothing, or what I saw changed a size)
- The file's name travels in the proof (`Proof.name`, optional; the hub writes its own record of
  the name at `finish`), so the receipt reads the files from `result.proofs` as before; an old proof
  with no name says "a file".
- A failed or stopped result's `summary` is "" (the failure's reason stays the event's text, where
  the card reads it); `start` leaves an earlier result in place until the next finish replaces it.
- The note: trimmed, one line (a line break is 400), "" takes it away; `updatedAt` moves, no event
  is added. A stranger gets 404 as on every task route (the brief's "403 for anyone else" holds for
  the sender, the only other person who can see the task). The receiver's field shows only when the
  hub has the task ended and the run is the task's latest (the note is the task's).
- The receipt on the run's screen is built from the run (it shows before the hub is told); the
  agent's name there comes from `GET /api/agents` (so opening a run's screen now runs the agents'
  `--version`, as the Dashboard does: follow-up 15). Proof lines: one for each kind given, held when
  any of that kind held. "Worked" and "Turns" are "-" when `turns` is 0 (a run always has a turn).
  Seconds are shown under ten minutes ("9 min 59 s", then "10 min").
- The note's button is a round mint button with the ink arrow, as the say field's (the brief's
  "small round ink arrow button"); dull until the words differ from the note.
- The receipt's title is plain words, not a heading: on both screens the title is the heading
  already, and a second one broke a mouse test's lookup.
- Sizes as the brief gave them, but one place: when a Large card is too narrow for its facts and
  the small stamp on one line (the Dashboard's three lanes at 1100px: about 257px for 172px of facts
  at their narrowest and 101px of NOT DONE), the stamp goes down to a line of its own at the card's
  lower right, rather than cutting the time chip (follow-up 22). DONE stands 14px clear of the note
  under it.
- A stamp lands once for each screen: the first state a screen sees a task or run in stays still;
  a later stamp lands, and once its animation has ended it is drawn still even if the card is drawn
  again (a view switched back to Large).

For the next person (S13, S14)
- My scripts are in `/tmp/spot-s12/` (`shoot.mjs`, `note.mjs`, `land.mjs`, `side.mjs`,
  `record.mjs`, `measure.mjs`, `mock.mjs`, `zoom.mjs`; the real trials' lines in `trial/`), not in the
  repository.
- `receipt.spec.ts` runs first by name; it leaves Ash's inbox empty and no run of hers waiting.
  Playwright matches `name` as a case-insensitive substring: "done" also finds "Done" and "Not
  done"; use `exact: true`.
- jsdom has no `AnimationEvent`, so React listens for `webkitAnimationEnd` there (see the landing
  test).
- Open: follow-ups 13 to 23.

## 2026-12-03 · S13: pass it on

What changed
- `@spot/core` (`9805964`): the move `pass` (the receiver, while `waiting`, input `{ to }`), the
  event kind `passed` (`text`: the new receiver's id), `Task.via` (who passed it on, oldest first; a
  zod default, so an old task reads as []), `PassBody`, `passRefusal(task, personId, to)` (not
  yourself, not the sender). `apply("pass")` sets `to`, appends the passer to `via`, keeps the
  status. Revise leaves `to` and `via` alone.
- The hub: `POST /tasks/:id/pass` (404 for anyone who is neither of its people, then 403 for the
  sender, 409 when not waiting, 400 for the body, a refused `to` or nobody on the hub);
  `Events.task(task, also)` tells the one who passed it too. Fixed on the way: `saveTask` never
  updated `to_id` (no move changed `to` before), so lists and the files rule would have followed
  the old receiver; tests fail without it.
- The desk: `POST /api/tasks/:id/pass` (`HubClient.pass`); `took` lets go of a task that is no longer
  mine (`Mirror.dropTask`) and still tells the screens, so it leaves the inbox; a reload keeps only
  what the hub lists (`Mirror.keepTasks`). `tools/examples.mjs`: Mo sends "Bump the SDK to 4.2" to
  Priya, Priya passes it to Ash through the hub.
- The mock first (`6c216a7`): screens 33 to 36 (the inbox mid-drag, the box with the pass row and
  "via", Sent Large and List with a passed task, the sender's box), photographed and looked at
  before building.
- The screens (`64b2e97`, `39370ce`): `parts/Passed.tsx` (`passTargets`, `passedBy`, `Passed` the
  small arrow, `Via`), `Face mini` (32px), `Who` takes children, `RoundButton` tone `paper` and
  `pressed`, `Slot` with no caption, a `height` and a `ref`, `api.pass`. Inbox: cards draggable
  when anyone may get them; `PassTo` in the bar; the card leaves at once and comes back with the
  hub's words on a red-edged slip at the top of the panel. The receive box: the third round button
  and `PassRow`. "via" in the receive, look and revise boxes; the arrow on the inbox card and on
  Sent's Large card and List row (`Shown.via`). The store reads the boxes again when the desk's link
  with the hub comes back (a task passed on while away is told by no event of its own).
- Docs: design sections 4, 5, 6, 8, 10 and a new part of 12 (the owner's words, one line for each
  thing done); the guide (the examples, the screens, passing a task on, the curl line);
  `docs/plugins.md` (the route, its notes, the `task` event); follow-ups 24 to 28; four pictures in
  the visual record (`2026-12-03-s13-*.png`).
- No dependency, setting or event name added. The icon is Tabler's `IconArrowForwardUp` (in 3.46.0).

How it was checked
- `pnpm check`: Biome clean, type checks, 541 unit tests (479 before). New: the machine's pass and
  each rule (not yourself, not the sender, only waiting, only the receiver, may go round, revise
  keeps `to` and `via`, an old task reads `via` []); the hub's answers (200, 403, 404, 409, 400 ×6
  with the task unchanged), lists, files (the new receiver reads them, the old one gets 403), and the
  event to the sender, the passer and the new receiver but not a fourth person; the desk's route,
  refusals, its own stream (task then state), a task going round between two desks, `spot.api`
  passing a task from a plugin, the mirror; the examples' passed task; the drag (dragstart shows the
  faces in order, dragover lights one, dragleave unlights, drop passes and the card leaves before the
  answer, dragend puts them away, a file's drag does nothing, nobody to pass to, a card leaving
  mid-drag, the row scrolling at its ends), a refusal, the box's button and row (shown, pressed,
  away, swapped with Why?, a face passes and closes, not shown with nobody), "via" in every box and
  the arrow on every card, the store's reload.
- `pnpm test:e2e`: 25 passed, three runs in a row. New `pass.spec.ts` (runs first by name): Cleo
  joins the hub directly (global setup, `SPOT_E2E_CLEO`); she sends Ash a task, Ash drags it onto
  Bob's face with `page.mouse` (the face lights), it leaves Ash's inbox and is in Bob's with "Passed
  on by Ash", Cleo's copy has Bob, Bob's box shows "via" Ash; Bob passes it back with the box's
  button; Ash sends Cleo a task, Cleo passes it to Bob, Ash's Sent card shows Bob and "Passed on by
  Cleo" without a reload (List: the arrow before the name), the box "to Bob via Cleo".
- `pnpm --filter @spot/web build`: built.
- By mouse in Chromium on `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s13` at 1440×900 and
  1100×700: dragging a card lit Bob's face (40px measured), a drop elsewhere did nothing, the box's
  row opened and closed, Bob dragged Ash's task onto Priya and Ash's Sent, List and box followed; no
  cursor but the arrow, no console error. With 30 more people the row (1540px in 755px) scrolled to
  its end with the card held there, the bar kept its width and the page did not scroll sideways, and
  a drop on the 29th face passed it. With the hub stopped, a drag and the box's button each put the
  card back under "The hub at … cannot be reached.". With a 14-line prompt the row kept the slot's
  363px. Everything I started is stopped; only the owner's demo is on 4500, 4510 and 4511.

Decided here (the brief said nothing, or what I saw changed a size)
- Who is told what: anyone who is neither the sender nor the receiver gets 404, as on every task
  route, the one who just passed it included; 403 is the sender's. Checked in the order 404, 403,
  409, 400.
- Whether `to` is on the hub is the hub's to check (`apply` knows no people); `passRefusal` says
  the other two rules for the hub, `apply` and anything else.
- The desk drops a task passed on from its memory rather than keep one it can no longer read; the
  web store reloads on the hub's return for the same case.
- A drag carries `application/x-spot-task`; a face lights and takes a drop only for that. The card
  being dragged goes `--card-dim` where it was (in the mock). Each face sits in a 44px place, so
  one growing moves no other. "pass to" is 20px in the bar (22px in the box, as "from").
- The row scrolls when the card is held within 40px of either end (12px a dragover): without it a
  row wider than the bar could not be reached mid-drag.
- A refusal is said at the top of the inbox panel (the box has closed by then), and goes at the
  next drag or opened card.
- The box's pass row sits in a paper slot with no caption, at the height of the slot it replaces;
  the button stays pressed in (`aria-pressed`) while it is open; the ask panel closes while it is
  open, as while sending back. Its faces are buttons named "Pass it to <name>", their `title` the
  name.
- "via" faces are 32px, top-aligned with the person's face; in revise they follow the receiver. The
  inbox card's arrow sits 4px right of the face, inside the face's column.
- The sender's Sent card is checked by mouse with Ash as the sender and Cleo, who has no screen,
  passing it on through the hub; the drag is checked with Cleo as the sender.

For the next person (S14)
- My scripts are in `/tmp/spot-s13/` (`walk.mjs` the drag and the box, `sent.mjs` Bob passes by drag
  and Ash's Sent, `crowd.mjs` 30 more people, `refuse.mjs` with the hub stopped, `steady.mjs` the
  long prompt, `mock.mjs` and `mockzoom.mjs` the mock), not in the repository.
- `pass.spec.ts` runs first by name and leaves both inboxes empty and nothing sent back. Cleo is on
  the hub for every spec now (a third face in compose and in Tally).
- jsdom has no DragEvent: `fireEvent.dragStart(el, { dataTransfer })` takes a stand-in, and a
  pointer position must be put on the event by hand (see the row-scrolling test).
- My demo's hub cannot be stopped alone: `tools/demo.mjs` stops everything when its hub stops. Run
  the hub and a desk by hand on the same homes for that.
- Open: follow-ups 13 to 28.

## 2026-12-03 · Workspace redesign

- The Inbox now aligns tasks, senders, and arrival times. The desktop rail names each screen and collapses to icons on small windows. Dashboard and Sent retain all three views. Task review, compose, folder selection, run logs, receipts, Settings, and Tally use the same light surfaces and native system typography.
- The shared tokens live in `design/tokens.css`. The offline mock illustrates the layouts, and the plugin stylesheet serves the same tokens. Removed the three custom font packages and the mock's font files.
- Checked with Node 24. `pnpm check` passed all 541 unit tests, `pnpm test:e2e` passed all 25 Chromium cases, and the web production build passed. Clicked through review, folder selection, asking an agent, compose, board views, run receipts, and Settings. Checked compact layouts at 390px and 420px. Screenshots are in the December 3 visual record.
- Future UI work should follow the revised screen guidance in `docs/plan/design.md` and `design/mockup.html`. Older unit briefs and handoffs describe the previous appearance.

## 2026-12-03 · S14: review of the receipt, the stamp and passing on, in the redesigned workspace

What changed
- The hub, desk and core (`63a37f0`): a pass sets `result`, `runPrompt` and `costUsd` to null (after
  a failed run, a send-back and a revise, the next person could read the earlier receiver's note to
  the sender, the prompt they ran and the files they handed back); the Dashboard's signal counts a
  failed run only while its task stands failed with me (a pass lit the passer's spot for good;
  `DeskContext.linked()` is new); a turn's time and tokens are saved as the turn ends (a desk closed
  while the proofs were checked lost them); a note refuses every line break (U+0085, U+2028, U+2029,
  \v, \f too). Design sections 4 and 6 and `docs/plugins.md` say so.
- The screens and the mock (`a1270f7`): "<1 s" for a time under a second; "<$0.01" for a cost two
  places would show as "$0.00" (`money` in `parts/ago.ts`, on the receipt, the cards and the run's
  chip); the run's right column `clamp(290px, 25vw, 360px)`; the "pass to" faces right after the
  screen's name, each named under it, the lit one with the focus ring and its name in the accent,
  the row overhanging the bar by 8px each side so the bar never grows, and covering the bar's
  heading under 700px; the box's top keeps the person and "via" in one `.whom` group that goes under
  a long title (`Top`, `Revise`), "via" faces wrap; the inbox row's arrow right after the face
  (`Who` puts its children before the name); the box's pass row has the caption "Pass to"; the small
  faces lost their 2px outline; the note's field has the fields' weight. `design/mockup.html`:
  screens 29 to 36 as the app is, 37 and 38 the stamp question.
- `da79e3b`: the receipt's mouse test reads "<1 s".
- Docs: `docs/plan/look-review-3.md` (every rule of S12 and S13: holds, broken, or replaced by the
  redesign; the code review; by use; real agents; the look), question 5 in `look-questions.md`
  (badge or stamp), design sections 8 and 12, the guide, `docs/morning.md` ("The receipt, the
  stamp, passing on"), follow-ups 19, 21 and 27 updated and 29 to 33 added; 14 pictures in the
  visual record.

How it was checked
- `pnpm check`: Biome clean, type checks, 545 unit tests (541 before; new: the pass clearing the run
  before, in core and through the hub with a file and a note; the failed run's spot through
  send-back, revise and pass; a desk closed mid-check keeping the turn's time; the note's line
  breaks; "<1 s", "<$0.01"; the faces' names and place; the box's top; the arrow after the face; the
  pass row's caption).
- `pnpm test:e2e`: 25 passed (the drag test now checks the face's name and that the card under the
  pointer does not move).
- `pnpm --filter @spot/web build`: built.
- By mouse in Chromium with scrollbars shown, on `pnpm demo --ports 4530,4531,4532 --home
  /tmp/spot-s14` at 1920×1080, 1440×900, 1100×700 and 420×800, every picture looked at: a run to
  done by mouse with its note, Bob's box the same; failed, stopped, waiting for a proof and done by
  hand (the badge lands once, not on return or reload); the boards in Large; a pass by drag and by
  button round a chain of three with Bob's card following live; Escape, drops on nothing, a
  withdrawal mid-drag and at the press, two tabs; fourteen people, a 120-character title, 24-character
  names; the bar's height and the first card's place measured unchanged during a drag at all four
  sizes; edge scrolling at 1100. No console error, no sideways scroll.
- Real agents, once each, by mouse, a task making `hello-spot.txt` under /tmp: Claude Code 2.1.332
  with haiku (4 s, 1 turn, 49,223 / 495 tokens, $0.0034) and Codex 0.173.0 (29 s, 1 turn, 149,358 /
  903, no cost, no model); both receipts the same for the sender.
- A second agent read the S12 and S13 code for ways to read or change a task one should not, with
  throwaway tests; its four real findings are fixed above or are follow-ups 29 and 30.

Decided here
- "<$0.01" for a cost above zero under half a cent (the brief named only "<1 s"); two places stay.
- The faces moved: dragging to the far right was judged awkward by use (1,064px at 1440 to an
  unnamed 32px target); right after the heading is the nearest the bar is to the cards. Names
  under them because a `title` does not show mid-drag.
- The lit face's ring is the focus ring (`--line`), not S13's mint, which hardly showed on the light
  bar.
- A pass clears the earlier run rather than hiding it per viewer; the sender loses the earlier
  file proof's link too (the file stays its uploader's). Revise is left as it was.
- The arrow after the sender's face, before the name, as the design's words and Sent's List have it.
- The receipt keeps its title, though it repeats the heading (S12 lists it), and stays 360px and
  centred in the sender's box (follow-up 33).

For the next person
- My scripts are in `/tmp/s14/` (`lib.mjs` opens Chromium with scrollbars; `a.mjs` a run by mouse,
  `c.mjs` the proof and landing, `e.mjs` a pass chain, `f.mjs` breaking it, `g.mjs` long names,
  `real.mjs` the real agents, `record.mjs` the record's pictures, `mock.mjs`/`mockq.mjs` the mock);
  shots in `/tmp/s14/shots/`. `/tmp/spot-s14/shots` holds an earlier, cut-off try's pictures: not
  mine, not used.
- Playwright's headless Chromium hides scrollbars; `ignoreDefaultArgs: ["--hide-scrollbars"]` shows
  them as the owner's browser does.
- Open: question 5 (badge or stamp), follow-ups 13 to 33.

## 2026-12-03 · S15: a dark theme by default

What changed
- `design/tokens.css`: the dark tokens at `:root` (the first look's values; the redesign's names
  as the brief started them) and the light ones at `:root[data-theme="light"]` (the redesign's,
  unchanged), each with its `color-scheme`. The shared rules (`.sticker`, `.press`, the focus ring,
  scroll bars) are written once for each theme under `:where(…)`, so the light ones weigh what they
  did and the light theme draws exactly as at f8dc0cb; the dark ones serve anything but light (a
  page with no `data-theme` is dark). The dark desk has the dots, weight 600, no drawn-in bold.
- `design/dark.css` (new; the app keeps an exact copy, `apps/web/src/theme/dark.css`, compared by a
  test and left out of Biome as the tokens copy is): the first look's stickers and wells on every
  part of the redesigned screens, every rule under `[data-theme="dark"]`. app.css is unchanged: it
  lays out both themes and paints the light one.
- The rail in the dark: a `--rail` sticker in the redesign's place; the owner's icons
  (`design/icons/dark/`, from 4f0139c) on light tiles, mint for the screen you are on, names in
  Lilita; the spot as the mark; the spot on a tile's corner. Icons now sit in `icons/dark/` and
  `icons/light/`, in `design/` and in `apps/web/src/`; `icons/index.tsx` exports `icons[theme]`.
- Choosing: a script in `apps/web/index.html`'s head (`<html data-theme="dark">`, then
  `spot.theme`); `theme/theme.ts` (`themeOf`, `storedTheme`, `setTheme`, `startTheme`, `useTheme`;
  another window's change is followed through `storage`); Settings' Theme well after You (moon and
  sun chips, the permission's control, now `Choice`); the rail and `PluginScreen` read the theme.
- Plugin pages: `PluginScreen` puts `data-theme` on the page's `<html>` on load and on each change;
  `/spot-client.js` does the same on import and follows `storage`; `/spot-tokens.css` carries the
  dark theme's two fonts again (`page.ts` as at 4f0139c); Tally's dark rules in `tally.css`.
- Dependencies: `@fontsource/lilita-one`, `@fontsource-variable/nunito`,
  `@fontsource-variable/jetbrains-mono` (5.3.0, as at 4f0139c) back in the web app, imported in
  `main.tsx`; the first two back in the desk too, for `/spot-tokens.css` (a plugin page's type in the
  dark). `design/fonts/` holds fontsource's three files for the mock.
- The mock (`cd13112`, with the app): dark by default, a switch at its top (`?theme=light` opens the
  light one), `dark.css` linked, both icon sets on every tile, a short block for its own markup,
  Theme in Settings (`74ffc43`). In the light theme it is as it was but for that well.
- Docs: design sections 3, 8 (two themes; the light sidebar; Theme; icons), 9 and 12; AGENTS.md's
  look in two lines (and "no themes beyond the two"); the guide; `docs/plugins.md` (the theme);
  follow-ups 34 to 38; 30 pictures under 2026-12-03 (`dcbde3a`).

How it was checked
- `pnpm check`: Biome clean, type checks, 556 unit tests (545 before; new: dark with nothing stored
  and with anything but "light", the head script run from `index.html` by the same rule, a choice
  shown at once and remembered, another window followed; Settings' Theme radios and that nothing
  goes to the desk; the rail's icons for each theme; a plugin page given the theme on load and
  following a change; `/spot-client.js` setting and following it; the copies of `dark.css` and both
  icon sets; the two token blocks over the same names; `dark.css` all scoped, nothing see-through).
- `pnpm test:e2e`: 26 passed. New `theme.spec.ts`: dark and its desk colour, Light in Settings at
  once with no load, still Light after a reload, back to Dark. `window.spec.ts` now measures the bar
  from the rail's place (its box plus its margin), as the dark rail stands 14px in.
- `pnpm --filter @spot/web build`: built.
- Light, before anything changed: every screen at 1440×900 on `pnpm demo --ports 4530,4531,4532
  --home /tmp/spot-s15` (and `--empty`). After: the same screens in Light compared pixel by pixel in
  Chromium: only clock times differ, and Settings has the Theme well. At 1100×700 and 420×800 the
  same against f8dc0cb's own build (unpacked under /tmp, served by my demo): the same result.
- Dark, by mouse at 1440×900, 1100×700 and 420×800, every picture looked at: the inbox, the box,
  the ask panel (the scripted agent answering), the folder picker, sending back, passing on by drag
  and by button, a new task, revise, the Dashboard and Sent in each view, a run in each state, the
  receipt on a run and in the sender's box, Settings, Tally, the empty screens, Settings before
  joining (a lone desk on 4531). A card lifts 1px under the mouse and sinks 3px onto its shadow when
  pressed; the keyboard's ring is the lilac line; no element has a hand cursor; no console error.
  The mock photographed screen by screen in both themes. Everything I started is stopped; only the
  owner's demo is on 4500, 4510 and 4511.

Decided here (the brief said nothing, or what I saw)
- `dark.css` lives in `design/` (the look is decided there) and is copied, so the mock and the app
  share one dark skin. Its rules sit after app.css and outweigh it; where app.css changes a size for
  a narrow window, `dark.css` repeats it (a run's title, the ask field, the compact inbox's time).
- No token value was changed after looking. `--danger` (#ff8a8a) and `--success` are words on the
  dark only; on every pastel the words are ink.
- The rail stands 14px from the window's edges in the same 216px place (188px wide; 48px under
  700px, 6px in), so nothing right of it moves. Tiles: 38px paper tiles with 28px icons, the chosen
  one mint and its row `--rail-active`; Settings is the first look's quiet tile.
- Page heads are wells with room inside (14px by 18px), so what is under them sits about 30px lower
  than in Light; widths and every other place are the light theme's. A run's bar stays on the desk,
  bare, as the first look had it.
- The shade is a solid `--well`, the folder picker's too: the task box behind the picker is hidden
  while choosing.
- Inbox rows are rows of the well: `--rail` under the mouse, no lift; a row being dragged goes
  `--panel` with dim words. Lanes keep the redesign's dots for Running and Finished (in an ink
  ring); Needs you has the spot; counts are small paper pills.
- Round buttons are circles; chips carry the small drop and sink onto it; a checked or pressed chip
  and the pressed round button are sky (as the first look's chosen permission and proof chips);
  anything dull is `--card-dim` with ink.
- The badge, in the dark, is the first look's stamp at the badge's place and size: mint or red, the
  ink outline doubled, capitals in Lilita, turned -6°, coming down from 2.2× once. Question 5 (badge
  or stamp) stays the owner's.
- "from", "to" and "via" are Lilita in `--hand`, turned -8° (the sketch's "from"); "pass to" and the
  receipt's "from" are in `--line`, as `--hand` does not read on the dark.
- The receipt is a well (the brief's list), lines in JetBrains Mono, its title and cost in Lilita
  (follow-up 36). The mock's fonts are fontsource's files, as the app's are.
- `/spot-client.js` gets no new member; a page reads the theme from its `<html>`.

For the next person (S16 on)
- Everything visible must be right in both themes: Settings' Theme, or localStorage `spot.theme`
  = "light" (my screenshot script sets it with an init script).
- Change the dark skin in `design/dark.css`, then copy it to `apps/web/src/theme/dark.css`; keep it
  in Biome's format (format a copy under /tmp with `biome format`, the folder is not linted).
- A new screen in the mock: use the app's markup and the dark theme comes from `dark.css`.
- `/spot-tokens.css` is read once when the desk starts (fonts inside): restart a desk to see tokens
  changes in a plugin.
- My scripts are in `/tmp/s15/drive/` (`lib.mjs` opens Chromium with a theme and scale,
  `shoot.mjs` every screen, `empty.mjs`, `join.mjs`, `mock.mjs`, `diff.mjs` a pixel diff in the
  browser, `press.mjs`, `stop.sh` stops only my demo), not in the repository.
- Open: follow-ups 13 to 38, question 5.

## 2026-12-03 · S16: what the boards and the inbox say

What changed
- `@spot/core` and the desk (`8d36106`): `Handled` (`taskId`, `title`, `from`, `what`
  `sent-back`/`forwarded`, `to`, `reason`, `at`) and `DeskState.handled`. `desk.db` has a `handled`
  table (an older one is given it, empty). `apps/desk/src/handled.ts`: `handledOf(task, me)` makes
  the record from the hub's answer to my `reject` or `pass` (its last such event by me);
  `backWithMe` says when it goes (the task waiting in my inbox again, heard at once or on a reload).
  `GET /api/handled`, and the same list in the state, so the `state` event tells it. Faces:
  `avatarSvg` draws a flat portrait (`faceParts`: six skins, nine hairs, six hair colours, six
  shirts, four mouths, glasses, beard, earrings about one in four each); `spot.face` the same.
  `tools/examples.mjs`: Ash passes Mo's "Update the status page copy" to Priya, Bob passes Priya's
  "Find why the login page is slow" to Mo (each already sent one back).
- The screens (`c9a889d`, `65d7f21`): Dashboard lanes Needs you (needs-*, failed), Running, Done
  (done, stopped, my handled tasks; newest first by end); a run whose task moved on leaves the
  board (`stands`, the signal's rule); `HandledTile` and `dashboard/HandledBox.tsx` (read-only).
  Sent: Sent back, Waiting (with failed), Running, Done (done, stopped, by end). `parts/Badge.tsx`
  replaces `Stamp.tsx`: one `.badge` (Done, Not done, Stopped, Sent back, Forwarded to + 20px face
  and name), on Large cards, a List column, the receipt (Done or Stopped) and the run's Definition
  of Done. `PersonUnit` in `Face.tsx` (the Large card's top right); a square's `title` "<title> ·
  <name>"; the run's bar names its sender. `Shown.time` (`CardTime`): `runningFor` while running,
  `duration(workMs)` once done or stopped, nothing else; `ago` is gone. `when(at, year)` in
  `parts/ago.ts`: the inbox's Received (`receivedAt`: the last sent, revised or passed-to-me event)
  and the receipt. The store also loads `GET /api/tasks` so the Dashboard knows where an ended
  run's task stands. Faces fill their circle (every `.face svg` size rule went; Tally's too).
- The mock (`e478080`): screens 20 to 22, 24, 28, 32 and 35 drawn again from the app's markup by a
  script; the inbox's and the receipt's times; run bars name the sender; new 39 and 40 (the box of a
  task I sent back, passed on); 37 and 38 and the stamp's rules gone; the faces are portraits.
- Docs: design sections 6, 8, 10 and 12; question 5 answered; the guide; `docs/plugins.md` (the
  route, the state, `spot.face`); follow-ups 39 to 44; the visual record (seven pictures under
  2026-12-03, `2026-12-03-s16-*.png`, the faces sheet among them).
- No dependency, setting or event name added. New route: `GET /api/handled`.

How it was checked
- `pnpm check`: Biome clean, type checks, 581 unit tests (556 before). New: the records (made on a
  send-back and on a pass, gone when revised back or passed back, kept over a restart, none before
  joining, an older `desk.db` loading, newest first, a later one replacing the first), the stream
  telling the record, the examples' records; the faces (same seed same SVG, 20 seeds at least 15
  faces and 500 nearly all different, every choice reached, about one in four for each extra, no
  script, link, text, gradient or line, every shape filled and closed, under 4 KB); the lanes of
  both boards for every state and status, the handled cards and their box, the order by end, a run
  leaving the board when its task moves on; each badge and none on failed, in Large and List; the
  person unit; the square's title; when a time shows and what it reads; `when` (midnight, noon,
  single-digit day and hour, the year), `runningFor`, `receivedAt`; the run's sender.
- `pnpm test:e2e`: 28 passed, twice in a row. New `boards.spec.ts`: Ash sends Bob's task back and
  finds it in Done with "Sent back" and its box; Bob sends it again and the card leaves at once;
  Ash passes it to Cleo and finds "Forwarded to Cleo" with the face and name, in Large and List; a
  `[fail]` run is in Needs you with its error, no time, no badge, the rail's spot on and Bob's Sent
  showing it in Waiting; saying something makes it done. The older specs now look for "Done", the
  person unit and exact tile names (the badge's "Stopped" matched the tile "stopped").
- `pnpm --filter @spot/web build`: built.
- By mouse on `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s16`, Ash's desk, in both themes at
  1440×900, 1100×700 and 420×800: the Dashboard and Sent in each view, both handled boxes, a run
  waiting for a proof and a done one, the look box, the inbox; no console error, no hand cursor, no
  sideways scroll. Measured: the forwarded badge's name whole in List at 1440 and 1100 in both
  themes (cut at 420 in the light theme only), "1 min 12 s" whole. The faces sheet at 96 and 28px
  looked at in both themes; the afro's hair left a band of skin at the top of the head, fixed. The
  mock photographed screen by screen in both themes. Everything I started is stopped; only the
  owner's demo is on 4500, 4510 and 4511.

Decided here (the brief said nothing)
- The record is made from the hub's answer in the desk's reject and pass routes, not from the
  stream, so it is exactly "when I send a task back or pass it on" (follow-up 40). When the hub's
  own word arrives before its answer, the screens hear the state twice (the test allows it).
- `handled` rides in the state (loaded at the start, told by `state`), not a new event name.
- A run whose task has moved on since it ended (back in my inbox, withdrawn, or one I handled) is
  left off the board; for a failed one that is the Dashboard spot's own rule (task failed or
  running, or unknown). A task I handled shows its record, not its run.
- The handled card's tile is paper with the arrow (`IconArrowBackUp`, `IconArrowForwardUp`); it is
  not dimmed (only done cards are). Its box: "from" and the sender at the top, a slot "I sent it
  back" or "I passed it on" with the badge and the day and time with the year, then "Why?".
- The badge keeps landing once when it comes while a screen is open; in the dark it drops a few
  pixels from 1.2×, unturned. In the light, Stopped is a white pill with the thin line; Sent back
  is pink with the danger words; Forwarded is sky with the info words.
- List: the badge in a column of its own, last (198px); under a 1100px board the agent's column
  goes so titles keep room; under 720px the badge sits on the third line between the person and the
  cost. The time column is 66px.
- On a Sent card the small forward arrow (who passed it on) stands just before the person unit.
- A running card's time: "<1 min", "12 min", "1 h 5 min", moved on every 10 s.
- Done on Sent is ordered by `result.endedAt`; the other lanes keep Sent's order.
- Faces are drawn 10% larger than the 40×40 box (a `transform` on the group) so they read at 28px.

For the next person
- My scripts are in `/tmp/s16/drive/` (`walk.mjs` every changed screen in a theme and size,
  `measure.mjs`, `faces.ts` and `sheet.mjs` the sheet, `mock.py` and `mock2.py` the mock's boards,
  `mockshot.mjs` the mock by screen number, `grid.mjs` pictures side by side, `stop.sh`), not in the
  repository.
- `boards.spec.ts` runs first by name; it leaves both inboxes empty, nothing sent back, and two
  handled records and a done run on Ash's Dashboard.
- Playwright matches names as substrings without regard to case: the tile "stopped" and the badge
  "Stopped", "sent back" and "Sent back" need `exact: true`.
- The mock's board screens were written by `/tmp/s16/drive/mock.py`; to change them again, edit the
  HTML or write the cards the same way (the app's markup).
- Open: follow-ups 13 to 44 (39 to 44 are mine), question 1 to 4.

## 2026-12-03 · S16b: the dark theme, calm and professional, with character

Judged against the owner's two complaints (`.docs/visual/2026-12-03-s16b-beside.png`: the light
redesign, this dark theme, S15's, side by side on the Dashboard at 1440×900):
- Between them? Yes. It keeps the light redesign's structure and calm (thin lines, plain panels,
  flat cards, quiet type) and keeps from S15 only what gave it character, in small doses: the
  aubergine of the dark, the orange spot on what needs you, the pastels on the state tiles, badges
  and faces. Nothing is outlined in ink, nothing has a hard shadow, nothing sinks or is turned.
- Would a team lead show it to their team without apology? Yes: it reads as a work tool, as Linear
  or GitHub's dark themes do; no part of it is a toy.
- Could they tell it apart from any other dark dashboard? Yes, by the few things that are Spot's own:
  the purple-black (not grey) dark, the orange spot as the product's mark and on every "needs you",
  the pastel state tiles with ink icons, Space Grotesk's headings and the portraits. No token value
  was changed after looking; both answers were yes on the first full look, so nothing was changed
  for the judgement itself.

What changed
- `design/tokens.css` (and the copy): the dark set as the brief gives it, `--float` new (the light
  set gets `0 2px 6px #1921390a`, the shadow its boxes had); the dark's shared rules rewritten: the
  dot grid (1px, 24px apart), a 1px `--line-dim` line and light words on a `.sticker`, colours that
  change over 100ms, the 2px `--line` focus ring 2px away. S15's heavier body weight and its press
  movement are gone. The light block is untouched.
- `design/dark.css` (and the copy) rewritten from an empty file: 291 lines, only what the dark
  paints differently: heading weights, the rail's line and 2px accent bar, the 22px page name in the
  light theme's line, the inbox's table body inset, the 70% shade, inset box sections and fields,
  chips (paper, a pastel only on the icon), the chosen of a few, quiet and danger buttons at 8px,
  faces' line, the spot on "Needs you", cards in all three views, facts parted by "·", state tiles
  (orange for needs-you), the flat badge growing from 0.9 in 150ms, the log, Settings' wells, the
  receipt in the mono font.
- `apps/web/src/theme/app.css`: the words of 14 rules on a surface take `--text` where they took
  `--ink` (one colour, #202637, in the light theme; `--ink` is now the words on a pastel), and `.box`
  takes `--float`. Nothing else.
- One set of rail icons again (`design/icons/`, `apps/web/src/icons/`): the four line icons, and
  the theme's mark: `spot.svg` (the spot, new: an orange dot, no outline) in the dark, `mark.svg`
  (the redesign's, the old light `spot.svg`) in the light. `icons/index.tsx` exports `icons` and
  `marks`; `Rail.tsx` has no `mark` tiles and the inbox tile no `inbox` class (with its test).
- Fonts: `@fontsource-variable/space-grotesk` and `@fontsource/ibm-plex-sans` 5.3.0 (released
  2026-07-19), pinned, in the web app (`main.tsx`: Space Grotesk, Plex 400, 500, 600, JetBrains
  Mono) and the desk (`/spot-tokens.css` carries Space Grotesk and Plex 400/500/600 as data); Lilita
  One and Nunito removed with their imports; `design/fonts/` likewise for the mock.
- Tally: its dark rules rewritten (the 22px name, the thin line on cards and faces).
- `design/mockup.html`: the fonts, the tiles' one icon set, the spot as the dark mark (the second
  set's symbols gone), its words in `--text`, boxes with `--float`, a short dark block for its own
  markup (its own 2px lines are 1px in the dark). Its light theme is pixel for pixel as it was.
- Tests (581 → 587): the icons' one folder and both marks; the dark tokens (thin, no hard shadow,
  the new fonts); dark.css short, see-through only in its shade, its badge growing from 0.9 in
  150ms; the sticker look gone from the dark tokens, the dark shared rules, dark.css and Tally's dark
  rules (no Lilita or Nunito, no line of 2px or more, no `0 Npx 0` shadow, nothing turned or moved,
  no `:active`; each of these fails on S15's files); the rail in both themes; the plugin page's
  fonts; the e2e theme spec (the new desk colour, line icons and the spot mark, the title font).
- Docs: design sections 3, 8, 9 and a new part of 12 (the owner's words, one line on what changed);
  AGENTS.md's lines on the look; `docs/plugins.md` (the fonts, Tally); follow-ups 34 and 36 taken
  out (no longer apply), 45 to 47 added; 32 pictures under 2026-12-03 (`2026-12-03-s16b-*.png`).

How it was checked
- `pnpm check`: Biome clean, type checks, 587 unit tests. `pnpm test:e2e`: 28 passed (after the
  main commit and again at the end). `pnpm --filter @spot/web build`: built.
- Light, before anything changed: every screen at 1440×900, 1100×700 and 420×800 on my demo
  (`pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s16b`), and the build kept. At the end, on one
  running demo, each screen shot with the build from before and the new one and compared pixel by
  pixel at the three sizes, plus the empty screens (`--empty`) and Settings before joining (a lone
  desk): the only differences are the running card's clock ("<1 min" against "1 min") and the ask
  panel's transcript (my walk asks once more each time). Tally, served by the desk, compared with the
  very first shot: identical. The mock in Light: only the hopping dots' phase differs.
- Dark, by mouse in Chromium at 1440×900, 1100×700 and 420×800, every picture looked at: the inbox,
  the task box, the ask panel (the scripted agent answering), the folder picker, sending back,
  passing on by the button and by dragging (the head does not grow; the face lights), a new task,
  revise, both handled boxes, the Dashboard and Sent in each view, a run in each state, the receipt
  on a run and in the sender's box, Settings, Tally, the empty inbox, Dashboard and Sent, Settings
  before joining. Under the mouse: a card takes `--card-up` and the `--line` line, buttons and chips
  lighten, nothing moves; the keyboard's ring is the 2px line 2px away; the badge grows in 150ms
  and not at all with reduced motion; no console error.
- Searched (section 4 of the brief), in the browser over every element of every screen above and of
  the mock in the dark: a line of 2px or more, a shadow with no blur, a transform that turns or
  moves, Lilita or Nunito, a hand cursor. Found only the mock's dashed rule over screen 35's List
  (2px, now 1px in the dark); the faces' own 1.1 scale, the soft `--float` and the hopping dots are
  what remains. In the files: `Lilita|Nunito` (only the tests that say they are gone, and old
  records), `0 4px 0`-style shadows, `rotate(`, `translate` and `:active` in the dark sheets (the unit
  test above), pastel fills on cards, boxes, buttons and rail tiles (none: chips, buttons and boxes
  are `--paper`/`--panel`), the solid shade (now 70% of the page's colour).
- Contrast, computed (WCAG): `--text` 14.4:1 on `--panel`, 16.0 on `--well`, 13.2 on `--paper`;
  `--text-dim` 6.2:1 on `--panel`, 6.9 on `--well`, 5.7 on `--paper` and `--card-up`, 5.4 on
  `--rail-active`; `--ink` on every pastel 7.6 or more (on the spot 8.6); `--danger` 7.1 on `--panel`; `--on-accent` on `--accent` 6.5.

Decided here (the brief said nothing)
- The two marks are files in the one folder: `spot.svg` is the spot (the word table's name for the
  orange dot), `mark.svg` the redesign's tile mark.
- The page name is 22px in a 34.5px line (the light's 30px × 1.15), so every screen starts where it
  does in the light theme and the "pass to" faces (60px) fit beside it without the head growing.
- Plex is loaded at 400, 500 and 600, so app.css's 450, 550 and 650 draw at 500, 600 and 600: dark.css
  puts running text (second lines, the prompt, fields, the ask transcript, the note) back at 400 and
  the rail's names at 500 (600 for the screen you are on). Follow-up 45.
- Inset (`--well`): the lanes (so `--card` cards stand on them), the box's sections, fields, the log,
  the inbox's table body (with `--panel` for its head). On `--panel`: boxes, Settings' wells, the
  receipt (with `--r-box`, as the brief's pop-up; no shadow while it is not floating).
- Chips are `--paper` with `--text` words, the pastel only on the icon (cost mint, proofs sky, ask
  yellow); a chosen one is `--accent-soft` with light words; an unchosen choice dim. Settings' Theme
  and permission stay separate chips, as the light lays them out (follow-up 47).
- The second shade, behind the folder picker over the box, is the page's colour at 40%.
- "Needs you" (and Sent's "Sent back") marks its lane with the spot; Running the accent, Done the
  mint, as the light's dots.
- Under the mouse a quiet button is `--paper` mixed 8% with `--text`, its line a little lighter; a
  view of the switch gets a light icon and no fill, so the chosen one stays the one filled.
- The receipt's title is a task title, so it is in the title font; its lines and its total in mono;
  the note stays in the body font (a person's words).
- The running tile's dots still hop (the design names them; follow-up 46).

For the next person
- S17 (the receipt as a pop-up): a box in the dark is `--panel`, the line, `--r-box` and `--float`
  through app.css's `.box` already; keep the receipt's lines in the mono font.
- Change the dark skin in `design/dark.css`, format it with Biome outside the repository (design/ is
  not linted) and copy it to `apps/web/src/theme/`; `/tmp/s16b/drive/fmt.sh` does both.
- My scripts are in `/tmp/s16b/drive/` (`shoot.mjs` every screen without changing the demo's data,
  `compare.sh` the light theme with the old build and the new against one demo, `diff.mjs`, `scan.mjs`
  the sticker-look sweep, `hover.mjs`, `empty.mjs`, `join.mjs`, `badge.mjs`, `beside.mjs`), not in
  the repository; the build from before S16b is in `/tmp/s16b/before-dist`.
- Starting the demo with `HOME` set to a folder of your own keeps your real folders out of the
  folder picker's pictures. A `pgrep -f` pattern written into your own command line matches your own
  shell (keep it in a script file).
- Open: follow-ups 13 to 47 (45 to 47 are mine).

## 2026-12-03 · S17: the receipt as a pop-up, with the prompts and every input given to the agent

What changed
- The inputs and the receipt as data (`0d216b3`). `@spot/core`: `InputKind`, `Input`,
  `MAX_INPUT_TEXT` (20,000), `MAX_INPUTS` (500), `cutInputText` (longer is cut with " …", a
  two-unit character never split), `addInput` (past 500 it drops the input and says `cut`);
  `Run.inputs`, `TaskResult.inputs`/`inputsCut`, `FinishBody.inputs` (500 at most)/`inputsCut`, all
  zod defaults, so old runs and results read [] and false; `apply("finish")` carries them.
  `receipt.ts`: `Receipt` (the brief's shape), `GivenPrompt`, `receiptOf(task, result, files,
  status?)`, `outcomeOf`, `handedBackIds`. The desk (`runs.ts`, `given()`): an input at `say`
  (`answer` with the run's question while `needs-input`, else `message`), `permit` (`allow`/`refuse`,
  `about` one "tool input" line for each thing refused), done by hand (`by-hand`, `about` the asked
  proofs not met, one a line, as `proofNames` says them, or null) and `stop`; `finish` carries them
  and `memo.inputsCut`; `memo.handed` keeps the `FileRef`s of the files handed back. The hub: `GET
  /tasks/:id/receipt`. The desk: `GET /api/tasks/:id/receipt` (`HubClient.receipt`,
  `Runs.settled`, `Runs.ownReceipt`). The scripted agent (`fake.ts`, `marksOf`): several marks give
  one to each turn in the order written, and the model may name several, parted by commas.
- The screens (`f0885d6`). `parts/Receipt.tsx`: the old `Receipt` is now `Numbers` (region "The
  numbers"); `billOf`, `givenEntries`, `Given` (region "What the agent was given"), `ReceiptButton`,
  `receiptJson`, `Reader`, `ReceiptBox` (the pop-up: fetches `api.receipt`, "Copy as JSON", Close).
  `Run.tsx`: the receipt and its badge are out of the right column; the button sits in `.run-meta`
  after the cost chip, on the task's latest run once it has ended; the note's field is in the
  pop-up. `TaskBox.tsx` (look): the receipt is out; the Summary slot shows whenever the task has a
  result, its caption holding the button. `app.css`: the button, the box (760px, window less 48px,
  container `receipt`, side by side from 596px of inside = a 640px box, the whole window under
  700px), the entries, a lighter shade over a box (`.box ~ .shade`); `design/dark.css` (and the
  copy): the same lighter shade in the dark.
- The mock (`b858876`): screens 29 (the button with the chips; the long receipt out; Summary in),
  30 and 14 (the button beside the summary's heading; the receipt out of 30), new 41 (the pop-up over
  a run: prompt as sent, a different prompt as run, an answer, a message, an allow, the note field)
  and 42 (the sender's side at 420px), symbols `receipt` and `copy`; photographed in both themes.
- Docs: design sections 4 (Input, the result, the receipt as data), 5 and 6 (both routes, the
  finish body, `Run.inputs`), 7 (when inputs are kept; several marks), 8 (the button, the pop-up,
  the look box's Summary, the icons `IconReceipt`, `IconCopy`, `IconX` to close) and 12 (the owner's
  words, one line for each thing done); the guide (the receipt, what you gave the agent, the
  marks, the curl line); `docs/plugins.md` (the route with an example of the JSON, `result.inputs`,
  `Run.inputs`, 403/404); follow-ups 31 and 33 marked, 48 to 52 added; four pictures under 2026-12-03
  (`2026-12-03-s17-*.png`).
- No dependency added: `IconReceipt` and `IconCopy` are in @tabler/icons-react 3.46.0.

How it was checked
- `pnpm check`: Biome clean, type checks, 617 unit tests (587 before). New: core (the six kinds,
  the 20,000 cut and its " …", a surrogate pair at the cut, 500 then `cut`, a finish over 500
  refused, an old run's [] , the receipt's whole shape, the prompt as last sent after a revise, the
  run's prompt at its first start when started again, the hub's clock ahead, `outcomeOf`, empty
  prompts); hub (inputs carried for done, failed and stopped, bad kind / 20,001 / 501 refused,
  read by sender and receiver, a stranger 404 on the task; the receipt's whole JSON with a file
  handed back and a note, the same for both, 403 for anyone else, 404 before an end and for no task,
  401; a pass clears the run before and its inputs, the passer 403; an old `hub.db` row's result and
  receipt); desk (an answer with its question; a message while running and a stop; allow and
  refuse with "Bash git push"; done by hand with "a merged pull request\na link"; through a failure,
  in order, the hub given them at the failure and at the end; a 25,000-character question cut;
  500 then dropped with `inputsCut` on the hub; the receipt through both desks, a stranger 403; with
  the hub away the receiver's own receipt, the sender's 502, and the hub's once back; an old run
  reads `inputs` [] and its memo `inputsCut` false); the scripted agent's marks in turn and by
  model; web (the button among the chips only once ended and only on the latest run; the pop-up's
  numbers, still badge, failed with none, stopped Stopped; Not done leaving and the button coming
  when done by hand; the note written in the pop-up and read when not writable; every entry kind
  with its person, face and time; the merged prompt entry; "No prompt"; the cut line; Escape, the
  shade and Close; Copy as JSON copies the receipt's JSON with two spaces and shows the check for a
  second; a desk error said; the Sent box's Summary with the button, the failed reason, "No
  summary", none while waiting or running; Escape closes the receipt and leaves the box). The desk
  and hub suites passed two more times in a row after that.
- `pnpm test:e2e`: 29 passed (28 before), twice. `receipt.spec.ts` now opens the receipt by its
  button (closed by the shade, Escape and Close) and reads the numbers there; new: a run with
  `[ask] [fail] [deny]` answered, said to again and allowed by mouse to done; Ash's receipt and
  Bob's (from Sent) show the prompt and the three in order with their people; the JSON from both
  desks' route holds them.
- `pnpm --filter @spot/web build`: built.
- By mouse in Chromium on my demo (`pnpm demo --fake --ports 4530,4531,4532 --home /tmp/spot-s17`,
  `HOME` of my own) with a 120-character title and a 300-line prompt, Ash answering, saying and
  allowing by mouse and writing Bob a line: the run's screen, Ash's pop-up (and scrolled to its end),
  Bob's Sent box and pop-up, Bob's failed and stopped boxes and their receipts, in both themes at
  1440×900, 1100×700 and 420×800, every picture looked at. Measured: the box 760px wide, columns
  300px and 384–394px, the window less 48px at most (836px at 900); at 420 it fills the window and
  the parts stack; no sideways scroll. The prompt's well scrolls after 12 lines. "Copy as JSON" put
  the route's JSON, two-space indented, on the real clipboard; the check went back to the copy icon
  after a second. The cursor is the arrow on the button, copy and close; Tab shows the 2px ring on
  Close; the shade closes it. No console error. The mock's 14, 29, 30, 41 and 42 photographed in
  both themes. Everything I started is stopped; only the owner's demo is on 4500, 4510 and 4511.

Decided here (the brief said nothing)
- `inputsCut` lives in the desk's run memo, not in `Run` (the brief gives `Run` `inputs` only); the
  desk's own receipt reads it from there.
- `answer` only while the run is `needs-input` (its `question` is the `about`, Spot's own restart
  question included); said in `needs-permission` or `needs-proof` it is a `message`. `by-hand`
  names the proofs asked for and not met in `proofNames`' words ("a merged pull request"), or null
  when none was missing; the `allow`/`refuse` lines are "<tool> <input>", as the screen shows them.
- `prompts.run.at` is the "started" event of the result's run: the last start of this round (since
  the last send, revise or pass) at or before the result's `startedAt`, else the round's first; a run
  started again after failing keeps its first. `status` is the task's last done, failed or stopped
  event (the receiver's own receipt: the run's state). `files` are the hub's records of the files
  handed back (`FileRef`); on the receiver's own receipt, the ones it uploaded.
- The hub's receipt route answers 404 for no such task and 403 for a task that exists but is not
  the asker's, as the brief says (follow-up 52); the desk waits for its hub queue of the task's
  latest run before asking, so a receipt asked as a run ends is that run's.
- The pop-up's head is "Receipt", then "Copy as JSON" and Close (`IconX`, "Close"): the brief needs
  a close button and names no icon. The heading of the box from Sent's Summary is shown whenever the
  task has a result: done its summary (and link chips), failed the reason it failed (follow-up 31),
  else "No summary" dim. The button there is pulled into the caption's line (-6px), so the slot
  does not grow.
- The run's screen shows the button only on the task's latest run (the receipt is the task's,
  follow-up 48). The note's field shows while the task's result may be written on (`allowed(task,
  me, "note")`); otherwise the receiver reads it under "from <me>".
- The badge in the pop-up never lands (it is opened, nothing came); the run's screen no longer shows
  Done anywhere but the state tile and the boards (Not done still lands beside the proofs).
- The merged prompt entry shows the sender and the time it was sent; "No prompt" counts a prompt of
  white space as empty. Each entry's person is a 20px face (`Face tiny`) and name; the time is the
  record form with the year.
- The numbers part keeps its paper (`--panel` in the dark, white in the light) inside the box;
  the entries' words are `.well` (inset) in the mono font in both themes.
- A second shade over a box is the lighter one in both themes (`.box ~ .shade`), as over the folder
  picker.

For the next person
- `0d216b3` alone does not pass the web app's type check (its test maker lacked `inputs`);
  `f0885d6` does. Every check passes at the last commit.
- My scripts are in `/tmp/s17/drive/` (`lib.mjs`, `setup.mjs` a run answered, said to and allowed
  by mouse with a 120-character title and a 300-line prompt, `shoot.mjs <theme> <w> <h>` the run,
  both pop-ups and the Sent box, `check.mjs` copy/cursor/focus/shade, `boxes.mjs` failed and stopped,
  `mock.mjs <theme> <numbers…>`), `/tmp/s17/stop.sh` stops only my demo; shots in `/tmp/s17/shots/`.
- The scripted agent's marks now go one to each turn: `[ask] [fail] [deny]` (or the model
  `"ask,fail,deny"`) asks, fails, then is refused; S18 may keep or replace this.
- `receipt.spec.ts` runs third by name; it leaves Ash's inbox empty and three done runs on her
  Dashboard. Its third test's title is "Cut the branch for version two" (a title that is no other
  spec's title's prefix: `card()` matches names as a pattern).
- Open: follow-ups 13 to 52 (48 to 52 are mine; 31 and 33 are answered).

## 2026-12-04 · S18: the demo's agent made semi-functional

What changed
- The scripted agent's acted way (`63a9516`). `fakeAgent({ acted })`, default false; the registry
  gives `acted: true` when `SPOT_SCRIPTED_ACTING=1`. The plain way is as it was (its own tests in the
  new `fake.test.ts` check its lines word for word). `apps/desk/src/agents/acting.ts` holds the
  words as pure functions: `readBrief` reads the task back from the run's message (title, sender,
  prompt, The Definition of Done, proofs, attachments, out folder, an ask's question); `planOf`
  makes the names from the title (`src/<name>.ts` and its test with `pnpm test`, or
  `docs/<name>.md` with `pnpm docs:check` for a document), seeded by `mulberry32(fnv1a(title))`;
  the first turn's parts (`restate`, `lookAround`, `planLine`, `promptAlso`, `work`), the endings
  (`closing`, the four questions, `refusalOf`, `failReason`), the later turns' words (`using`,
  `noted`, `carryOut`, `whereIAm`, `insteadOf`, `allowedOutput`), the five checks (`checkNoPrompt`,
  `checkNoFolder`, `checkProofsUnmentioned`, `checkUncheckableDone`, `checkVagueWords`, with
  `missing` and `checksText`) and the ask panel's answer (`askKind`, `askFirstLine`, `askAnswer`).
  `fake.ts`: `actedTurn` says them 350 ms apart (`ACTED_DELAY`; `SPOT_FAKE_DELAY` and `delayMs`
  win), keeps what each line did (files read and changed, where it is), takes in what it is told,
  holds (`HOLD_MS` 20 s, `HOLD_LINES` 150, `holdMs` for tests) and `pace(ms | null)`.
  `AgentEvent` `out` and `LogKind` `"out"` (`runs.ts` logs it); `.log .out` in `app.css` (under its
  tool line's words, `--text-dim`, 12px, mono like the log) and in the mock's screen 4; `PUT
  /api/agents/fake/delay` (`DelayBody`) in `app.ts`, `docs/plugins.md`.
- The examples (`355ed08`). `tools/demo.mjs` sets `SPOT_SCRIPTED_ACTING=1` for both desks, with
  and without `--fake`. `tools/examples.mjs` paces both desks to 20 ms, seeds, and gives them back
  their own pace in a `finally`. Each desk gets a full trail: Ash's "Add rate limits to the feed
  API" from Bob and Bob's "Retry the failed webhooks" from Ash, run with the model `ask,deny` and
  two sentences added to the prompt; the question is answered (`answerTo`), one thing is said while
  it works, the refused push is allowed. Each failed run is told one thing first. Ash's Dashboard
  has nine runs (three done: straight through, the file handed back with the note, the full
  trail), Bob's eight; both Sent boxes have two done. `examples.test.ts` runs the seeding acted and
  checks the full trail's receipt from both desks.
- Two fixes found in my own demo (`203a09c`, `aeb009f`): a later turn says what began it before
  what it was told meanwhile; a test count never goes down; a first turn carries out a message only
  once it has said what it will change (a question is answered at once).
- Records (`f9f604a`): the guide (the demo's agent in six lines; the acted way under "The scripted
  agent"; `SPOT_SCRIPTED_ACTING` in the table; the examples' list), the design (section 6: the
  route and `out`; section 7: the two ways; section 10: the examples; section 12: the owner's words
  and a line for each thing done), follow-ups 53 to 58, three dark pictures at 1440x900 under
  2026-12-04 in `.docs/VISUAL_IMPROVEMENTS.md`.

How it was checked
- `pnpm check`: 663 tests pass (617 before the unit). `pnpm test:e2e`: 29 pass.
  `pnpm --filter @spot/web build`: passes. `pnpm format`: nothing to fix.
- By mouse (Playwright, clicks and typing) in my own demo, `--ports 4530,4531,4532 --home
  /tmp/spot-s18`, dark: (a) the running example took "use the staging bucket instead" in 255 ms
  ("Noted: …", an Edit of the file it named, "Done in …", a test run); (b) "what have you changed so
  far?" got the files it read and changed, where it is and what is left; (c) the needs-input run,
  answered, went to done, and its receipt shows the question with the answer under the prompt; (d)
  the needs-permission run, allowed, ran the push, showed its output and was done; (e) Bob sent Ash
  a task with a prompt, Ash chose the Scripted agent, asked "what is unclear here?" ("reads clearly
  … Nothing is missing that I can see."), added a sentence, ran it and said something while it
  worked; the receipt is the same from both desks (prompt as sent, as run, said); (f) the same with
  no prompt: the ask panel listed five things missing, "how long?" named five steps, the receipt
  says "No prompt" as sent and the written one as run. The light theme looked at too: the log's
  `out` lines and the full trail's receipt.

What I decided
- The seeding's pace: a desk route (`PUT /api/agents/fake/delay`), not an option per run: the
  examples start their runs through the execute route as a person does, and the owner's own later
  turns on those runs then go at 350 ms. To say something while a seeded run works, the seeding
  paces the desk to 300 ms for that moment and checks the run is running before it says it.
- The full trail on both desks, with the marks given as the model (`ask,deny`), so the prompts read
  as written; the failed runs' message is said while they work.
- Names: the verb and small words of the title left out; a document's title (notes, docs, guide …)
  gives `docs/<name>.md`, checked by `pnpm docs:check`; the test is named after The Definition of
  Done's first clause (60 characters at most); the file handed back is `<name>.md` for a document,
  `<name>-notes.md` otherwise.
- Tool lines as Claude Code's look (`Read`, `Grep "<word>"`, `Edit`, `Write`, `Bash <command>`);
  outputs: the README's first line (`# <folder>`), "N matches in M files", a file's first line
  (`export function <camel>(options) {`), "N passed", "1 failed: <test>", a push's `* [new branch]`.
- A first turn over 14 lines drops, in order, a look-around line, the "prompt also says" line, the
  failed test run.
- The `out` line: under its tool's words (indented past the chevron), dim, 12px, mono in both
  themes; no new colour.
- The pictures are dated 2026-12-04: the work went past midnight, and AGENTS.md files a picture
  under its own date.

For the next person
- My scripts are in `/tmp/s18/drive/` (`lib.mjs`, `abcd.mjs` checks a to d, `ef.mjs <e|f>
  [theme]`, `shoot.mjs <theme>` the pictures); `/tmp/s18/start.sh` and `/tmp/s18/stop.sh` start and
  stop only my demo (HOME is `/tmp/s18/home`, which has `projects/feed-service` for the folder
  picker); `/tmp/s18/show.ts` prints acted turns of five tasks.
- The words are in `acting.ts`; what a turn says and when is `actedTurn` in `fake.ts`. The acted
  way's memory of a session (files named, where it is, what was refused) lives in the desk's
  process (follow-up 57).
- A new question kind needs an answer in `answerTo` (`tools/examples.mjs`, follow-up 56). S22 (an
  artifact always) will need the acted way's done report to hand one back.
- Open: follow-ups 13 to 58 (53 to 58 are mine).

## 2026-12-04 · S19: tasks for myself, finishing by hand, the counts

What changed
- Core, hub and desk (`4f4f19c`). `machine.ts`: `ownTask` (from = to), `doneMissing`,
  `doneRefusal` with `DONE_MISSING` and `DONE_REQUIRED`, the action `"done-by-hand"` (receiver,
  waiting), and `allowed` refuses `reject` on a task of my own. `schemas.ts`: one
  `DefinitionOfDone` (0 to 2000 characters; the "needed" rule is the machine's), `DoneByHandBody`
  `{summary, link?, fileId?}` (exactly one of the two), `TaskResult.byHand` (old results read
  false), `Receipt` gains `byHand`, `sentBack`, `followUps`, and `prompts.run` is null when done by
  hand. `receipt.ts`: `sentBackCount` (the "rejected" events) and `followUpCount` (the last run's
  inputs except "stop"). Hub: a send or a revise to someone else with an empty Definition of Done
  is 400, a start or a pass with one is 409, a send back on my own task 403; `POST
  /tasks/:id/done-by-hand` writes a "done" event and the result (`agent` "", `byHand: true`, no
  usage, no cost, the artifact as a held proof); `box=sent` leaves out my own tasks and a task of
  my own is read by me alone. Desk: `POST /api/tasks/:id/done-by-hand` passes it on and keeps a
  `Handled` "by-hand" record (summary, artifact); signals and the mirror count my own tasks in the
  inbox only. `tools/examples.mjs` gives each desk "Reply to Dana about the staging outage",
  "Re-run the load test after the cache fix" (with a prompt) and "Merge the hotfix branch", done
  by hand with the pull request's link (never fetched). `docs/plugins.md` has the route, the
  errors and the receipt's new fields.
- The screens (`05a27b3`). The inbox's quick line (`QuickLine` and `quickTask` in `Inbox.tsx`):
  above the list, always there, "A task for myself" with the plus; Enter or the plus adds a task
  with the title, empties the field and keeps the focus; a paste with a line break adds one at
  once (first non-empty line the title, cut to 120 without splitting a surrogate pair, the rest of
  that line on top of the prompt); the new card is last and scrolled to; From says "You" with my
  face. The task box (`TaskBox.tsx`): a task of my own has The Definition of Done as a field,
  marked (`aria-invalid`, accent border, "needed to run it or pass it on") while empty, run and
  pass off until written, and the bin "Remove" in send back's place ("Remove this task?", then
  "Remove it"); "Done by hand", a quiet round check before ▶ on any waiting task, opens the row:
  "A link to what you did", the paperclip "Attach a file instead", "What you did (optional)", the
  arrow "Finish by hand" (off until a good http(s) link or a file), Enter finishes
  (`api.finishByHand`). Compose puts "You" first and says "optional for yourself" under The
  Definition of Done. Dashboard: a "Done" card, mint check tile, "by hand", the Done badge; its
  small box (`HandledBox`) says "I did it by hand" with the summary and the artifact; "sent back
  ×2" from two on, on Large cards and List rows (Dashboard and Sent). Receipt: "Done by hand" in
  place of the agent lines, the summary, and "Sent back" and "Follow-ups" always (0 shows 0). CSS
  in `app.css` (S19 section) and `dark.css` (both copies); the mock has "You" in screen 25 and new
  screens 45 to 47. Tests: `mine.test.tsx` (new), more in `Dashboard.test.tsx`,
  `receipt.test.tsx`, `Sent.test.tsx`, `store.test.ts`, `TaskBox.test.tsx`; the e2e spec
  `mine.spec.ts` (new, six tests).
- The mouse spec's words (`620964d`): names in place of pronouns.
- Records (the last commit): design sections 4, 5, 6, 8, 10 and 12 (the owner's three quotes and a
  line for each thing done), the guide ("A task for yourself", "Done by hand", the counts, the
  examples, curl for both routes), follow-ups 59 to 65, four dark pictures at 1440x900 under
  2026-12-04 in `.docs/VISUAL_IMPROVEMENTS.md`.

How it was checked
- `pnpm check`: 755 tests pass (663 before the unit). `pnpm test:e2e`: 35 pass (29 before).
  `pnpm --filter @spot/web build`: passes. `pnpm lint`: clean.
- Every rule in 1.1 has a test: the machine (`machine.test.ts`), the hub's routes and refusals
  (`app.test.ts`: from = to allowed, not on Sent, nobody else reads it, empty DoD allowed while
  waiting, start and pass refused, a task to someone else still needs one, no send back, withdraw,
  passed on with `via` empty, done by hand's 400s, 403s and 409s), the desk (`app.test.ts`,
  `store.test.ts`, `examples.test.ts`) and the web (`mine.test.tsx`, `store.test.ts`).
- By mouse (Playwright, clicks and typing) in my own demo (`pnpm demo --ports 4530,4531,4532
  --home /tmp/spot-s19/demo`), both themes at 1440x900, 1100x700 and 420x800: the inbox with the
  quick line (typed, pasted, empty Enter), the own task box (field marked, run and pass off, then
  on), the by-hand row (a bad link, a link, a file by the paperclip and taken off), the remove ask,
  the Dashboard's by-hand card and its small box, the Dashboard's List, the receipt with the
  counts, compose with "You" first, the "sent back ×2" chip on a Large card and a List row. One
  fix came of it: the chip on a List row sat below its line (`.card.strip .two .fact`).
- The Tally e2e test counted one task from Ash to Bob; `mine.spec.ts` passes Bob a second. It now
  counts Bob's tasks from Ash through Bob's desk API, so it no longer depends on the other specs.

What I decided
- Statuses: an empty Definition of Done on a send or a revise to someone else is 400 (a bad body,
  as before); a start or a pass with it empty is 409 (the task's state); done by hand with it
  empty on a task for someone else is 409; a send back on a task of my own is 403 (not allowed,
  like any move by the wrong person).
- In the task box, the Definition of Done of my own task is kept with a revise just before it is
  run, passed on or done by hand (follow-up 59); no separate save button.
- A task of my own passed on keeps no `Handled` record: it was never mine from someone else.
- Done by hand writes a "done" event with no text; the result's `startedAt` and `endedAt` are the
  same moment. The receipt's `prompts.run` is null, so its pop-up's caption reads "What was asked".
  Sent shows no time for it (`sentTime` null).
- A good link: `Link` from core (http or https with a host); the row's arrow stays off otherwise.
  A file given by the paperclip is uploaded at once and replaces the link field; its ✕ takes it
  off (the upload stays on the hub, follow-up 61).
- The quick line is outside the list's scrolling panel, 12px above it, so it never scrolls away.
  A typed title is cut at 120 as a pasted one is (follow-up 60). A paste is taken over only when
  it has a line break; a single line pastes into the field as usual. A failed add puts the text
  back (if the field is still empty) and shows the slip.
- The ask panel's prompt says "None is written yet." for an empty Definition of Done.
- The task box hides "Pass it on" while asking "Remove this task?", and "Done by hand" while
  sending back or removing: one question at a time.
- The Dashboard's by-hand card: the mint check tile (the tone of done), "by hand" in the agent's
  place, the Done badge, the summary as its second line.
- The "sent back ×2" chip counts the task's "rejected" events from the store; no follow-ups chip,
  no totals.
- "Merge the hotfix branch" in the examples is a task of my own, done by hand, so each desk's
  Dashboard has a by-hand card without anyone else's task.
- The mock's "You" uses face f4 in sky.

For the next person
- My scripts are in `/tmp/spot-s19/`: `look.mjs` (every S19 view; `THEMES` and `SIZES` choose),
  `chip.mjs` and `chip-light.mjs` (the sent back chip), `mock.mjs` (the mock's screens 45 to 47).
  They drive the demo on 4530 to 4532.
- A task of my own is `ownTask(task)` in core; the hub, the desk and the web all ask it. The
  "needed" rule of The Definition of Done is `doneRefusal` alone.
- The desk's "past 500 inputs" test in `runs.test.ts` failed once under a loaded machine and passed
  alone and on every run after; worth a look if it fails again.
- S22 (an artifact always) can build on `DoneByHandBody`: the by-hand artifact is already the held
  proof of the result.
- Open: follow-ups 13 to 65 (59 to 65 are mine).

## 2026-12-04 · S21: one list of what needs me ("Todo")

What changed
- Core and desk (`14b46df`). `packages/core/src/todo.ts` (new): `todo({me, tasks, runs, handled,
  complete})` gives the groups "New" (waiting to me, my own among them), "Paused or failed" (the
  latest run of a task in needs-input, needs-permission, needs-proof, failed or stopped, while the
  task is still with me: `stillWithMe`) and "Sent back" (sent by me to someone else, rejected),
  each oldest first; `TODO_GROUPS` names them, with a commented place for S22's "To review";
  `todoCount`, `todoItems`, `latestRuns`, `receivedAt`, `PAUSED`. `todo.test.ts` puts every task
  status and every run state through it. `schemas.ts`: `Run.since`, when the run came to its state
  (`z.preprocess` gives a run kept before its `endedAt`, else its `startedAt`); `Signals`
  described as the todo set. Desk: `runs.ts` sets `since` on every change of state; `app.ts`
  counts `signals` with `todo` (`inbox` the whole set, `dashboard` "Paused or failed", now with
  stopped, `sent` "Sent back"; `complete` is the mirror's `connected`); the scripted agent is
  named "Demo agent" (id `fake`) and the registry lists it last. `docs/plugins.md` says all of it.
- The screens, the icons and the mock (`9781e6a`). `store.ts` has `useTodo()` (the same rule; the
  hub's `connected` as `complete`). Inbox: one table, a head line per group that holds anything
  (name and count, then From and Received or Since), "Everything that needs you.", the count the
  set's size, the quick line on top; a Paused or failed row has the run's tile, what matters
  ("Waiting for an artifact", "Stopped", the question, what was refused, the error), the task's
  sender and Since, and opens the run; a Sent back row has the spot-back tile, the reason, who sent
  it back and when, and opens revise. Rail: the spot on Inbox alone. Dashboard: Todo (the set
  under the same heads, in all three views), Running, Done (done, by hand, sent back, forwarded; no
  stopped run). Sent (`sentLanes`): Todo (rejected), Waiting (with failed and stopped, the error
  for a failure), Running, Done (done only). `parts/Clock.tsx` (new): `clock(ms)` gives "02:41" and
  "1:02:41"; `<Clock since>` reads one module-wide one-second timer through
  `useSyncExternalStore`, started by the first clock and stopped by the last (`ticking()` says how
  many), on running cards, rows and the run's head. Gone: the "Not done" and "Stopped" badges (the
  badge now only in Done lanes and on receipts; the receipt's only "Done"), the agent chip and
  column on both boards, `parts/agents.ts`, `useNow` and `runningFor`. `design/icons/spot-back.svg`
  and `spot-forward.svg` (24 grid, 2px round strokes, a 5px spot in `--spot`, the arrow in
  `currentColor`), copied to `apps/web/src/icons/` and inlined (`SpotBack`, `SpotForward`, with
  the classes `spot-back` and `spot-forward`): the sent-back and forwarded tiles, the two badges,
  the task box's send-back and pass-on buttons, beside "via", on a passed-on card; the Tabler back
  and forward arrows are no longer used. CSS in `app.css` (S21 section) and `dark.css` (both
  copies, `.badge.stopped` gone). The mock: screens 18, 20 to 24, 28, 32 and 35 changed, 48 (a
  running run's clock) and 49 (the two icons, 16 and 24px, both themes) new, in both themes.
  Unit tests: `clock.test.tsx` (new, fake timers), and `Inbox`, `Dashboard`, `Sent`, `Rail`,
  `Run`, `TaskBox`, `pass`, `receipt`, `parts` and `theme` tests changed.
- The mouse specs (`6fb837b`): those that named "Needs you", "Not done" or the agent chip read the
  new lanes; the three new flows are in `runs.spec.ts` (the [ask] run under "Paused or failed",
  opening its run, the spot on Inbox and none on Dashboard or Sent on all three screens; the
  [slow] run's clock counting, then stopped, its card from Running to Todo) and `tasks.spec.ts` (a
  task sent back: the spot-back tile and the spot on Inbox).
- Records (`200583d`): design sections 2, 6, 7, 8 and 12 (the owner's words and a line for each
  thing done), the guide, follow-ups 66 to 73, four dark pictures at 1440x900 under 2026-12-04.

How it was checked
- `pnpm check`: 783 tests pass (755 before the unit). `pnpm test:e2e`: 35 pass, run on the final
  tree. `pnpm --filter @spot/web build`: passes. `pnpm format`: no fixes.
- By mouse (Playwright clicks) in my own demo (`pnpm demo --fake --ports 4530,4531,4532 --home
  /tmp/spot-s21`; `--fake` so nothing was spent), both themes at 1440x900, 1100x700 and 420x800:
  the inbox's groups, a paused row opening its run, a sent-back row opening revise, the task box's
  send back, the Dashboard and Sent in Large, Thumbnails and List, a running card's clock and the
  run head's clock counting. Stopping a run (Running to Todo) was driven by mouse in the e2e spec,
  not in the demo. The two icons looked at at 16 and 24px in both themes in the mock's screen 49.
- The mock looked at in both themes (screenshots of each changed screen).

What I decided
- The three new mouse flows went into the specs that already drove those runs ([ask], [slow], a
  send back) rather than new ones: the count stays 35. A stopped run in e2e is started again by
  saying something, so the later specs find an empty "Paused or failed".
- Sent back's third column is headed "Received" (when it came back), New's too; "Since" for
  Paused or failed. Groups are oldest first everywhere, the Dashboard's Todo too (follow-up 69).
- The New tile is the edit icon on the paper tile, as the sent-back and forwarded tiles are.
- `complete` (the tasks known are the hub's whole list) is the desk mirror's `connected`, and in
  the web the hub's `connected` (follow-up 68).
- "Since" is `Run.since`; the clock counts from `startedAt` (a sent task from its last `started`
  event).
- A by-hand card keeps "by hand" where the time would be (no agent name on cards now).
- `signals.dashboard` and `signals.sent` stay, as counts of the two groups, so plugins reading
  them keep working; the rail reads `inbox` alone.
- Sent's stopped card says "Stopped" on its second line, as the Dashboard's does.
- The receipt's badge is "Done" or none (a stopped or failed run's receipt has none).

For the next person
- My scripts are in `/tmp/s21/drive/`: `look.mjs` and `mouse.mjs` (the views and the clicks;
  `THEME` and `SIZE` choose), `record.mjs` (the four pictures), `icons-large.mjs`, `mock_shots.mjs`
  (the mock's screens) and the Python scripts that edited the mock. They drive the demo on 4530 to
  4532.
- S22 adds "To review": put it in `TODO_GROUPS` and `Todo` between "paused" and "sent-back"; the
  inbox, the Dashboard's Todo, Sent's Todo and the desk's signals all read the rule, so the screens
  need only the row and what it opens. S22 also adds "In review" before "Done" on the Dashboard.
- Run Biome only through `pnpm format` and `pnpm lint`: without the config it reformats the repo.
- Open: follow-ups 13 to 73 (66 to 73 are mine).

## 2026-12-04 · S22: an artifact always, and review before done

What changed
- Core, hub, desk and the screens (`869a055`). Core: `artifact.ts` (new: `artifactHolds`,
  `anyArtifact`, `unheldKinds`, `ARTIFACT_MISSING`); `schemas.ts`: the status `in-review`, the
  events `signed-off` and `returned`, `Task.review` (old tasks read false), `review?` on the send
  and revise bodies, `ReturnBody`, `AcceptBody` (`link?` or `fileId?`, not both); `machine.ts`: a
  finish as done and a done by hand need an artifact that holds, and go to `in-review` when the
  task has `review`; the sender's `sign-off` and `return` (a run back to running with needs input,
  a task done by hand back to waiting); `receipt.ts`: `returned`, `returnedCount`, `lastReturn`;
  `report.ts`: the run prompt's one sentence (`artifactLine`); `todo.ts`: "To review" between
  "Paused or failed" and "Sent back". Hub: 422 for a finish as done with no artifact,
  `POST /tasks/:id/sign-off` and `/return`. Desk: `proofs.ts` counts what a report names beyond the
  kinds asked for (a pull request not closed, files, a link); `runs.ts`: done only with every kind
  asked for holding and at least one artifact, else "Waiting for an artifact[: kinds]."; `done`
  (Accept) takes `{ link?, fileId? }` (a file is looked up at the hub, `hub-client.fileRef`),
  records a `by-hand` input with the link or file name in `about`, 422 with none holding;
  `returned(task)` reopens the latest done run in needs-input with "<sender> wants changes:
  <reason>", once per return (`RunMemo.returnedAt`), from the stream and on (re)connecting, so a
  desk closed at the time catches up; `signals.sent` counts "To review" too; `/api/tasks/:id/sign-off`
  and `/return`. The scripted agent gives a link (plain) or a notes file (acted) when nothing is
  asked. Screens: the switch "Review before done" in compose and revise (`role="switch"`, not for a
  task to myself); the returned slip above The Definition of Done of a task done by hand; the
  review box (TaskBox use `review`: artifacts, Receipt, Sign off, Send back with "What should
  change?"); the Dashboard's "In review" lane (review tile, `IconEyeCheck` on sky, badge "In
  review", no clock); "To review" in the inbox, the Dashboard's Todo and Sent's Todo; the run's
  artifact row (link field, paperclip, Check again, Accept) and "In review by" in its head, the
  answer field holding the return's reason; "Returned" on the receipt and the "returned ×2" chip;
  the word "artifact" on every screen (a test reads every screen for "proof"). CSS in `app.css`
  (S22 section) and both `dark.css`. Unit tests in core, hub, desk and web, `review.test.tsx` new.
- The mouse specs (`8b16881`, `852c4d9`): `review.spec.ts` (new): Bob sends Ash a task with the
  switch on, Ash runs it, In review on her Dashboard and To review in Bob's inbox, Bob sends it
  back, Ash's run asks with his words in the field, she sends them, in review again, Bob signs off,
  both see Done, the receipt says Returned 1; a [noproof] run waits, a bad link keeps Accept off, a
  good one accepts it. `receipt.spec.ts` and `runs.spec.ts` read the new words.
- `e7a7a2c`: a run in review has the review tile in its bar. `5938fae` let the receiver write a
  note while the work is in review; `9c6ad03` takes it back (the brief: nothing else is done to a
  task in review) and tests that the receipt shows no field then.
- Records (`e31deb0`): the mock (18 To review, 20 the In review lane, 25 the switch, 31 the artifact
  row, 11 its words; 50 the review box, new), design sections 2, 4 to 8, 11 and 12 (the owner's
  words and a line for each thing done), the guide, `docs/plugins.md`, follow-ups 74 to 80, five
  dark pictures at 1440x900 under 2026-12-04.

How it was checked
- `pnpm check`: lint, types, 911 unit tests, all pass. `pnpm test:e2e`: 37 pass (the first run
  had 4 failures, all from `review.spec.ts` expecting the done tile where the review tile now is;
  the other three were its task left behind; fixed in `852c4d9`). `pnpm --filter @spot/web build`
  passes. `apps/desk/src/examples.test.ts` passes, and the demo seeded as before.
- By mouse on my demo (`pnpm demo --fake --ports 4530,4531,4532 --home /tmp/spot-s22`), the whole
  flow (compose with the switch, run, In review, To review, review box, send back, the run asking,
  say, sign off, a run waiting for an artifact with a link typed) in dark and light at 1440x900,
  1100x700 and 420x800, every step passing and each screen looked at. The mock's changed screens
  looked at in both themes. The demo is stopped; only the owner's 4500, 4510 and 4511 listen.

What I decided
- A returned run's artifacts and summary are cleared on the desk so the new ending is checked on
  its own; the hub keeps the earlier result until the next finish (follow-up 75).
- Artifacts beyond the kinds asked for count when they hold; a closed pull request does not; ones
  that do not hold are left out (nobody asked for them).
- Accept works from needs-proof (the screen) and needs-input (the API, as done by hand did).
- In-review cards show no time; the inbox's and the Todo lanes' "To review" order and "Received"
  are when the work came for review (its last `done` event).
- The review tile is sky like running, with the eye and check; the sender's To review cards have no
  badge (badges stay in Done, In review and receipts).
- No note on work in review (the brief's "nothing else"), follow-up 74.
- With no kind asked for, the scripted agent's plain way ends with `LINK: https://example.com/result`
  and its acted way hands back `<name>-notes.md`, so tests and the demo keep finishing.

For the next person
- My scripts are in `/tmp/spot-s22-look/` (`look.mjs`: theme, size and title as arguments; it
  drives the demo on 4530 to 4532) and `/tmp/spot-s22-mock/` (the mock's edits and shots).
- S23 rewrites `tools/examples.mjs`: no example uses review before done yet (follow-up 78).
- A return when the receiver's desk has no run of the task leaves it stuck (follow-up 77).
- Run Biome only through `pnpm format` and `pnpm lint` (or with `--config-path`).
- Open: follow-ups 13 to 80 (74 to 80 are mine).

## 2026-12-04 · S23: the rules on one page, and demo tasks that follow them

What changed
- `docs/rules.md` (`3131f6a`): written from the code: the three screens, times, badges and orders;
  each state (waiting, running, paused, failed and stopped, in review, returned, done, sent back,
  passed on, withdrawn) from the receiver's and the sender's side; the spot; artifacts; review;
  a task for myself; the receipt; who can read a task; "Not decided" (follow-up 81). Linked from
  the guide and design section 8.
- Where a state belongs is now `@spot/core`'s `places.ts` (`3a04c67`): `dashboardLanes`,
  `sentLanes`, `boardBadge`, `boardTime`, `sentTime`, `runTime`, `runBadge`, `taskBadge`, moved
  from the web app (which re-exports them). The screens and the examples' test use the same ones.
- Two places where the code disagreed with S21, fixed with tests: a sent task whose run waits for
  its receiver showed a counting clock on Sent (`6d252d6`), and an orange spot on its tile
  (`f1638c0`; the spot means "this needs you", and nothing else; design's tile table changed).
- Seed mode (`84199d9`): `SPOT_SEED=1` for the hub and the desks, set only by `tools/demo.mjs`.
  `x-spot-at` is a request's "now" at the hub (every stamp) and the desk (run moves, passed on to
  the hub through `HubClient`'s third argument). `execute` takes `pretend` (400 without seed mode
  or for any agent but the scripted one). A seeded run keeps a clock in `RunMemo.seed`: turns begin
  at their given times; pretend turns share the pretend work by their lines and their lines (and
  messages said in them) are spread over their share; a stop ends its turn at its time; figures are
  the pretend ones plus what real turns add. Store gained `lastSeq` and `retimeLog`.
- The scripted agent (`8b93503`, `cfa2005`, `0edf716`): marks with words (`[ask: …]`, `[deny: Tool
  input]`, `[fail: …]`, `[summary: …]`, `[file: …]`, `[link: …]`), in the message or the model;
  `scriptOf` reads them. Its model is `demo-1` (was `fake-1`, which showed on receipts). Read as the
  owner would: "runbook" makes a document task; a message that says what is wrong is "Fixed in …",
  not "Done in …: <the problem>"; a turn that fails in its own words counts no tests for what it is
  told; it never takes in a message between a tool and its output.
- `tools/examples.mjs` rewritten (`4c7b745`): the shop, its three repositories, Ash, Bob, Priya and
  Mo; examples 1 to 24 as the brief gives them, word for word where it gives words; for Bob's
  desk, Ash's "Add a dark mode to the docs site", Bob's own "Ask Mo for the new staging URL" and
  Priya's "Show the refund status on the order page" (asks about partial refunds). Times: the two
  working days before the demo, 08:30 to 17:40, in order; this morning from 08:30 (or the hour
  before the demo when it starts earlier, follow-up 83). Every run but the two held ones has pretend
  figures (15 and 16 the brief's); the held ones start when the demo starts. `timesOf` is exported.
- `apps/desk/src/examples.test.ts` rewritten (`4c7b745`): seeds on 4501, 4512 and 4513 in seed
  mode and checks Ash's counts and titles group by group and lane by lane; the brief's texts; that
  Bob's desk fills every group and lane; every task and run in the place its state gives (by
  `dashboardLanes`/`sentLanes`, against a table written from the rules); badges, clocks and times;
  artifacts; review through in-review; own tasks on no Sent; reading by the two people only (task
  and receipt, all four tokens); receipts' inputs in order between start and end; events in order;
  waiting tasks from this morning; logs in order within their runs; no "[", "fake", "scripted" or
  "lorem" in any text (titles, prompts, events, results, runs, inputs, every log line).
- `apps/desk/src/seed.test.ts` (new) and a hub test: seed mode off ignores the header (even a bad
  one) and refuses `pretend`; on, the times and figures are kept and spread, and a stop ends its
  turn at its time.
- Records (`3131f6a`, `79d2476`): the guide (the demo's people and what to try first in ten lines;
  three lines on seed mode; `SPOT_SEED` in both tables; marks with words), design sections 5, 7,
  8, 10 and 12, `docs/plugins.md` (`x-spot-at`, `pretend`), follow-ups 81 to 85, six dark pictures
  at 1440x900 under 2026-12-04.

How it was checked
- `pnpm check`: lint, types, 925 unit tests, all pass. `pnpm test:e2e`: 37 pass. `pnpm --filter
  @spot/web build` passes.
- My demo (`pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s23`), dark, 1440x900, by mouse with
  Playwright: both inboxes, Dashboards and Sents; every New task box, the review box, the revise
  box, the three handled boxes, every Sent box; every run's screen and every receipt; each run's
  log read as text. What did not read right was fixed (the four agent changes above) and the demo
  started again. Then by mouse: Bob signed off "Add a health endpoint to feed-service", Ash answered
  the rename question and allowed the backfill's tool; all three ended done. The demo is stopped;
  only the owner's 4500, 4510 and 4511 listen.

What I decided
- The rules page is the code as it is; where it seemed unchosen it is in "Not decided" rather than
  changed (only the two S21 disagreements were fixed).
- A sent task whose run waits for its receiver stays in Sent's "Running" (its hub status), with no
  clock and no spot; the tile's label says what it needs.
- Exact texts go as marks in the run's model: the model shows on the run only until the agent's
  session starts, then it is `demo-1`.
- Ash's Sent "Waiting" holds three, not two: the dark mode task the brief wants in Bob's New is
  Ash's (follow-up 85). The example rules made nothing else impossible.
- The brief's three-line mention of seed mode is in the guide's demo section; the variable is in
  the hub's and the desk's tables too.

For the next person
- My scripts are in `/tmp/spot-s23/` (`look.mjs`, `runs.mjs`, `mouse.mjs`, `record.mjs`,
  `try.mjs`: they drive the demo on 4530 to 4532).
- To change an example, change `tools/examples.mjs` and run `apps/desk/src/examples.test.ts`
  (about 20 s): it says which rule an example breaks.
- A multi-turn seeded run's first ending at the hub can differ from its log by a minute
  (follow-up 82).
- Run Biome only through `pnpm format` and `pnpm lint`.
- Open: follow-ups 13 to 85 (81 to 85 are mine).

## 2026-12-04 · S25: S15 to S23 reviewed by use, and fixed

What changed
- The review is `docs/plan/look-review-4.md`: each thing the owner asked across the four
  messages, with their words, done/partly/not done (all done now), the picture and what was fixed.
- The code review of S16 to S23 (a reviewer agent, its five commits taken): a pull request holds
  only at an http(s) address (`36a8385`); the hub sets each artifact's `ok` itself (`5d1f3ac`),
  stamps a finish's inputs as the receiver's (`ba7fd1e`) and takes only ISO times (`d0bbde6`);
  Accept takes only a file of mine (`c39e6cc`).
- By use: the receiver's clock counts from the task's last start, as the sender's (`c7366af`,
  `runClock` in `places.ts`); the demo's agent quotes whole or with "…", reads "Carry on, and …"
  as both, never reads its marks out (`2d5a56a`), keeps its sessions in
  `<home>/scripted-sessions.json` so an allow after a restart is not a new task (`f919c76`),
  works on `migrations/<name>.sql` and the `Dockerfile` where the title says so, and splits a
  clause only at punctuation before a space (`a489bee`); every refused move says why in the
  screens' words, `moveRefusal` in `machine.ts`, used by the hub and the desk (`084971e`); the
  quick line sends one task after another (`1a3c431`); the box's chips stay on one line
  (`2fb9a05`); the demo's logs never put a message between a tool and its output, and quote the
  prompt whole up to 160 characters (`c3f0798`); the ask panel's field has a placeholder and the
  caret (`3d64768`); the Forwarded badge is tighter so a short name is whole in the light theme
  at 1440 (`2af8429`, the mock too).
- Records (`a329c2e`): question 6 in `look-questions.md` (the clock after an answer: from the
  run's start or from the answer), 26 pictures `2026-12-04-s25-*.png`, the three stale S18
  pictures replaced under their names, the morning page's "After your evening feedback" and
  question 16, follow-ups 86 to 93.

How it was checked
- `pnpm check`: lint, types, 941 unit tests, all pass. `pnpm test:e2e`: 37 pass. `pnpm --filter
  @spot/web build` passes.
- My demo on 4530 to 4532 (homes `/tmp/spot-s25`, HOME `/tmp/s25/home`), by mouse with
  Playwright: every screen of both desks dark at 1920, 1440, 1100 and 420 and light at 1440 (no
  console error, no hand cursor); every run opened and its log read as text; S18's six tries, the
  rules one by one, the receipt (300 lines, 120 characters, 420x800, Escape, Copy as JSON), the
  theme switch and Tally, two tabs racing, a desk restarted mid-run, a three-person chain, 14
  people, 520 inputs.
- A real Claude Code 2.1.337 with haiku, permission ask, in `/tmp/s25/real/greet`: said something,
  two refusals allowed, done; the receipt the same bytes on both desks and equal to Copy as JSON.
  Its credentials were copied into `/tmp/s25/home/.claude` for the run and removed after;
  `~/.claude` was not used. The demo is stopped; only the owner's 4500, 4510 and 4511 listen.
- The machine restarted at 07:11 and `/tmp` was lost; the scripts and every picture were made
  again from fresh examples after the half-made refusal-words edit was finished.

What I decided
- Every owner item is "done" by the strict reading; the clock after an answer is a matter of
  taste, so it is question 6 with A/B pictures (B is drawn by setting the card's clock on the
  page), not a change.
- The dark theme sits between "too generic" and "a video game", nearer the light one: said
  plainly in look-review-4, 3a.
- The ask panel's placeholder is the field's own label ("Ask my agent about it"); no new words.
- The badge fix is spacing only (4px gaps, 8px padding), not a smaller font: the owner asked for
  it larger.

For the next person
- My scripts are in `/tmp/s25/drive/` (`lib.mjs`, `screens.mjs`, `record.mjs`, `real.mjs`,
  `real2.mjs`, `clockab2.mjs`, `race.mjs`, `dump.mjs`, …); `/tmp/s25/start.sh` and `stop.sh`
  start and stop only my demo.
- When a race between two tabs is lost, the box usually closes before its refusal arrives
  (follow-up 92).
- Open: follow-ups 13 to 93 (86 to 93 are mine); 84 is answered for the database and the image.

## 2026-12-04 · The owner's feedback of the afternoon, planned as S26 to S29

What changed
- No code. The owner looked at the inbox after S25 and asked for a clearer one, then for an
  extension system with GitHub as its first extension. Their words are quoted at the top of each
  brief: `docs/plan/units/s26.txt` (one place for each task, the inbox in two columns, one icon
  for each state, the menu icons, artifacts with a label, email), `s27.txt` (extensions,
  installed by choice; one registry; the pull request kinds leave Spot), `s28.txt` (the GitHub
  extension: connecting, repositories, the feed) and `s29.txt` (reply, resolve, mention; review
  by use). `common.txt` names them.
- A mock was made for S26 and the owner chose from it. Its sources are in
  `design/mock-2026-12-04/` for S26 to read; `design/mockup.html` is still as S25 left it and
  S26 brings it up to date.
- `AGENTS.md`: "no notifications centre" is gone from "No extras". The owner: "I never said 'no
  notifications' [...] maybe take that part out?"
- The owner's marked-up picture is in the visual record.

How it was checked
- `pnpm lint`. The GitHub calls the briefs name (the reply and resolve mutations, the people who
  can be mentioned, the fields of a review thread and of a comment, `gh auth token`) were asked
  of GitHub's own schema with `gh api graphql`.

For the next person
- Decided by the owner and not to be reopened: the word is "artifact"; Sent's dot is orange; the
  Dashboard's icon has one orange square; no "message" kind, only email; no attachment mark on a
  row; a count on the Inbox's menu item; GitHub does not touch the Inbox's count; an extension
  is installed by choice.
- Not decided yet: checking an email by copying Spot in (the owner's idea; it needs a hub that
  can receive mail), and "make it a task" from a GitHub comment (offered, not answered). Neither
  is in a brief.

## 2026-12-04 · S26: one place for each task, the inbox in two columns, one icon for each state, artifacts with a label

What changed
- One place for each task (`decd47e`): the Inbox holds what needs me, the Dashboard my work that
  does not (Running, In review, Done), Sent what I asked of others that does not (Waiting, Running,
  Done); the Todo lanes are gone. `placesOf` in `places.ts` says where each task is; the screens
  draw the same functions. A sent task whose run over there waits, stopped or failed is in Sent's
  Waiting with why in the other person's name (follow-up 93 answered); review and sent back are
  the sender's Inbox's, not Sent's. `signals` is `{ inbox }`.
- The Inbox in two columns, Requests (New, Review, Sent back) and Stopped or failed (Stopped,
  Failed), each a table with its head and count and a dim line when empty; side by side, one under
  the other under 640px. "Paused or failed" is Stopped and Failed; a stopped row says which stop.
- One icon for each state (`StateTile.tsx`, `TileKind` in core): New, Review, Sent back, Stopped,
  Failed, Awaiting, Running, Done, Forwarded, named by `title` and `aria-label`. The menu: spot-in
  (its dot a ring when empty), the stencil with one orange square, spot-out; one count chip on the
  Inbox (`design/icons/spot-in.svg`, `spot-out.svg`; `inbox.svg`, `sent.svg` removed).
- Artifacts: "Requested artifact:" / "Handed back:", the same chips everywhere (the GitHub mark,
  paperclip, link, envelope); no attachment mark. The email artifact: `ProofKind` "email",
  `Proof.subject`, `SentTo`/`EmailGiven`, the agent's `EMAIL:` line, "Sent to" by hand and on
  Accept, "not checked" wherever a state shows; the hub takes it. The scripted agent's
  `[email: who | subject]`. Examples: Dana's reply asks for an email; the 3.1 release notes are
  done with a file and an email.
- Found by e2e and fixed: a task I passed on that waits with someone else left my Done
  (`dashboardLanes` now takes `me`; a core test). By mouse (`24ae1ae`): a row's second line kept
  to one line, the run screen's `.side` rule reached the row's tail (now `.row-end`) and pushed it
  past the column at 420, titles were cut at 1100, and the run's artifact row squeezed the link.
- The mock (`437e6d0`): screens 18, 19 (the Inbox), 51 (at 420), 52 (tiles, menu, chips), every
  board without Todo, every tile its state's icon, labelled chips, "Sent to"; both themes.
- Records (`f238ce1`): six pictures `2026-12-04-s26-*.png`. Docs (`6cb7c8a`): rules.md's four
  sections rewritten; design.md, guide.md, plugins.md; design section 12 has the owner's words and
  a line for each thing done; follow-ups 94 to 99.

How it was checked
- `pnpm check`: lint, types, 989 unit tests, all pass. `pnpm test:e2e`: 40 pass (new
  `places.spec.ts`: PR open and email New → Running → Stopped → Done with Bob's Sent following;
  review before done in Bob's Inbox under Review, not on Sent; 420 stacked). `pnpm --filter
  @spot/web build` passes.
- My demo (`--fake`, ports 4530 to 4532, homes `/tmp/spot-s26`), by mouse with Playwright: the
  Inbox, Dashboard, Sent, a task box and a run waiting for an artifact on Ash's desk, dark and
  light, at 1440x900, 1100x700 and 420x800; Bob's Inbox and Sent at 1440. The mock in both themes.
  The demo is stopped; only the owner's 4500, 4510 and 4511 listen.

What I decided
- Done by hand takes exactly one artifact, Accept at most one (400 "Give one artifact: a link, a
  file or an email, not more."); the email's stored value is who it went to; by hand there is
  "Sent to" and no subject field (follow-up 94).
- Sent's Waiting lines: "Bob's run has a question | needs a permission | needs an artifact",
  "Bob's run was stopped", "Bob's run failed: …", and after a return "You asked Bob for changes:
  …". On Sent a failed task keeps the Failed tile; a stopped one has the hourglass.
- Rules the brief did not name: finished by hand then returned is New (its Dashboard record goes);
  passed back to me is New; a task I passed on stays in Done while anyone else has it; withdrawn
  is nowhere; a task of my own is never on Sent.
- Tinted tiles have ink icons in both themes; the count chip is `role="img"`, "<n> in the Inbox".
- The columns stack under 640px of page; a row puts its person and time under the lines under
  440px of column (so at 1100 too: follow-up 99).
- On the run's screen the link has its own line and "Sent to" shares the next with the buttons.
- The mock's older screens were brought along by a script (old tiles, chips and rows mapped to the
  new); boards drawn before S22 still lack In review (follow-up 98).

For the next person
- My scripts are in `/tmp/s26/` (`mock.py` made the mock's changes; `look.mjs`, `record.mjs`,
  `mockshot.mjs` take the pictures).
- A run opened from the Inbox still lights Dashboard in the menu and goes back there (follow-up
  97).
- Open: follow-ups 13 to 99 (94 to 99 are mine; 93 answered).

## 2026-12-04 · S27: extensions, installed by choice; one registry of artifact kinds; GitHub as an extension

What changed
- The word is "extension" everywhere (core and hub `2a0ef84`, desk `98808bc`, screens
  `c40f5c8`): `spot-extension.json`, `/extensions/<id>/`, `/api/extensions`, `#/extension/<id>`,
  `<SPOT_HOME>/extensions/` and `extension-data/`, `Settings.extensions`, `extensions/tally`,
  `docs/extensions.md`. A desk starting on an old home carries `plugins/`, `plugin-data/` and the
  settings row over once (`extensions/carry.ts`; an empty new folder is replaced).
- Installed by choice: Spot ships Tally and GitHub in `extensions/`, available and not installed;
  a new desk has none. Settings' Extensions well: Installed (name, version, description, what it
  adds, switch, ✕), Available (Install), Add from a folder with its warning. `GET /api/extensions`
  lists both with `installed`; `POST` takes `{ id }` or `{ path }`; removing a shipped one keeps
  its data. The demo (`8cda1ec`) installs Tally and GitHub on Ash's desk, none on Bob's.
- The menu: a thin line, then each extension's item with its count (`spot.badge`) in quiet
  colours; the Inbox's count and dot are its own. Tally's count is every task sent to me.
- One registry (`extensions/kinds.ts`): `spot.artifacts.register(kind)`; Spot's File, Link and
  Email are registered through it by `apps/desk/src/spot-artifacts/main.ts`, written as an
  extension's main. GitHub (`extensions/github/`) registers `github:pr-open` and `github:pr-merged`
  with the `gh pr view` check and its tests (`main.test.js`, a vitest project "extensions"). Old
  `pr-open`/`pr-merged` read as the new ids (`packages/core/src/old-kinds.ts`). A task carries
  each kind's label (`done.labels`); the hub knows no kind and refuses done without an artifact
  that holds. `GET /api/artifact-kinds`; the screens draw chips, the picker and the hand-back
  fields from it. A kind the desk lacks: a dim chip in the task's label, "Install <name>" in the
  task box and on the run screen when Spot ships it. `packages/core/src/no-kind.test.ts` fails on
  "github", "pull request", "pr-open", "pr-merged" or "gh pr" in apps/ or packages/ outside tests,
  the old-store table and the demo's examples.
- The scripted agent knows no kind: it reads the asked labels and the `WORD: <placeholder>`
  templates of the run prompt, and hands back what a mark names (`[pr: https://…]`).
- `spot.emit(name, data)`, heard as `<id>:<name>` on the extension's own page alone
  (`/extensions/<id>/events`, 403 for another page's Referer; `spot-client.js` throws for another
  id). Tally sends its totals so.
- The handbook (`60fc627`), `docs/extensions.md`, written again standalone, with examples quoted
  from Tally, GitHub and Spot's Email; `apps/desk/src/extensions/handbook.test.ts` finds each
  quote in its file and runs the agent example as an extension.
- Mock (`49356a9`): screens 53 (Settings' two lists, the menu's line and a count) and 54 (the dim
  chip and Install), both themes; the old Plugins wells renamed. Records (`54e9930`): four
  `2026-12-04-s27-*.png`.
  Docs: guide, rules, design (section 12 has the owner's words and a line for each part),
  follow-ups, AGENTS.md's link.

How it was checked
- `pnpm check`: lint, types, 1068 unit tests in 43 files, all pass (new: `install.test.ts`,
  `kinds.test.ts` in the desk and core, `handbook.test.ts`, `no-kind.test.ts`,
  `extensions/github/main.test.js`; the runs, app, store, hub and web tests brought along, with the
  divider, the quiet count, the dim chip and Install, the picker and the hand-back fields).
  `pnpm test:e2e`: 43 pass (new `extensions.spec.ts`: GitHub under Available on a desk without
  it, the picker File, Link and Email only, Install from Settings adds the two pull requests, a
  merged-PR task to Bob's desk drawn dim with "Install GitHub" and one press draws it; Tally's
  item under the line with its count in `settings.spec.ts`). `pnpm --filter @spot/web build`
  passes.
- My demo (`--fake`, ports 4530 to 4532, homes `/tmp/spot-s27`), by mouse with Playwright: Settings
  on both desks, the dim chip and Install on Bob's task box, the picker on Ash's, the menu, dark and
  light, at 1440x900, 1100x700 and 420x800; the mock's new screens in both themes. Stopped after;
  only the owner's 4500, 4510 and 4511 listen.

What I decided
- A kind's registration has one more field than the brief named, `line`: the word the agent's
  report line begins with (GitHub's two share "PR"); the id in capitals when left out. SPOT,
  SUMMARY, QUESTION and REASON are refused.
- A check that throws or takes more than 10 s does not hold: "not checked" with a note. GitHub's
  own gh call has 9 s, so a slow gh says "could not be asked" (open holds, with a note) rather
  than nothing. An address not shaped `<host>/<owner>/<repo>/pull/<n>` holds as neither PR kind,
  so a plain link given by hand falls to Link.
- The S26 rule "open or merged, never both" is gone: the picker toggles each kind freely.
- What a person gives by hand or on Accept is a link, a file or a line of text; its kind is the
  first asked kind of that form that holds and has not held yet, else the desk's own first of that
  form, else (none holding) the first tried. The email's value is "who | subject"; old stores'
  `subject` is folded in when read.
- "Needs an artifact: <labels>." names the kinds by their labels; chips list kinds in the desk's
  order (Spot's own first), so "Email, Pull request · open".
- A text kind's chip reads "<label> · <hint, lowercased> <value>" ("Email · sent to Dana"); a
  link field's words are the asked kind's hint ("A link that shows the work" when Link is asked).
  "Sent to" and the paperclip show whenever the desk has a kind of that form, as before.
- Found by use and fixed: GitHub's black mark was lost on the dark theme in Settings (now a mask),
  and the 140px chip cap cut "Pull request · merged" in the light theme (200px in a row of
  artifacts); `readOldProof` no longer gives a new proof of an unknown kind a form.
- Extension pictures in Settings are drawn as a mask in the words' colour (GitHub's mark is black).
  The menu keeps Tally's own icon file.
- A page hears its own events only if its Referer is under `/extensions/<id>/`.
- No dependency added.

For the next person
- `docs/extensions.md` is the API's page now; AGENTS.md points at it. When a quoted example
  changes, `handbook.test.ts` fails until the page is brought along.
- e2e specs install what they need through `install()`/`uninstall()` in `helpers.ts`;
  `extensions.spec.ts` removes GitHub from both desks first, so it does not depend on order.
- `examples.test.ts` and the e2e use the same ports (4501, 4512, 4513): run them one at a time.
- Follow-ups 100 to 104 are what S27 leaves: a check's 10 s is a timer only, Install only for
  what Spot ships, open and merged may both be asked, the scripted agent's default address is no
  pull request's, and a plain link by hand on a task asking for a pull request.

## 2026-12-04 · The owner's feedback of the evening, planned as S30 to S32

Planning only, by the session that queues the units; no code.

**What the owner asked, and where it went.**
- After using S26 (two pictures, in the visual record): pages that scroll to their foot, the
  Inbox without the quick line, "Review before done" at the foot of the new-task box, my own
  messages in the agent's type, my prompts listed at the side of a run, the receipt's numbers, a
  bin for withdrawn tasks: `docs/plan/units/s30.txt`. A little later: "Send a task" lives at the
  head of the menu, drawn on the dot; the brief was changed before S30 started.
- "Needs action" at the Inbox's left, Sent with "Forwarded" and without "Running", "Needs
  review" on the Dashboard for files my agent made, "Under review" inside Done, an Artifacts
  screen, file names with extensions: `docs/plan/units/s31.txt`.
- Every state's icon drawn on the orange dot. The owner picked five from a mock (New as it is,
  Review under the glass, Stopped as a square dot, Running as a ring, Done as a big dot with the
  check inside; the picture is `.docs/visual/2026-12-04-owner-icon-picks.png`):
  `docs/plan/units/s32.txt`, with one plain tile behind every icon.

**The queue.** S27 (done) → S30 → S31 → S32 → S28 → S29. `runs/queue12.sh` runs it (not
committed, as every queue script). S29's review covers S26, S27, S30, S31, S32 and S28.

**The mock.** A second board, "the screens as queued", and a second round of icon options are on
the owner's mock page; their sources and pictures are in `design/mock-2026-12-04/` (see its
README). S31's brief tells its builder to look at the pictures first.

**How it was checked.** The mock's boards were expanded with their own logic and looked at in
the repository's Chromium (Playwright), both themes. No `pnpm check` and no e2e were run by this
session: a builder was working in the tree the whole time.

**For the next person.**
- Still the owner's to choose, from round two of the mock: Failed, Awaiting, the two arrows
  (Sent back and Forwarded, as a pair), the drawing of "Send a task", and which teammate filter
  (A, B or C). S32 section 3 says what is built until then; change that section when they
  choose, if S32 has not started, or write a small unit after it.
- The teammate filter is in no brief yet. It was asked for Sent's lanes, which S31 changes to
  Waiting, Forwarded and Done.
- "One plain tile" in S32 is this session's reading of the owner's picture (the mock's switch
  stood on it); they have not said it in words.
- Not asked again, still open: "Send a task" on the Inbox too; emails checked by a copy to Spot;
  web search for builders; "Make it a task" from a GitHub comment.

## 2026-12-04 · Later the same evening: the owner's second and third rounds on the mock

This entry brings the one above up to date; that one's "still to choose" list is no longer right.

**Decided since, and written into the briefs before their units started.**
- S31 (`docs/plan/units/s31.txt`): every row and card shows its title, chips and a face, with no
  line of text under the title (section 6: what each line used to say, and what says it now);
  the face is at a card's right; a lane's count is at the right of its head; "Needs review"
  says "Your agent is done" at its head, not in its cards; a sender sees a receiver who is
  reviewing as the Review tile and the chip "<Name> is reviewing their agent" ("their": Spot
  knows nobody's pronouns; the owner wrote "her" of one person).
- S32 (`docs/plan/units/s32.txt`): Awaiting with the dot at the top of the hourglass; the two
  rounder hooks for Sent back and Forwarded; the menu's head is the dot with its sparkle and
  the word "Spot", in place of the banner, and it is the "Send a task" button. The owner's
  reason: the orange dot is a Spot, the task itself.

**Shown on the mock, the owner still choosing. In no brief yet.**
- Failed, with an exclamation mark: seven drawings (Options board; S32 section 3 says what is
  built until they choose).
- The Dashboard's menu icon while something runs: the orange moving from box to box; five ways
  and three paces (Options board). With nothing running the top-left box is orange and still.
- A "Prompt metrics" screen, in the menu above Artifacts (the Metrics board; made-up numbers):
  a filter (Everyone, You, You and one teammate; a period), three findings, six totals, people
  compared (A bars, or B a table), "sent back" (1 a list of who to whom, or 2 a grid), and
  prompts per Spot over time.
- The teammate filter on Sent's lanes: A, B or C (Options board).

**What a metrics unit will have to add.** A receipt has the run's prompts, tokens and cost
(`Usage`, `inputs` in `packages/core/src/schemas.ts`). Nothing records that a receiver changed
the prompt before running it. A desk knows only the tasks it is part of (`GET /tasks` on the hub
gives a person their own): counts between two other people need a new route on the hub that
gives counts and no text, and the owner's word on who may see whose numbers. The sample
extension Tally (`extensions/tally`) already counts tasks and cost by person.

**The mock.** Sources and pictures in `design/mock-2026-12-04/` (its README says what each is).

**How it was checked.** The boards were expanded with their own logic and looked at in the
repository's Chromium, both themes; the Dashboard icon's motion by four pictures two seconds
apart. No `pnpm check` and no e2e by this session: a builder was working in the tree.

**For the next person.**
- When the owner chooses Failed or the Dashboard icon's motion: into S32 if it has not started
  (`ls runs/s32.prompt.txt`), else a small unit after it.
- Asked of the owner, not yet answered: whether "task" becomes "Spot" in every word of the app,
  or only in the menu's head and on Prompt metrics; who may see whose metrics.
- The last two bullets of the entry above still stand ("One plain tile"; the four older offers).

## 2026-12-04 · The owner's third look: "In" and "Out", S31's brief rewritten before it started

The owner, on the mock of S31's screens, renamed two of the three screens and moved what they
hold. S31 had not started, so its brief was rewritten (`docs/plan/units/s31.txt`; their words are
quoted whole at its head) and S32 and S29 were brought into line.

**What changed in S31.**
- The Inbox is "In", Sent is "Out" (words only; addresses and code names stay).
- A new table of places (section 2). In: "New" in four groups (Sent to you, Forwarded to you,
  Sent back to you, To review) and two lists of records, "Forwarded" and "Sent back" (what I
  passed on, what I sent back). The Dashboard: Running, "Needs action" (stopped, failed, and my
  own look at what my agent made), Done with only my own done work. Out: Waiting, Forwarded
  (only what I sent and its receiver passed on), Done.
- A stopped run and a failed run show one tile. A forwarded row or card shows the way in three
  faces. A card in Out's Waiting says only started or not: no clock, nothing of the other
  person's run (the owner: "that way it'll seem less like surveillance software").
- The menu's "Dashboard" gets a count for "Needs action".

**This session's readings, which the owner has not confirmed in words.**
- That In keeps the lists "Forwarded" and "Sent back" beside "New": they named the three, then
  said "In can show just new Spots from others"; the brief builds all three.
- That work handed back for my sign-off stays in In, as the group "To review".
- That "Your agent is done" is no lane's head line now that "Needs review" is part of "Needs
  action".
- The count on the menu's "Dashboard".

**S32** now draws seven decided icons and one that is open: a single drawing for stopped and
failed, with an exclamation mark, the owner still choosing its style. The square dot they had
picked for Stopped is not used.

**The queue.** `runs/queue13.sh` (not committed) took over from queue12 and held S31 until
`runs/s31.ready` existed; the file was made once the brief and the mock's pictures were
committed. Order as before: S30, S31, S32, S28, S29.

**How it was checked.** The mock's boards looked at in the repository's Chromium, both themes.
No `pnpm check` and no e2e by this session: a builder was working in the tree.

## 2026-12-04 · The owner's picks from the mock: S32 amended, S33 to S35 briefed and queued

**The owner chose** (their words are quoted in the briefs):
- Stopped or failed: option 1, a big dot with the exclamation mark inside. The Dashboard's menu
  icon while something runs: clockwise, a box a second. The Running ring: slower ("a little
  fast"); this session set it to one turn in 2.4 s, from 1.5. All three are in
  `docs/plan/units/s32.txt`, which had not started.
- "Spot should be used, never Task": `docs/plan/units/s33.txt`. Words a person reads change;
  names in the code and the API keep `task` (this session's line, asked back to the owner as a
  follow-up in that unit). `docs/plan/units/common.txt` tells every unit from S33 on.
- The teammate filter: way A, faces alone, on each lane of Out: `docs/plan/units/s34.txt`.
- Prompt metrics: "everyone can see everyone for now. including the self" (later "a manager
  sort of thing"): `docs/plan/units/s35.txt`. The owner did not choose between the mock's two
  forms of "By person" and "Sent back" ("idk ... I'm not sure"); the brief builds the first of
  each (bars, one measure at a time; a list of who to whom) and keeps each part on its own so
  the other form is a small change. The numbers come from a new route on the hub that answers
  with numbers and no text.

**Not objected to, so standing:** the four readings listed in the entry above (In's two lists
of records, "To review" in In, no head line on "Needs action", the Dashboard's count).

**The queue.** `runs/queue14.sh` (not committed): S30 (running), S31, S32, S33, S34, S28, S35,
S29. S29's review now covers S33 to S35 too.

**The mock** shows the picks as chosen, with the other options kept to compare; its sources and
pictures in `design/mock-2026-12-04/` are up to date.

**How it was checked.** The mock's boards looked at in the repository's Chromium. No `pnpm
check` and no e2e by this session: a builder was working in the tree.

**For the next person.**
- If the owner chooses the other form for Prompt metrics before S35 starts
  (`ls runs/s35.prompt.txt`), change section 5.3 or 5.4 of its brief; after, it is a small unit.
- Still open, not asked again: "Send a Spot" on In too; emails checked by a copy to Spot; web
  search for builders; "Make it a Spot" from a GitHub comment; whether "One plain tile" (S32) is
  what the owner meant.

## 2026-12-04 · S30: pages to their foot, no quick line, Send a task in the menu, my prompts beside a run, the receipt's numbers, the bin

**What changed.**
- Every page scrolls to its foot. The cause was `.main`'s bottom padding: every scroller ended an
  inset above the window. `.main` has none now; each scroller holds the inset inside its scroll
  (`.page.inbox .panel`, `.lanes`, Settings' `.page`, a run's `.side`, `.said-list` and `.thread`).
  The lanes no longer scroll one by one: they grow with their cards and `.lanes` scrolls as one.
- The Inbox's quick line is gone, with its paste (`quickTask` and the rest in `Inbox.tsx`). The
  columns' tops equal the lanes' tops on the Dashboard and Sent at the three sizes.
- "Send a task" heads the menu on every screen (`Rail.tsx`, `onSend`; the icon
  `design/icons/spot-new.svg`, copied to `apps/web/src/icons/`): it opens the compose box over the
  screen from `App.tsx` and changes no route. Not shown before joining. Sent's bar lost its button
  and gained the bin after the title.
- The new-task box: `ReviewSwitch` moved out of `DraftFields` to the foot of compose and revise;
  for "You" it stays, disabled, off and dim, "Not for a task to yourself." (`NOT_FOR_ME`).
  `RoundButton` takes an optional `title`; Withdraw's is "Withdraw: moves it to the bin".
- A run: `.thread` holds the log, the slip and the field; my lines take the agent's type
  (`font: inherit`); `SaidList` on the side (the log's `me` lines, newest last, three lines each,
  "Your prompts" only once there is one); pressing one scrolls the log to its `data-seq` and adds
  `lit` (a fading outline); `useBottom` now returns `away` and `fresh`, and the log shows "Jump to
  the latest" with a dot when away more than a third of its height.
- The receipt: "Prompts" (was "What the agent was given"), every entry in full, one longer than 12
  lines (`LONG_LINES`, estimated at 48 characters a line) opens with a press; one "Tokens" line
  (`tokensLine`); no Turns, Tokens in/out or Follow-ups. In `@spot/core`: `ReceiptUsage` (no
  `turns`), `followUps` and `followUpCount` gone, `laterPrompts` added. `HubClient.receipt` parses
  the hub's answer, so an old receipt with the two fields reads without them.
- The bin: `binOf` and `withdrawnAt` in `places.ts` (and `placesOf` puts a withdrawn task I sent
  at "The bin"); `sent/Bin.tsx` (`BinButton`, `BinBox`); Sent opens a row's box to read.
- design/mockup.html: "Send a task" in all 41 menus, no quick lines, Sent's bars with the bin, the
  page area to its foot, runs with `.thread`, receipts 41 and 42 with Prompts and Tokens, screen 25
  with the switch at its foot; new screens 55 (the box to You), 56 (three prompts on the side and
  the jump with its dot), 57 (the bin). dark.css lost `.quick` and `.send`.
- Records: six pictures under 2026-12-04 in .docs/VISUAL_IMPROVEMENTS.md.

**How it was checked.**
- `pnpm check`: lint, types and 1084 unit tests pass (44 files). New tests in places, receipt,
  hub-client, Rail, App (Send a task from every screen, routes and lit item unchanged), TaskBox
  (the switch at the foot; You and Bob give the same layout), Run (the side list, the jump),
  Sent (the bin), mine (no quick line), receipt, theme (`.me` has no type of its own; the clamp).
- `pnpm test:e2e`: 59 passed. New: `foot.spec.ts` (Inbox, Dashboard and Sent in Large and List,
  Settings, a run and Tally's page, each wheeled to its end by mouse in both themes at 1440×900,
  1100×700 and 420×800; the columns' tops equal the lanes'), `side.spec.ts` (Send a task over
  three screens, the You/Bob switch, the side list and jump on a scripted run, withdraw to the
  bin).
- `pnpm --filter @spot/web build` passes.
- By mouse in my demo (`pnpm demo --fake --ports 4530,4531,4532 --home /tmp/spot-s30`): every
  screen in both themes at the three sizes. Fixed from that look: the bin's rows used the large
  face (now the inbox row's 24px one), and at 420 its close button wrapped under the title.

**For the next person.**
- A new screen must carry the page inset inside its own scroller: `.main` has no bottom padding.
  `foot.spec.ts` checks each screen; add the new one there.
- The store's `tasks` keeps withdrawn tasks (the bin reads them); `sent` still leaves them out.
- foot.spec sends 36 tasks and withdraws what is left after: the e2e desks' bins hold them
  afterwards. side.spec counts the bin before and after, so it does not mind.
- theme.test forbids a font or line height on any `.me` rule but `font: inherit`.
- I ran my demo with `--fake` so no real agent could start; the brief's command has no `--fake`.
- No dependency was added. README.md and .docs/readme/ are the owner's and were not touched.
- Left: docs/follow-ups.md 105 to 108. The new state icons and the filter by teammate are not
  built (a later unit's).

## 2026-12-04 · The owner on Prompt metrics and on the kinds of artifact: S35 rewritten, S33 added to

**The owner said** (quoted whole in the two briefs):
- Of the first mock of Prompt metrics: complementary colours for "less chaos"; no filter by
  person, the period kept; the boxes at the top are "You" alone (Spots completed, Spots sent,
  tokens spent); the boxes for tokens, for asking for an artifact, for "sent back" and the line
  over time go; the main part is the table of every measure, "You, etc. everyone"; and a new
  box, "a word cloud thing", of a person's most used words without the common ones. And: more
  options in the mock, "especially for colors".
- Of the box for a new Spot: Spot's own kinds of artifact on a line of their own, each
  extension's kinds on lines beneath.

**What was done.**
- `docs/plan/units/s35.txt` is rewritten (it had not started): the route now gives numbers and
  words; the measures gained Sent, Tokens spent and Sent back as a count, and lost the pairs
  and the buckets over time; section 4 is a rule for the words.
- `docs/plan/units/s33.txt` got a section 4, "Requested artifact, in lines", with its tests and
  one picture (commit 203a13d). `docs/plan/units/s29.txt` reviews what S35 now builds.
- The mock's Metrics board is rebuilt and published: the screen as asked, and controls for six
  pairs of colours and three forms each of "You", the table and the words. Its source and
  pictures are in `design/mock-2026-12-04/`.

**This session's choices, not the owner's** (told to them; S35's section 6 says so too):
- The colours: orange for me and blue for everyone else (`--me`, `--them`), the pair that adds
  one new hue to the app. All four pairs offered pass the palette check in both themes.
- The forms: "You" as one band, the table as numbers with thin bars, the words as a cloud, a
  face to press for another person's words.
- "Length of the first prompt" is kept: the owner named the boxes to remove and it was not
  among them.
- The rule for the words (S35's section 4): whose prompts count, what is left out, phrases, and
  that a word must be in three of a person's prompts. The earlier brief promised "numbers only";
  the words end that, and the follow-up for the owner says so.

**How it was checked.** The board looked at in the repository's Chromium in seven settings,
both themes. No `pnpm check` and no e2e by this session: a builder was working in the tree.

**For the next person.** If the owner picks other colours or forms before S35 starts
(`ls runs/s35.prompt.txt`), change its sections 5 and 6 and the pictures it names. The queue is
unchanged: S31 (running), S32, S33, S34, S28, S35, S29.

## 2026-12-04 · The owner's choices for Prompt metrics: S35's brief brought to them

**The owner chose** (quoted whole in `docs/plan/units/s35.txt`): violet for themselves and grey
for everyone else; "You" as one band; the table as numbers with thin bars; the words as a
cloud, shaped "into an oval or something so it's not just..lines"; their own words alone; no
"Length of the first prompt" ("kill that"). And of the screen: no text beside "Your most used
words"; no "In all" columns in the table; no "Everyone" head, no line under it and no key to
the colours.

**What was done.**
- S35's brief (not started): the colours are the accent and a grey token `--rest`; the table has
  no head and seven columns in three groups; the cloud is an oval laid out by a function in
  core; a person's words go to that person alone, so the hub's route gives the asker their own
  and nobody else's; the box of lengths and its measure are gone. S29's line follows.
- The mock's Metrics board is rebuilt to the choices and published; its source and pictures in
  `design/mock-2026-12-04/` are up to date. The colours and forms not chosen stay on its
  controls.

**This session's choices, not the owner's** (S35's section 6 lists them):
- The oval is a small function of the brief's own (a spiral from the middle, 2.7 times as wide
  as tall, the same picture on every draw), not a library. The owner had said "maybe there's a
  library for that already somewhere"; d3-cloud (2.0.1, BSD-3-Clause) is the known one, and the
  follow-ups of S35 will name it as the way to a tighter packing.
- "Remove the 'In all' metric section" is read as: the three columns Completed, Sent and Tokens
  spent leave the table (they stay in "You"). The owner was told this reading.
- The table's rows after "You" are in the order of the names, now that Completed is no column.
- The rule for the words (S35's section 4), as in the entry above.

**How it was checked.** The board looked at in the repository's Chromium, both themes and two
periods. No `pnpm check` and no e2e by this session: a builder was working in the tree.

**For the next person.** The builders run on Opus 5.5 (`tools/run-plan.sh`, the "builder" role
of the owner's launcher); the owner asked. The queue is unchanged: S31 (running), S32, S33,
S34, S28, S35, S29.

## 2026-12-04 · Prompt metrics again (handled, the dot, counts, a number beside its bar) and S36: bins give back

**The owner said** (quoted whole in the briefs; their picture is
`.docs/visual/2026-12-04-owner-metrics-bars.png`):
- Of the table in Prompt metrics: the number to the left of its bar and in the bar's colour,
  with "different options to choose from"; "prompts/(dot icon)" and "tokens/(dot icon)"; no
  "Done first try"; "Sent (dot icon)", its columns counts and not per cents; "Spots handled" in
  place of "Passed along", with a third column. Then: stop "conflating Completed with Done";
  "handled" is the main number of "You", and its group is the table's first.
- "In every type of trash you should be able to cclick an option to restore the item".

**What was done.**
- `docs/plan/units/s35.txt` (not started): the measures (Done for Completed; Handled, a sum;
  Came back and Prompt changed as counts; no Done first try), "You", the table's three groups
  and seven columns with the Spot's dot in their heads, a cell as the number and then its bar
  in one colour, and the grey `--rest` at new values that are readable as text.
- A new unit, `docs/plan/units/s36.txt`: a "restore" action from "withdrawn" in core, the hub
  and the desk; Restore on each row of the bin on Out; a bin on In for a Spot of my own that I
  removed (it was shown nowhere); the rule in docs/rules.md, design.md and AGENTS.md. S29
  reviews it; `common.txt` names it.
- The mock: the Metrics board with all of the above and six ways to set a number beside its
  bar (B1 to B6), and the Screens board with both bins and Restore. Published; sources and
  pictures in `design/mock-2026-12-04/` (the Screens board with Restore is a file of its own,
  so that what S31 was given stays as it was while S31 runs).

**This session's readings and choices** (told to the owner):
- "Dots Handled" is read as the Spot's dot and the word "handled": on this screen the dot
  stands for the word "Spot" in heads and labels, each with a title in words.
- "Stop conflating Completed with Done": the screen says "Done" and never "Completed".
- S35 builds form B1 (the number, then the bar) until the owner chooses among B1 to B6.
- "Every type of trash" is the two things a person can throw away today: a sent Spot withdrawn,
  and a Spot of one's own removed. "Done" on a GitHub comment (S28) is not treated as a bin;
  S36 leaves it as a question in the follow-ups.
- A restored Spot goes back to where it was: waiting with its receiver, or sent back to me.

**How it was checked.** Both boards looked at in the repository's Chromium; the mock's Restore
pressed through its own logic for both bins. No `pnpm check` and no e2e by this session: a
builder was working in the tree.

**For the next person.** The queue (`runs/queue15.sh`, not committed): S31 (running), S32, S33,
S34, S36, S28, S35, S29. If the owner picks a form for the bars before S35 starts
(`ls runs/s35.prompt.txt`), write it into section 5.2 of its brief.

## 2026-12-05 · Prompt metrics: the measures in three boxes; "For each ● ran"

**The owner said**, of the mock as it opens (form B1, the number and then its bar):
"Metrics board great. just remove "they" from "they ran". and just split the boxes up instead 3
boxes so it's not one long line, that's harder to read otherwise".

**What was done.** `docs/plan/units/s35.txt` (not started), section 5.2: the measures are three
boxes side by side, one for each group, each with its head and a row for every person; they go
one under the other where they do not fit; the middle head is "For each", the dot, "ran"; B1 is
the form of a cell. S29's line follows. The mock's Metrics board is rebuilt and published; its
source and pictures in `design/mock-2026-12-04/` are up to date.

**This session's choice:** the three boxes stand side by side while they fit (the owner said
only "3 boxes"), sharing the width by their number of columns.

**The queue.** S31 was refused by the service from 21:43 on 2026-12-04 and the runner has tried
again every half hour since; nothing was lost, and it carries on from its session when a try is
let through. Order unchanged: S31, S32, S33, S34, S36, S28, S35, S29 (`runs/queue15.sh`).

**How it was checked.** The board looked at in the repository's Chromium, both themes. No
`pnpm check` and no e2e by this session: a builder holds the tree.

## 2026-12-05 · S31: In and Out, Needs action, my own look, Under review inside Done, Artifacts

**What changed.**
- **The names.** Inbox is "In" and Sent is "Out" in every word a person reads: the menu (In,
  Dashboard, Out; Artifacts and Settings at its foot), the screens' heads and sentences, the
  docs (`guide.md`, `rules.md`, `design.md`, `extensions.md`) and the mock. Routes, API paths
  and code names stay (`#/inbox`, `#/sent`, `Inbox.tsx`, `proof`).
- **In.** "New" at the left in four groups, each under a small head with its icon, name and
  count: Sent to you, Forwarded to you ("via" and whom), Sent back to you, To review. At the
  right "Forwarded" (the way in three faces: who sent it → me ⤳ the one I passed it to) over
  "Sent back" (the face of the one I sent it back to), from the desk's records. The menu's In
  counts New alone.
- **The Dashboard.** Running, Needs action, Done. Stopped and failed runs share Failed's tile,
  named Stopped or Failed, with a chip that says why (Has a question, Needs a permission, Wants
  changes, Failed…). Done holds only my own work; a task waiting for its sender's sign-off has
  "Under review" with the sender's face. The menu's Dashboard counts Needs action.
- **My own look.** A run whose agent hands back a file asked for as an artifact waits for me
  (run state `needs-look`, need `look`; the hub's task stays running): Needs action with the
  Review tile and a chip for each file, which opens it. The run's screen says "Look at what the
  agent made", lists the files ("Kept under Artifacts."), and has "Ask for changes" (a field;
  what is said goes to the agent and the run runs again) and the main "Accept" (`done` with
  `{}`). No Stop while it waits.
- **Out.** Waiting (the hourglass until the receiver starts, then the Running tile named "In
  progress"; no clock, nothing of their run), Forwarded (the way in three faces), Done. Review
  and sent-back work is under In.
- **Cards and rows.** A title, chips under it, a face at the right; no line of text, no
  outcome badge (it stays on receipts); each lane's head has its count.
- **Artifacts.** A screen above Settings and `GET /api/artifacts`: every file handed back in a
  task I can read, plus my own latest runs' files, newest first: the type's mark and the name
  (opens the file), size, the task (opens it), who made it ("Bob, with Claude Code"; by hand,
  the name alone), when. A proof now carries `size`, `by` and `at`; `Handled` carries `via`;
  `signals` has `dashboard`.
- **The Definition of Done** ends with "Requested artifact:" and its chips. The scripted agent
  writes `[file: name]` by its extension (CSV, PNG, PDF, text), and the demo's files have
  extensions.
- **Docs.** `rules.md` rewritten for the three screens and the two counts; `guide.md`,
  `extensions.md` (every API change above), `design.md` (types, desk API, sections 7 and 8,
  and section 12's entry with the owner's words), follow-ups 109 to 114.
- **The mock.** Screens 18 to 20 and 23 to 24 drawn again (In, its empty state, the
  Dashboard's lanes with the cards of Needs action and an "Under review" chip, Out with its
  lanes and forwarded cards); new 58 (a run waiting for my look), 59 (Ask for changes), 60
  and 61 (Artifacts, full and empty); every menu with In, Out, Artifacts and the two counts.
  Older screens' labels say what changed since.

**Commits.** af0aea3 (the code and its tests), cc64f73 (docs and mock), and this one (the
visual record and this entry).

**How it was checked.** `pnpm check` (lint, types, 1135 unit tests), `pnpm test:e2e` (60 tests;
new `look.spec.ts`: Bob asks Ash for a file with Review before done; her run waits for her
look, she opens the file from its chip, asks for changes, accepts; Under review with Bob's face
until he signs it off; the file on both Artifacts screens), `pnpm --filter @spot/web build`.
The app looked at by mouse in the demo on 4530 to 4532, both themes, at 1440×900, 1100×700 and
420×800; pictures in `.docs/VISUAL_IMPROVEMENTS.md` under 2026-12-05. The mock looked at in
both themes.

**What I decided** (the brief left these open):
- A run waits for my look when its agent hands back a file that was asked for; links and emails
  go on as before.
- "Accept" records no input on the receipt; "Ask for changes" is recorded as what I said, and
  clears the handed-back files so the agent hands back again (follow-ups 110, 111).
- No Stop while a run waits for my look (follow-up 112).
- "Forwarded to you" is a task waiting for me whose way is not empty.
- `Handled` records `via`, so In's Forwarded can draw the way.
- The hub is the authority for a file's name, size and maker; the desk keeps its own `at`.
- Artifacts includes my own latest runs' files, so a file is there while it waits for my look.
- A stopped run is drawn with Failed's tile and named "Stopped".
- In's words: "What others sent you."; Artifacts': "Every file handed back, newest first."
- Found while looking by mouse, and mended: the Artifacts table had the task box's `.files`
  class (attachments, capped at 184px) and the old `.artifacts li` rule (it is now
  `ul.artifacts`, the task box's list), so it did not scroll or line up; it is `file-table`.
  "Accept" is `btn primary` (`main` is the page area's class). While a run waits for my look,
  below 1280px wide its chips take a line of their own, and below 700px the two buttons too, so
  the title keeps its room.

**No new dependency.**

**Noticed, not changed** (not S31's): in the light theme an extension's quiet count in the
menu (Tally's "19") is pale on pale and hard to read.

**For the next person.** Follow-ups 109 to 114 are S31's open questions: Out's opened box shows
more of the other run than its card (a question for the owner), Ask for changes lets go of the
files, Accept is not on the receipt, no Stop on a look, the Artifacts list read whole, older
files. The mock's state icons, the sparkling dot, the moving Dashboard icon and "Prompt
metrics" are later units, as is the word "Spot" for a task (S33).

## 2026-12-05 · S32: every state drawn on the orange dot, the menu's head, the Dashboard's icon while something runs

**What changed.**
- **The drawings.** Every state's icon is drawn on the orange dot, the task itself, from one
  table: `DRAWINGS` in `apps/web/src/parts/StateTile.tsx` (kind → drawing), a file each in
  `design/icons/` and copied into the app: New as it was (`spot-in`); Review the dot under the
  glass (`spot-review`, r-c); Sent back and Forwarded round hooks, mirror images, the dot at the
  tail (`spot-back` bk-2, `spot-forward` fw-2; the way in faces' mark and the badges' marks are
  these); Stopped and Failed one drawing, the big dot with the exclamation mark (`spot-failed`,
  f-2; still named "Stopped" or "Failed"); Awaiting the hourglass with the dot at the top
  (`spot-awaiting`, w-1); Running a ring at a third of the text's strength with the dot riding
  it (`spot-running`), one turn in 2.4 s, still (the dot at the top) for less motion; Done the
  big dot with the check (`spot-done`, d-a). The ink on the dot is a new token, `--on-spot`
  (#15131f in both themes), 2.2 wide.
- **One plain tile.** `.state` is the paper, the dim line, the text's colour, in both themes; no
  pastel behind any state. Badges and chips keep their colours.
- **The ring for the dots.** The hopping dots that stood for Running (tiles, cards, strips, In's
  heads) are gone; the ask panel's writing dots are `parts/Dots.tsx` and untouched.
- **The menu's head.** No banner. The first thing in the menu is Send a task, drawn as the dot
  with its sparkle (`spot-new`, c-2) and "Spot" in the banner's type; title and label "Send a
  task"; the pointer lights it as an item; it opens the new-task box over any screen; the dot
  alone in the icon layout. Before joining it shows, off.
- **The Dashboard's icon.** While a run of mine is running, the orange goes round its four boxes
  clockwise, a box a second (`.dash.go`, keyframes `dash-lit` with the numbers of the mock's
  `lit`). Still, top left, with nothing running and for less motion (`parts/motion.ts`,
  `useLessMotion`). "Running" is `boardRunning` in `places.ts`, the same list the Dashboard's
  lane shows (`dashboardLanes` uses it), read by `useRunning` in the store, so it starts and
  stops with no reload.
- **The mock.** Every tile redrawn on its plain square in both themes; the 48 banners gone and
  the head reads "Spot"; the Dashboard's icon moves on screens 4, 20, 21, 22, 32, 48 and 56;
  screens 49 and 52 relabelled; new screen 62: the eight drawings on their tile, large and small,
  the menu's head (wide and icons alone) and the Dashboard's icon moving and still.
- **Docs.** `rules.md` ("The menu", "Tiles", "What lights the spot"), `guide.md`, `design.md`
  (section 2's "The spot", section 8's dark theme, sidebar, Send a task, state tiles, the two
  spot icons and the icons table; section 12's entry with the owner's words), follow-ups 115 to
  119. `extensions.md` unchanged: no API changed (`/spot-tokens.css` carries `--on-spot` by
  itself).

**Commits.** dba0444 (code, tests, design and mock), 48e07da (docs), and this one (the visual
record and this entry).

**How it was checked.** `pnpm check` (lint, types, 1153 unit tests; new: `StateTile.test.tsx`
over the table, the plain tile, the ring and less motion, a badge's mark, the writing dots;
`Rail.test.tsx` no banner, the head first, the Dashboard's icon moving and still; `App.test.tsx`
the head on every screen opening the box, the icon starting and stopping as run events come;
`places.test.ts` `boardRunning`; `theme.test.ts` the tile, the ring, the boxes' order and
keyframes, `--on-spot`, each keyframes name once). `pnpm test:e2e` (60 passed; `theme.spec.ts`
mended: no banner, the head's dot in each theme's spot). `pnpm --filter @spot/web build`. The app
looked at by mouse in my demo on 4530 to 4532 (`--fake`), both themes, 1440×900, 1100×700 and
420×800: every state on In, the Dashboard and Out, the List and Thumbnails views, a run's head,
the head under the pointer, the box opened from it over a run. Done's check and Failed's mark
read apart at the smallest size they show (17px, the List view), so the ink stays 2.2. The mock
looked at in Chromium in both themes. Pictures in `.docs/VISUAL_IMPROVEMENTS.md` under
2026-12-05.

**Found while looking, and mended.** The first moving Dashboard icon did not move: its keyframes
were called `lit`, as S30's fading outline on a found prompt already is, later in `app.css`, and
of two keyframes with one name only the last counts. The unit tests passed (they read classes
and rules); the browser showed it. Mine are `dash-lit` now, and a test holds every keyframes name
to one use across `tokens.css`, `app.css` and `dark.css`.

**What I decided** (the brief left these open):
- The menu's head before joining a hub is shown and off, not left out as S30 did: with the
  banner gone it is what says "Spot" at the top (follow-up 115).
- Running's ring is drawn 24px on a tile (20px in a List row), the others 20px (17px), so the
  ring and its dot come close to the options mock's `.orbit` (a 20px ring, an 8px dot).
- The moving class (`dash go`, the ring's `still`) is set from `prefers-reduced-motion` too, not
  only cut by tokens.css's rule, so the tests can see it.
- The mock's moving icon is inlined on the screens where a run of mine runs (a `<use>`'s copy
  cannot be reached by the page's rules).

**No new dependency.**

**For the next person.** Follow-ups 115 to 119: the head before joining, the two marks now
drawn nowhere, an extension cannot draw Spot's tiles without copying them, a thumbnail's face
can hide Running's dot for part of a turn, old rules in the mock. S33 changes "Send a task" and
every "task" a person reads to "Spot"; the head's title and label are in `Rail.tsx`, its tests
in `Rail.test.tsx` and `App.test.tsx`, and `TILE_NAMES` is unchanged.

## 2026-12-05 · S31 and S32 looked at; S28's brief gets the count that cannot be read in the light theme

**By the session that queues the units.** S31 and S32 finished and are on the owner's demo
(commits 6a7e81c and 9b10231); their pictures were looked at against the mock. S33 is running.

**What was done.** `docs/plan/units/s28.txt` (not started), section 3 and its tests: an
extension's quiet count in the menu is pale on pale in the light theme (S31's note, on Tally's
"19"); S28 brings GitHub's count to the same place, so it mends the chip for every extension.
This is this session's addition, not the owner's word; the owner was told.

**Told to the owner, not yet answered:** follow-up 109 (Out's opened box says more of the other
person's run than its card).

**The queue** (`runs/queue15.sh`): S33 (running), S34, S36, S28, S35, S29.

## 2026-12-05 · S33: a Spot, never a task, in every word a person reads; Requested artifact in lines

**What changed.**
- **The word.** What one person sends another is "a Spot" on every screen (Send a Spot, No
  Spots, Not for a Spot to yourself, Remove this Spot?, the bin's "withdrawn Spots", the
  Artifacts column "Spot", every title and label), in the desk's and the hub's refusals (the
  desk's "cannot start" now says it through `moveRefusal`, as the hub does), in what the scripted
  agent says, in Tally's page and description and GitHub's report lines. Code, routes, events,
  stored data and the extension API keep `task`; `docs/extensions.md` says so once at its top.
- **What Spot writes to the agent** (`packages/core/src/report.ts`): the prompt opens `# Spot:
  <title>`, then `From <name>, sent through Spot. A Spot is a piece of work one person sends
  another.` (`SPOT_IS`, said once); the ask, the unknown-kind line and the can't-be-done line say
  Spot. The sender's words are passed on as written. The scripted agent (`acting.ts`) reads the
  new first two lines.
- **The word check**, `packages/core/src/no-task.test.ts`: reads the web app, core, desk, hub,
  `tools/`, every extension (scripts, pages, manifests, CSS `content:`), `apps/web/index.html`,
  `docs/guide.md` and `docs/rules.md`, and fails on "task" in anything a person reads. Its head
  says how it tells words from code; its exceptions list is empty. It tests itself too.
- **Requested artifact in lines** (`ArtifactPicker`, `pickLines` in `parts/Proofs.tsx`): Spot's
  own kinds alone first; a line for each installed extension that brings kinds, in the menu's
  order, headed by its icon (or the puzzle) and name in the label's dim type; last, dim and
  dashed, the kinds the Spot asks for that this desk lacks. One line on a desk with none. Toggling
  and the order kinds are kept in are as before; where kinds are only shown they stay one run.
- **Docs and design.** guide, rules and extensions.md say Spot; `design.md` sections 2, 5, 7, 8,
  9 and a section 12 entry with the owner's words; AGENTS.md's first paragraph and a Conventions
  line; the mock says Spot on every screen in both themes, its pickers are in lines, and screen
  63 shows one line, GitHub's line with a missing kind last, and a narrow window. Follow-ups 120
  to 124 (120 is the question for the owner: rename the code and the API too, and what it breaks).

**Found while looking, and mended.** On Out, a card's words (raised over its open button with
z-index 1 since S31) were drawn over the shade and over any open box, the box for a new Spot
included. The shade, the box and the pair now stand at z-index 2; `theme.test.ts` holds them
highest. In the dark theme the picker's last line was not dim (the rule for a chip that is on
won); now it is. "Pull request · merged" was cut short in the picker in the light theme's
wider font: the picker's chips get the 200px a row gives an extension's label.

**Commits.** 2268cfa (code, tests, guide, rules, extensions.md), a264294 (design.md, AGENTS.md,
the mock, follow-ups), df6b1dc (the look's fixes), and this one (the visual record and this
entry).

**How it was checked.** `pnpm check` (lint, types, 1171 unit tests; new: the word check,
`picker.test.tsx` with 9 tests of the lines and `pickLines`, report tests of the words written to
the agent, the theme test for the box's layer; the existing tests mended). `pnpm test:e2e` (60
passed; `extensions.spec.ts` now checks one line without GitHub and two lines with it, GitHub's
lower). `pnpm --filter @spot/web build`. The app by mouse in my demo on 4530 to 4532 (`pnpm demo
--fake --ports 4530,4531,4532 --home /tmp/spot-s33`; `--fake` so a run needs no real agent;
restarted once with `--keep` when it hit its time limit): In, a received Spot's box, the
Dashboard, Out, a sent Spot's box, the bin (after withdrawing one by mouse), Artifacts, Settings,
Tally's page, the box for a new Spot on Ash's desk (GitHub) and Bob's (none), runs in every
state, a receipt; both themes, 1440×900, 1100×700 and 420×800, every word and every title and
label read for the word. The dim last line by mouse: a Spot to myself asking for a merged pull
request, GitHub switched off, the chip on the last line, off by a press and gone; GitHub back on.
The mock in Chromium in both themes. Pictures in `.docs/VISUAL_IMPROVEMENTS.md` under 2026-12-05.

**What I decided** (the brief left these open):
- The prompt's second line says Spot twice, once as the product and once as the thing; `SPOT_IS`
  is the one sentence that says what a Spot is.
- The word check reads core, desk, hub and `tools/` as well as what the brief named: their
  errors and start lines are read by people too.
- Comments that quote a screen's words were changed with the screen; other comments and test
  names were left (follow-up 121).
- The mock's buttons are titled as the app's are ("Run", "Send", "Withdraw").
- A kind from an extension the desk's list does not hold (not yet loaded) gets a line headed by
  its id; the last line has no head.
- Screen 63 is a sheet of three Definitions of Done; the whole box with GitHub's line is screen
  25.
- An agent's log can show a file's path under `<home>/tasks/<id>/`: that is stored data and
  keeps its name.

**No new dependency.**

**For the next person.** Every new word a person reads must say Spot: the word check fails
otherwise, and its head says how to keep code-like strings out of it. `SEND` ("Send a Spot") lives
in `TaskBox.tsx` and the menu's head uses it. Follow-ups 120 to 124: the rename question, comments
and test names, what the check cannot see, extensions' pages (S28's GitHub page is checked), the
order of the extensions' lines.

## 2026-12-05 · S34: each lane of Out filtered by teammate, a row of faces

**What changed.**
- **The row** (`apps/web/src/sent/Whose.tsx`, placed by `Sent.tsx` through a `row` slot in
  `parts/Lanes.tsx`): in each of Out's lanes, between the head and the cards, "All" and then a
  32px face for each person with a card in the lane, most cards first, then by name. Faces alone;
  each face's title and label say "Bob: 3 Spots". A press shows only that person's cards and rings
  the face in the accent; "All" or the same face again brings everyone back; one person at a time;
  "All" starts chosen, ringed the same way. While a face is chosen the head's count says "2 of 7"
  and the other faces are grey until the pointer is on them. Each lane filters by itself. A lane
  whose cards are all one person's, or that has none, has no row. The row shows in all three
  views (large, thumbnails, list); not on the Dashboard, In or the bin.
- **Moving it.** When the faces do not fit, the wheel over the row ("All" too) moves them
  sideways and the page stays still while they can still move that way; at the end the wheel is
  the page's again. A sideways wheel or pad moves them too. No scrollbar: an end with hidden faces
  fades (a mask, 28px). "All" stays put. By keyboard each face is a button, and the one in focus
  is brought into view clear of the fade.
- **The rules in core** (`packages/core/src/places.ts`, "Out's row of faces"): `outFaceOf` (the
  card's `to`: in Waiting and Done the one it was sent to, in Forwarded the one who has it now),
  `laneFaces`, `laneChoice`, `laneShown`, `laneCount`, `faceWords`, `allWords`, `keepChoices`.
- **The choice** lives in the desk store (`outChosen`, `chooseOut`), so it holds across screens
  and a reload starts at "All". A store subscription runs `keepChoices` whenever the sent Spots
  change: when the chosen person's last card leaves (or the row goes), the lane goes back to
  "All", with Out open or not.
- **The demo** (`tools/examples.mjs`): Cleo, Femi, Jun and Rosa join; Ash's Out holds nine
  waiting from seven people (Waiting's row moves at 420 wide), two forwarded, three done from
  three people (two of them done by hand at the hub, with a link).
- **Design and docs.** The mock's screen 24 has the rows; new screens 64 (Waiting filtered to
  Bob, "2 of 7") and 65 (420 wide, the row moved, both ends fading); both themes. `docs/rules.md`
  (a paragraph for the row), `docs/guide.md` (Out, the demo's people, Try first),
  `docs/plan/design.md` (Lanes, a block in section 8, section 10's people, a section 12 entry with
  the owner's words), follow-ups 125 to 130. No API change, so `docs/extensions.md` is as it was.

**Commits.** 415916b (code, tests, the demo), f8e0b96 (the mock and the docs), and this one (the
visual record and this entry).

**How it was checked.** `pnpm check` (lint, types, 1203 unit tests; new: `lane-faces.test.ts`
for each rule in core, `whose.test.tsx` for the row, its order, titles, pressing, "2 of 7",
lanes apart, no row, the three views, going back to "All" with Out open and closed, not on the
Dashboard, In or the bin, holding across screens and nothing stored, the wheel, a pad, lines,
ends, Ctrl, an uncancelable turn, fades and focus; `examples.test.ts` checks the demo's rows).
`pnpm test:e2e` (61 passed; new `teammates.spec.ts`: at 420×800 with eight people in Ash's
Waiting, the wheel moves the faces and not the page, "All" stays put, the hidden last face is
pressed, only its cards show with "n of m", "All" brings them back, and at the end the wheel
scrolls the page). `pnpm --filter @spot/web build`. By mouse in my demo on 4530 to 4532 (`pnpm
demo --fake --ports 4530,4531,4532 --home /tmp/spot-s34`): both themes at 1440×900, 1100×700 and
420×800; the wheel over the row and over "All", to its end and on into the page; pressing faces,
All, the same face again; another screen and back; Tab through the faces at 420; the list and
thumbnail views. The mock in Chromium in both themes. Pictures in `.docs/VISUAL_IMPROVEMENTS.md`
under 2026-12-05.

**What I decided** (the brief left these open):
- Whose face a Spot counts under is the face its card shows (`to`), so pressing a face never
  shows a card with another face on it (follow-up 126).
- The faces not chosen turn grey (`grayscale(0.9)`), as nothing but the shade may be see-through
  (follow-up 125).
- When a lane's row goes (one person left), its choice goes too (follow-up 127).
- "All"'s title is "Everyone: 9 Spots"; the row is a group named "Waiting by teammate".
- The wheel over "All" moves the faces too; a turn the browser will not let be stopped (a
  gesture the page has already begun to scroll with) is left to the page, so the two never move
  at once; Ctrl with the wheel is the page's zoom.
- The row is in all three views; in the list view it sits under the lane's head.
- A person the desk does not know has no face in the row (follow-up 128).
- Four new people in the demo (follow-up 130); the e2e spec's name keeps it after `pass.spec.ts`,
  as its six people stay on the test hub (follow-up 129).
- The head's count does not wrap ("2 of 7" stays on one line).

**No new dependency.**

**For the next person.** The row's rules are pure functions in core; the component only draws
and moves. The wheel listener is native and not passive (React's `onWheel` cannot stop the
page). The button class is `.teammate`: the new-Spot box's picker already owns `.pick` (76px
wide). The light theme's `.press:enabled:hover` changes the border, so the ring's rules include
`:hover`. Specs that count the people on the e2e hub must sort before `teammates.spec.ts`.

## 2026-12-05 · S36: whatever is in a bin can be put back

**What changed.**
- **A new move, restore** (`packages/core/src/machine.ts`): the sender's, from `withdrawn` only.
  `restoresTo(task)` reads the last event that is not `withdrawn` or `restored`: `rejected` puts
  it back as sent back to me, anything else as `waiting` with whoever had it. Nothing else of it
  changes (title, prompt, Definition of Done, files, review, `to`, `via`); `needs` is cleared; a
  new event kind, `restored` (`schemas.ts`). It can be withdrawn and restored again.
  `receivedAt` (`todo.ts`) counts `restored`; `lastReturn` (`receipt.ts`) looks past a trailing
  withdrawn/restored pair, so a "wants changes" survives the bin.
- **Routes.** The hub's `POST /tasks/:id/restore` beside withdraw's (both people get the `task`
  event); the desk's `POST /api/tasks/:id/restore` (`HubClient.restore`, then `took`). The
  receiver's desk needed nothing new: the hub's event puts the Spot back in its mirror and its
  signals, so it is in their New again with no reload. `docs/extensions.md` has the route.
- **Places** (`places.ts`): `removedOf(tasks, me)`, `binOf`'s fellow for my own removed Spots
  (`placesOf` puts them at "inbox/The bin"); `restoreWords(task, name)` gives Restore's words.
- **The bins** (`apps/web/src/sent/Bin.tsx`, one component, `kind` "withdrawn" or "removed"):
  each row is two buttons side by side, the row's press (opens the Spot) and Restore at its right
  end, a small quiet square with the new `restore` icon (the mock's `i-restore`;
  `design/icons/restore.svg`, copied to the app). One press restores, asks nothing; the row
  leaves, the box stays open, the count goes down; a hub that cannot be reached shows on the
  box's slip and nothing moves. The look box of a withdrawn Spot (`TaskBox.tsx`) has the same
  Restore at its right and closes when it is done.
- **In's bin** (`apps/web/src/inbox/Inbox.tsx`): after the title and the count, "The bin: 1
  removed Spot"; the box "Removed", title and when, newest first, no face; "Nothing removed.".
  Remove's title is "Remove: moves it to the bin"; it still asks "Remove this Spot?".
- **The demo** (`tools/examples.mjs`): Ash's own "Tidy my notes on the cache rollout", removed,
  so In's bin has one; `examples.test.ts` places it and checks both bins.
- **Design and docs.** The mock: `restore` symbol, screen 57 with Restore on each row (one sent
  back to me), new screen 66 for In's bin; both themes. AGENTS.md: **Bins give back.**
  `docs/rules.md` (In's bar, the table's note, Withdrawn, A Spot for myself, a section "Bins give
  back", Not decided), `docs/plan/design.md` (sections 4, 5, 6, 8 and a section 12 entry with
  the owner's words), `docs/guide.md` (Restore, In's bin, the curl line), `docs/follow-ups.md`
  (105 brought up to date; 131 to 135 new).

**Commits.** c0bbc80 (core, hub, desk, the demo), 9cc1611 (the web app), 556b588 (the mouse test),
90f9044 (the mock and the docs), and this one (wording fixes after the look by mouse in design.md,
the guide and the spec's comment; follow-ups 131 and 135; the visual record and this entry).

**How it was checked.** `pnpm check` (lint, types, 1259 unit tests; new: the restore describe in
`machine.test.ts` (who and from what, back to waiting and to sent back, nothing else changed,
twice, my own, the schema), `places.test.ts` (`removedOf`, places after a restore,
`restoreWords`), `todo.test.ts`, `receipt.test.ts` (`lastReturn`), the hub's restore describe
and an SSE test (the receiver is told of the withdraw and the restore and given the Spot again),
the desk's restore describe (two desks: Bob's stream gets the Spot back and his In counts it;
sent back goes to Ash's In; my own; 403s; the hub closed is a 502 and nothing moves), the web's
`bin.test.tsx` (both bins, the two buttons and their titles, a press, the count, "Sent back to
you", the hub away, the opened box's Restore, "Nothing removed.") and the updated `Sent.test.tsx`
and `mine.test.tsx`). `pnpm test:e2e` (63 passed; new `trash.spec.ts`: Ash sends Bob a Spot,
withdraws it, restores it from Out's bin with one press, the row leaving and the box staying; it
is in Ash's Waiting and Bob's New with the count up and beating, no reload, and Bob runs it to
done; Ash removes a Spot of their own and restores it from In's bin, from the row and from the
opened box, and removes it again). `pnpm --filter @spot/web build`. By mouse in my demo (`pnpm
demo --fake --ports 4530,4531,4532 --home /tmp/spot-s36`): withdrew two waiting Spots and the one
Bob had sent back; both bins open in both themes at 1440x900, 1100x700 and 420x800; Restore
pressed in Out's bin (Bob's In went from 3 to 4 and beat), for the sent-back one (back under
"Sent back to you"), from In's bin ("Nothing removed.", back under "Sent to you"); the opened
box's Restore; my hub paused while Restore was pressed (the slip "… did not answer in time." and
the row stayed). The mock's screens 57 and 66 in Chromium in both themes. Pictures in
`.docs/VISUAL_IMPROVEMENTS.md` under 2026-12-05.

**What I decided** (the brief left these open):
- Where a restore goes is read from the events, past any earlier withdrawn/restored pairs, so a
  Spot can go round the bin any number of times (follow-up 133).
- A restored Spot is "Received" when it came back, and sorts in New by that (follow-up 132).
- For my own Spot, Restore says "Restore: back to your In"; a receiver the desk does not know is
  "them".
- The row's Restore is the small square the box's Close is; the opened box's Restore is a round
  quiet button, the icon alone, its title the same words.
- In's bin rows show no face (they are all mine); Out's keep who it was sent to.
- The e2e spec is `trash.spec.ts`, so it runs after `settings.spec.ts`, whose Tally adds up what
  Bob's runs of Ash's Spots cost (follow-up 134).

**No new dependency.**

**For the next person.** A new bin needs a place in `places.ts` (as `binOf` and `removedOf`),
`BinBox` with a new `kind` and its words, and a move that puts its things back. A hub that answers
after the desk's 15 s may still make the move after the slip said it did not (follow-up 135; true
of every move). "Done" on a GitHub comment (S28) is the owner's question (follow-up 131).


## 2026-12-05 · S28: the GitHub extension: connecting an account, choosing repositories, and the feed of comments, read inside Spot

**What changed.** GitHub (`extensions/github`, now 0.2.0) has a page, so an item in the menu under
the line, with a count of its new items. It uses only what `docs/extensions.md` gives; nothing in
`apps/` or `packages/` names GitHub.

- **In the desk** (the extension's main): `github.js` makes every call to GitHub, given the `fetch`
  it uses (the GraphQL API, the device sign-in, the pictures GitHub draws; github.com and its
  hosts alone); `feed.js` holds the feed's rules (the three groups, what is new, Done, a resolved
  thread leaving, bots, the repositories); `feed-service.js` connects, looks every 60 s, on opening
  and on Refresh, waits out GitHub's limit and tells the page (`github:state`, `github:feed`) and
  the menu (`spot.badge`); `store.js` keeps its data folder: the token in `token`, mode 0600 (and
  in no log line, event, route's answer or the hub), the account, the settings, the feed, the
  marks; `made-up.js` with `made-up/` is the made-up GitHub (a stand-in `fetch` and `gh`).
  `main.js` adds 14 routes for the page.
- **The page** (`view/`): "Connect GitHub" and its three ways (the GitHub CLI's sign-in, "Sign in
  with GitHub" once a client ID is set, a pasted token; "Advanced" holds "Client ID"); the head
  with the picture, the login, Refresh, the gear and a quiet "Disconnect"; the settings; the feed in
  two columns with its three folding groups and "Review requests"; a conversation read in place.
  `view/safe.js` rebuilds a comment's HTML from an allow-list; `index.html` has its own
  Content-Security-Policy. Its README says how to connect and how to set up the OAuth app.
- **Spot itself, for every extension:** an extension's count in the menu was hard to read; it is
  now made of the menu's own colours (`apps/web/src/theme/app.css`), 4.5:1 or more in both themes,
  with a test in `theme.test.ts`; the mock has the same rule. The handbook now says a route may
  return a `Buffer` (the desk always sent it as its bytes; now a test says so).
- **Design and docs.** The mock's screens 67 to 70 (Connect GitHub, the feed, an open review
  thread, the settings), both themes. `docs/extensions.md` (the count's colours, a Buffer, a
  secret in the data folder, GitHub's files, routes, events and limits), `extensions/github/README.md`,
  `docs/guide.md`, `docs/plan/design.md` (sections 8 and 9, and a section 12 entry with the
  owner's words), `docs/follow-ups.md` (136 to 141).

**Commits.** 726dcc7 (the desk side and its tests, the handbook), 78a570e (the page, its README,
the mouse tests), 0a0221c (the count mended for every extension), aff3326 (the mock and the docs),
d61748e (tests for a route's Buffer, GitHub's picture route and token route), and this one (the
visual record and this entry).

**How it was checked.** `pnpm check` (lint, types, 1327 unit tests; new: `github.test.js` (only
github.com is asked, the searches, paging, GitHub's limit, a refused token, the device sign-in,
pictures from GitHub's hosts alone), `feed.test.js` (the groups and their order, a mention before a
reply before what I opened, my own comments make no item, new and Done, a new comment brings an
item back, resolved leaves, bots, repositories, 50 a group), `feed-service.test.js` (connecting
each way, the token file 0600 and in no answer, event or log line, Disconnect, a refused token
back to Connect with its reason, every minute and from the last look, GitHub's limit and GitHub
away, the repositories and bots, seen and Done, the made-up GitHub giving way to a real account), `safe.test.js` (a hostile
body in jsdom runs nothing), more in `main.test.js` and the desk's `extensions.test.ts` and
`install.test.ts`). `pnpm test:e2e` (70 passed; new `github.spec.ts`, 7 tests: Connect GitHub, a
wrong token refused in GitHub's words, Advanced's client ID and the device code; connected by the
CLI, two columns, the count 10 and In's untouched; a fold kept over a reload; a review thread read;
Done; Only these with one repository; a hostile body in the browser). `pnpm --filter @spot/web
build`. By mouse in my demo (`pnpm demo --fake --ports 4530,4531,4532 --home /tmp/spot-s28`):
every screen in both themes at 1440x900, 1100x700 and 420x800. The mock's new screens in Chromium
in both themes. Pictures in `.docs/VISUAL_IMPROVEMENTS.md` under 2026-12-05. Once against the real
GitHub with this machine's `gh` sign-in, reads only, from a desk of my own under /tmp (deleted
after): it worked.

**What I decided** (the brief left these open):
- `SPOT_FAKE_AGENT=1` makes the extension ask nobody: its only GitHub is the made-up one (the
  mouse tests). `SPOT_SEED=1` (the demo) starts connected to the made-up one; "Connect a real
  account" leads to the real ways.
- The feed asks each search for the heads alone (id, when updated), then only what changed, by id,
  ten at a time.
- A conversation is one review thread, or the comments on one pull request or issue (a review's
  own words and the opening text count among them). An open one shows its new comments with up to
  three earlier ones before them, dimmer.
- A thread resolved on GitHub leaves the feed, and comes back marked "resolved" if someone writes
  in it after; Done is kept by the desk and lifted by a new comment.
- The count is the new items in the three groups; review requests are not counted.
- Which groups are folded is the page's own (`localStorage`, `spot.github.folded`).
- Changing the repositories looks again from the start; connecting another account, and
  Disconnect, forget the feed, the marks and the chosen repositories.
- Pictures (faces, images in comments) come through the extension's own route, fetched by the
  desk from GitHub's hosts alone, so the page needs nothing from elsewhere.
- The menu icon's fill is a light grey, to read on the menu in both themes.

**No new dependency.** `safe.test.js` borrows the web app's jsdom (`createRequire`), since the
extension has no packages of its own.

**For the next person.** S29 (reply, resolve, @ to ping) goes at the foot of an open conversation,
left empty for it; `viewerCanReply` and `viewerCanResolve` are asked for and kept in `feed.json`.
Nothing in the extension writes to GitHub yet. "Done" has no list to restore from (follow-up 136).
Whether `commenter:@me` finds a pull request where I wrote only in a review thread could not be
seen (137). "Sign in with GitHub" needs an OAuth app of the owner's (139).

## 2026-12-05 · S35: Prompt metrics: everyone's numbers, the three boxes, a person's most used words

**What changed.** A new screen, Prompt metrics, in the menu just above Artifacts (its own icon,
`design/icons/metrics.svg`, no count). The head and its line; the period at its right ("Last 7
days", "Last 30 days" where it opens, "All time"), held in the store while the app is open. "You":
my face, "You", Spots handled, Spots sent, tokens spent, with a 4px accent edge. Three boxes (3:2:2,
one under the other below a page of 1128px): "● handled" (Forwarded, Sent back, Done), "For each ●
ran" (Prompts/●, Tokens/●), "Sent ●" (Came back, Prompt changed); a row for everyone on the hub, me
first as "You"; each cell the number then its bar (form B1), `--accent` for me and `--rest` (a new
token, #7e7e8b dark, #6b7488 light) for the others; 0 with no bar, null as "-"; titles in words on
the heads, the cells and You's numbers. "Your most used words": core's words in core's oval,
15–54px, measured with the canvas, drawn as SVG, centred; 18 words and nearly round under 700px;
"Not enough prompts yet." under five words. An empty period says "Nothing to count in this period
yet." The hub counts (`GET /metrics`, core's `measure`, in the first S35 commit); the desk passes
it on (`GET /api/metrics`). The demo has eight weeks of history before its two days
(`tools/history.mjs`, 44 Spots, Ash hedging, Bob insisting, Priya and Mo brief). The mock has
screens 71 (the screen), 72 (420 wide) and 73 (an empty period) in both themes. Docs: rules.md's
"Prompt metrics" (each measure, the words, who may read), extensions.md (the route and its
answer), the guide, design.md sections 5, 6, 8, 10 and 12, follow-ups 142 to 149.

Mended on the way: `packages/core/src/no-kind.test.ts` matched "enou**gh pr**ompts" in "Not enough
prompts yet."; its pattern now reads `gh pr` as words, with a test that it still finds "run gh pr
view 12".

**How it was checked.** `pnpm check`: lint, types, 1406 unit tests in 60 files (new:
`metrics/Metrics.test.tsx`, 18 tests: the head, the period held, You and its titles, the boxes,
dots and heads, a cell's colours read from app.css and tokens.css, the number formats, the cloud,
the empty period, no "complet"; more in `Rail.test.tsx`, `App.test.tsx`, `theme.test.ts`; the
examples test checks the history's numbers per period and both clouds). `pnpm test:e2e`: 72
passed (new `metrics.spec.ts`, 2 tests: Bob sends, Ash runs, answers, sends back and does by hand,
Cleo's two Spots dated 20 and 40 days back, every number on the screen and its change with the
period; each person's own cloud; `foot.spec.ts` adds the screen at three sizes in both themes;
`theme.spec.ts` counts six icons). `pnpm --filter @spot/web build`. By mouse in my demo (`pnpm
demo --ports 4530,4531,4532 --home /tmp/spot-s35`, stopped and deleted after): each period
pressed (an arrow over each), the titles under the pointer, at 1440, 1100 and 420 wide in both
themes, no sideways scroll, no head cut. The mock's screens in Chromium in both themes. Pictures in
`.docs/VISUAL_IMPROVEMENTS.md` under 2026-12-05.

**What I decided** (the brief left these open):
- The e2e tests' hub runs in seed mode (not the desks), so `metrics.spec.ts` can date two Spots
  weeks back (follow-up 148).
- The history's Spots that Ash and Bob run are made on their desks and ask for a link, which the
  scripted agent's marks give, so they end done and Artifacts is unchanged; everyone else's are
  made at the hub (146). A history day on a weekend moves to the Friday before or the Monday after,
  so each person's Spots keep their order.
- `--rest` is in `tokens.css` (`:root` for the dark, the light block), where every dark token is;
  dark.css only insets the boxes with `--well` (147).
- Between a page of 1128 and 1400px, and under 560px, the boxes' insides are tighter, their heads
  11px, so "Prompt changed" stays whole in the light theme's wider type (145).
- The classes are `.person` (a row's name; the app's `.who` is a column) and `.says` (the words
  under a number; the mock's `.label` is a screen's caption).
- While a new period loads, the last answer stays on the screen, its titles in its own period's
  words, so nothing jumps.
- The cell's title is "Bob · Sent back: 1"; You's titles as the brief, "Your agents read and wrote
  514K tokens in the last 30 days" for tokens.

**No new dependency.** The cloud's packing is core's own (`oval.ts`); d3-cloud 2.0.1
(BSD-3-Clause) is the way to a tighter one (143).

**For the next person.** Who may read whose numbers is the owner's question before a team uses it
(142); now everyone reads everyone's. The words are English only (144). Prompt changed counts a
Spot's last start alone, and the hub counts every Spot on each request (149).

## 2026-12-05 · The owner's look of the morning: a board of choices, and S37 for what needed none

**By the session that queues the units.** S33, S34, S36, S28 and S35 finished and are on the
owner's demo (commits 81cc161, 5738d56, dafa1d0, 6957a62 and b331c27). S29 is running.

**The owner's words** are in `docs/plan/units/s37.txt` for the six things that unit builds. The
rest of that look, to be chosen from a mock first: "the font probably needs swapping cause this
is a little hard on the eyes. Something more professional/readable?" (the content and the boxes,
not the menu or a screen's large title); "add some spacing between text and the bottom Artifacts
requested and maybe make them a little smaller"; "I like the collapsible sectiosn on theGitHub
extension, we should adopt it for On the Artifacts page, make it more like a Linux or Windows
file listing system (?)"; "I want to be a ninja so make Ash's picture a ninja lol. a robot ninja
so that we aren't showing human skin tones"; ""Needs action" should only include self agent
stuff. let's move items that need their own review into the Inbox, in its own column"; "For the
requested Artifact icons, let's maybe use slightly different colors from one another (use
mockup) and for extensions like GitHub they can configure their own colors, though it should
fall under similar styling somehow and prevent stuff like lime green from blinding people's
eyes"; "the headers for New, Forwarded and Sent Back all are so similar (for New we should have
the sparkle dot)"; "I hope that the Create New Spot should fit in more with the other menu items,
it's still in banner mode. Call it Create instead of 'Spot'"; "Have some color contrast between
collapsible banners and their content"; "instead of the icons being on each task/Spot, we move
them up to the headers instead of those generic blue/grey/green dots"; "So maybe we kill the
icons on those tasks" (In's rows too); "For the Spot creation, I think I want the labels on the
left side"; "instead of a popup, we should just make the Create page its own page in the app";
"let's also move Dashboard above In, so it goes Create, Dashboard, In, Out".

**What was done.**
- A board of choices on the owner's mock, kept in `design/mock-2026-12-05/` (its README lists
  each letter and what it chooses; `pictures/` shows each screen). It is the page the mock now
  opens on.
- `docs/plan/units/s37.txt`, queued behind S29 (`runs/queue16.sh`): the GitHub page without "On
  what I opened"; "Done" there goes to a bin that does not give back; an extension's switch that
  stays where it is; "You" in place of my own name on every screen; Artifacts without its line;
  Prompt metrics that fits the window. `common.txt` names it.

**This session's readings, told to the owner, not their words:**
- Without "On what I opened", a comment on my own pull request that neither answers a comment of
  mine nor names me is shown nowhere.
- The bin for "Done" is a list to read: no press on a row, no Restore. It is the one exception to
  "Bins give back", and S37 writes it into AGENTS.md beside the rule.
- Prompt metrics: each of the three boxes scrolls by itself; the page still scrolls where the
  boxes are stacked (narrow windows), since the owner spoke of their full screen.
- An extension's own colour for a kind of artifact: it gives a hue, and Spot sets the lightness
  and the strength, the same for every kind in a theme. By a chart's standard those colours are
  too alike to tell apart by colour alone; every chip keeps its icon and its word.

**For the next person.** S38 is not written: it waits for the owner's choices on the board (the
content's type and size, the columns' heads, the rows without icons, a section's head against its
rows, the kinds' colours, Create in the menu and as a page, Artifacts in folders, what In's
"Review" holds, the face). "Why is there a Summary page?" was answered in words: it is the slot
in a Spot's box and on a run's screen that holds the agent's closing summary, the receipt and
what was handed back; whether it keeps that name is the owner's to say.

## 2026-12-05 · The owner chose from the board: S38 (the look) and S39 (places and pages)

**By the session that queues the units.** S29 is running; S37 waits behind it.

**The owner's words:** "Okay for the mockup I picked. F4, S0, T1, H3, R0, K1, C3, M2, A2 V1, N2.
A couple things I didn't like - for V1, I don't like the color of In's New header. maybe it
could be greenish? idk. I don't like that brown color though. And then for the 'Review from your
agent', it should really live in the Dashboards' Needs Action. since Review is an action. Though
Reviews from others would still live in the In menu. I think the trash can icons could shrink a
little..they're like the same size as the header. maybe have a gap between them and the tally
for 'In' should include all stuff under New plus all stuff under Review."

**What was done.**
- The board (`design/mock-2026-12-05/`, and the owner's mock page) opens on their choices, each
  marked; it shows the two kinds of review parted as they said, In's count as New and Review
  together, smaller bins with a gap, and one new row of choices, W, for the colour of New's head
  (mint, green, none, the orange it was). Its README and pictures are brought up to date
  (`pictures/the-face.png` is the robot ninja they chose).
- `docs/plan/units/s38.txt`: the look. Figtree for the content in both themes at 14 px, titles
  inside a page or a box in it too; a column's head as a band in its state's colour with the
  state's icon; no tile on rows and cards, a chip's word where the tile said something the head
  does not; a section's head darker than its rows; a kind of artifact's icon on a square of its
  colour, the colour a hue alone (a new optional `hue` on a kind, for extensions); bins of
  28 px; `kind` on an avatar and the robot's drawing, chosen in Settings.
- `docs/plan/units/s39.txt`: "Create" as a menu item with a line round it and as a page
  (`#/create`) in place of the box for a new Spot; the menu's order; In's "Review" column for
  what was "To review" under New; Artifacts as a listing of files in folders by day.
- `runs/queue17.sh` runs S38 then S39 after S37. `common.txt` names both. S37's brief says its
  two pictures are drawn in the later look and that it keeps today's.

**This session's readings, told to the owner, not their words:**
- New's colour is written as a mint (`#92e4d1`, light `#087970`), not a plain green: the green
  on the board is nearly Done's on the Dashboard. One token; the owner can name another.
- Figtree is for the light theme too; there the menu and a screen's large title keep the
  system's type they have today.
- "Needs action" needs no change in S39: what is there since S31 (a look, a stop, a failure) is
  all my own agent's. S39 is told to check and say.
- The count on In in the menu is the same number as the one on its bar.
- The robot is a second kind of face that anyone can choose in Settings; in the demo only Ash
  has it.
- After Send the Create page goes to where the Spot is (Out, or In for one of my own), and what
  is typed stays while the app is open.
- Artifacts lists files alone, as today; a link handed back is not in it.

**For the next person.** If the owner names another colour for New before S38 starts
(`ls runs/s38.prompt.txt`), it is one line in section 2 of its brief; after, a token in
design/tokens.css and design/dark.css.

## 2026-12-05 · The owner's second look at the board: lighter rows, and the Create page's order

**By the session that queues the units.** S29 is running; S37, S38 and S39 wait behind it, so
both briefs could still be changed.

**The owner's words:** "For those timestamps, move them more to the bottom right to be aligned
with the Requested artifact:. and let's rename that to just be Requested:. On the Create page,
put the Attachments above the Title. And Requested artifact below the Prompt section. For the
Requested artifact extension items (like GitHub) it should maybe have GitHub as a sub header and
then its options under it, that way all the clickable icons are left-aligned and it looks more
organized that way. On the tasks in the other screens, for the names that are next to the icons,
we should probably shrink the text a bit. I'm still not super happy about the font used in the
task titles..it's a little too bold/thick and that makes the screen hard to read. I think the
request artifact icons could be a bit smaller too. just feel slike there's a lot of color and
icons going on."

**What was done.**
- The board (`design/mock-2026-12-05/`, and the owner's mock page) shows all of it, with two new
  rows of choices: B, how heavy a row's title is (500, 400, or the 600 it was), and Z, how small
  the chips are. Its README and pictures are brought up to date.
- `docs/plan/units/s38.txt`: a row's and a card's title at weight 500; a name beside a face at
  12 px, weight 500; a row of In in two lines with the time at its foot, at the right;
  "Requested:" for "Requested artifact:"; chips of 20 px with a square of 14 px.
- `docs/plan/units/s39.txt`: the Create page runs To, Attachments, Title, The Definition of
  Done, Prompt, Requested, Review before done; an extension's name is a small head over its own
  kinds.

**This session's readings, told to the owner, not their words:**
- "The names that are next to the icons" is read as the people's names beside their faces.
- "Too bold/thick" is answered by weight (500), not by another type; 400 is on the board.
- "Requested:" replaces the label everywhere it stands (rows, a Spot's box, a run's screen, the
  Create page); the word "artifact" stays everywhere else.
- A forwarded Spot's "via Priya" goes to the foot with the time ("via Priya · Dec 5, 8:55 AM").

## 2026-12-05 · The owner's third look at the board: "Needs:", B2, Z2, W2, short times, no count beside "In", the dot on the way's arrow

Not a unit: the session that talks with the owner and queues the units. S29 was still running
(held up for two hours by the service's limit) and S37, S38 and S39 had not started, so both
briefs could still be changed.

**The owner's words:** "Swap "Requested" for Needs" and B2, Z2, W2. Change the timestamp to be
MM/DD hh:mm format, maybe shrink it a bit too.Don't have the counts next to the headers for
In/Dashboard because these already have the counts on the left menu. The subheader counts can
stay though. Ummm...oh for the forwarded in the forwarded menu, the -> arrow should have a little
orange dot on the left side of the arrow to indicate the spot being passed to you, instead of
just being a plain arrow there."

**What was done.**
- The board (`design/mock-2026-12-05/`, and the owner's mock page) opens on all of it; one row
  of choices is new, D: the 24-hour clock or AM and PM. Its README and pictures are up to date.
- `docs/plan/units/s38.txt`: "Needs:" for the label; a row's and a card's title at weight 400;
  chips of 18 px with a square of 12 px; New in mint, now the owner's choice; `when` writes
  "12/05 16:10" (with the year "12/05/2026 16:10"), 11 px on In's rows; no number beside "In" on
  its bar; a new icon, `spot-to`, the dot and an arrow, for the first arrow of `WayFaces`.
- `docs/plan/units/s39.txt`: the Create page's row is "Needs"; In's tally is the menu's count
  alone; Artifacts writes its times as S38's `when` does.

**This session's readings, told to the owner, not their words:**
- "hh:mm" with no AM or PM is read as the 24-hour clock; D2 on the board is the other.
- "The headers for In/Dashboard" is read as each screen's title. Only In has a number there
  today; the Dashboard's title has none, so nothing changes on it. "The subheader counts" is
  read as the counts on the columns' and lanes' heads and on the groups inside New.
- "The -> arrow" is read as the plain arrow between the first two faces of a forwarded Spot's
  way, on In's Forwarded and on Out's; the Forwarded mark after the second face stays.
- One form of time everywhere (S16's rule) is kept: the new form is `when`'s, not In's alone.

## 2026-12-05 · S29: reply, resolve and mention on GitHub's page; then a review by use of S26, S27, S30 to S36 and S28

**What changed: the GitHub extension answers in place.**
- An open conversation has a field at its foot and Send (`extensions/github/view/reply.js`). In a
  review thread the hint is "Reply in this thread" and it sends
  `addPullRequestReviewThreadReply`; on a pull request's or an issue's own comments the hint is
  "Comment on this pull request" (or "issue") and it sends `addComment`. What is typed goes as
  written. The comment GitHub made shows at once and the item counts as seen; while it is sent the
  field and Send are off; a failure keeps the words and says GitHub's reason in one line. Where
  GitHub says no (`viewerCanReply` false, a locked conversation) the field is off and one dim line
  says why (`replyRefusal` in `feed.js`).
- Resolve (`resolveReviewThread`) only on a review thread with `viewerCanResolve`, titled
  "Resolves the thread on GitHub"; the thread leaves the feed and the count falls. Done keeps its
  tick and its title "Done: put away here. Nothing changes on GitHub."
- `@` in the field, or the "@" button beside it, opens a list under the caret of the people the
  repository's `mentionableUsers(query, first: 8)` gives; it waits 250 ms after the last key
  (`WAIT_MS`), is picked by mouse or arrows and Enter, closes on Escape, and shows nothing when
  GitHub does not answer.
- Routes: `POST api/items/:id/reply`, `POST api/items/:id/resolve`, `GET api/mentionable`
  (`main.js`); GitHub's refusals answer 422, its limit 429, no answer 502, each with GitHub's own
  words. Bodies over 65 536 characters are refused before they are sent.
- The made-up GitHub takes the three writes, changes its content as GitHub would, lists the demo's
  people, refuses billing#22 (locked), and keeps what it was sent in `made-up-sent.json` in the
  extension's data folder (played again when the desk starts); a file `made-up-away` there makes it
  not answer, so "GitHub did not answer" can be seen.
- `tooling/no-network.js` (a setup file for the extensions' and the desk's unit tests) makes any
  `fetch` to an address that is not 127.0.0.1 fail the test; `extensions/github/no-network.test.js`
  checks the guard and that the real source is never reached.
- A review thread's row names its file ("· cache.ts", titled "A review thread on
  src/catalog/cache.ts"), so it is not taken for its pull request's own comments.
- design/mockup.html screen 74: an open review thread with the field, the mention list under the
  caret, Resolve and Done, both themes; screens 68, 69 and 74 show the file in a thread's row.
- Docs: `extensions/github/README.md` ("Replying, resolving, mentioning": what each button does on
  GitHub and what only here), docs/extensions.md (the routes, status codes, the made-up record and
  `made-up-away`, the no-network guard), docs/guide.md, docs/plan/design.md sections 9 and 12.
- Visual record: s29-reply-mention (dark and light), after-reply, after-resolve, and one picture
  for each fix that can be seen.

**What the review found and fixed** (each with a test):
- An extension route's own 5xx (GitHub's 502 "did not answer") reached the page as "Something went
  wrong on the desk.": the desk now answers any error with a status of 400 to 599 with its status
  and words; one without a status stays the desk's 500 (`apps/desk/src/app.ts`, test in
  extensions.test.ts).
- A review thread's row looked like its pull request's own comments: the file's name is on the row
  (github.test.js, e2e).
- Connect GitHub said the comments were only read: it now says they are read and answered here.
- "proof" and "result" where a person reads "artifact": the error for an artifact asked twice, the
  handbook's run and Artifacts routes, docs/rules.md's review (kinds.test.ts).
- My own Spot's box had no "Install GitHub" for a kind not installed; another's did. Both do now
  (TaskBox.test.tsx).
- A chip's title was a file's id (`file:…`) or nothing: it now says what it opens ("Open
  health.md") or all its words (an email's whole "sent to … | subject"); a chip with no label kept
  no title at all (`Chip.tsx`) (Run.test.tsx, review.test.tsx, picker.test.tsx).
- An artifact checked "met" before its extension was switched off showed "not checked": a check
  made stays met (Run.test.tsx).
- A folder added by a path that is not whole was refused with the loader's inner words: it now
  says "Give the folder's whole path, from the top: <path> is not one." (extensions.test.ts).
- An extension's long description was cut in Settings with no way to read it: its title holds it
  (Settings.test.tsx).
- docs/rules.md said nothing of a withdrawn Spot I had sent back: the record stays while its
  sender has it in the bin.
- The handbook (written against by a throwaway extension in /tmp, not committed): `main` outside
  the repository needs a package.json with `"type": "module"`; an extension not installed shows
  the puzzle piece; a route's 5xx keeps its words.
- On Out's row of faces at 420, a face pressed by the mouse slid the row as it took the focus and
  the press landed on the next face: only the keyboard's focus slides the row now
  (whose.test.tsx).
- At 1100 a run's title kept eight letters beside its chips, and a forwarded card's title broke
  "Transl / ate": under 1280 a run's chips take a line of their own, and a card's way goes under
  its title when the lane is narrow (window.spec.ts at each size).

**What the review found and left** is in docs/follow-ups.md, 150 to 158: no edit, delete,
reactions, preview or unresolve; finishing by hand with an address that is not the kind asked
for; an extension's page and files while it is off; an available extension's own icon; how to
style a page, and smaller gaps in the handbook; removing an extension in one press; the remove
question's two trash icons; what was kept as it is (the empty bin's title, the email bar, what
no-task.test reads, the guard's reach); the most used words, the cloud at 420, Artifacts' names at
1100, and what was not reached by hand.

**What I decided.**
- A sent comment is shown from the mutation's answer at once and the item marked seen; the next
  look at the feed takes GitHub's own copy.
- The made-up GitHub keeps what it was sent in a file so that the e2e tests (other processes) can
  read it, and a desk started again finds its replies still there.
- An extension's 5xx keeps its words: the handbook already said so, and GitHub's reason is what the
  person needs.
- The run's head and the forwarded card change only under 1280; at 1440 nothing moves.

**How it was checked.** `pnpm check`: lint, types and 1447 unit tests pass. `pnpm test:e2e`: 80
pass (the GitHub spec's reply, comment, resolve and Done, Priya by mouse, the locked conversation;
the window spec at each size). `pnpm --filter @spot/web build` passes. By mouse on my own demo
(`pnpm demo --fake --ports 4530,4531,4532 --home /tmp/spot-s29`) in both themes at 1440x900,
1100x700 and 420x800, with review agents going through S26 to S36 and S28 by hand, each
finding checked again by me before it was fixed or put in the follow-ups. Nothing was written to
the real GitHub.

**For the next person.** The made-up GitHub's record is `made-up-sent.json` in
`<SPOT_HOME>/extension-data/github/`; touch `made-up-away` there to see GitHub not answering. The
no-network guard covers the unit tests' own processes; the e2e desks are kept from GitHub by
`SPOT_FAKE_AGENT=1`. S37, S38 and S39 are queued by the owner and change In's rows, chips, times
and Artifacts: follow-up 158's Artifacts line may go with them.

## 2026-12-05 · S37: GitHub without "On what I opened" and with a bin for Done; a switch that stays; "You", not my name; Artifacts' bar; Prompt metrics that fits the window

**What changed.**
- GitHub's feed has two groups, "Replies to my comments" and "Mentions of me" (`GROUPS` in
  `extensions/github/feed.js`). A conversation whose only claim is that I opened it is not in the
  feed, the count or the bin. The `author:@me` search stays (a reply to my comment on my own pull
  request may be found by it alone, follow-up 137); none was left unused. The made-up GitHub keeps
  such a conversation (Bob's comment on shop-web#41), and the tests see it is not shown. The
  extension's version is 0.3.0.
- GitHub's bin (`extensions/github/view/bin.js`): Done ("Done: moves it to the bin. Nothing
  changes on GitHub.") keeps when (`doneAt` in `marks.json`; a mark kept before has none and shows
  no time) and puts the conversation in the bin. The button before Refresh, "The bin: 3
  conversations done" / "1 conversation done" / "The bin: nothing done", a quiet count while it
  holds anything; the box "Done": mark, title, repository and number (and a thread's file), when;
  newest done first; "Nothing done."; a cross, Escape or the shade closes it. A row is not pressed
  and has no Restore. A new comment takes a conversation out (it is in the feed again, new), and
  so does the feed's two weeks; a thread resolved on GitHub is never in it. `GET feed` and
  `github:feed` carry `bin`. The made-up GitHub writes in the comments listed in
  `made-up-incoming.json` (its data folder) as by its people, each once, so a test and the demo
  can see a conversation leave the bin. AGENTS.md, docs/rules.md and design.md hold the one
  exception to "Bins give back", in the owner's words; follow-ups 131 and 136 are answered.
- Settings: an installed extension's line is always there. On, what it adds; off, the same words
  dimmer still when the desk knows them (`ExtensionInfo.wouldAdd`, kept by the loader in memory
  from the last time it was on), else "Off". The row is drawn from its top: the switch, ✕ and
  Install level with the name, so a press moves nothing.
- "You": core's `called(person, me, inSentence)` (`places.ts`, with `YOU`) says a person's name
  for this desk's reader. `you()` in `parts/Face.tsx`, the store's `usePerson`, `usePeople` in
  `parts/Passed.tsx`, `wayWords`, In, the Dashboard, Out, the bins, a Spot's box, a run, the
  receipt, Artifacts' "Made by", Prompt metrics and Tally's cards (its rows say which is mine) all
  use it. My name stays in Settings' field, on other desks, to the agent and the hub, and as
  GitHub's login.
- Artifacts' bar: the title and the count; no line under them.
- Prompt metrics fits the window where the boxes sit side by side (the page from 780px, a window
  from 1060px): the page is the window's height and never scrolls; the bar, You and the words keep
  their height and the three boxes share the rest (at least 140px). Each box's rows (`.rows`)
  scroll inside it under sticky column names, with a thin scrollbar in `--line-dim`. Between 780
  and 1128px the names column is narrower and every column name is 26px tall, so the boxes' rows
  stay level. "Your most used words" is `clamp(170px, 29vh, 260px)` tall, and core's `fitOval`
  lays the cloud out to fit its room: sizes scaled down together, never up, the least used left out
  while the smallest would be under 11px (`SMALLEST_FIT`). The SVG is drawn at its own size.
  `apps/web/e2e/thirty.ts` is a hub answer with thirty people, for the tests and the pictures.
- design/mockup.html: 68 to 70 and 74 in two groups with the bin's button, 75 the bin open, 76 an
  extension on and one off, 77 thirty people at 1440 × 900 with a box that scrolls, 60's files of
  mine "You"; both themes. Docs: docs/extensions.md, extensions/github/README.md, docs/guide.md,
  docs/rules.md, docs/plan/design.md (sections 6, 8, 9 and 12), docs/follow-ups.md (131 and 136
  answered; 159 to 161). Visual record: s37-github, -github-bin, -github-bin-light,
  -settings-extensions, -artifacts, -metrics-thirty, -metrics-thirty-1100, -metrics-thirty-light.

**What I decided.**
- What a switched-off extension adds is known from the last time it was on, in the desk's memory
  only: after a restart it says "Off" until it is on again (follow-up 159). Nothing is started to
  find out.
- A comment of mine in the text of what I opened does not make the conversation mine: only a
  comment of mine that someone answers after does.
- The bin travels with the feed (the same route and event) rather than a route of its own: the
  page already redraws on `github:feed`.
- The bin's shade and box are the extension page's own, so they cover its frame and not the menu
  (follow-up 161). Its dark shade is the page's colour at 70%, as the app's.
- The cloud keeps S35's stretch (2.7, and 1.1 narrow) in its fixed box, so it is narrower than the
  box at 1440 (follow-up 160).
- Tally names my card "You"; the GitHub page names no Spot people, only GitHub logins, so it is
  unchanged. "Forwarded to" on a badge never names me, so it is unchanged too.

**How it was checked.** `pnpm check`: lint, types and 1473 unit tests pass (the feed's groups and
the conversation no longer shown, the bin's lines, order, title, leaving on a new comment and on
age, a resolved thread, no Restore and no press; the extension row on and off; `called` and
`you.test.tsx`, which renders each screen as Ash with the demo's content and fails where "Ash" is
read; `fitOval`; a box of thirty people). `pnpm test:e2e`: 84 pass (GitHub's two groups, Done,
the bin read and a new comment taking a row out; Settings' switch pressed four times with the
pointer still, at 1440x900 and 420x800; Prompt metrics with thirty people at 1440x900 and 1100x700,
the page's scroll height the window's, a box scrolling, its column names staying). `pnpm --filter
@spot/web build` passes. By mouse on my demo (`pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s37`) in both
themes at 1440x900, 1100x700 and 420x800: GitHub's Done and the bin (a new comment emptying it
is the e2e's); Settings' switches pressed with the pointer still; every screen and 56 opened Spots read for
"Ash"; Prompt metrics with thirty people (`page.route`), the page not scrolling and a box
scrolling by wheel and bar. Nothing read from or written to the real GitHub.

**For the next person.** To see a conversation leave GitHub's bin in the demo, write
`[{ "by": "bob", "on": "<its id>", "html": "<p>…</p>" }]` to `made-up-incoming.json` in
`<SPOT_HOME>/extension-data/github/` and press Refresh. S38 and S39 (the owner's new look: the
content's type, the heads, Create as a page, Artifacts as a file listing, a Review column) are
next and were not touched here.

## 2026-12-05 · S38: the look the owner chose: Figtree, heads as bands, rows without tiles, sections, kinds in colour, "Needs:", short times, a robot ninja

**What changed.**
- Type (the owner's F4, S0, T1): `--font-body` is Figtree in both themes, 14px
  (`@fontsource-variable/figtree` 5.3.0, pinned, in apps/web and apps/desk, which serves it to
  extension pages; `@fontsource/ibm-plex-sans` and `design/fonts/ibm-plex-sans-*` are gone, the
  dependency swap is the owner's own choice). The title type is for the menu, a screen's large title
  and a column's or lane's head only; a box's title is Figtree 600, a row's and a card's 400, a
  name beside a face 12px at 500; no letter spacing on content but the sections' small caps.
- Heads (H3): `parts/Band.tsx` draws every column's and lane's head on In, the Dashboard and Out:
  the state's colour (`--state-*`, a pair a theme in tokens.css) at 15% over `--well`, 56px or
  more, the icon 23px, the name 16px 600, the count in a pill at 24%, the note at the right, no dot.
  GitHub's "Comments" and "Review requests" heads are plain, in the title type, a neutral pill.
- Rows and cards (R0): no state tile on any row or card (Thumbnails' squares and a run's bar keep
  theirs). The Dashboard's look says "Review" in a chip before its files; Out's started Spot says
  "In progress". In's row is two lines: the title and the person; the chips and the time, which
  goes under the chips where both do not fit. The way's first arrow is `spot-to`, the spot at its
  left (`design/icons/spot-to.svg`).
- Sections (K1): In's groups fold (their heads on `--section-head`, the rows on `--panel`), kept in
  `localStorage` `spot.in.folded`.
- Kinds (C3): `ArtifactKind.hue` (0 to 360, optional; `ArtifactKindInfo.hue` null without); a kind's
  icon is drawn in `--on-kind` on a 12px square of `oklch(0.80 0.12 hue)` (dark) or
  `oklch(0.50 0.13 hue)` (light); File 262, Link 195, Email 75, GitHub's open 150 and merged 310;
  no hue, a dim square; a kind the desk lacks, the puzzle piece and no square. Chips are neutral,
  18px (the picker's 26px, the chosen one with the accent line). The file chip is File's.
- Words: "Needs:" for "Requested artifact:" (`apps/web/src/needs.test.ts` keeps it out of what a
  person reads), 16px under the Definition of Done's text; times "12/05 16:10", with the year
  "12/05/2026 16:10" (`when` in `parts/ago.ts`; GitHub's own copy in `extensions/github/view/clock.js`).
- No count beside "In"; the bins 28px with a 15px icon and their count at the corner, 20px from the
  title; GitHub's head buttons 28px.
- Faces (N2): `Avatar.kind` ("person" or "robot", none a person); `avatarSvg` draws a robot ninja
  for "robot" (`robotParts`; the person is unchanged, stroke for stroke) and `spot.face` in
  `/spot-client.js` the same; Settings' You has two icon chips under the face, "A person" and "A
  robot ninja"; the dice keeps the kind; the hub keeps it (join and `PATCH /api/me`, any other
  kind refused). The demo's Ash is a robot (`tools/demo.mjs`; `--keep` turns an old Ash into one).
- design/mockup.html: an S38 block of styles, screens 78 (In), 79 (In at 420), 80 (Dashboard), 81
  (Out), 82 (a Spot's box), 83 (the kinds' colours) and 84 (Settings' You and the robots); the
  older screens and GitHub's take the words, times and pills. Docs: docs/rules.md (Heads, Times,
  Faces), docs/guide.md, docs/extensions.md (`hue`, `avatar.kind`, the fonts), docs/plan/design.md
  (sections 3, 8, 9 and 12), docs/follow-ups.md (45 updated; 162 to 165). Visual record: s38-in,
  -in-light, -in-420, -dashboard, -dashboard-light, -out, -box, -new-box-kinds, -github,
  -settings-you, -metrics.

**What I decided.**
- Every band sits over `--well`, in both themes: over the dark `--panel` a band's dim note fell
  under 4.5:1. `apps/web/src/theme/contrast.test.ts` checks the bands, the section heads and the
  kinds' squares against the tokens in both themes.
- The colour of a kind is made on its square (`.kind-square`), where `--hue` is set; made on the
  chip it took hue 0 for every kind (the browser resolves `var(--hue)` where `--kind` is declared).
  The picker's chips override the faces' `.pick` tile they share a class with. Both were found by
  looking at the demo and are now in `apps/web/e2e/kinds.spec.ts` (the squares painted apart; a
  chip's square and words in one line), which fails on either mistake.
- A chip handed back says "missing" or "not checked" in words beside it, not in a colour.
- In's group heads fold, as the owner's board did; folded is kept per browser.
- The face's two choices are icon chips under the face, not "beside the dice" (follow-up 164).
- A box's head and a bin's row never had a tile, so none was added (follow-up 163). The mock's
  older screens keep their unit's heads and tiles (follow-up 162).

**How it was checked.** `pnpm check`: lint, types and 1591 unit tests pass (bands, rows without
tiles, the folding sections, "Needs:", the times, kinds' hues and squares, `hue` in the registry,
the robot ninja and its kind through core, the desk, the hub and `/spot-client.js`, the contrast
of the tokens). `pnpm test:e2e`: 86 pass, with `kinds.spec.ts` (a new Spot asking for File and a
merged pull request: both chips on their squares in the picker, on Bob's In and box and on Ash's
Out) and `face.spec.ts` (the robot chosen and rolled, seen on both desks). `pnpm --filter @spot/web
build` passes. By mouse on my demo (`pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s38`) in
both themes at 1440x900, 1100x700 and 420x800: In (folding a section, the rows, the way), the
Dashboard in its three views, Out and its bin, a run, a Spot's box, the new Spot's box with kinds
chosen, GitHub, Settings with the robot, Prompt metrics and Artifacts.

**For the next person.** S39 is next: Create in the menu and as a page (M2), the menu's order,
In's "Review" column and Artifacts in folders by day (A2). `image.png` at the root (a picture of
another app's menu) and `.docs/readme/` are not this unit's and were left alone, not committed.

## 2026-12-05 · The owner's look at S38: S40 (a forwarded Spot's way in faces, the examples, GitHub from the start, my face on Settings) and S41 (the demo as a Docker image)

Not a unit: the session that talks with the owner and queues the units. S39 was running (held
up for two hours by the service's limit); S40 is queued after it; S41 is built at the same time
in a copy of the repository of its own (`~/.cache/spot-docker`, branch `docker`, ports 4540 to
4549), to be merged into main when the queue is idle.

**The owner's words:** "Ummm I need you to make these demos runnable via Docker image and that
might mean pushing stuff up to my repo so it can get published similar to other Docker images. So
yeah. And basically in my README in the Demo Usage section I want a snippet of like docker pull
image. and then to run 1 line as 'Ash' and another as 'Bob' or something so they can use it
locally. MAke sense? So add that to more work; actually that could be executed in parallel to be
honest but I know we're close to the usage limit." And, with a picture
(`.docs/visual/2026-12-05-owner-forwarded-from-via.png`): "so like for a view in the task in an
inbox or something, for forwarded, maybe make this more clear? just use icons? like Priya -> Mo
(fwd) -> You. Also the dummy data doesn't have the latest Spot creation format for the tasks when
I click of them. So maybe revise that. And take out Tally so it's not enabled by default (but
GitHub should be enabled by default). and the settings menu option on the left should maybe
include the user's icon just so it's clear who 'you' are at all times. don't add any text, just
the icon. like right-aligned in that menu option or something."

**What was done.**
- The board (`design/mock-2026-12-05/`, and the owner's mock page) draws the forwarded Spot's
  row and box with the way in faces, and my face on Settings.
- `docs/plan/units/s40.txt` and `s41.txt`; the history in `common.txt`.

**This session's readings, told to the owner, not their words:**
- The way in faces goes on In's row under "Forwarded to you" as well as on the box's head.
- "The dummy data doesn't have the latest Spot creation format" is read as the examples lacking
  parts the Create page asks for (about half have no Definition of Done, twenty-five ask for no
  artifact, one has a file). If they meant the layout of an opened Spot, that is a later unit.
- "GitHub should be enabled by default" is read as where every new desk starts, the demo's two
  desks among them; Tally stays an example to install.
- One Docker command and two addresses, not one command each for Ash and Bob: two containers
  would need a network made first. S41 may add the two-command form if it is as dependable.
- Nothing is pushed. The repository has no remote; the owner is asked before one is made
  (its name, public or private) and before anything is published.

## 2026-12-05 · The owner's answers: everything public; an opened example shows what it needs

Not a unit: the session that talks with the owner. Asked whether the repository may be made on
GitHub and pushed, and whether it and the image should be public, the owner said: "it should all
be public." Asked what "the dummy data doesn't have the latest Spot creation format" meant: "I
mean an opened spot should have like..the needed artifact type shouldn't it?"

- `docs/plan/units/s40.txt`, section 2, says the second in the owner's words: every example
  names what it needs and its opened box shows it. S40 had not started.
- The history was searched before publishing: no key or token (GitHub's, Anthropic's, AWS's,
  Slack's shapes, private keys), no file named for a secret, no private address.
- This session made the public repository github.com/ashfordhill/spot and pushed `main`, and
  pushes `main` again as units finish. "Never push" in AGENTS.md still holds for a unit's agent:
  only the session that talks with the owner pushes, on their word above.
- The repository has no LICENSE file; the owner has been told.

## 2026-12-05 · S39: Create in the menu and as a page, the menu's order, In's Review column, Artifacts in folders by day

**What changed.**
- The menu (the owner's M2): Create, Dashboard, In, Out; the line, the extensions; Prompt metrics,
  Artifacts, Settings. Create replaces the head "Spot": an item of the others' size and type, the
  dot with its sparkle and "Create", a thin `--line-dim` line round it; "Create a Spot" its title
  and label; a link to `#/create`, marked while the page is open; off before joining (no link,
  `aria-disabled`, the menu's dim colour; theme.test allows no opacity). At 420 the icon alone in
  its line. The app still opens on In.
- The Create page (`apps/web/src/create/Create.tsx`) replaces the box's compose, which is gone from
  `TaskBox.tsx` with its tests (moved to `Create.test.tsx`). One panel up to 1060px, the labels in
  a 190px column on `--section-head`, real `<label>`s: To ("You" first), Attachments, Title, The
  Definition of Done, Prompt (the tallest), Needs (Spot's kinds, then a small head per extension,
  every line of chips from the same left edge; `ArtifactPicker`'s `heads`), Review before done,
  Send at the foot's right. Files dropped on the page attach. After Send the page is empty and the
  app goes to Out (In for a Spot to myself). What is typed is the store's `draft`: kept while the
  app is open, empty after a reload. Under 700px each label over its control, one ground, Send
  full width.
- In: three columns, 1.2:1:1, New (three groups), Review, Forwarded over Sent back; under 960px
  of In (a 1100x700 window) New left and the other three stacked right; under 760px one column.
  Review's head is a band in `--state-review` with its icon and count; its rows are To review's;
  they open the review box; empty, "Nothing to review.". Core: `review` is no longer in
  `TODO_GROUPS`; `REVIEW`, `NOTHING_TO_REVIEW`, `reviewCount`, `inCount`; `placesOf` says
  "In, Review"; the desk's `signals.inbox` is `inCount`. The menu's count on In is New + Review,
  named "<n> under In: New and Review", and beats when either rises; In's dot follows it.
- The Dashboard's Needs action, checked as asked: it held only my own runs whose Spot is still
  with me (`stillWithMe`): my agent's work waiting for my look, questions, permissions, stops,
  failures. Work others handed back for my sign-off was never there (it was New's "To review",
  now In's Review). Nothing changed in it; `todo.test.ts` says so.
- Artifacts (the owner's A2): the bar's title and count; one panel, a details listing with a
  sticky head (Name, Spot, Kind, Size, From, Handed back); folders Today, Yesterday, Earlier this
  week, Last week, then months, newest first, empty ones hidden, each a section head that folds
  (all open at first; folded kept in the store's `filesFolded` while the app is open). The name
  (a tinted type icon and the mono name) and the Spot are two presses. Four new icons,
  `design/icons/file-{picture,table,text,other}.svg` (hues 310, 150, 262, the other dim), copied
  to `apps/web/src/icons`. `artifacts/files.ts` holds the type, kind words, size words, folders and
  times; `ago.ts` gained `day()`. Under a 640px container: the name with the Spot under it, the
  face, the time.
- The mock: screens 85 (menu and Create), 86 (Create 420), 87 (In 1440), 88 (In 1100), 89
  (Artifacts), 90 (Today folded), 91 (Artifacts 420), in both themes.
- Docs: design.md (sidebar, routes, Create, In, the todo set, the box's four uses, Artifacts, the
  icons, section 12), rules.md, guide.md, extensions.md (the Create page offers kinds;
  `signals.inbox` is New + Review), follow-ups 166 to 170. Visual record: ten pictures under
  2026-12-05.

**What I decided.**
- A week starts on Monday; Yesterday wins over the weeks; a time after now is Today; a file with
  no time is under "Earlier", last.
- Kind words: "PNG image", "JPEG image", "CSV table", "Excel table" (xlsx, xls), "Markdown text",
  "PDF document", ...; an unknown end "ZIP file"; none "File". The unknown size is "-", as the
  receipt's.
- The listing's head is in normal case on `--panel`; its narrow form is a 640px container query.
- The draft and the folded folders live in the zustand store, nothing in the browser.
- The e2e helper `compose()` now goes through `openCreate()`; the specs that counted things the
  earlier specs had made (foot's files, settings' Tally cost) now work them out.

**How it was checked.** `pnpm check`: lint, types and 1614 unit tests pass (Create's rows, labels,
Send rules, kept draft, kinds with heads; the menu's order, Create on and off; In's columns and
counts; core's `inCount`, `reviewCount` and places; Artifacts' folders, columns, folding kept,
two presses; `files.ts` across a year's end). `pnpm test:e2e`: 89 pass, the new `create.spec.ts`
among them (a Spot for Bob by mouse with labels, a file and a kind; Review before done in Review,
not New, and the count; Artifacts' folder, sticky head, fold kept, the file and the Spot opened).
`pnpm --filter @spot/web build` passes. By mouse on my demo (4530 to 4532), both themes at
1440x900, 1100x700 and 420x800: Create filled in by pressing labels, kept across another screen;
In's three columns and their stacking; Artifacts folded and unfolded; the Dashboard's Needs action.
My demo is stopped; only the owner's 4500, 4510 and 4511 listen.

**For the next person.** S40 is next. The mock's older screens keep the old menu head and In's two
columns (follow-up 169). `README.md` and `.docs/readme/` are the owner's and were left alone.

## 2026-12-05 · The owner: no "Forwarded" on Out (added to S40 before it started)

Not a unit: the session that talks with the owner. Their words: "rm the 'forwarded' section from
Out. this is covered by the In page already. shove those changes in an existing plan". It went
into `docs/plan/units/s40.txt` as section 5, twenty seconds before S40 began; the board and its
`pictures/out.png` show Out with two lanes.

This session's reading, told to the owner: In's "Forwarded" holds what came to me and I passed
on; Out's lane held other Spots, those I sent that their receiver passed on. They are not lost
with the lane: they stand in Waiting, with their way in faces, and then in Done. In the row of
faces that filters a lane they count under whoever has them now.

## 2026-12-05 · S41: the demo as a Docker image, and the workflow that publishes it

**For the owner's README**, ready to paste (the README is yours; nothing here edits it):

~~~markdown
### Demo Usage

```sh
docker pull ghcr.io/ashfordhill/spot:latest
docker run --rm -p 127.0.0.1:4510:4510 -p 127.0.0.1:4511:4511 ghcr.io/ashfordhill/spot:latest
```

Then open http://localhost:4510 as Ash and http://localhost:4511 as Bob, each in a window of its own.
~~~

It pulls once the workflow has published it (it has not run: follow-up 177). Until then, from a
clone: `docker build -t spot-demo .`, then the same `docker run` with `spot-demo`.

**What changed.** Built on the branch `docker` in `~/.cache/spot-docker`, beside S39 and S40.
- `Dockerfile` (root) and `.dockerignore`. Three stages: the screens built once on the builder's
  own platform (`--platform=$BUILDPLATFORM`, they are the same everywhere); the hub's and the
  desks' dependencies with `--prod --ignore-scripts` for the image's platform; then
  `node:24.21.0-bookworm-slim` (the `.nvmrc` version, Debian's slim image) with tini, the
  workspace's sources without tests, `apps/web/dist`, `extensions/`, `tools/`, `design/tokens.css`
  (the desk serves it to extension pages) and the root `package.json` (its `"type": "module"` makes
  the extensions' `.js` ES modules). `USER node`; `EXPOSE 4510 4511`; a HEALTHCHECK; entry
  `tini -- node tools/docker-entry.mjs`. No volume, no labels by hand (the workflow's metadata
  step gives them, with one description).
- `tools/docker-entry.mjs`: runs `tools/demo.mjs --fake --no-build --ports 4500,4510,4511 --home
  /home/node/demo` (flags after the name, so `tools/show.sh` never stops it), prints one line a
  step ("The hub is up.", "Ash's desk is up.", "Bob's desk is up.", "Making the examples (about a
  minute)…", "Opening the two desks' ports…"), keeps the demo's own output in
  `/home/node/demo.log` and its last 40 lines for when it stops by itself, then starts the
  forwarder and prints the two addresses, who each is, that another host port works and how to
  stop it. SIGINT and SIGTERM close the forwarder and stop the demo, which stops the desks and the
  hub; it exits 0.
- `tools/docker-forward.mjs`: listens on the container's own addresses (every non-loopback one,
  IPv4 first, no IPv6 link-local) at 4510 and 4511 and pipes each connection to 127.0.0.1 at the
  same port, the Host header as sent (the desk's check accepts `localhost` and `127.0.0.1` at any
  port). The desk and the hub are not changed and still bind 127.0.0.1; the hub's 4500 is not
  forwarded. Plain Node. `close()` destroys open connections at once (a desk's event stream would
  hold a stop up).
- `tools/docker-health.mjs`: healthy when both desks answer `GET /api/state` with 200 through the
  forwarder, so only once the examples are in and the addresses printed.
- `tools/docker-smoke.sh <image> [<port> <port>]`: the image's checks, run here and by the
  workflow: healthy, the two addresses printed, both desks answer as Ash and as Bob, the page and
  its script load, Ash's In has the examples, a Spot Ash sends through `POST /api/tasks` arrives in
  Bob's In, only 4510 and 4511 published and the hub closed on the container's address, no process
  as root, `docker stop` within 8 s with exit 0, a second start healthy and fresh (the Spot sent
  before is gone), SIGINT (what Ctrl-C sends) within 8 s with exit 0. Needs docker, curl and node.
- `tools/demo.mjs`: one new flag, `--no-build` (start on `apps/web/dist` as it is; refuses with
  "--no-build needs the web app built first: pnpm --filter @spot/web build" when it is not there).
  Nothing else in the file moved: the usage line, a two-line note, the option, and the build call
  wrapped in an `if`.
- `tools/docker-forward.test.mjs` (7 tests) and a "tools" project in `tooling/vitest.config.ts`
  (`tools/*.test.mjs`, with the no-network guard).
- `.github/workflows/docker.yml`: Jeeves's `docker.yml` line by line (the same actions pinned to
  the same commits, `ghcr.io/${{ github.repository }}`, the job's guard, concurrency, gha cache,
  `provenance: false`), with: `paths-ignore` for `**.md` and `.docs/**`; `file: Dockerfile`; the
  description label; the check step is `tools/docker-smoke.sh "ghcr.io/${REPOSITORY,,}@$DIGEST"
  4510 4511`; `latest` by `imagetools create` from the digest after it, the name lowercased.
- Docs: docs/guide.md "The demo, with Docker" (under the `pnpm demo` section, before "The
  screens"; the `--no-build` row in the options table; one line at the top), AGENTS.md (the image
  where the demo is named, check 5, the desk's 127.0.0.1 in the image, the ports row),
  docs/plan/design.md (section 3's "no Docker", section 10, section 12),
  docs/follow-ups.md 177 to 181. Visual record: s41-ash-in and s41-bob-in.

**How it was checked.** Only what does not take the tests' ports (the brief):
- `pnpm lint`: passes (15 warnings, all older, unused suppressions in apps/web). `pnpm typecheck`:
  passes. One file at a time with `pnpm exec vitest run --config tooling/vitest.config.ts <file>`:
  `tools/docker-forward.test.mjs` 7 pass, `packages/core/src/no-task.test.ts` 6 pass (it reads the
  guide and `tools/`), `apps/web/src/needs.test.ts` 69 pass. Not run: `pnpm check` whole,
  `pnpm test:e2e`, `apps/desk/src/examples.test.ts`; to be run when the branch is merged.
- `docker build -t spot-demo:s41 .` from a clean clone of `docker` at 04950e2 (`git clone
  --branch docker` into /tmp): 21 s with a warm cache. The commits after it change only `.github/`
  and documents, which the image does not hold.
- `tools/docker-smoke.sh spot-demo:s41 4540 4541`: passed (healthy after 40 s, then 34 s on the
  second start; `docker stop` 761 ms; SIGINT 750 ms).
- By hand: `docker run --rm -p 127.0.0.1:4540:4510 -p 127.0.0.1:4541:4511 spot-demo:s41` in the
  foreground, then SIGINT to the docker command itself, as Ctrl-C sends it (no terminal): stopped
  in 965 ms, "Stopping the hub and both desks…", "Stopped.", exit 0. With `-it` in a terminal
  (`script`), Ctrl-C: stopped within 2 s, exit 0.
- By mouse in Chromium (Playwright clicks and typing, 1440x900) on `http://localhost:4540` and
  `:4541`, so through other host ports than the desks' own: Ash's In, the Dashboard, Out and the
  GitHub page (the made-up GitHub, "Connect a real account" not pressed) in dark; "Send a Spot",
  Bob chosen, a title, a prompt and a Definition of Done typed, Send; the Spot in Bob's In with no
  reload; Bob opened it, chose the saved `~/demo/work/shop-web`, the agent chip "Agent: Demo
  agent", Run; on the Dashboard its run: the acted lines, a notes file handed back, Accept; Done on
  Bob's Dashboard and on Ash's Out. Then Light chosen in Settings on both desks and the same
  screens again. No page error, no console error, no failed request.
- `-e TZ=America/Chicago`: the waiting examples at 08:31 to 09:10 Chicago time (without it, at
  02:31 to 03:10; follow-up 179).
- Started more than five times in a row, each as good as the first.
- arm64: this machine's buildx has no QEMU (`/proc/sys/fs/binfmt_misc` has no handler); a
  `--platform linux/arm64` build stops at its first RUN with "exec format error". Registering one
  would change the shared machine's kernel settings, so it was not built (follow-up 177).
- `actionlint` is not on this machine. The workflow was compared with Jeeves's line by line (a
  `diff` with comments stripped shows only the changes listed above) and its YAML parsed. **The
  workflow has not run.**

**What I looked at in the image.** Every file under `/app` but `node_modules` (106: the sources
without tests, `apps/web/dist`, the extensions without tests or READMEs, the demo's tools, the
tokens and four `package.json`); `/home/node` (only the image's dot files, then `demo/` and
`demo.log` made at the start); a search of the whole file system for `.git`, `.env`, `.npmrc`,
`.spot-dev`, `.docs`, `runs`, keys and `config.json` outside the system's own folders (none); for
"ashfordhill" and `/home/ash` under `/app` (none); `docker history --no-trunc` (no build argument,
no secret, only the steps above); the config: user `node`, no labels locally, ports 4510 and 4511,
the health check.

**Size.** 379 MB as Docker reports it here, 89 MB compressed (gzip); the base
`node:24.21.0-bookworm-slim` is 330 MB of it. Spot adds about 40 MB: `node_modules` 37 MB (esbuild's
platform binary 11 MB, zod 8 MB, fastify and its parts), the rest under 2 MB, tini 1 MB. Kept
small by: the screens built in their own stage and only `dist` copied; production dependencies
only (no Vite, React, TypeScript, Vitest, Playwright or Biome); no pnpm in the runtime (`--no-build`
leaves nothing for it to do); no install scripts (esbuild's put a second 11 MB copy of its binary in
place of its command, which tsx does not use); `.dockerignore` leaving out tests, e2e, docs,
design but its tokens, Markdown and the tools the image does not run; the pnpm store in a build
cache, not a layer; apt's lists removed.

**What I decided.**
- One command and two addresses, as the brief chose; no two-command form, because none is as
  dependable: the examples need both desks on one hub at once, and two containers share a hub only
  through a network made first or through `--network container:`, where the first line must
  publish Bob's port too and cannot make the examples until the second has run (follow-up 180).
- `--no-build` for `tools/demo.mjs`, so the image needs neither Vite nor pnpm to start; it is the
  only change to that file.
- `tsx` at the root of the image's `node_modules` is a link to the desk's: `tools/demo.mjs` starts
  the hub and the desks with `node --import tsx` from the top folder, where a whole install has the
  root's dev dependency.
- The forwarder starts after the examples, so the page answers only once there is something in
  it, and the health check goes through it; the start period is 5 minutes, checked every 3 s.
- tini from Debian's packages as the init, rather than Node as PID 1.
- The homes in `/home/node/demo` (the `node` user's own), and `/app` left to root, read only for
  the demo: nothing writes there.
- The description label is written in the workflow's metadata step (the action would otherwise
  give the repository's description, empty or not); the Dockerfile has none.
- The workflow lowercases the repository's name for the check and `latest` (Docker refuses capitals).
- The messages say "localhost": that is what a person types; the desk takes both.
- The examples' times follow the container's clock: the guide says how to give one's own zone;
  the README's lines stay two (follow-up 179).
- Follow-ups are numbered 177 to 181; S39 and S40 may take the same numbers on main: renumber on
  merge. design.md's section 12 entry is at the file's end, where S39 and S40 append theirs too.

**For the next person.**
- After merging S39 and S40, build the image and run `tools/docker-smoke.sh spot-demo` once: a new
  file the desk reads at runtime outside `apps/`, `packages/`, `extensions/` and `tools/` (as
  `design/tokens.css` is) must be added to the Dockerfile. The entry knows the demo's output by
  four lines (`[hub] Spot hub on`, `[ash]`/`[bob] Spot desk on`, `Filling the demo with
  examples`) and waits for `Bob: ` as `tools/show.sh` does; if S40 rewords one, only that step's
  line is lost.
- The image is named in two places only (follow-up 181): docs/guide.md and the snippet above.
- On this machine: the image `spot-demo:s41` is left for trying (`docker run --rm -p
  127.0.0.1:4510:4510 -p 127.0.0.1:4511:4511 spot-demo:s41`, when the owner's demo is not on
  4510 and 4511, or on other host ports), and `node:24.21.0-bookworm-slim` (pulled for the build,
  with its arm64 half from the attempt). No container of mine is left; nothing of mine listens on
  a port.
- Before publishing: a remote for the repository, its name, and the package made public after the
  first run (follow-up 177). Nothing was pushed.

## 2026-12-05 · S40: the way a Spot came in faces; examples made as the Create page makes them; GitHub from the start; my face on Settings; Out in two lanes

**What changed.**
- The way a passed-on Spot came is one drawing wherever the app says it: the sender, the arrow
  with the spot, the first to get it, then the Forwarded mark and who got it for each pass; the
  whole way in words ("Mo sent it to Priya. Priya passed it to you.") its title and label, no
  face titled by itself. Core: `taskWay`, `passedWay`, `recordWay`, `wayWords` (`places.ts`).
  Web: `WayFaces` takes the whole way (`large` 32px faces and 19px marks; `long` from four faces),
  `useWay` in `parts/Passed.tsx`. At the head of a Spot's box (to me, or one I sent that was
  passed on), a run's head and a record's box, in place of from/to, the face, the name and "via";
  at the end of the first line of In's "Forwarded to you" rows, whose time stands alone
  (`ViaWords` and `Via` are gone); under the title at the left for four faces or 520px and less.
  `Passed` keeps its one mark, titled with the whole way; a Thumbnails square's title says it.
- Out has two lanes, Waiting and Done (`sentLanes`, `sentTile`; `.lanes.of-2` one under the other
  at 420). A Spot its receiver passed on waits in Waiting with its way in place of the one face,
  "In progress" once started, counts under whoever has it now, and is in Done when finished.
- The demo's examples (the section-2 subagent's commit): all 85 Spots, the two days and the
  history, are made as the Create page makes a Spot (`spotBody` in `tools/seed-lib.mjs`): title,
  Definition of Done, prompt, a kind at least; each kind several times; eight with files
  (picture, CSV, PDF, Markdown, log); eleven with Review before done in every place.
  `examples.test.ts` reads every Spot from the hub and checks its parts.
- A new desk (no `desk.db` yet) starts with the extensions Spot ships whose manifest says
  `"onByDefault": true` (GitHub's does; `firstExtensions`, `startWith` in
  `apps/desk/src/extensions/first.ts`); removed or off stays so; a desk from before keeps what it
  has. `ExtensionManifest` gained `onByDefault`. The demo installs no Tally (seed-demo and the
  specs install it themselves); Bob has a made-up GitHub account of his own (`made-up-me`).
- The menu's Settings has my face at its right end (24px; 16px on the icon's corner under 700px),
  `aria-hidden`, following my face at once; none before joining (`Rail`'s `me`).
- The hub's and the desk's `main.ts` say the port they took, so a spec can start its own on
  port 0 (`fresh.spec.ts`); `global-setup.ts` exports `started`.
- The mock (`design/mockup.html`): the way in faces on In's rows (18, 66, 78, 79, 82, 87, 88, 33)
  and the box heads (34, 36, 40); Out in two lanes on 24, 28, 35, 57, 64, 65, 81 and behind the
  boxes on 13, 14, 25, 30, 36, 55 (24 has two passed-on Spots in Waiting, three faces and four);
  my face on Settings in 74 menus, 16px on the corner on the 420-wide ones, none on 9; Tally out
  of the menus but on its own page (17); GitHub installed and Tally under "Available" on 26, 27
  and 53; new screen 92, a Spot forwarded to me, opened. "Me" in the mock is the robot ninja
  (`#n2`); the older Out screens' Running is merged into Waiting.
- Docs: rules.md (the way in faces, Out's two lanes, In's Forwarded told apart from it, the menu's
  face, GitHub from the start), guide.md, extensions.md (`onByDefault`, a new desk),
  design.md (sections 8, 9, 10, 12), follow-ups 171 to 176. Visual record: seven pictures under
  2026-12-05.

**What I decided.**
- A Spot in review keeps "Under review by" and the sender at a run's head; Out's Done keeps one
  face, the one who did it; a square keeps one face (follow-up 174).
- "Doesn't fit beside the title" is a way of four faces, or a window 520px wide or less (the
  box's own narrow rule), not a measured overflow.
- GitHub is there from the start by its manifest's word: d0c9fe6 first had the desk name it,
  which S27's `no-kind.test.ts` forbids; cfde193 moved it into the manifest (follow-up 175).
- A fresh desk is told by its home having no `desk.db` before the store opens it.
- The record pictures' "box of an example with files attached and review before done" is the
  review box of "Show the delivery estimate on the cart page": a receiver's box does not say
  that a Spot asks for review.

**How it was checked.** `pnpm check`: lint, types and 1637 unit tests pass (`WayFaces` of three
and four, its words, me first and last; the box's head passed to me, sent by me and passed on,
never passed on; In's "Forwarded to you" row; a run's and a record's head; Out's two lanes, the
way in Waiting, the filter by face, the views; the examples read from the hub; a new desk's
extensions, after a restart, GitHub removed staying removed, `onByDefault`; Settings' face in the
menu, none before joining, after the dice). `pnpm test:e2e`: 93 pass, among them Bob passing to
Ash a Spot Cleo sent him (Ash's row and box head, three faces), Ash's Out keeping a Spot Bob
passed to Cleo in Waiting with three faces, a fresh desk on a hub of its own (`fresh.spec.ts`:
GitHub in the menu, no Tally; restarted, GitHub removed stays removed), the dice changing the face
on Settings (24px; 16px on the corner at 420). `pnpm --filter @spot/web build` passes. By mouse on
my demo (4530 to 4532), both themes at 1440x900, 1100x700 and 420x800: In's forwarded row and its
box, Out with the two passed-on Spots, the menu; fifteen Spots opened across In, In's bin, the
Dashboard, Out and Out's bin, each box with its Definition of Done, prompt and "Needs:" (records
excepted, follow-up 172). My demo is stopped; only the owner's 4500, 4510 and 4511 listen.

**For the next person.** A Spot can still be made with no kind (follow-up 171, a question for the
owner). The dim "Install GitHub" chip shows only on a desk that removed GitHub; the demo no longer
shows it. The mock draws no box head with four faces (follow-up 176). `README.md` and
`.docs/readme/` are the owner's and were left alone.

## 2026-12-05 · S41 merged into main; the image is published; S40 and S41 together checked

Not a unit: the session that talks with the owner.

- S41 was built on the branch `docker` in `~/.cache/spot-docker`. It was merged there with main as
  of S39 (commit 989d40b: lint, the type checks and 1601 unit tests, without `examples.test.ts`;
  the image built and `tools/docker-smoke.sh` passed) and pushed to GitHub's `main` while S40 was
  still building here. The workflow's first run passed, amd64 and arm64;
  `ghcr.io/ashfordhill/spot:latest` pulls without signing in and the smoke script passes against
  the pulled image (follow-up 177, done).
- This commit merges that into the local `main`, after S40. The same four files conflicted both
  times, each at its end (this file, docs/follow-ups.md, docs/plan/design.md's sections 10 and
  12, .docs/VISUAL_IMPROVEMENTS.md): both sides kept. S41's follow-ups are 177 to 181 now (S39
  has 166 to 170, S40 171 to 176), and its own entry above was renumbered to match; nothing else
  in an earlier entry was changed.
- Checked on the merged tree: `pnpm check` (1644 unit tests), `pnpm test:e2e` (93),
  `pnpm --filter @spot/web build`; then the image built from a clean copy of this commit and
  `tools/docker-smoke.sh` on ports 4540 and 4541.
- The owner's README has the snippet under "Demo Usage" in the working tree, as they asked; it
  is theirs to commit.
- For the next person: every push to `main` that changes more than Markdown or `.docs/`
  publishes a new image. Builders still never push; this session does, when a unit is finished.
  The examples' times in the image are UTC (follow-up 179), unanswered.
