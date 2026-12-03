# Follow-ups

Work found in the review of the code (unit S7, [plan/review.md](plan/review.md)) that was too
large to do safely in it, or needs the owner. Each says where and what to do.

## 1. A task the hub has `running` with no run on the desk

`Runs.execute` (`apps/desk/src/runs.ts`) tells the hub `start` and only then saves the run. The
review made closing wait for it, but `Runs.close` waits at most 5 s: if the hub's answer to
`start` takes longer while the desk closes, or is lost (the 15 s timeout after the hub did it),
the hub keeps the task `running` with no run on any desk, and nobody can move it again.

- Save the run first (state `running`, `memo.synced` false), then tell the hub; if the hub
  refuses, take the run out again (`Store` has no delete yet).
- And, to heal any such task: when the link connects (`connected` in `app.ts`), finish `stopped`
  every task sent to me that the hub has `running` and that has no run on this desk.

## 2. A hub move that fails while the link stays up

`Runs.sync` marks a run `synced: false` when a call to the hub fails, and `resync` tells it again
only when the event stream connects again (`connected` in `app.ts`). A call that fails while the
stream stays open (a 5xx, the 15 s timeout of a slow hub) is not tried again until the stream
drops, so the sender may see `running` for a run that ended. Call `resync()` from the two-minute
timer in `Runs` too (`recheckAll`'s interval), and test it with a hub that answers one `finish`
with 500.

## 3. `execute` and `say` on an older run of the same task at once

`say` on a `failed` or `stopped` run resumes its agent at once and tells the hub afterwards;
`execute` of the same task (only through the API: the inbox shows only waiting tasks) tells the
hub before it starts its agent. If `execute` reaches the hub first, the older run's agent is
already going too: two agents work on one task, and the older run's hub moves are refused. Hold
both under one lock per task (`execute:<taskId>` is already a lock key in `Runs`), or have `say`
on an ended run tell the hub `start` before it calls `begin`.

## 4. Tests start the installed `claude` and `codex`

`GET /api/agents` runs `claude --version` and `codex --version` (`agents/registry.ts`, through
each adapter's `check`), and Codex's check reads `~/.codex/models_cache.json`. Three desk tests
(`runs.test.ts` "the agents", `plugins.test.ts` "an agent a plugin registers…") and every e2e
task box do so. No prompt is sent, but the tests depend on what is installed. Give those desks
adapters with stand-in commands (`claudeCode(path)`, `codex(path)`, as `adapters.test.ts` does),
or run them with a `PATH` that has neither.

## 5. Not tried

- Codex with permission ask or edits, a resumed Codex session, and a `say` to Codex while it
  works (only against the stand-in in `adapters.test.ts`).
- A hub reached over a network, behind TLS (`docs/guide.md` says it needs one).

## 6. For the owner: what the design does not say

- The receiver cannot send back a `failed` or `stopped` task from the screens, though the move
  table allows it; the design names no control for it.
- After the desk restarts, a run's "Spot was closed while this was running…" question is a
  `note` line in the log, not the cream slip an agent's question gets.
- Added without the design naming them (keep or drop): `GET /api/tasks` with no `box`,
  `/spot-tokens.css` in section 6's list, `spot.face` in `/spot-client.js`, `agent` and `model`
  in the ask body, `agent` in `spot.agents.start`, `me` in `config.json`.
