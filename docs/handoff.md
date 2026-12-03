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
