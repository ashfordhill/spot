# Plugins and the desk API

A plugin is trusted code. It runs with your own rights, like an editor extension: it can use the
whole desk API and your agents, read and write your files, and start programs. There is no
sandbox. Add only plugins you would run yourself.

The desk's HTTP API is the plugin API: the screens use nothing a plugin cannot. This page says
what a plugin is, then lists the API, then walks through the example, `plugins/tally`.

## A plugin

A plugin is a folder with a `spot-plugin.json`:

```json
{ "id": "tally", "name": "Tally", "version": "0.1.0",
  "icon": "icon.svg", "view": "view/index.html", "main": "main.js" }
```

- `id`: lowercase letters, digits and dashes. Its routes and files are under `/plugins/<id>/`.
- `name`, `version`: shown in Settings.
- `icon`, `view`, `main`: files of the plugin, named from its folder (none may lead out of it).
  Each may be left out.

The desk finds plugins in two places: every folder in `<SPOT_HOME>/plugins/` (looked at when the
desk starts), and every folder added by its path (Settings, or `POST /api/plugins`), kept in
`Settings.plugins`. They are listed in that order: the plugins folder's by name, then the added
ones as they were added.

- A plugin is on when it is found or added. Switching it off (Settings, or
  `PATCH /api/plugins/:id`) is kept in `Settings.plugins`, so it stays off when the desk starts
  again.
- A plugin added by its path can be removed (`DELETE /api/plugins/:id`). One in the plugins folder
  can only be switched off; take its folder out of `<SPOT_HOME>/plugins/` to remove it.
- An id belongs to the first plugin listed with it. Another plugin with the same id is listed with
  the error "another plugin has this id" and is not loaded. `PATCH` and the plugin's routes and
  files go to the first; `DELETE` removes the last one listed that was added by its path, so a
  second copy goes before the first.
- A plugin that cannot be read (no `spot-plugin.json`, not JSON, a field that is not right, a file
  that is not there) or whose `main` throws while loading is listed with its error, in red in
  Settings, and does not stop the desk. Switching it off and on again gives it another try.
- A plugin's files are served at `/plugins/<id>/<file>`: `/plugins/tally/view/index.html`,
  `/plugins/tally/icon.svg`. A path that leads out of the folder (`..`, or a link to a file
  outside it) is refused with 403.

### The two halves

**`view`**: a page. The plugin gets a tile on the rail (its `icon`, or a puzzle piece when it has
none) below Inbox, Dashboard and Sent, and a screen at `#/plugin/<id>`: the page in a frame that
fills the main area. The page is served by the desk, from the desk's own address, so it can call
the whole desk API with `fetch`, or through `/spot-client.js` (below). Link `/spot-tokens.css` to
look like Spot: it holds Spot's colours, shapes, `.sticker`, `.well`, `.press` and type, in both
themes, with the dark theme's title and body fonts (Space Grotesk, IBM Plex Sans) inside it. The tile shows while the plugin is on and has no
error.

**The theme.** Spot has two themes, dark (the default) and light, set by `data-theme` on `<html>`
and read by the tokens: `var(--card)`, `var(--text)` and the rest are each theme's own. A plugin's
page follows the person's choice: the plugin screen puts the same `data-theme` on the page's
`<html>` when the page loads and whenever the person changes the theme in Settings, and importing
`/spot-client.js` does the same from inside the page (the theme is kept in localStorage
`spot.theme`, which the page shares; anything but `"light"` is dark), so a page opened on its own
follows too. Read colours from the tokens and the page is right in both; rules that only one theme
needs go under `[data-theme="dark"]` or `[data-theme="light"]`, as Tally's do.

**`main`**: an ES module the desk imports when it starts and when the plugin is switched on. It
exports `activate(spot)`, which may be async (the desk waits up to 10 s for it), and may export
`deactivate()`, called when the plugin is switched off, removed, or the desk stops (5 s). After
`deactivate`, the desk takes away every route, listener and agent the plugin added, and stops the
agent sessions it started that are still going. The module is imported afresh each time it is
switched on, so a changed `main` is used without restarting the desk (modules it imports itself
are not).

### The `spot` object

What `activate(spot)` is given:

