# Review of the code (unit S7)

2026-12-03. Read: every handoff entry, the whole diff since `dffeae1` (150 files), design sections
4 to 7 and 9 against the code. Run: `pnpm check`, `pnpm test:e2e`, the web build, probes as tests
against a real hub and desks, and one whole path with Claude Code (below). Fixes were made only
with a test that failed before; what was too large is in [../follow-ups.md](../follow-ups.md).

## Defects verified

Most serious first. Each was shown by a test that failed before the fix and passes after.

1. **The desk wrote attachments wherever the hub's names led.** `fetchAttachments` joined each
   attachment's name (and, for a second file of one name, the start of its id) onto
   `tasks/<id>/in/`, and `taskFolders` joined the task id onto `tasks/`, without checking them.
   The hub itself refuses such names (`FileName`, tested in `apps/hub`), and the desk checks the
   tasks that come on the event stream, but not those `GET /tasks` and `GET /tasks/:id` answer. A
   hub giving `../../escape.txt` had the desk write `tasks/escape.txt` when a run or an ask began
   (test "attachments" in `apps/desk/src/runs.test.ts`: it resolved and wrote the file). Now such
   a name or id is refused with 502. Fixed in `1d8897d`. Needs a hub that lies; no client can
   cause it through an honest hub.
2. **A desk closing while a run was being started left the task stuck.** `execute` told the hub
   `start`, then saved the run. When the desk closed between the two, the save failed ("database
   is not open"), the answer was 500, and the hub held the task `running` with no run on any
   desk: nobody could start it, send it back or finish it (test "does not tell the hub the task
   started…": 500 and `running` before). Also, an agent could be started after the desk had
   begun to close and was then never stopped: `begin` (runs) and `ask` did not look at
   `closing` (tests "keeps a run the hub was told of, and starts no agent for it": no run kept
   before; "starts no agent for a question asked as it closes": 204 and an agent started before).
   Now `execute` is held as a lock that closing waits for, the hub is told nothing new once the
   desk is closing (503), and no agent is started then; a run the hub was told of is kept and is
   `needs-input` with the restart question when the desk starts again. Fixed in `455e14a`. A
   narrower window is left (follow-up 1).
3. **A plugin's own agent sessions outlived it.** `spot.agents.start` gave the plugin the
   adapter's session and kept nothing, so a session a plugin started went on after the plugin was
   switched off and after the desk closed (S6 left this to the plugin's `deactivate`). Test "a
   plugin's own agent sessions" in `apps/desk/src/plugins/plugins.test.ts`: the scripted session
   was still going after both. Now the runtime keeps each session until its events end and stops
   those still going when it is switched off, after `deactivate`. Fixed in `caaa562`.
4. **A file handed back while the hub was away reached it up to two minutes late.** A run asking
   for a file that finished while the hub was away could not upload it, so it waited in
   `needs-proof`; when the hub was back the run stayed so (8 s later the hub still had the task
   `running`, `needs: proof`) until the two-minute check. Meanwhile the receiver had the spot for
   a proof that was there, and the sender saw "needs proof". Test "gets the file handed back as
   soon as it is back, not at the next check". Now the proofs of waiting runs are checked again
   as soon as the link with the hub is back. Fixed in `455e14a`.
5. **A test read a state the scripted agent could already have left.** "fails, and goes again
   when the person says something" (`runs.test.ts`, S3) expected the run to be `running` right
   after `say`, but `say` answers once the hub is told, and the 1 ms scripted agent was sometimes
   done by then: it failed 1 time in 30 runs (0 in 30 on the code before the review; the race is
   in the test, not in the code). It now takes `running` or `done`; the hub's events still show
   the task started again. Fixed in `a615fe6`.

## Rough edges handed on

From each handoff entry, every "left undone", "decided here" and "not tried". "Dealt with" means
the code or a later unit settled it; "open" means it is still so, for the owner or a later unit.
The look of each decision is S8's; here only whether it holds.

### S1 (core and hub)

| Item | State | Where |
| --- | --- | --- |
| `allowed(null, …, "send")`; send's input carries the id | dealt with | `packages/core/src/machine.ts` |
| Event texts: reason on `rejected`, summary on `failed`/`stopped` | dealt with | `machine.ts`; the desk sends the reason as summary |
| Names, titles, Definition of Done and reasons trimmed; prompts kept | dealt with | `schemas.ts` |
| Bodies with defaults (`avatar`, `prompt`, `fileIds` ≤ 100, `costUsd`, finish fields) | dealt with | `schemas.ts`; more lenient than the design's tables, nothing extra |
| 404, then 403, then 400 on a move | dealt with | `apps/hub/src/app.ts` `move` |
| A `file` proof must be a file the receiver uploaded | dealt with | hub `finish`; tested |
| File names, mime, `inline` + `nosniff` + `sandbox`; unknown 404, not yours 403 | dealt with | hub; the desk now checks names too (defect 1) |
| Orders of `GET /tasks` and `GET /people` | dealt with | `apps/hub/src/store.ts` |
| Invite: 16 hex, `hub.json` mode 600, `SPOT_INVITE` never written | dealt with | `readInvite`; checked with `timingSafeEqual` over hashes |
| `: connected`, `: ping` every 25 s | dealt with | `apps/hub/src/events.ts` |
| `buildRunPrompt` lines only for the proofs asked; `parseReport` rules | dealt with | `report.ts`; the real run read Claude's report right |
| Face drawing details | open for S8 | `avatar.ts` |

### S2 (desk)

| Item | State | Where |
| --- | --- | --- |
| `config.json` also keeps `me` | open: a field the design does not name | `apps/desk/src/config.ts` |
| `POST /api/join` once (409 after) | dealt with | `app.ts` |
| `GET /api/tasks` with no `box` | open: a route the design does not name (Tally needs it) | `app.ts`, `docs/plugins.md` |
| Bodies checked before the hub; hub errors passed on; 502 | dealt with | `hub-client.ts` |
| `Host`/`Origin` must be this machine (403) | dealt with | `app.ts`; tested; also allows `[::1]`, which the docs leave out |
| `state` and `task` told once; older copies ignored | dealt with | `mirror.ts`, `app.ts` |
| Stream first, then load; 60 s quiet is lost | dealt with | `HubLink` |
| Settings rows, strict patch, folders checked | dealt with | `store.ts`, `folders.ts` |
| Folders: names only, no hidden ones | dealt with | `folders.ts`; checked |
| Downloads read whole | dealt with | `app.ts` |
| Screens: path leaving the folder 403, links included | dealt with | `static.ts`; tested over a real socket |
| Tables for S3 | dealt with by S3 | `store.ts` |
| Not tried: e2e, web build, browser | dealt with by S4 | |

### S3 (agents and runs)

| Item | State | Where |
| --- | --- | --- |
| Claude Code: ask = `manual`, `--permission-prompts none`, `--replay-user-messages`, 30 s fallback | dealt with | `claude-code.ts`; edits tried in this review |
| Codex flags, resume by `-c`, `send` held | open: Codex not tried in ask or edits, resumed, or spoken to mid-turn | `codex.ts`; follow-up 5 |
| Tool lines | dealt with | adapters |
| `execute` checks and optional fields | dealt with | `runs.ts` |
| `Run.model` is the model the agent names | dealt with | the real run gave `claude-haiku-5-5` |
| The hub told by comparing run and task; only the latest run speaks; retried when the link is back | dealt with, with defect 4 fixed | `runs.ts`; follow-ups 2 and 3 |
| `say` in `needs-permission` carries on; 409 and 403 cases | dealt with | `runs.ts` |
| Log kinds; done by hand | dealt with | `runs.ts` |
| Files handed back only from the run's folder or `out/` | dealt with | `proofs.ts`; now tested (absolute, `../`, a link out) |
| Two attachments of one name | dealt with | `runs.ts`; the prefix is checked too (defect 1) |
| `signals.dashboard` rule | dealt with | `runs.ts` |
| Asks: line grows then closes; session carried on; 409 | dealt with | `ask.ts` |
| Closing the desk leaves runs as they are | dealt with, with defect 2 fixed | `runs.ts` |
| Scripted agent's rules | dealt with | `fake.ts` |
| Not tried: Claude Code in edits | dealt with | this review, below |
| Not tried: Codex in ask and edits, resumes, `say` | open | follow-up 5 |

### S4 (shell, inbox, task box, Sent)

| Item | State | Where |
| --- | --- | --- |
| Fonts from fontsource, not the mock's file | open for S8 | `apps/web` |
| Cards are buttons, tiles links, titles spans; ellipses | open for S8 | |
| The spot beats only when its number goes up | dealt with | `Rail.tsx`; tested |
| Receive: no folder at first; agent chip; model rule; chips hidden in send-back; labels | open for S8/S9 | `TaskBox.tsx` |
| Attachments slot left out when empty; prompt slot in look only with a prompt | open for S8 | |
| Compose: "to", mint chosen face, "Title" slot, proof chips, uploads at once | open for S8 | |
| Errors on a red-edged slip | open for S8 | |
| Folder picker behaviour | open for S8/S9 | `FolderPicker.tsx` |
| Every route leads to Settings before joining | dealt with | `App.tsx` (design section 8) |
| Empty inbox spot at 35 %; no favicon | open for S8 | |
| Boxes in a portal; Escape closes the top one | dealt with | `Box.tsx` |
| `demo.mjs` homes, joins, `--fake` agent setting | dealt with | used for the real run |
| E2E with a temporary `HOME` | dealt with | `apps/web/e2e/global-setup.ts` |
| Biome leaves the copies of `design/` alone; `noDescendingSpecificity` off | dealt with | `tooling/biome.config.json` |
| For S5 and S6 (revise, look, the small spot, Settings) | dealt with by S5 and S6 | |

### S5 (dashboard, a run, the ask panel, the rest of Sent)

| Item | State | Where |
| --- | --- | --- |
| `[noproof]` with "merged" cannot be checked; done by hand unit-tested | dealt with | `runs.spec.ts`, `Run.test.tsx` |
| Dashboard: latest run per task, order within parts, empty outline | open for S8 | `Dashboard.tsx` |
| A run's chips, slips, proof rows, stop | open for S8 | `Run.tsx` |
| Log lines once a frame; a move's answer does not undo a newer event | dealt with | `store.ts`, `Run.tsx`; tested |
| Ask panel: "use" puts the answer under what was written (the design says "into the prompt slot") | open: a reading of the design | `TaskBox.tsx` |
| Revise and look details | open for S8 | |
| Not built: the receiver sending back a `failed` or `stopped` task (the table allows it; no control is named) | open | design section 8; follow-up 6 |
| After a restart the question is a `note` line, not the cream slip | open | `runs.ts` writes it as `note`; follow-up 6 |

### S6 (Settings and plugins)

| Item | State | Where |
| --- | --- | --- |
| List order, id ownership, which copy `PATCH` and `DELETE` reach | dealt with | `plugins/loader.ts`; tested |
| Plugins-folder switches kept by path; adding one of its paths 409 | dealt with | `loader.ts` |
| Files while it owns its id; routes while on; 10 s / 5 s; fresh import | dealt with | `loader.ts`, `api.ts` |
| `spot.route`, `spot.api`, `spot.agents.start` defaults, the `plugins` event | dealt with | `api.ts` |
| `spot.face(avatar)` in `/spot-client.js` | open: a member the design does not name | `spot-client.js` |
| Settings look | open for S8 | `Settings.tsx` |
| Plugin tiles only once joined | dealt with | `App.tsx` |
| Tally's rules | dealt with | `plugins/tally` |
| Not done: a plugin's own sessions not stopped when it is switched off | dealt with | defect 3 |
| Settings read when it opens (no settings event) | open: the design has no such event | `Settings.tsx` |
| A plugin route shadows a file of the plugin under `api/` | open: follows from the addresses | `app.ts` |
| A settings patch and a plugins route at once could each write `Settings.plugins` | not a defect: each reads and writes in one synchronous step; a `PATCH` with a whole list replaces it, as a patch does | `app.ts`, `loader.ts` |
| Only a hub on 127.0.0.1 tried | open | follow-up 5 |

## The design against the code

Every route of sections 5 and 6 exists with the bodies and answers written there, and nothing more
except what is listed below. Every type of sections 4, 6 and 7 is in `packages/core/src/schemas.ts`
and `apps/desk/src/agents/types.ts` as written; `TaskStatus`, `Need`, `RunState`, `Permission`,
`ProofKind` and the event names have exactly the design's values. The move table is
`machine.ts`'s `rules`. The hub's and desk's tables have the design's columns (the desk's `runs`
has `memo` and `asks` has `agent` and `folder` besides). Plugins (section 9): the manifest, the
two places they are found, `spot.api`, `spot.on`, `spot.agents.*`, `spot.route`, `spot.home`,
`spot.log`, `/spot-client.js` and Tally are there.

Added without the design naming it (findings for the owner; none was removed):

- `GET /api/tasks` with no `box` (every task; Tally reads it).
- `GET /spot-tokens.css`: section 9 names `spot.tokens`, "the address of the tokens stylesheet",
  but section 6's list of what the desk serves does not have it.
- `spot.face(avatar)` in `/spot-client.js`.
- `agent` and `model` in `POST /api/tasks/:id/ask` (the design's body is `{ text, folder }`), and
  `agent` in `spot.agents.start`'s options.
- `me` in `config.json`.
- The desk answers 503 while it is closing (added in this review, defect 2; in `docs/plugins.md`).
- Dependencies: none outside the design's list. `@fontsource/lilita-one` and
  `@fontsource-variable/nunito` are also the desk's (for `/spot-tokens.css`).

No screen, route of the app or setting the design does not name was found. Departures the units
chose and said: `say` in `needs-permission` carries on; Claude Code's "ask" is `manual`;
`signals.dashboard` counts the latest run of each task.

## Who may see what on the hub

Checked in the code and by the hub's tests, which cover each case: a third person gets 404 for
the task and every move, an empty `GET /tasks`, 403 for its files (and for a file handed back as
proof), and no `task` event on the stream. Tokens are 32 random bytes; `people.token_hash` holds
their SHA-256 (seen in the demo's `hub.db`: 64 hex characters, equal to the hash of Ash's token,
not to the token). The invite is compared in constant time; a wrong one is 403.

## The desk

- It listens on 127.0.0.1 only (`main.ts`; seen with `ss` while the e2e ran).
- Paths: static files and plugin files refuse `..`, `%2e%2e` and links out (tested over a real
  socket); a plugin manifest's files are named from its folder (`PluginFile`); `FILE:` paths from
  an agent's report are handed back only from the run's folder or `out/` (now tested: absolute,
  `../`, a link out); attachment names now as defect 1.
- `GET /api/folders` gives the asked folder's path, its parent and the names of the folders in it.

## Agents

- After `stop`: SIGTERM, then SIGKILL after 3 s; the scripted agent's count goes to 0 (tested).
  After a run ends: Claude Code's input is closed after its last `result` and it exits; after the
  real run no `claude -p` of Spot's was left. After the desk closes: agents are stopped; with
  defect 2 fixed none is started after closing begins; with defect 3 a plugin's are stopped too.
- Timers: each is cleared or `unref`'d. `Runs.close` and `Asks.close` leave an `unref`'d 5 s
  timer pending when everything stopped sooner; it holds nothing open.
- A run cannot be started twice: two `execute` calls at once give one run and a 403 (now tested;
  the hub refuses the second `start`, and the desk now runs them one after the other). Two `say`
  calls at once never have two turns going: the second message goes into the turn the first
  began, or, when that turn has just ended, into one more turn after it (now tested).
- The hub away as a run ends: the outcome is told when it is back (now tested); a file proof as
  defect 4.

## Tests

- Homes: every unit test makes its folders with `mkdtemp`; the e2e and its demo have temporary
  homes and `HOME`. None reads or writes `~/.spot` or `~/.spot-hub`.
- Network: loopback only. A real agent: no prompt goes to one. But `GET /api/agents` runs the
  installed `claude --version` and `codex --version` (and Codex's check reads
  `~/.codex/models_cache.json`) in three desk tests and whenever the e2e opens a task box. Left
  as follow-up 4.
- Fixed waits: the `eventually` helpers poll for a state. One desk test waits 60 ms to show that
  nothing more comes after a stop, which only waiting can show; the web store's 40 ms waits for
  a frame's flush scheduled before it; the hub's 3 s is a bound on closing. None passes by
  waiting where it should wait for a state.

## Docs

`docs/guide.md` and `docs/plugins.md` say what the code does. Changed with the fixes: the 503,
proofs checked again when the hub is back, a plugin's sessions stopped when it is switched off,
and Claude Code's "edits" now tried. Left: both say the desk answers `127.0.0.1` or `localhost`;
it also answers `[::1]`.

## One whole path with a real agent

`pnpm demo --home /tmp/s7-real/spot` (real agents), a new git repository at `/tmp/s7-real/repo`,
everything by the API with curl. Bob sent Ash "Add a hello script", no prompt, The Definition of
Done "hello.sh prints hello", the proof "file". Ash ran it with `claude-code`, model `haiku`,
permission `edits`.

- The agent looked at the repository and the task's folders, wrote `hello.sh` and a copy in
  `out/` (edits are allowed in `acceptEdits`), and was refused
  `chmod +x hello.sh && ./hello.sh && … cp hello.sh "$OUT/hello.sh" …`: the run became
  `needs-permission` with that command in `denied`, and it said so in its last words.
- `permit { allow: true }`: "Allowed: Bash.", resumed with `--allowedTools Bash`; it made both
  copies executable, ran them (they print `hello`) and ended with `SPOT: done`, `SUMMARY:` and
  `FILE: …/tasks/<id>/out/hello.sh`.
- The desk uploaded it ("Handed back: hello.sh."); the run was `done` 22 s after it started,
  $0.0063, model `claude-haiku-5-5`, proof `file` met. The hub's task: `done`, events `sent`,
  `started`, `done`, the result with the proof. From Bob's desk, `GET /api/files/<id>` gave
  `#!/usr/bin/env bash` / `echo "hello"` (200, `content-disposition: inline; filename*=UTF-8''hello.sh`,
  `nosniff`, `sandbox`). Both desks' signals were 0 at the end.
- No Spot agent process was left; the demo stopped on Ctrl-C (SIGINT) and freed its ports.

Nothing in Spot failed. With "edits" the run needed a person once, as the design means it to:
running a script is not an edit.

## Checks

- `pnpm check`: Biome clean, type checks, 354 unit tests (core 171, hub 29, desk 76, web 78); the
  desk's suite three times in a row.
- `pnpm test:e2e`: 13 passed.
- `pnpm --filter @spot/web build`: built.
