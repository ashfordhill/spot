# Plugins and the desk API

A plugin is trusted code. It runs with your own rights, like an editor extension: it can use the
whole desk API and your agents. Add only plugins you would run yourself.

The desk's HTTP API is the plugin API: the screens use nothing a plugin cannot. This page lists the
API as it is now; how to write a plugin will be described here when the desk can load them.

## The desk API

The desk answers on `http://127.0.0.1:<SPOT_PORT>` (4510 by default), and only to requests whose
`Host` and `Origin` are this machine (`127.0.0.1` or `localhost`, any port). Bodies are JSON unless
noted; an empty body counts as none. Errors are `{ "error": string }`:

- 400: the body, query or path is not right (the message says what).
- 403: the hub refused the move (not yours, or not allowed in the task's status), or the request
  came from a page that is not on this machine.
- 404: no such task, run, file or route.
- 409: `{ "error": "not joined" }` from the me, tasks, files and ask routes before the desk has
  joined a hub; `already joined` from `POST /api/join` after; a name that is taken; a run move
  its state does not allow (below); a question while the last is still being answered.
- 502: the hub cannot be reached, or did not answer in time.

Other answers from the hub (401, 413) are passed on as they came.

| Route | Body | Returns |
| --- | --- | --- |
| `GET /api/state` | | `{ me: Person \| null, hub: { url: string \| null, connected: boolean }, people: Person[], signals: { inbox, dashboard, sent } }` |
| `POST /api/join` | `{ hubUrl, invite, name, avatar? }` | the state |
| `PATCH /api/me` | `{ name?, avatar? }` | `Person` |
| `GET /api/tasks?box=inbox` | | tasks sent to me that are `waiting`, oldest first |
| `GET /api/tasks?box=sent` | | tasks I sent, except `withdrawn`, newest first |
| `GET /api/tasks` | | every task I sent or received, newest first |
| `GET /api/tasks/:id` | | `Task` |
| `POST /api/tasks` | `{ to, title, prompt?, done, fileIds? }` | `Task` |
| `POST /api/tasks/:id/revise` | `{ title, prompt?, done, fileIds? }` | `Task` |
| `POST /api/tasks/:id/withdraw` | | `Task` |
| `POST /api/tasks/:id/reject` | `{ reason }` | `Task` |
| `POST /api/files?name=<name>` | raw bytes (any content type, at most 25 MB) | `FileRef`, from the hub |
| `GET /api/files/:id` | | the bytes, with the hub's content type |
| `POST /api/tasks/:id/execute` | `{ prompt, folder, agent?, model?, permission? }` | `Run`: the task runs (below) |
| `GET /api/runs` | | `Run[]`, newest first |
| `GET /api/runs/:id` | | `Run` |
| `GET /api/runs/:id/log?after=<seq>` | | `LogLine[]` with `seq` above `after` (default 0), in order |
| `POST /api/runs/:id/say` | `{ text }` | 204 |
| `POST /api/runs/:id/stop` | | `Run` |
| `POST /api/runs/:id/permit` | `{ allow: boolean }` | `Run` |
| `POST /api/runs/:id/check` | | `Run`: the proofs checked again now |
| `POST /api/runs/:id/done` | | `Run`: declared done by hand |
| `GET /api/tasks/:id/ask` | | `AskLine[]`, in order |
| `POST /api/tasks/:id/ask` | `{ text, folder, agent?, model? }` | 204; the answer arrives as `ask` events |
| `GET /api/agents` | | `{ id, name, ok, version, reason, models }[]` |
| `GET /api/settings` | | `Settings` |
| `PATCH /api/settings` | part of `Settings` | `Settings` |
| `GET /api/folders?under=<path>` | | `{ path, parent, folders }` |
| `GET /api/events` | | server-sent events (below) |

The shapes (`Person`, `Task`, `FileRef`, `Settings`, …) are in section 4 and 6 of
[plan/design.md](plan/design.md) and, as zod schemas, in `packages/core/src/schemas.ts`.

Notes:

- `signals`: `inbox` is the waiting tasks sent to me; `sent` is the tasks I sent that came back
  (`rejected`); `dashboard` is my runs that need me.
- Tasks are kept in the desk's memory and follow the hub's event stream, so the boxes answer at
  once, and from what the desk last knew while the hub cannot be reached.
- `POST /api/join`: `hubUrl` is `http://` or `https://`; a trailing slash is dropped. `avatar` may
  be left out: the hub draws a face from the name.
- `PATCH /api/settings` takes any of `agent`, `model` (a name, or null for the agent's default),
  `permission` (`ask`, `edits`, `full`), `folders` and `plugins`. Any other key is refused (400).
  Each folder must be an absolute path to a folder that exists (400 otherwise); repeats are dropped.
- `GET /api/folders`: `under` defaults to the home folder; a relative path is read from the home
  folder. `folders` holds names (not paths) of the folders inside it, sorted by name, without files
  and without names that begin with a dot. `parent` is null at the top. A path that is not a
  folder is 400.

### Runs

A run is one execution of a task by my agent, in a folder on this machine (design section 7).
Its `state` is `running`, `needs-input` (its `question` says what the agent wants),
`needs-permission` (its `denied` lists what the agent was refused), `needs-proof` (its `proofs`
show which are missing), `done`, `failed` (its `error` says why) or `stopped`.

- `execute` runs a task sent to me that is `waiting`, `failed` or `stopped` (403 otherwise).
  `folder` is an absolute path to a folder that exists (400 otherwise). `agent`, `model` (null:
  the agent's own default) and `permission` (`ask`, `edits`, `full`) default to the settings'. An
  agent that is unknown or not installed is 400. The attachments are put in
  `<SPOT_HOME>/tasks/<task id>/in/`, files to hand back go in `…/out/`, the hub is told the task
  started with `prompt` (the task's `runPrompt`), and the agent starts.
- `say` while the agent works passes the text on to it; on a run that is `needs-input`,
  `needs-permission`, `needs-proof`, `failed` or `stopped` it carries the agent's session on
  with the text, and the run is `running` again. 409 on a `done` run, and on a failed or stopped
  run when a later run of the task exists.
- `stop` ends the agent at once (409 when the run has ended already).
- `permit` answers a refusal: `allow: true` starts the agent again with the refused tools
  allowed, `false` tells it the tool was refused. 409 unless the run is `needs-permission`.
- `check` looks at the proofs again (409 unless `needs-proof`); the desk also does so every two
  minutes. `done` declares the run done with the proofs it has (409 unless `needs-proof` or
  `needs-input`).
- The hub is told each change: the task's `needs` while the run waits for me, and its outcome,
  summary, proofs, cost and model when it ends. `say`, `stop`, `permit`, `check` and `done` answer
  once the hub has been told (or could not be: the run's log then has an `error` line, and the
  desk tells it again when its link with the hub is back).
- Log lines (`LogLine`): `agent` (its words), `tool` (a tool and what it was given, one line),
  `me` (what I said), `note` (what Spot did: allowed, refused, handed back, stopped), `ask` (the
  agent's question), `error`.
- When the desk starts and finds a run marked `running`, its agent is gone: the run becomes
  `needs-input` with the question "Spot was closed while this was running. Say something to
  carry on."
- `signals.dashboard` counts the latest run of each task that is in a `needs-*` state, or
  `failed` (unless the task has since been sent back).

### Asking my agent

`POST /api/tasks/:id/ask` runs my agent (the settings' one, or `agent`) with permission "read" in
`folder`: it may look but changes nothing. The first question goes with the task; later ones carry
the same session on, while the agent and the folder stay the same. Lines (`AskLine`) are kept
with the task: `me` (the question), then `agent` (the answer, `open` while it is being written).
409 while an answer is being written.

### Agents

`GET /api/agents` lists `claude-code` (Claude Code) and `codex` (Codex), with `ok: false` and a
`reason` when one is not installed, and the scripted agent `fake` when the desk was started with
`SPOT_FAKE_AGENT=1`. `models` are the names its model can be set to.

### Events

`GET /api/events` is a stream of server-sent events. Each has a name and JSON data; a comment line
comes every 25 s to keep it open.

| Event | Data | When |
| --- | --- | --- |
| `state` | the state, as `GET /api/state` | when anything in it changed: me, people, the hub's link, a signal |
| `task` | the `Task` | when one of my tasks arrived or changed |
| `run` | the `Run` | when a run started or changed |
| `log` | `{ runId, line }` | when a line was added to a run's log |
| `ask` | `{ taskId, line }` | when an ask line was added, or its text grew |