| Member | What |
| --- | --- |
| `spot.api(method, path, body?)` | The desk API, called in-process through the same route handlers as HTTP: `await spot.api("GET", "/api/state")`. It gives the JSON answer (nothing for 204, a `Buffer` for bytes), and throws an `Error` with the desk's message and `status` when the desk refuses. `body` is sent as JSON, or as it is when it is a `Buffer` or `Uint8Array` (for `POST /api/files`). `/api/events` cannot be called: use `spot.on`. |
| `spot.on(event, fn)` | `fn(data)` for each event of that name: the same events the screens get (below). Returns a function that stops it. |
| `spot.agents.list()` | The agent adapters (design section 7): `{ id, name, check(), models(), start(options) }`. |
| `spot.agents.start(options)` | Starts an agent and gives its `AgentSession` (`events`, `send(text)`, `stop()`). `options` are the adapter's `StartOptions` with `cwd` and `prompt` required; `agent` (default: the settings' agent), `permission` (the settings'), `model` (the settings' for the settings' agent, else the agent's own), `extraDirs` (`[]`), `resume` (null) and `allow` (`[]`) may be left out. |
| `spot.agents.register(adapter)` | Adds an agent of the plugin's own. It shows in `GET /api/agents` and in Settings, and runs tasks like any other. One with the id of another takes its place until the plugin is switched off. |
| `spot.route(method, path, handler)` | Adds a route at `/plugins/<id>/api/<path>`. A part of the path written `:name` matches any one part and is given in `request.params.name`. The handler gets Fastify's `request` and `reply`; what it returns is the answer (an object as JSON; nothing as 204). An error it throws answers `{ error }` with the error's `statusCode` (500 when it has none). |
| `spot.home` | `<SPOT_HOME>/plugin-data/<id>`: a folder of the plugin's own for its data. It is made before `activate`. |
| `spot.log(text)` | A line in the desk's output, as `[<id>] text`. |

### `/spot-client.js`

A small module the desk serves for a plugin's page:

```html
<link rel="stylesheet" href="/spot-tokens.css">
<script type="module">
  import { spot } from "/spot-client.js";
  const state = await spot.get("/api/state");
  const stop = spot.on("task", (task) => console.log(task.title));
</script>
```

| Member | What |
| --- | --- |
| `spot.get(path)`, `spot.del(path)` | GET and DELETE. |
| `spot.post(path, body)`, `spot.patch(path, body)` | POST and PATCH with a JSON body. |
| `spot.on(event, fn)` | Follows the desk's event stream; `fn(data)` for each event of that name. Returns a function that stops it (the stream closes with the last one). |
| `spot.tokens` | The address of the tokens stylesheet, `/spot-tokens.css`. |
| (on import) | Puts the person's theme on the page's `<html data-theme>` and follows a change (above). |
| `spot.face(avatar)` | A person's face, drawn as the screens draw it (a flat portrait, head and shoulders): the inside of a 40×40 `<svg>`. Put it in an `<svg viewBox="0 0 40 40">` that fills a circle of `var(--<avatar.colour>)` with `overflow: hidden`: the circle cuts the shoulders. |

Each request answers the desk's JSON (nothing for 204, a `Blob` for bytes) and throws an `Error`
with the desk's message and `status` when the desk refuses.

## The desk API

The desk answers on `http://127.0.0.1:<SPOT_PORT>` (4510 by default), and only to requests whose
`Host` and `Origin` are this machine (`127.0.0.1` or `localhost`, any port). Bodies are JSON unless
noted; an empty body counts as none. Errors are `{ "error": string }`:

- 400: the body, query or path is not right (the message says what).
- 403: the hub refused the move (not yours, or not allowed in the task's status; a send-back of a
  task of my own; a sign-off or return by anyone but the sender, or of a task not in review) or a
  receipt (not one of its two people), the request
  came from a page that is not on this machine, a plugin's file path leads out of its folder, or
  a plugin of the plugins folder was to be removed.
- 404: no such task, run, file or route; a task with no receipt yet (no run of it has ended).
- 409: `{ "error": "not joined" }` from the me, tasks, files and ask routes before the desk has
  joined a hub; `already joined` from `POST /api/join` after; a name that is taken; a run move
  its state does not allow (below); a question while the last is still being answered; a plugin
  folder that is listed already; a note on a task whose run has not ended; a run, pass or done by
  hand of a task whose Definition of Done is empty (unit S19; passed on from the hub).
