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