- 422 (unit S22): no artifact holds: a run accepted (`POST /api/runs/:id/done`) with none, or a
  file given there that is not at the hub; the hub's answer to a finish as done with none.
- 502: the hub cannot be reached, or did not answer in time.
- 503: the desk is closing: `execute` and `ask` start no agent then.

Other answers from the hub (401, 413) are passed on as they came.

**Seed mode** (unit S23) is for the demo's examples alone: a desk (and a hub) started with
`SPOT_SEED=1`, which only `pnpm demo` sets. Then a request may carry the header
`x-spot-at: <ISO time>`: the desk uses it as "now" for what that request does (a run's start and
end, its inputs and log lines, and every move it passes on to the hub, which stamps the task with
it); a time that is not one is a 400. And `execute` may carry `pretend: { workMs, tokensIn,
tokensOut, costUsd }` for the scripted agent, recorded in place of what the run measures, with its
log lines and inputs spread between its start and its end. Without seed mode the header is ignored
and `pretend` is a 400. A plugin has no use for either.

| Route | Body | Returns |
| --- | --- | --- |
| `GET /api/state` | | `{ me: Person \| null, hub: { url: string \| null, connected: boolean }, people: Person[], signals: { inbox }, handled: Handled[] }` (unit S26: `inbox` alone) |
| `POST /api/join` | `{ hubUrl, invite, name, avatar? }` | the state |
| `PATCH /api/me` | `{ name?, avatar? }` | `Person` |
| `GET /api/tasks?box=inbox` | | tasks sent to me that are `waiting`, oldest first |
| `GET /api/tasks?box=sent` | | tasks I sent to someone else, except `withdrawn`, newest first (a task of my own is in the inbox only) |
| `GET /api/tasks` | | every task I sent or received, newest first |
| `GET /api/tasks/:id` | | `Task` |
| `POST /api/tasks` | `{ to, title, prompt?, done, fileIds?, review? }` | `Task`; `review` (unit S22) is "Review before done", false when left out and on a task to myself |
| `POST /api/tasks/:id/revise` | `{ title, prompt?, done, fileIds?, review? }` | `Task`; `review` left out keeps the task's own |
| `POST /api/tasks/:id/withdraw` | | `Task` |
| `POST /api/tasks/:id/reject` | `{ reason }` | `Task`; the desk keeps a `Handled` of it |
| `PUT /api/tasks/:id/note` | `{ note }` | `Task`: the receiver's one line on the result, once the run has ended |
| `GET /api/tasks/:id/receipt` | | `Receipt`: the receipt as data (below), once a run of the task has ended |
| `POST /api/tasks/:id/pass` | `{ to }` | `Task`: passed on to someone else while it waits; no longer mine; the desk keeps a `Handled` of it |
| `POST /api/tasks/:id/done-by-hand` | `{ summary, link?, fileId?, email? }` | `Task`: done by hand while it waits, with a link, a file or an email (unit S26: `{ to, subject? }`) as its artifact; the desk keeps a `Handled` of it (unit S19) |
| `POST /api/tasks/:id/sign-off` | | `Task`: the sender signs off work in review; it is done (unit S22) |
| `POST /api/tasks/:id/return` | `{ reason }` | `Task`: the sender sends work in review back with what should change (unit S22) |
| `GET /api/handled` | | `Handled[]`: the tasks I sent back, passed on or did by hand, newest first |
| `POST /api/files?name=<name>` | raw bytes (any content type, at most 25 MB) | `FileRef`, from the hub |
| `GET /api/files/:id` | | the bytes, with the hub's content type |
| `POST /api/tasks/:id/execute` | `{ prompt, folder, agent?, model?, permission?, pretend? }` | `Run`: the task runs (below; `pretend` in seed mode only) |
| `GET /api/runs` | | `Run[]`, newest first |
| `GET /api/runs/:id` | | `Run` |
| `GET /api/runs/:id/log?after=<seq>` | | `LogLine[]` with `seq` above `after` (default 0), in order |
| `POST /api/runs/:id/say` | `{ text }` | 204 |
| `POST /api/runs/:id/stop` | | `Run` |
| `POST /api/runs/:id/permit` | `{ allow: boolean }` | `Run` |
| `POST /api/runs/:id/check` | | `Run`: the artifacts checked again now |
| `POST /api/runs/:id/done` | `{ link?, fileId?, email? }` (or none) | `Run`: accepted (unit S22: "Accept"), with the link or file given counted among its artifacts (a file I uploaded: 422 for another, S25) |
| `GET /api/tasks/:id/ask` | | `AskLine[]`, in order |
| `POST /api/tasks/:id/ask` | `{ text, folder, agent?, model? }` | 204; the answer arrives as `ask` events |
| `GET /api/agents` | | `{ id, name, ok, version, reason, models }[]` |
| `PUT /api/agents/fake/delay` | `{ ms }` (0 to 60,000, or null) | 204: the scripted agent's time between its lines from now on; null puts back its own (unit S18: the demo's seeding runs its examples quickly with it, then gives the desk back its pace). 404 when the desk has no scripted agent |
| `GET /api/settings` | | `Settings` |
| `PATCH /api/settings` | part of `Settings` | `Settings` |
| `GET /api/folders?under=<path>` | | `{ path, parent, folders }` |
| `GET /api/plugins` | | `PluginInfo[]`, in the order they are listed |
| `POST /api/plugins` | `{ path }` | `PluginInfo`: the plugin in that folder, added and loaded |
| `PATCH /api/plugins/:id` | `{ enabled }` | `PluginInfo`: switched on or off |
| `DELETE /api/plugins/:id` | | 204: an added plugin removed |
| `GET /api/events` | | server-sent events (below) |
| `GET /spot-client.js` | | the module above |
| `GET /spot-tokens.css` | | Spot's tokens, both themes, and the dark theme's title and body fonts |
| `GET /plugins/<id>/<file>` | | one of the plugin's files |
| `/plugins/<id>/api/<path>` | | the plugin's own routes, while it is on |

The shapes (`Person`, `Task`, `FileRef`, `Settings`, `PluginInfo`, …) are in section 4 and 6 of
[plan/design.md](plan/design.md) and, as zod schemas, in `packages/core/src/schemas.ts`. The
manifest is `PluginManifest` there.

Notes:

- `signals` (unit S26: `{ inbox }` alone; S21 to S25 also had `dashboard` and `sent`) counts my
  todo set, everything that needs me (`todo` in `packages/core/src/todo.ts`, the one rule the
  screens use too): `inbox` is the whole set, both of the Inbox's columns, the menu's one count.
  The set's groups (`TODO_COLUMNS`): "Requests": "New", the tasks `waiting` sent to me (my own
  among them); "Review", the tasks I sent that wait for my sign-off (`in-review`, unit S22);
  "Sent back", the tasks I sent that came back (`rejected`; a task of my own never does either).
  "Stopped or failed": "Stopped", the latest run of each task that is `needs-input`,
  `needs-permission`, `needs-proof` or `stopped` while its task is still with me (running or
  stopped, sent to me); "Failed", the same for one that `failed`.
- An artifact always (unit S22). What the screens call an artifact is a `Proof` here, as in the
  stored data and the routes (`proofs`, `needs-proof`). No task becomes done, or goes to review,
  without at least one that holds: a link (`http://` or `https://`; its form alone is checked,
  never fetched), a file at the hub, a pull request, or an email (unit S26). When `done.proofs`
  names kinds, each must hold; when it names none, any one will do. The hub answers a finish as
  done with none 422 ("Hand back an artifact first: a link, a file, a pull request or an email that
  shows the work."), whoever sends it.
- An email (unit S26) is the kind `"email"`: a statement that it was sent, `{ kind: "email", value:
  <who it went to>, subject?: <its subject>, ok }`. Who is one line of 1..200 characters, the
  subject one line of up to 200 and may be left out. Spot sends no mail and does not check it: it
  holds (`ok` true) when it says who, and the screens show it "not checked". An agent reports one
  with a line `EMAIL: <who it went to> | <its subject>` after `SPOT: done` (the run's prompt asks
  for it when the task does); a person gives one as `email: { to, subject? }` to `done-by-hand` or
  to a run's `done`.
- Review before done (unit S22). A task sent with `review: true` (to someone else; a task of my own
  never has it) becomes `in-review`, not `done`, when its run ends with its artifacts holding or it
  is done by hand, its `result` set as for done. Only the sender moves it then: `sign-off` (it is
  `done`; event `signed-off`) or `return` with `reason` (1..2000 characters, 400 otherwise; event
  `returned` with the reason as text). Returned, a task a run did is `running` with `needs`
  "input", and the receiver's desk puts that run into `needs-input` with the question "<sender's
  name> wants changes: <reason>" (it carries the same session on when told something; a desk that
  was closed does this when it starts); a task done by hand is `waiting` again, in the receiver's
  inbox. Both are 403 for anyone but the sender, and for a task that is not `in-review`. Nothing
  else can be done to a task in review: no pass, withdraw, send-back, run or note. A plugin signs
  off with `spot.api("POST", "/api/tasks/<id>/sign-off")`.
- A task of my own (unit S19): `POST /api/tasks` with `to` my own id. It is in my inbox and not on
  Sent. Its `done.text` may be "" while it waits; it is needed (409, from the hub) before it is run
  (`execute`) or passed on, and I write it with `revise` (I am its sender). There is no send-back
  (`reject` is 403): `withdraw` removes it. Passed on, it is an ordinary task from me, `via` [].
  A task sent or revised to someone else with an empty `done.text` is 400.
- Tasks are kept in the desk's memory and follow the hub's event stream, so the boxes answer at
  once, and from what the desk last knew while the hub cannot be reached.
- `POST /api/join`: `hubUrl` is `http://` or `https://`; a trailing slash is dropped. `avatar` may
  be left out: the hub draws a face from the name.
- `PATCH /api/settings` takes any of `agent`, `model` (a name, or null for the agent's default),
  `permission` (`ask`, `edits`, `full`), `folders` and `plugins`. Any other key is refused (400).
  Each folder must be an absolute path to a folder that exists (400 otherwise); repeats are dropped.
  Each plugin's `path` must be absolute (400 otherwise); the plugins are loaded, switched and
  dropped to match at once, as the plugins routes do.
- `PUT /api/tasks/:id/note`: the person a task was sent to writes the sender one line (200
  characters at most, no line break; "" takes it away) once the task is `done`, `failed` or
  `stopped` (not while it is in review). It is kept as the task's `result.note`, and both desks hear the task again. 403 for
  the sender, 409 in any other status (passed on from the hub).
- `POST /api/tasks/:id/pass`: the person a waiting task is with hands it to someone else on the
  hub (`to`: a person's id, not mine, not the task's sender). It stays the sender's task and stays
  `waiting`; `to` becomes the new person, I am added to the end of its `via` (who passed it on,
  oldest first) and an event `passed` is added (`text`: the new person's id). What a run of mine left
  on it before (a run that failed, then was sent back and revised) stays mine: its `result` (with my
  note and the files I handed back), `runPrompt` and `costUsd` become null. The sender's desk, the
  new receiver's and mine all hear the task; mine then lets it go (it leaves `GET /api/tasks`, and
  `GET /api/tasks/:id` is 404), as do its attachments. 403 for the sender, 409 when it is not
  `waiting`, 400 for a `to` that is me, the sender or nobody on the hub (passed on from the hub).
  The same person may get it again later. A plugin passes a task with
  `spot.api("POST", "/api/tasks/<id>/pass", { to })`.
- `POST /api/tasks/:id/done-by-hand` (unit S19): the person a waiting task is with finishes it
  without running it. `summary` (0..2000 characters, may be left out) says what was done; exactly
  one of `link` (an `http://` or `https://` address), `fileId` (a file uploaded first with
  `POST /api/files`) and `email` (unit S26: `{ to, subject? }`) is the artifact that shows it (400
  for none, more than one ("Give one artifact: a link, a file or an email, not more."), or one that
  is not good).
  The task becomes `done` (`in-review` when it has `review`, unit S22) with `result.byHand` true,
  the artifact as its one entry in `proofs` (held; a file
  with its name; an email with who it went to as `value` and its `subject` when given), `agent` "", no model, no usage, no cost, `startedAt` and `endedAt` now, and an
  event `done` with text "". 403 for the sender, 409 when it is not `waiting` or its Definition of
  Done is empty (but a task of my own may be done by hand without one), passed on from the hub. A
  plugin uses `spot.api("POST", "/api/tasks/<id>/done-by-hand", { summary, link })`.
- `GET /api/handled` (unit S16): the desk's own record of each task I sent back, passed on or did
  by hand (S19), so it can still be shown once the hub no longer lets me read it: `{ taskId, title,
  from, what, to, reason, summary, artifact, at }`, where `from` is the task's sender, `what` is
  `"sent-back"`, `"forwarded"` or `"by-hand"`, `to` is who I passed it to (null otherwise),
  `reason` my reason (null but for a send-back), `summary` and `artifact` what I did and the
  artifact (a `Proof`; both null but for one done by hand) and `at` when I did it. Newest first;
  one for each task (a later send-back or pass of the same task takes the place of the first). A
  record is made when the hub answers my `reject`, `pass` or `done-by-hand` through this desk (a
  pass of a task of my own makes none: it is on Sent), and goes when the task comes back into my
  inbox (revised and sent again, or passed back to me). The same list is the state's `handled`, so a `state` event tells of each change. Kept in
  `desk.db`; a desk from before has none. A plugin reads it with `spot.api("GET", "/api/handled")`.
- A task's `result` is set when its run ends, whatever the ending: `summary` (the agent's, for
  `done`; "" otherwise), `proofs` (as far as they were checked; a file handed back has its `name`),
  `costUsd`, `model`, `usage` (below), `agent` (the agent's name as shown, "Claude Code"),
  `startedAt`, `endedAt`, `note`, and (unit S17) `inputs` and `inputsCut`: what the receiver gave
  the agent during the run (below), and (unit S19) `byHand`: true when it was done by hand, false
  for a run's (and for a result kept before). The sender and the person the task is with read it; a
  pass clears it, its inputs with it.
- `GET /api/tasks/:id/receipt` (unit S17): the receipt as data, for the sender and the person the
  task is with (403 for anyone else, from the hub), once a run of the task has ended (404 before).
  The desk asks the hub, once the hub has been told how this desk's run of the task ended; the
  receiver's desk answers from its own run when the hub cannot be reached (the sender's gives the
  502). It is the hub's `GET /tasks/:id/receipt`, the same for both people:

  ```json
  {
    "task": { "id": "5a5b…", "title": "Tag the 2.8 release", "from": "6f15…", "to": "f2ab…",
              "via": [], "done": { "text": "The release is tagged and pushed.", "proofs": [] } },
    "status": "done",
    "startedAt": "2026-12-03T19:51:00.000Z",
    "endedAt": "2026-12-03T20:05:00.000Z",
    "prompts": {
      "sent": { "at": "2026-12-03T19:40:00.000Z", "by": "6f15…", "text": "Tag the 2.8 release." },
      "run": { "at": "2026-12-03T19:51:00.000Z", "by": "f2ab…",
               "text": "Tag the 2.8 release from main, then push the tag." }
    },
    "inputs": [
      { "at": "2026-12-03T19:55:00.000Z", "by": "f2ab…", "kind": "answer",
        "text": "Use main.", "about": "Which branch should I use?" },
      { "at": "2026-12-03T19:58:00.000Z", "by": "f2ab…", "kind": "message",
        "text": "Sign the tag.", "about": null },
      { "at": "2026-12-03T20:01:00.000Z", "by": "f2ab…", "kind": "allow",
        "text": "", "about": "Bash git push origin v2.8.0" }
    ],
    "inputsCut": false,
    "agent": "Claude Code",
    "model": "claude-haiku-5-5",
    "usage": { "workMs": 72000, "turns": 3, "tokensIn": 48210, "tokensOut": 2115 },
    "costUsd": 0.06,
    "proofs": [],
    "files": [],
    "summary": "Tagged v2.8.0 on main and pushed it.",
    "note": "Signed with the release key.",
    "byHand": false,
    "sentBack": 0,
    "returned": 0,
    "followUps": 3
  }
  ```

  `status` is how the run ended (`done`, `failed`, `stopped`; work in review is `done`). `prompts.sent` is the task's prompt
  as the sender last sent it (by the sender, at the last `sent` or `revised` event); `prompts.run`
  is the prompt the receiver ran (`runPrompt`, by the receiver, when the run started), or null when
  the task was done by hand (unit S19). `inputs` are in order (below); `files` are the files handed
  back (`FileRef`); the rest is the result's. The counts (unit S19): `sentBack` is how many times
  the task was sent back (its `rejected` events), `returned` (unit S22) how many times its sender
  returned the work for changes (its `returned` events), `followUps` the inputs of the last run but
  `stop`.
  `byHand` is the result's. The schema is `Receipt` in `packages/core/src/receipt.ts`.
- `GET /api/folders`: `under` defaults to the home folder; a relative path is read from the home
  folder. `folders` holds names (not paths) of the folders inside it, sorted by name, without files
  and without names that begin with a dot. `parent` is null at the top. A path that is not a
  folder is 400.

### Runs

A run is one execution of a task by my agent, in a folder on this machine (design section 7).
Its `state` is `running`, `needs-input` (its `question` says what the agent wants),
`needs-permission` (its `denied` lists what the agent was refused), `needs-proof` (waiting for an
artifact: its `proofs` show which are missing), `done`, `failed` (its `error` says why) or `stopped`.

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
- `check` looks at the artifacts again (409 unless `needs-proof`); the desk also does so every
  two minutes, and when its link with the hub is back (a file that could not be handed back while
  the hub was away is handed back then). A run counts what its agent's report names beyond the
  kinds asked for too (a pull request that is not closed, the files, a link, an email), when they
  hold.
- `done` accepts the run (unit S22: "Accept"; 409 unless `needs-proof` or `needs-input`). The body
  may give one artifact: `link` (http or https), `fileId` (a file uploaded first with `POST
  /api/files`; 422 when it is not at the hub) or `email` (unit S26: `{ to, subject? }`, held, not
  checked); not more than one (400). It takes the place of any artifact
  of its kind that had not held. With at least one artifact then holding, the run is `done` with
  them (a kind asked for that still does not hold is accepted so); with none, 422 and the run waits
  as it was.
- A run's `usage` is what it measured: `workMs`, the time the agent spent working (each turn from
  the moment the desk handed it over until it ended or was stopped, added up; time waiting for me
  is not in it), `turns` (the turns handed to the agent), and `tokensIn` and `tokensOut`, the
  agent's totals for the run (null when it reports none; Codex gives no cost but does give
  tokens).
- The hub is told each change: the task's `needs` while the run waits for me, and its outcome,
  summary, proofs, cost, model, usage, the agent's name, the times and the inputs when it ends
  (done, failed or stopped). `say`, `stop`, `permit`, `check` and `done` answer
  once the hub has been told (or could not be: the run's log then has an `error` line, and the
  desk tells it again when its link with the hub is back).
- A run's `inputs` (unit S17) are what I gave the agent during it, in order, each `{ at, by, kind,
  text, about }` (`by`: me): `message` (what I said while it worked, or to start a failed or
  stopped run again; `about` null), `answer` (what I said while it waited for input; `about` is
  its question, whole), `allow` and `refuse` (`text` ""; `about` what was asked for, one line for
  each thing: the tool and its input), `by-hand` (accepted; `text` ""; `about` the link or the
  file's name given, else the kinds asked for that had not held, one a line, or null), `stop` (`text` "", `about` null). `text` and `about` keep
  20,000 characters at most (longer is cut, with " …" at the end); a run keeps 500 inputs at most
  (later ones are dropped, and the result says `inputsCut: true`). A run started again after it
  failed or was stopped keeps its inputs and adds to them. The agent's own words are not kept
  there (they stay in the log), nor is the first prompt (it is the task's `runPrompt`). The hub
  gets them with the result whenever the run ends. Runs kept before read as [].
- Log lines (`LogLine`): `agent` (its words), `tool` (a tool and what it was given, one line),
  `out` (what that tool gave back, under it: a line or a few; unit S18, so far only the scripted
  agent's acted way gives them), `me` (what I said), `note` (what Spot did: allowed, refused,
  handed back, stopped), `ask` (the agent's question), `error`.
- When the desk starts and finds a run marked `running`, its agent is gone: the run becomes
  `needs-input` with the question "Spot was closed while this was running. Say something to
  carry on."
- A run's `since` (unit S21) is when it came to its `state` (the inbox's "Since"); a run kept
  before reads its `endedAt`, else its `startedAt`.
- `signals.inbox` counts, among the rest, the latest run of each task that is in a `needs-*`
  state, `failed` or `stopped` (unit S21; the Inbox's right column since S26) while its task still
  stands with me (not once it has been sent back, revised, withdrawn or passed on).

### Asking my agent

`POST /api/tasks/:id/ask` runs my agent (the settings' one, or `agent`) with permission "read" in
`folder`: it may look but changes nothing. The first question goes with the task; later ones carry
the same session on, while the agent and the folder stay the same. Lines (`AskLine`) are kept
with the task: `me` (the question), then `agent` (the answer, `open` while it is being written).
409 while an answer is being written.

### Agents

`GET /api/agents` lists `claude-code` (Claude Code) and `codex` (Codex), with `ok: false` and a
`reason` when one is not installed, the agents plugins registered, and last the scripted agent
`fake`, named "Demo agent" (unit S21), when the desk was started with `SPOT_SCRIPTED_AGENT=1` or
`SPOT_FAKE_AGENT=1`. `models` are the names its model can be set to.

### Plugins

`PluginInfo` is `{ id, name, version, path, enabled, icon, view, error }`: `icon` and `view` are
addresses under `/plugins/<id>/` (null when the plugin has none, or cannot be read), `error` says
why it is not loaded (null when it is, or is only switched off).

- `POST /api/plugins` takes the folder's absolute path. 400 when it is not absolute or not a
  folder; 409 when that folder is listed already. A folder whose manifest is wrong is still added
  and listed with its error.
- `PATCH /api/plugins/:id` switches the plugin with that id on or off; 404 when there is none.
- `DELETE /api/plugins/:id` removes an added plugin with that id; 403 for one in the plugins
  folder, 404 when there is none.

### Events

`GET /api/events` is a stream of server-sent events. Each has a name and JSON data; a comment line
comes every 25 s to keep it open.

| Event | Data | When |
| --- | --- | --- |
| `state` | the state, as `GET /api/state` | when anything in it changed: me, people, the hub's link, a signal, the tasks I handled |
| `task` | the `Task` | when one of my tasks arrived or changed, or left me (passed on: its `to` is someone else) |
| `run` | the `Run` | when a run started or changed |
| `log` | `{ runId, line }` | when a line was added to a run's log |
| `ask` | `{ taskId, line }` | when an ask line was added, or its text grew |
| `plugins` | `PluginInfo[]`, as `GET /api/plugins` | when the list changed: a plugin added, removed, switched, or failing |

A plugin's `spot.on` hears the same events, in the desk's own process.

## A walk through `plugins/tally`

Tally shows, for each person, how many tasks they sent me and what my runs for them cost. To try
it, add it in Settings: in the Plugins well, write the folder's path
(`/home/you/github/spot/plugins/tally`) and press `+`. Its tile comes on the rail.

```
plugins/tally/
  spot-plugin.json     the manifest above
  icon.svg             the rail tile's icon: a line icon, as Spot's are
  main.js              the main half: one route
  view/index.html      the view half: a page
  view/tally.js        the page's script
  view/tally.css       the page's own rules, on top of the tokens
```

**`main.js`** adds `GET /plugins/tally/api/totals`. It reads the state (me and the people), every
task (`GET /api/tasks`) and my runs (`GET /api/runs`) through `spot.api`, and answers one row for
each person: `{ person, tasks, costUsd }`, where `tasks` counts the tasks they sent me that they
did not take back, and `costUsd` adds up the cost of my runs whose `from` is them. Everyone on
the hub is there but me (I am there too once I have sent myself something); the most tasks first.

```js
export function activate(spot) {
  spot.route("GET", "totals", () => totals(spot));
}
```

**`view/index.html`** links the desk's shared stylesheet and uses a responsive grid for the people on the hub.
**`view/tally.css`** takes its colours from the tokens, so it serves both themes; in the dark one
(a few rules under `[data-theme="dark"]`, S16b) its name is at 22px in the title font, as Spot's own
screens have it, and each card and face has the thin `--line-dim` line.

**`view/tally.js`** imports `spot` from `/spot-client.js`, reads `/plugins/tally/api/totals`, and
draws one card for each row with the face (`spot.face(person.avatar)` on a circle of the
person's colour), the name, the task count, and the total run cost. It listens with `spot.on` for `task`, `run` and `state` events and
reads the totals again, so the cards follow as tasks arrive and runs cost.

Nothing in Tally is special to it: every call it makes is one this page lists.
