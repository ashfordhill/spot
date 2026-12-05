# Extensions

An extension adds to Spot: a page with its own item in the menu, a count on that item, kinds of
artifact a Spot can ask for and the desk checks, routes, agents, and code that follows what
happens on the desk. Spot's own File, Link and Email are added the same way, and Spot ships two
extensions in this repository, Tally and GitHub, that use nothing else. This page is all you need
to write one: what an extension is, how it is installed, the manifest, then each thing it can add
with real code from Tally, GitHub or Spot's own kinds, the module its page uses, and last the desk
API it calls.

**A Spot, and a `task`.** On Spot's screens, what one person sends another is called a Spot. In
this API it is a `task`: the type `Task`, the routes `/api/tasks`, the field `taskId`, the event
`task` (unit S33; renaming them would break every extension and what every desk keeps). This page
says "Spot" for the thing, and `task`, as code, for a field or a route. An extension's name,
description and page are words a person reads: they say Spot too.

**An extension is trusted code.** It runs with your own rights, like an editor's extension: it can
use the whole desk API and your agents, read and write your files, and start programs. There is no
sandbox. Install only an extension you would run yourself.

## Installing, switching off, removing

Settings has a well called Extensions with two lists:

- **Installed**: each extension this desk has, with its name, version and description, in dim
  words what it adds while it is on ("a page · 2 artifact kinds"), a switch, and ✕ to remove it.
  One that cannot be loaded says why, in red. The line of what it adds is always there (unit S37):
  while it is off it holds the same words, dimmer, when the desk knows them without starting it
  (`wouldAdd`, from the last time it was on), else "Off"; so the row keeps its height and the
  switch stays under the mouse, level with the name.
- **Available**: the extensions Spot ships (the repository's `extensions/` folder) that are not
  installed, each with "Install". A new desk (unit S40: a home with no `desk.db` yet) starts with
  those whose manifest says `onByDefault` installed and on (GitHub, the one there from the start),
  written into its `Settings.extensions` the first time it starts; every other one, Tally among them, is installed by that press. A desk
  from before keeps what it has, and GitHub removed or switched off stays so when the desk starts
  again.

Below them, **Add from a folder** takes the absolute path of a folder of your own that holds a
`spot-extension.json`, with a warning that it runs with your rights.

- Installing loads it at once: its page, its item and its kinds are there without a restart.
  `POST /api/extensions` with `{ "id": "github" }` installs one Spot ships; with `{ "path":
  "/home/you/my-extension" }` it adds a folder.
- Switching it off (`PATCH /api/extensions/<id>` with `{ "enabled": false }`) calls its
  `deactivate`, takes away all it added and is kept, so it stays off when the desk starts again.
- Removing it (`DELETE /api/extensions/<id>`) does the same and forgets it. One Spot ships goes
  back under Available. Its data folder is kept, so installing it again finds its data.
- A folder put in `<SPOT_HOME>/extensions/` is found when the desk starts and is on until it is
  switched off; it is removed by taking the folder out.
- What is installed is kept in `Settings.extensions`, in the order installed: `{ "id", "enabled" }`
  for one Spot ships, `{ "path", "enabled" }` for a folder.
- An id belongs to the first extension listed with it. Another with the same id is listed with the
  error "another extension has this id" and is not loaded.
- An extension that cannot be read (no `spot-extension.json`, not JSON, a field that is not right,
  a file that is not there), or whose `main` throws or takes too long while loading, is listed with
  its error and does not stop the desk. Switching it off and on again gives it another try.
- A desk whose home was made before extensions had their name (it has `plugins/`,
  `plugin-data/` and `Settings.plugins`) carries them over once, when it starts: the two folders
  become `extensions/` and `extension-data/`, and the list becomes `Settings.extensions`.

## The manifest

An extension is a folder with a `spot-extension.json`. Tally's:

<!-- from extensions/tally/spot-extension.json -->
```json
{
  "id": "tally",
  "name": "Tally",
  "version": "0.1.0",
  "description": "A card for each person: how many Spots they sent you and what your runs for them cost.",
  "icon": "icon.svg",
  "view": "view/index.html",
  "main": "main.js"
}
```

- `id`: lowercase letters, digits and dashes; `spot` is Spot's own. Its files and routes are under
  `/extensions/<id>/`, its kinds of artifact are `<id>:<kind>`, its events `<id>:<name>`.
- `name`, `version`, `description` (one line, at most 200 characters): shown in Settings.
- `icon`: an SVG, the menu item's and Settings' picture (a puzzle piece when there is none, and
  for one Spot ships until it is installed: nothing of an extension is served before).
- `view`: a page; with it, the extension has an item in the menu.
- `main`: an ES module that runs in the desk. A folder outside this repository needs a
  `package.json` beside its manifest holding `{ "type": "module" }` from the first time it is
  added: without it the desk may load `main` as an older kind of module, which is not imported
  afresh when it is switched on again (below), and a changed `main` waits for the desk to restart.
- `onByDefault` (unit S40; `false` when left out): an extension Spot ships that a new desk starts
  with, installed and on. GitHub's manifest says `"onByDefault": true`; Tally's leaves it out.
  Read only for the extensions in Spot's own `extensions/` folder: one added from a folder is
  never installed by it.

`icon`, `view` and `main` are files of the extension, named from its folder; none may lead out of
it, and each may be left out. Its files are served at `/extensions/<id>/<file>`
(`/extensions/tally/view/index.html`); a path that leads out of the folder is refused with 403.

## When `activate` and `deactivate` run

`main` exports `activate(spot)`. The desk imports the module and calls it when the desk starts, when
the extension is installed, and when it is switched on; it may be async, and has 10 s. It may also
export `deactivate()`, called when the extension is switched off, removed, or the desk stops (5 s).
After `deactivate`, the desk takes away every route, listener, kind of artifact and agent it added,
and its count, and stops the agent sessions it started that are still going. The module is imported
afresh each time it is switched on, so a changed `main` is used without restarting the desk
(modules it imports itself are not).

What `activate(spot)` is given:

| Member | What |
| --- | --- |
| `spot.api(method, path, body?)` | The desk API (below), called in-process through the same route handlers as HTTP: `await spot.api("GET", "/api/state")`. It gives the JSON answer (nothing for 204, a `Buffer` for bytes), and throws an `Error` with the desk's message and `status` when the desk refuses. `body` is sent as JSON, or as it is when it is a `Buffer` or `Uint8Array` (for `POST /api/files`). `/api/events` cannot be called: use `spot.on`. |
| `spot.on(event, fn)` | `fn(data)` for each event of that name: the same events the screens get (below). Returns a function that stops it. |
| `spot.route(method, path, handler)` | Adds a route at `/extensions/<id>/api/<path>`. |
| `spot.badge(count)` | The count on its menu item; 0 takes it away. |
| `spot.emit(name, data)` | An event of its own, heard by its own page alone. |
| `spot.artifacts.register(kind)` | Adds a kind of artifact. Returns a function that takes it away. |
| `spot.agents.list()`, `spot.agents.start(options)`, `spot.agents.register(adapter)` | The agents: use them, or add one. |
| `spot.home` | `<SPOT_HOME>/extension-data/<id>`: a folder of its own for its data, made before `activate`. |
| `spot.log(text)` | A line in the desk's output, as `[<id>] text`. |

Each is described below with an example. The types are `Spot` in
`apps/desk/src/extensions/api.ts` and `ArtifactKind` in `apps/desk/src/extensions/kinds.ts`.

## What an extension can add

### A page and its item in the menu

With a `view`, the extension has an item in the menu, below Spot's own and under a thin line (the
line is there only while some extension has an item), and a screen at `#/extension/<id>`: the page
in a frame that fills the main area. The item shows while the extension is on and has no error.

The page is served by the desk, from the desk's own address, so it calls the desk API with `fetch`
or through `/spot-client.js` (below). Tally's page links Spot's stylesheet and its own:

<!-- from extensions/tally/view/index.html -->
```html
<link rel="stylesheet" href="/spot-tokens.css">
<link rel="stylesheet" href="tally.css">
<script type="module" src="tally.js"></script>
```

`/spot-tokens.css` holds Spot's colours, shapes, type, `.sticker`, `.well` and `.press`, in both
themes, with Spot's fonts (Space Grotesk for titles in the dark, Figtree for the content in both,
since unit S38). Spot has two themes, dark (the
default) and light, set by `data-theme` on `<html>` and read by the tokens: `var(--card)`,
`var(--text)` and the rest are each theme's own. The page follows the person's choice: the screen
puts the same `data-theme` on the page's `<html>` when it loads and whenever the theme changes, and
importing `/spot-client.js` does the same from inside the page (the theme is kept in localStorage
`spot.theme`, which the page shares; anything but `"light"` is dark), so a page opened on its own
follows too. Take colours from the tokens and the page is right in both; rules that only one theme
needs go under `[data-theme="dark"]` or `[data-theme="light"]`, as Tally's do.

### The count on its item

`spot.badge(count)` puts a count on the extension's item, in quiet colours; 0 takes it away. The
quiet colours are the menu's own (unit S28): a fill of `--rail-muted` mixed into `--rail`, the
number in `--rail-text`, so it shows on the menu and on the item chosen in both themes and reads at
4.5:1 or more. It never beats, and never changes In's count, its dot or the Dashboard's count:
those are Spot's own. GitHub's count is the new items of its feed. Tally counts
again whenever a Spot, a run or a person changes, and its count is every Spot sent to me:

<!-- from extensions/tally/main.js -->
```js
/** Counts again: the menu item's count, and the totals for its page. */
async function recount(spot) {
  const rows = await totals(spot);
  spot.badge(rows.reduce((sum, row) => sum + row.tasks, 0));
  spot.emit("totals", rows);
}
```

`GET /api/extensions` gives each extension's count as `badge`, and an `extensions` event tells of a
change.

### A kind of artifact, with a check

A Spot asks for artifacts: the things that show the work was done. Every kind, Spot's own File, Link
and Email too, is added to one registry with `spot.artifacts.register(kind)`. The rest of Spot
reads that registry and knows no kind by name. GitHub adds an open and a merged pull request; the
merged one:

<!-- from extensions/github/main.js -->
```js
    {
      id: "pr-merged",
      label: "Pull request · merged",
      icon: "github.svg",
      hue: 310,
      ask: "link",
      hint: "The pull request's address",
      report:
        "This Spot asks for a merged pull request: once it is merged, give its address on a line PR: <the pull request's address>.",
      line: "PR",
      check: async ({ value }) => mergedCheck(await state(value)),
    },
```

and its check says, with a note, why it does not hold (`NONE` is an address that is no pull
request's, which nobody is asked about; `NOT_ONE` says so):

<!-- from extensions/github/main.js -->
```js
export function mergedCheck(state) {
  if (state === "NONE") return NOT_ONE;
  if (state === "MERGED") return { holds: true };
  if (state === "OPEN") return { holds: false, note: "It is open, not merged yet." };
  if (state === "CLOSED") return { holds: false, note: "It is closed, not merged." };
  return { holds: false, note: "GitHub could not say whether it is merged." };
}
```

A kind is:

| Field | What |
| --- | --- |
| `id` | Lowercase letters, digits and dashes. Its whole id is `<extension id>:<id>` (`github:pr-merged`); Spot's own have no prefix. Registering the same whole id twice throws. |
| `label` | The chip's words, 1 to 80 characters. A Spot carries the label of each kind it asks for, so a desk that does not have the kind can still say it. |
| `icon` | Optional: an SVG of the extension, drawn in the chip in the text's colour. |
| `hue` | Optional: the kind's colour, as a hue alone, a number from 0 to 360 (0 and 360, both allowed, are the same). Its icon is drawn on a small square of that hue. Anything else (a colour by name or by hex, NaN, -1, 361) throws. Spot's own: File 262, Link 195, Email 75; GitHub's: open 150, merged 310. |
| `ask` | What is handed back: `"link"` (an http or https address), `"file"` (a file, uploaded to the hub) or `"text"` (one line, at most 500 characters). |
| `hint` | The words in the field where a person gives it by hand. |
| `report` | One sentence, on one line, for the run prompt: how an agent hands this kind back. |
| `line` | Optional: the word the agent's line begins with, in capitals; the id in capitals when left out. Not `SPOT`, `SUMMARY`, `QUESTION` or `REASON`. |
| `check` | Optional: `(given, context) => ({ holds, note? })`, or a promise of it. |

A kind's colour is a hue alone because Spot sets the lightness and the strength, the same for every
kind in a theme, so no kind is louder than another and every kind reads in both themes.

How it is used:

- The Create page (unit S39; the box for a new Spot before) offers the kinds of the sender's own
  desk in lines (unit S33): Spot's own alone on the first, then a line for each extension that
  brings kinds, in the order the menu lists the extensions, under a small head with the
  extension's icon and name. `GET /api/artifact-kinds` lists them, in
  the order registered: `{ id, label, icon, hue, ask, hint, from }`, `hue` null for a kind without
  one, `from` being the extension's id or `"spot"`; a screen of its own groups them by `from` the
  same way.
- When a Spot asks for the kind, its run prompt has the `report` sentence, and the agent's report
  ends with a line `<line>: <value>` (`PR: https://github.com/acme/shop/pull/3`). A person gives
  one by hand in the field `ask` names, with `hint` as its words, when doing a Spot by hand or
  accepting a run. A line of a kind not asked for counts too, when it holds.
- The desk checks it then, and again on "Check again" and every two minutes while the run waits
  for an artifact. First the form `ask` names (an address, one line, a file at the hub); then
  `check(given, context)`, where `given` is `{ value, name?, path? }` (the address, the line, or a
  file's id at the hub with its `name` and, from a run, its `path` on this machine) and `context`
  is `{ task, folder }` (the Spot, and the run's folder; null by hand). It has 10 s.
- It holds when the check says `holds: true`. Its `note` is kept with it (the run screen shows
  it on the artifact's row).
- A run is done when each kind the Spot asks for holds (any one artifact, when it asks for none);
  until then it waits for an artifact (`needs-proof`).
- A check that throws or takes more than 10 s does not hold: the artifact is "not checked", with a
  note saying why.
- The hub knows no kind. It keeps what the desk found, and refuses to make a Spot done (or put
  it in review) unless at least one artifact holds.
- A desk that does not have a kind a Spot asks for draws its chip dim, in the label the Spot
  carries, titled "From an extension this desk does not have". When the prefix is an extension
  Spot ships, its box and the run screen end the row with "Install <name>": one press
  installs it, and the chip is drawn as the extension's own. Without it, the person can still read
  and run the Spot and hand back other artifacts; a kind no one on the desk can check is "not
  checked" and does not hold.

### A kind of artifact, without a check

Without a `check`, a kind holds whenever it is given in its form, and every screen says "not
checked" for it. Spot's own Email, registered the same way an extension's kind is:

<!-- from apps/desk/src/spot-artifacts/main.ts -->
```ts
  spot.artifacts.register({
    id: "email",
    label: "Email",
    icon: "email.svg",
    hue: 75,
    ask: "text",
    hint: "Sent to",
    report:
      "This Spot asks for an email: once it is sent, say so with EMAIL: <who it went to> | <its subject> (the subject may be left out).",
    // No check: Spot sends no mail and reads none. The statement that it was sent is the artifact,
    // and every screen says "not checked" for it.
  });
```

### A route

`spot.route(method, path, handler)` adds a route at `/extensions/<id>/api/<path>`. A part of the
path written `:name` matches any one part and is given in `request.params.name`. The handler gets
Fastify's `request` and `reply`; what it returns is the answer (an object as JSON, a `Buffer` as
its bytes with the headers set on `reply`, nothing as 204).
An error it throws answers `{ error }` with the error's `statusCode` and its words, a 5xx too (502
when a far service did not answer); one with no `statusCode` answers 500 and the desk's own
"Something went wrong on the desk.", and its words go to the desk's output. Tally
adds one, and follows the desk's events:

<!-- from extensions/tally/main.js -->
```js
export function activate(spot) {
  spot.route("GET", "totals", () => totals(spot));
  let counting = Promise.resolve();
  const again = () => {
    counting = counting.then(() => recount(spot)).catch((error) => spot.log(error.message));
  };
  for (const event of ["task", "run", "state"]) spot.on(event, again);
  again();
}
```

Its page reads it:

<!-- from extensions/tally/view/tally.js -->
```js
    draw(await spot.get("/extensions/tally/api/totals"));
```

### The desk's events

`spot.on(event, fn)` hears the events the screens hear (`state`, `task`, `run`, `log`, `ask`,
`extensions`, `artifact-kinds`; listed under Events below), in the desk's own process. Tally's
`activate` above counts again on `task`, `run` and `state`.

### An event of its own

`spot.emit(name, data)` sends an event of the extension's own (`name`: lowercase letters, digits
and dashes; `data`: anything JSON can hold). It is heard as `<id>:<name>` by the extension's own
page, with `spot.on` from `/spot-client.js`, and by no one else: not the screens, not another
extension's page. Tally's main sends the totals whenever it counts again (`recount` above), and
its page draws them:

<!-- from extensions/tally/view/tally.js -->
```js
// Its main half's own event: the totals, counted again.
spot.on("tally:totals", draw);
```

### An agent

`spot.agents.register(adapter)` adds an agent. It shows in `GET /api/agents` and in Settings, and
runs Spots like any other; one with the id of another takes its place until the extension is
switched off. An adapter is `{ id, name, check(), models(), start(options) }` (the types are in
`apps/desk/src/agents/types.ts`): `start` gives a session, `{ events, send(text), stop() }`, whose
`events` are `session`, `text`, `tool`, `out` and, at the end of each turn, `turn-end` with the
agent's last words. An agent that says back what it was asked, ending its turn with the report a
run reads:

<!-- runs as an extension's main.js -->
```js
export function activate(spot) {
  spot.agents.register({
    id: "echo",
    name: "Echo",
    check: async () => ({ ok: true, version: "1.0", reason: null }),
    models: () => ["echo-1"],
    start(options) {
      async function* events() {
        yield { type: "session", id: "echo-session", model: "echo-1" };
        yield { type: "text", text: options.prompt };
        yield {
          type: "turn-end",
          finalText: "SPOT: done\nSUMMARY: Said it back.\nLINK: https://example.com/echo",
          denied: [],
          costUsd: 0,
          tokensIn: null,
          tokensOut: null,
          error: null,
        };
      }
      return { events: events(), send() {}, stop() {} };
    },
  });
}
```

`spot.agents.list()` gives the adapters, and `spot.agents.start(options)` starts one and gives its
session. `options` are the adapter's with `cwd` and `prompt` required; `agent` (default: the
settings' agent), `permission` (the settings'), `model` (the settings' for the settings' agent,
else the agent's own), `extraDirs` (`[]`), `resume` (null) and `allow` (`[]`) may be left out.

### Its data folder, and a log line

`spot.home` is `<SPOT_HOME>/extension-data/<id>`, made before `activate`, and kept when the
extension is removed. With the scripted agent (`SPOT_FAKE_AGENT=1`, the tests and the demo), GitHub
asks nobody and reads a pull request's state from a file there; its feed keeps what it knows there
too (below):

<!-- from extensions/github/main.js -->
```js
export function activate(spot) {
  const state = (address) =>
    process.env.SPOT_FAKE_AGENT === "1"
      ? readState(join(spot.home, "fake-pr-state"))
      : askGh(address);
  for (const kind of pullRequestKinds(state)) spot.artifacts.register(kind);
  startFeed(spot);
}
```

A secret an extension keeps (GitHub's token) belongs in a file there that only the person can read
(mode 0600), and never in a log line, an event or a route's answer.

`spot.log(text)` writes a line in the desk's output as `[<id>] text`; Tally logs a count that
failed (its `activate` above).

## The page's module, `/spot-client.js`

The desk serves a small module for an extension's page:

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
| `spot.on(event, fn)` | `fn(data)` for each event of that name. A desk event (`task`, `run`, …) follows the desk's event stream; `<id>:<name>`, an event of the page's own extension, follows its own stream, `/extensions/<id>/events`. Another extension's name throws. Returns a function that stops it (a stream closes with its last listener). |
| `spot.tokens` | The address of the tokens stylesheet, `/spot-tokens.css`. |
| (on import) | Puts the person's theme on the page's `<html data-theme>` and follows a change (above). |
| `spot.face(avatar)` | A person's face, drawn as the screens draw it (a flat portrait, head and shoulders; a robot ninja for `avatar.kind: "robot"`, unit S38): the inside of a 40×40 `<svg>`. Put it in an `<svg viewBox="0 0 40 40">` that fills a circle of `var(--<avatar.colour>)` with `overflow: hidden`: the circle cuts the shoulders. |

Each request answers the desk's JSON (nothing for 204, a `Blob` for bytes) and throws an `Error`
with the desk's message and `status` when the desk refuses.

## The desk API

The desk answers on `http://127.0.0.1:<SPOT_PORT>` (4510 by default), and only to requests whose
`Host` and `Origin` are this machine (`127.0.0.1` or `localhost`, any port). Bodies are JSON unless
noted; an empty body counts as none. Errors are `{ "error": string }`:

- 400: the body, query or path is not right (the message says what).
- 403: the hub refused the move (not yours, or not allowed in the Spot's status; a send-back of a
  Spot of my own; a sign-off or return by anyone but the sender, or of a Spot not in review) or a
  receipt (not one of its two people), the request came from a page that is not on this machine,
  an extension's file path leads out of its folder, an extension of `<SPOT_HOME>/extensions/` was
  to be removed, or a page asked for another extension's own events.
- 404: no such Spot, run, file or route; a Spot with no receipt yet (no run of it has ended); no
  extension installed with that id, or none Spot ships with it.
- 409: `{ "error": "not joined" }` from the me, Spots, files and ask routes before the desk has
  joined a hub; `already joined` from `POST /api/join` after; a name that is taken; a run move
  its state does not allow (below); a question while the last is still being answered; an
  extension installed or added already; a note on a Spot whose run has not ended; a run, pass or
  done by hand of a Spot whose Definition of Done is empty (unit S19; passed on from the hub).
- 422 (unit S22): no artifact holds: a run accepted (`POST /api/runs/:id/done`) with none, or a
  file given there that is not at the hub; the hub's answer to a finish as done with none; what
  was handed back by hand does not hold (unit S27: "What was handed back does not hold: <its
  check's note>").
- 502: the hub cannot be reached, or did not answer in time.
- 503: the desk is closing: `execute` and `ask` start no agent then.

Other answers from the hub (401, 413) are passed on as they came.

**Seed mode** (unit S23) is for the demo's examples alone: a desk (and a hub) started with
`SPOT_SEED=1`, which only `pnpm demo` sets (the e2e tests start their hub so as well, unit S35, and
not their desks). Then a request may carry the header
`x-spot-at: <ISO time>`: the desk uses it as "now" for what that request does (a run's start and
end, its inputs and log lines, and every move it passes on to the hub, which stamps the Spot with
it); a time that is not one is a 400. And `execute` may carry `pretend: { workMs, tokensIn,
tokensOut, costUsd }` for the scripted agent, recorded in place of what the run measures, with its
log lines and inputs spread between its start and its end. Without seed mode the header is ignored
and `pretend` is a 400. An extension has no use for either.

| Route | Body | Returns |
| --- | --- | --- |
| `GET /api/state` | | `{ me: Person \| null, hub: { url: string \| null, connected: boolean }, people: Person[], signals: { inbox, dashboard }, handled: Handled[] }` (unit S31: In's New and the Dashboard's Needs action) |
| `POST /api/join` | `{ hubUrl, invite, name, avatar? }` | the state |
| `PATCH /api/me` | `{ name?, avatar? }` | `Person` |
| `GET /api/tasks?box=inbox` | | Spots sent to me that are `waiting`, oldest first (In's New; the box keeps its code name) |
| `GET /api/tasks?box=sent` | | Spots I sent to someone else, except `withdrawn`, newest first (Out; a Spot of my own is never there) |
| `GET /api/tasks` | | every Spot I sent or received, newest first |
| `GET /api/tasks/:id` | | `Task` |
| `POST /api/tasks` | `{ to, title, prompt?, done, fileIds?, review? }` | `Task`; `review` (unit S22) is "Review before done", false when left out and on a Spot to myself; the desk adds `done.labels` (unit S27: each kind's label) |
| `POST /api/tasks/:id/revise` | `{ title, prompt?, done, fileIds?, review? }` | `Task`; `review` left out keeps the Spot's own |
| `POST /api/tasks/:id/withdraw` | | `Task` |
| `POST /api/tasks/:id/restore` | | `Task` (unit S36): the sender puts a withdrawn Spot back where it was, `waiting` with whoever had it or `rejected` (sent back to me), nothing else changed, event `restored`; 403 for anyone else and for a Spot that is not `withdrawn`. Both people's desks get the `task` event, so the receiver has it in their New again |
| `POST /api/tasks/:id/reject` | `{ reason }` | `Task`; the desk keeps a `Handled` of it |
| `PUT /api/tasks/:id/note` | `{ note }` | `Task`: the receiver's one line on the result, once the run has ended |
| `GET /api/tasks/:id/receipt` | | `Receipt`: the receipt as data (below), once a run of the Spot has ended |
| `POST /api/tasks/:id/pass` | `{ to }` | `Task`: passed on to someone else while it waits; no longer mine; the desk keeps a `Handled` of it |
| `POST /api/tasks/:id/done-by-hand` | `{ summary, link?, fileId?, text? }` | `Task`: done by hand while it waits, with an address, a file or a line of text as its artifact, of the kind it is found to be (below); the desk keeps a `Handled` of it (unit S19) |
| `POST /api/tasks/:id/sign-off` | | `Task`: the sender signs off work in review; it is done (unit S22) |
| `POST /api/tasks/:id/return` | `{ reason }` | `Task`: the sender sends work in review back with what should change (unit S22) |
| `GET /api/handled` | | `Handled[]`: the Spots I sent back, passed on or did by hand, newest first |
| `GET /api/artifacts` | | `ArtifactFile[]`: every file handed back as an artifact in a Spot I can read, newest first (unit S31; the Artifacts screen) |
| `GET /api/metrics?period=7d\|30d\|all` | | `Metrics` (unit S35; the Prompt metrics screen, below): everyone's numbers for the period, and my own most used words; `period` is `30d` when left out, any other value a 400 |
| `POST /api/files?name=<name>` | raw bytes (any content type, at most 25 MB) | `FileRef`, from the hub |
| `GET /api/files/:id` | | the bytes, with the hub's content type |
| `POST /api/tasks/:id/execute` | `{ prompt, folder, agent?, model?, permission?, pretend? }` | `Run`: the Spot runs (below; `pretend` in seed mode only) |
| `GET /api/runs` | | `Run[]`, newest first |
| `GET /api/runs/:id` | | `Run` |
| `GET /api/runs/:id/log?after=<seq>` | | `LogLine[]` with `seq` above `after` (default 0), in order |
| `POST /api/runs/:id/say` | `{ text }` | 204 |
| `POST /api/runs/:id/stop` | | `Run` |
| `POST /api/runs/:id/permit` | `{ allow: boolean }` | `Run` |
| `POST /api/runs/:id/check` | | `Run`: the artifacts checked again now |
| `POST /api/runs/:id/done` | `{ link?, fileId?, text? }` (or none) | `Run`: accepted (unit S22: "Accept"), with what is given counted among its artifacts (a file I uploaded: 422 for another, S25) |
| `GET /api/tasks/:id/ask` | | `AskLine[]`, in order |
| `POST /api/tasks/:id/ask` | `{ text, folder, agent?, model? }` | 204; the answer arrives as `ask` events |
| `GET /api/agents` | | `{ id, name, ok, version, reason, models }[]` |
| `PUT /api/agents/fake/delay` | `{ ms }` (0 to 60,000, or null) | 204: the scripted agent's time between its lines from now on; null puts back its own (unit S18: the demo's seeding runs its examples quickly with it, then gives the desk back its pace). 404 when the desk has no scripted agent |
| `GET /api/settings` | | `Settings` |
| `PATCH /api/settings` | part of `Settings` | `Settings` |
| `GET /api/folders?under=<path>` | | `{ path, parent, folders }` |
| `GET /api/extensions` | | `ExtensionInfo[]`: those installed, then those Spot ships that are not |
| `POST /api/extensions` | `{ id }` or `{ path }` | `ExtensionInfo`: one Spot ships installed, or the one in that folder added; loaded at once |
| `PATCH /api/extensions/:id` | `{ enabled }` | `ExtensionInfo`: switched on or off |
| `DELETE /api/extensions/:id` | | 204: removed (one Spot ships is available again; its data folder is kept) |
| `GET /api/artifact-kinds` | | `ArtifactKindInfo[]`: the kinds of artifact this desk has, in the order registered |
| `GET /api/events` | | server-sent events (below) |
| `GET /spot-client.js` | | the module above |
| `GET /spot-tokens.css` | | Spot's tokens, both themes, and the dark theme's title and body fonts |
| `GET /extensions/<id>/<file>` | | one of the extension's files (`/extensions/spot/` holds the icons of Spot's own kinds) |
| `/extensions/<id>/api/<path>` | | the extension's own routes, while it is on |
| `GET /extensions/<id>/events` | | server-sent events of the extension's own (`spot.emit`), for its own page alone: 403 for a request whose `Referer` is not under `/extensions/<id>/` |

The shapes (`Person`, `Task`, `FileRef`, `Settings`, `ExtensionInfo`, `ArtifactKindInfo`, …) are
in section 4 and 6 of [plan/design.md](plan/design.md) and, as zod schemas, in
`packages/core/src/schemas.ts`. The manifest is `ExtensionManifest` there.

Notes:

- `signals` (unit S31: `{ inbox, dashboard }`; S26 to S30 had `inbox` alone, S21 to S25 also
  `sent`) counts my todo set, everything that needs me (`todo` in `packages/core/src/todo.ts`, the
  one rule the screens use too), for the menu's two counts. `inbox` is In's "New" and "Review"
  together (unit S39; New alone before, `inCount`): New's groups (`TODO_GROUPS`) are "Sent to
  you", the Spots `waiting` sent straight to me (my own among them); "Forwarded to you", the same
  that reached me by a pass (`via` not empty); "Sent back to you", the Spots I sent that came back
  (`rejected`); Review (the todo set's `review`, a column of its own since S39, "To review" under
  New before) holds the Spots I sent that wait for my sign-off (`in-review`, unit S22). The number
  is the same as before S39: what moved is where the screen shows a sign-off. `dashboard` is the Dashboard's "Needs action": the latest run of each
  Spot that is `needs-input`, `needs-permission`, `needs-proof`, `needs-look`, `stopped` or
  `failed` while its Spot is still with me. A desk of before S31 answers `{ inbox }` alone; read
  the missing `dashboard` as 0.
- An artifact always (unit S22). What the screens call an artifact is a `Proof` here, as in the
  stored data and the routes (`proofs`, `needs-proof`): `{ kind, value, ok, ask, label, checked,
  name?, note?, size?, by?, at? }`, where `kind` is the kind's whole id, `ask` its form, `label` its
  chip's words, `ok` whether it holds, `checked` whether a check said so (false: "not checked"),
  `name` a file's name and `note` what its check said. A file handed back (unit S31) also has
  `size` (bytes), `by` (who handed it back) and `at` (when): the hub fills `name`, `size` and `by`
  from its record of the file and keeps the desk's `at` (else the time it hears of it); an artifact
  kept before has none of the three. No Spot becomes done, or goes to review, without at least
  one that holds. When `done.proofs` names kinds, each must hold; when it names none, any one will
  do. The kinds are the desk's (unit S27, "A kind of artifact" above): Spot's own `file`, `link`
  (`http://` or `https://`; its form alone is checked, never fetched) and `email` (a line of text,
  `<who it went to> | <its subject>`, not checked), and each extension's. The hub answers a finish
  as done with none 422 ("Hand back an artifact first: something that shows the work."), whoever sends
  it. Stores from before unit S27 read as they were: `pr-open` and `pr-merged` as GitHub's
  `github:pr-open` and `github:pr-merged`, an email's `subject` after a `|` in its value.
- `done.labels` (unit S27): the label of each kind `done.proofs` names, as the sender's desk had it,
  so a desk or a hub without the kind can still say it in words. The desk fills it when a Spot is
  sent or revised.
- Review before done (unit S22). A Spot sent with `review: true` (to someone else; a Spot of my own
  never has it) becomes `in-review`, not `done`, when its run ends with its artifacts holding or it
  is done by hand, its `result` set as for done. Only the sender moves it then: `sign-off` (it is
  `done`; event `signed-off`) or `return` with `reason` (1..2000 characters, 400 otherwise; event
  `returned` with the reason as text). Returned, a Spot a run did is `running` with `needs`
  "input", and the receiver's desk puts that run into `needs-input` with the question "<sender's
  name> wants changes: <reason>" (it carries the same session on when told something; a desk that
  was closed does this when it starts); a Spot done by hand is `waiting` again, in the receiver's
  In. Both are 403 for anyone but the sender, and for a Spot that is not `in-review`. Nothing
  else can be done to a Spot in review: no pass, withdraw, send-back, run or note. An extension
  signs off with `spot.api("POST", "/api/tasks/<id>/sign-off")`.
- A Spot of my own (unit S19): `POST /api/tasks` with `to` my own id. It is in my In's New and
  never on Out. Its `done.text` may be "" while it waits; it is needed (409, from the hub) before it is run
  (`execute`) or passed on, and I write it with `revise` (I am its sender). There is no send-back
  (`reject` is 403): `withdraw` removes it, and `restore` puts it back in my New (unit S36).
  Passed on, it is an ordinary Spot from me, `via` [].
  A Spot sent or revised to someone else with an empty `done.text` is 400.
- Spots are kept in the desk's memory and follow the hub's event stream, so the boxes answer at
  once, and from what the desk last knew while the hub cannot be reached.
- `POST /api/join`: `hubUrl` is `http://` or `https://`; a trailing slash is dropped. `avatar` may
  be left out: the hub draws a face from the name.
- An avatar is `{ seed, colour, kind? }` (unit S38): `kind` is `"person"` or `"robot"` (a robot
  ninja), and a face with none is a person. `POST /api/join` and `PATCH /api/me` keep it; any other
  kind is refused (400) and the face is left as it was.
- `PATCH /api/settings` takes any of `agent`, `model` (a name, or null for the agent's default),
  `permission` (`ask`, `edits`, `full`), `folders` and `extensions`. Any other key is refused (400).
  Each folder must be an absolute path to a folder that exists (400 otherwise); repeats are dropped.
  Each extension is `{ id, enabled }` (one Spot ships) or `{ path, enabled }` (a folder; the path
  absolute, 400 otherwise); they are loaded, switched and dropped to match at once, as the
  extensions routes do.
- `PUT /api/tasks/:id/note`: the person a Spot was sent to writes the sender one line (200
  characters at most, no line break; "" takes it away) once the Spot is `done`, `failed` or
  `stopped` (not while it is in review). It is kept as the Spot's `result.note`, and both desks hear the Spot again. 403 for
  the sender, 409 in any other status (passed on from the hub).
- `POST /api/tasks/:id/pass`: the person a waiting Spot is with hands it to someone else on the
  hub (`to`: a person's id, not mine, not the Spot's sender). It stays the sender's Spot and stays
  `waiting`; `to` becomes the new person, I am added to the end of its `via` (who passed it on,
  oldest first) and an event `passed` is added (`text`: the new person's id). What a run of mine left
  on it before (a run that failed, then was sent back and revised) stays mine: its `result` (with my
  note and the files I handed back), `runPrompt` and `costUsd` become null. The sender's desk, the
  new receiver's and mine all hear the Spot; mine then lets it go (it leaves `GET /api/tasks`, and
  `GET /api/tasks/:id` is 404), as do its attachments. 403 for the sender, 409 when it is not
  `waiting`, 400 for a `to` that is me, the sender or nobody on the hub (passed on from the hub).
  The same person may get it again later. An extension passes a Spot with
  `spot.api("POST", "/api/tasks/<id>/pass", { to })`.
- `POST /api/tasks/:id/done-by-hand` (unit S19): the person a waiting Spot is with finishes it
  without running it. `summary` (0..2000 characters, may be left out) says what was done; exactly
  one of `link` (an `http://` or `https://` address), `fileId` (a file I uploaded first with
  `POST /api/files`; 400 for another's) and `text` (one line, 1..500 characters) is the artifact
  that shows it (400 for none, or more than one). Its kind (unit S27) is the first kind the Spot
  asks for of that form (`ask`) that it holds for and that has not held yet, else the first of the
  desk's own kinds of that form, in the order registered; when it holds for none, the first tried
  (400 when the desk has no kind of that form). The desk checks it; the hub answers 422 when it
  does not hold. The Spot becomes `done` (`in-review` when it has `review`, unit S22) with
  `result.byHand` true, the artifact as its one entry in `proofs` (a file with its name), `agent`
  "", no model, no usage, no cost, `startedAt` and `endedAt` now, and an event `done` with text "".
  403 for the sender, 409 when it is not `waiting` or its Definition of Done is empty (but a Spot
  of my own may be done by hand without one), passed on from the hub. An extension uses
  `spot.api("POST", "/api/tasks/<id>/done-by-hand", { summary, link })`.
- `GET /api/handled` (unit S16): the desk's own record of each Spot I sent back, passed on or did
  by hand (S19), so it can still be shown once the hub no longer lets me read it: `{ taskId, title,
  from, what, to, via, reason, summary, artifact, at }`, where `from` is the task's sender, `what`
  is `"sent-back"`, `"forwarded"` or `"by-hand"`, `to` is who I passed it to (null otherwise),
  `via` who passed it on before it reached me, oldest first (unit S31, for In's way in faces; []
  otherwise and in a record kept before),
  `reason` my reason (null but for a send-back), `summary` and `artifact` what I did and the
  artifact (a `Proof`; both null but for one done by hand) and `at` when I did it. Newest first;
  one for each Spot (a later send-back or pass of the same Spot takes the place of the first). A
  record is made when the hub answers my `reject`, `pass` or `done-by-hand` through this desk (a
  pass of a Spot of my own makes none: it is on Out), and goes when the Spot comes back into my
  In (revised and sent again, or passed back to me). The same list is the state's `handled`, so a `state` event tells of each change. Kept in
  `desk.db`; a desk from before has none. An extension reads it with
  `spot.api("GET", "/api/handled")`.
- A Spot's `result` is set when its run ends, whatever the ending: `summary` (the agent's, for
  `done`; "" otherwise), `proofs` (as far as they were checked; a file handed back has its `name`),
  `costUsd`, `model`, `usage` (below), `agent` (the agent's name as shown, "Claude Code"),
  `startedAt`, `endedAt`, `note`, and (unit S17) `inputs` and `inputsCut`: what the receiver gave
  the agent during the run (below), and (unit S19) `byHand`: true when it was done by hand, false
  for a run's (and for a result kept before). The sender and the person the Spot is with read it; a
  pass clears it, its inputs with it.
- `GET /api/tasks/:id/receipt` (unit S17): the receipt as data, for the sender and the person the
  Spot is with (403 for anyone else, from the hub), once a run of the Spot has ended (404 before).
  The desk asks the hub, once the hub has been told how this desk's run of the Spot ended; the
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
    "usage": { "workMs": 72000, "tokensIn": 48210, "tokensOut": 2115 },
    "costUsd": 0.06,
    "proofs": [],
    "files": [],
    "summary": "Tagged v2.8.0 on main and pushed it.",
    "note": "Signed with the release key.",
    "byHand": false,
    "sentBack": 0,
    "returned": 0
  }
  ```

  `status` is how the run ended (`done`, `failed`, `stopped`; work in review is `done`). `prompts.sent` is the Spot's prompt
  as the sender last sent it (by the sender, at the last `sent` or `revised` event); `prompts.run`
  is the prompt the receiver ran (`runPrompt`, by the receiver, when the run started), or null when
  the Spot was done by hand (unit S19). `inputs` are in order (below); `files` are the files handed
  back (`FileRef`); the rest is the result's. The counts (unit S19): `sentBack` is how many times
  the Spot was sent back (its `rejected` events), `returned` (unit S22) how many times its sender
  returned the work for changes (its `returned` events). `usage` is the run's time worked and its
  tokens, both numbers (the screens show one line, "Tokens", their sum). Since unit S30 a receipt
  has no `followUps` and its `usage` no `turns` (a run's `usage` still has them): the prompts the
  receiver sent after the first are the `inputs` of kind `message` and `answer`. The desk reads the
  hub's answer through the schema, so a receipt from a hub of before, with them, comes without
  them.
  `byHand` is the result's. The schema is `Receipt` in `packages/core/src/receipt.ts`.
- `GET /api/folders`: `under` defaults to the home folder; a relative path is read from the home
  folder. `folders` holds names (not paths) of the folders inside it, sorted by name, without files
  and without names that begin with a dot. `parent` is null at the top. A path that is not a
  folder is 400.

### Runs

A run is one execution of a Spot by my agent, in a folder on this machine (design section 7).
Its `state` is `running`, `needs-input` (its `question` says what the agent wants),
`needs-permission` (its `denied` lists what the agent was refused), `needs-proof` (waiting for an
artifact: its `proofs` show which are missing), `needs-look` (unit S31: the agent is done and
handed back a file that holds; the run waits for my own look before the Spot goes on), `done`,
`failed` (its `error` says why) or `stopped`.

- `execute` runs a Spot sent to me that is `waiting`, `failed` or `stopped` (403 otherwise).
  `folder` is an absolute path to a folder that exists (400 otherwise). `agent`, `model` (null:
  the agent's own default) and `permission` (`ask`, `edits`, `full`) default to the settings'. An
  agent that is unknown or not installed is 400. The attachments are put in
  `<SPOT_HOME>/tasks/<task id>/in/`, files to hand back go in `…/out/`, the hub is told the Spot
  started with `prompt` (the Spot's `runPrompt`), and the agent starts.
- `say` while the agent works passes the text on to it; on a run that is `needs-input`,
  `needs-permission`, `needs-proof`, `needs-look`, `failed` or `stopped` it carries the agent's
  session on with the text, and the run is `running` again. On `needs-look` it is "Ask for
  changes" (an input of kind `message`): the run lets go of its artifacts and summary, and what the
  agent hands back next is checked afresh (the files stay at the hub). 409 on a `done` run, and on a failed or stopped
  run when a later run of the Spot exists.
- `stop` ends the agent at once (409 when the run has ended already).
- `permit` answers a refusal: `allow: true` starts the agent again with the refused tools
  allowed, `false` tells it the tool was refused. 409 unless the run is `needs-permission`.
- `check` looks at the artifacts again (409 unless `needs-proof`); the desk also does so every
  two minutes, and when its link with the hub is back (a file that could not be handed back while
  the hub was away is handed back then). A run counts what its agent's report names beyond the
  kinds asked for too (a line of any kind the desk has), when it holds.
- `done` on a `needs-look` run (unit S31: "Accept") takes no body (400 with an artifact) and
  records no input: the run is `done` with what it handed back, and the Spot done or `in-review`,
  as it would have been at the run's end.
- `done` accepts the run (unit S22: "Accept"; 409 unless `needs-proof`, `needs-input` or
  `needs-look`). The body
  may give one artifact: `link` (http or https), `fileId` (a file uploaded first with `POST
  /api/files`; 422 when it is not at the hub) or `text` (one line); not more than one (400). Its
  kind is found as for done by hand, and it takes the place of any artifact of that kind that had
  not held. With at least one artifact then holding, the run is `done` with
  them (a kind asked for that still does not hold is accepted so); with none, 422 and the run waits
  as it was.
- A run's `usage` is what it measured: `workMs`, the time the agent spent working (each turn from
  the moment the desk handed it over until it ended or was stopped, added up; time waiting for me
  is not in it), `turns` (the turns handed to the agent), and `tokensIn` and `tokensOut`, the
  agent's totals for the run (null when it reports none; Codex gives no cost but does give
  tokens). The time a run waits for my look is not in `workMs`.
- The hub is told each change: the Spot's `needs` while the run waits for me (`input`,
  `permission`, `proof`, or `look` while it waits for my look: the Spot stays `running`, and its
  sender's Out shows it "In progress" whatever it is), and its outcome,
  summary, artifacts (`proofs`), cost, model, usage, the agent's name, the times and the inputs when it ends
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
  there (they stay in the log), nor is the first prompt (it is the Spot's `runPrompt`). The hub
  gets them with the result whenever the run ends. Runs kept before read as [].
- Log lines (`LogLine`): `agent` (its words), `tool` (a tool and what it was given, one line),
  `out` (what that tool gave back, under it: a line or a few; unit S18, so far only the scripted
  agent's acted way gives them), `me` (what I said), `note` (what Spot did: allowed, refused,
  handed back, stopped), `ask` (the agent's question), `error`.
- When the desk starts and finds a run marked `running`, its agent is gone: the run becomes
  `needs-input` with the question "Spot was closed while this was running. Say something to
  carry on."
- A run's `since` (unit S21) is when it came to its `state` (Needs action's order); a run kept
  before reads its `endedAt`, else its `startedAt`.
- `signals.dashboard` (unit S31) counts the latest run of each Spot that is in a `needs-*` state,
  `failed` or `stopped` (the Dashboard's Needs action) while its Spot still stands with me (not
  once it has been sent back, revised, withdrawn or passed on). A desk that was closed while a run
  of it came to `needs-look` reads it so when it starts, and tells the hub `needs: "look"`.
- `GET /api/artifacts` (unit S31): `ArtifactFile[]`, `{ id, name, size, taskId, title, by, agent,
  byHand, at }`: every file handed back as an artifact (`ask` "file", holding) in a Spot I can
  read, as its sender or as one who worked on it, from each Spot's `result` and my own latest runs
  (a file my run handed back that the hub has not yet been told of), newest first by `at`.
  Not links, emails, an extension's kinds or a Spot's attachments. `size` is null and `by` the
  Spot's receiver for a file kept before S31; `agent` is the agent's name as shown when an agent
  made it, null by hand. The file itself is `GET /api/files/:id`. An extension reads it with
  `spot.api("GET", "/api/artifacts")`.
- `GET /api/metrics?period=7d|30d|all` (unit S35): Prompt metrics, counted by the hub (it holds
  every Spot between its people; the desk asks it, `GET /metrics`, with the same query). `period`
  is `30d` when left out; any other value is a 400.

  ```json
  {
    "period": "30d",
    "since": "2026-11-05T12:00:00.000Z",
    "until": "2026-12-05T12:00:00.000Z",
    "me": "p_ash",
    "people": [
      {
        "id": "p_ash", "name": "Ash",
        "handled": 11, "forwarded": 2, "sentBack": 2, "done": 7, "tokensSpent": 514000,
        "promptsPerSpot": 1.6, "tokensPerSpot": 64000,
        "sent": 25, "cameBack": 3, "promptChanged": 1
      }
    ],
    "words": [{ "text": "maybe", "count": 14 }, { "text": "I guess", "count": 11 }]
  }
  ```

  `since` is where the period begins (null for `all`), `until` when it was counted. `people` is
  everyone on the hub, in the hub's order, me among them. For each, over the period:
  `done` the Spots they finished (by when each became done), `tokensSpent` the tokens in and out of
  the runs that finished them, added up; `promptsPerSpot` the mean number of prompts their agent
  was given for one of those it ran (the prompt as run and every one after it, as the receipt counts
  them) and `tokensPerSpot` the median of tokens in and out over those that reported tokens, each
  null when there is none; `forwarded` and `sentBack` how many times they passed a Spot on or sent
  one back; `handled` those three added up; `sent` the Spots they sent to someone else (by when
  sent), `cameBack` how many of those were sent back at least once, `promptChanged` how many were
  last started with a prompt as run that is not the prompt as sent. A withdrawn Spot counts
  nowhere; a Spot of one's own counts for what was done with it and in nothing about sending.
  `words` are my own most used words and short phrases in the prompts I wrote in the period, most
  first, at most 30, each in at least three prompts (the rule is in
  `packages/core/src/words.ts`); nobody is given another's. No prompt, title, Definition of Done,
  reason or summary is in the answer. Everyone on a hub may read everyone's numbers. The schema is
  `Metrics` in `packages/core/src/metrics.ts`. An extension reads it with
  `spot.api("GET", "/api/metrics?period=7d")`.

### Asking my agent

`POST /api/tasks/:id/ask` runs my agent (the settings' one, or `agent`) with permission "read" in
`folder`: it may look but changes nothing. The first question goes with the Spot; later ones carry
the same session on, while the agent and the folder stay the same. Lines (`AskLine`) are kept
with the Spot: `me` (the question), then `agent` (the answer, `open` while it is being written).
409 while an answer is being written.

### Agents

`GET /api/agents` lists `claude-code` (Claude Code) and `codex` (Codex), with `ok: false` and a
`reason` when one is not installed, the agents extensions registered, and last the scripted agent
`fake`, named "Demo agent" (unit S21), when the desk was started with `SPOT_SCRIPTED_AGENT=1` or
`SPOT_FAKE_AGENT=1`. `models` are the names its model can be set to.

### Extensions

`ExtensionInfo` is `{ id, name, version, description, path, shipped, installed, enabled, icon, view,
error, adds, wouldAdd, badge }`: `shipped` when Spot ships it, `installed` when this desk has it (one Spot
ships that is not installed is listed as available, after the installed ones); `icon` and `view`
are addresses under `/extensions/<id>/` (null when it has none, or cannot be read); `error` says
why it is not loaded (null when it is, or is only switched off); `adds` counts what it registered
while on, `{ kinds, agents, routes }`; `wouldAdd` (unit S37) the same counts from the last time it
was on while the desk has run, kept when it is switched off so it is known without starting it
(null when the desk has not had it on: a desk started with it off does not start it to learn);
`badge` is its item's count (0 for none).

- `POST /api/extensions` takes `{ id }`, one Spot ships (404 when it ships none with that id), or
  `{ path }`, a folder's absolute path (400 when it is not absolute or not a folder). 409 when it is
  installed or added already. A folder whose manifest is wrong is still added and listed with its
  error.
- `PATCH /api/extensions/:id` switches the one with that id on or off; 404 when there is none.
- `DELETE /api/extensions/:id` removes it; 403 for one in `<SPOT_HOME>/extensions/`, 404 when
  there is none.
- `GET /api/artifact-kinds` lists `ArtifactKindInfo`: `{ id, label, icon, hue, ask, hint, from }`,
  `hue` a number from 0 to 360 or null (unit S38), Spot's own first.

### Events

`GET /api/events` is a stream of server-sent events. Each has a name and JSON data; a comment line
comes every 25 s to keep it open.

| Event | Data | When |
| --- | --- | --- |
| `state` | the state, as `GET /api/state` | when anything in it changed: me, people, the hub's link, a signal, the Spots I handled |
| `task` | the `Task` | when one of my Spots arrived or changed, or left me (passed on: its `to` is someone else) |
| `run` | the `Run` | when a run started or changed |
| `log` | `{ runId, line }` | when a line was added to a run's log |
| `ask` | `{ taskId, line }` | when an ask line was added, or its text grew |
| `extensions` | `ExtensionInfo[]`, as `GET /api/extensions` | when the list changed: one installed, added, removed, switched or failing, or its count changed |
| `artifact-kinds` | `ArtifactKindInfo[]`, as `GET /api/artifact-kinds` | when a kind was registered or taken away |

An extension's `spot.on` hears the same events, in the desk's own process. Its own events
(`spot.emit`) are not among them: they go to its own page alone, at `/extensions/<id>/events`.

## The two Spot ships

Both are in the repository's `extensions/` folder, and use nothing this page does not list.

**Tally** (`extensions/tally/`) shows, for each person, how many Spots they sent me and what my runs
for them cost; its item's count is every Spot sent to me.

```
extensions/tally/
  spot-extension.json  the manifest above
  icon.svg             the menu item's icon: a line icon, as Spot's are
  main.js              the route, the count and its own event
  view/index.html      the page
  view/tally.js        the page's script
  view/tally.css       the page's own rules, on top of the tokens
```

`main.js` adds `GET /extensions/tally/api/totals`: it reads the state (me and the people), every
Spot and my runs through `spot.api`, and answers one row for each person, `{ person, tasks, costUsd }`,
the most Spots first. It counts again on `task`, `run` and `state`, sets its count and sends the
rows to its page as `tally:totals`. `view/tally.js` reads the totals once, then draws them from
that event: a card for each person with the face (`spot.face(person.avatar)` on a circle of the
person's colour), the name, the Spot count and the cost. `view/tally.css` takes its colours from
the tokens, so it serves both themes; in the dark one its name is at 22px in the title font, as
Spot's own screens have it, and each card and face has the thin `--line-dim` line.

**GitHub** (`extensions/github/`) adds two kinds of artifact, `github:pr-open` and
`github:pr-merged`, and a page: the comments on GitHub that concern me, read inside Spot (unit
S28) and answered there: a reply, a comment, a thread resolved, a person mentioned (unit S29). An agent hands either kind back on a line `PR: <address>`. The check asks the GitHub CLI,
`gh pr view <address> --json state` (9 s, under the desk's 10): an open pull request holds when it
is open or merged, and also when gh cannot say (no gh, not signed in, another host), with a note
saying so; a merged one holds only when it is merged.

```
extensions/github/
  spot-extension.json  the manifest: its icon, its page, its main
  github.svg           the menu item's and the chips' icon
  main.js              the two kinds; the feed's routes; activate and deactivate
  github.js            every call to GitHub, given the fetch it uses
  feed.js              the feed's rules: the groups, what is new, Done, a resolved thread
  feed-service.js      connecting, looking every minute, what is kept, what the page is told
  store.js             its data folder: the token (0600), the account, the settings, the feed
  made-up.js           the made-up GitHub the demo and every test read (made-up/made-up.json)
  view/index.html      the page (with a Content-Security-Policy of its own)
  view/github.js       the page's script
  view/github.css      the page's own rules, on top of the tokens
  view/safe.js         a comment made safe to show: an allow-list, built again node by node
  view/reply.js        an open conversation's foot: the field, @ and its list, Resolve, Send
  view/clock.js        its times of day, as Spot's screens write them: 16:10, 12/05 16:10
  README.md            connecting, what each button does on GitHub, "Sign in with GitHub"
```

Its page talks to its own routes alone, at `/extensions/github/api/`, and never to GitHub:
`GET state` (`{ connected, login, how, picture, reason, demo, device, settings }`: never a token),
`GET feed` (`{ groups, requests, count, bin }`, as is the event `github:feed`: two groups since
unit S37, "Replies to my comments" and "Mentions of me"; `bin`, newest done first, what was put away
with Done, each `{ id, kind, type, state, title, repo, full, number, ref, file, at, doneAt }`,
`doneAt` null for a mark kept before S37), `GET ways`, `POST refresh`, `POST connect/cli`, `POST connect/token` (`{ token }`),
`POST` and `DELETE connect/device`, `POST disconnect`, `PATCH settings` (`{ repos, bots, clientId }`),
`GET repositories`, `POST seen` and `POST done` (`{ id }`; done keeps when, `doneAt`, and puts it
in the bin: nothing is written to GitHub, and nothing gives it back but a new comment in it), `POST reply` (`{ id, body }`: a reply
in the review thread, or a new comment on the pull request or issue; answers the feed),
`POST resolve` (`{ id }`: a review thread GitHub lets me resolve; answers the feed),
`GET mentionable?id=&q=` (up to eight `{ login, name, picture }` who can be named in the item's
repository, me left out; `[]` when GitHub cannot be asked), and `GET picture?src=` (a picture
GitHub draws, fetched by the desk from GitHub's hosts alone). A write GitHub refuses answers 422
with GitHub's reason, 429 at its limit, 502 when it does not answer; a conversation that takes no
reply answers 409 with why. Its events are `github:state` and
`github:feed`; its count is the feed's new items. Every call to GitHub is made by its main, in the
desk, through `github.js`: the GraphQL API at `api.github.com/graphql` (a search for each part of
the feed, then the comments of what changed, ten at a time; `addPullRequestReviewThreadReply`,
`addComment` and `resolveReviewThread` only when a person presses Send or Resolve;
`mentionableUsers` as they type after @) and the device sign-in at `github.com/login/`. Its limits: two weeks back, 50 conversations in a group, 50 review requests,
the last 30 comments of a conversation and 30 review threads of a pull request; it waits for
GitHub's limit when it is reached. With `SPOT_FAKE_AGENT=1` it asks nobody: the GitHub it reads
and connects to is the made-up one; with `SPOT_SEED=1` (the demo) it starts connected to the
made-up one. The made-up GitHub takes the three writes as GitHub would, refuses one locked
conversation, and keeps a record of what it was sent in its data folder (`made-up-sent.json`, read
by the tests); while a file `made-up-away` is there, it does not answer; the comments listed in a
file `made-up-incoming.json` there (`[{ by, on, html }]`: one of its people, a pull request's,
issue's or review thread's id, the words) are written in as by them, each once, the next time it
is asked (unit S37: the tests and the demo see a conversation leave the bin). Its tests are
`extensions/github/*.test.js` and `apps/web/e2e/github.spec.ts`; `tooling/no-network.js` fails any
unit test that reaches past this machine.

Nothing in either is special to it: Spot's own File, Link and Email
(`apps/desk/src/spot-artifacts/main.ts`) are registered the same way, and the test
`apps/desk/src/extensions/handbook.test.ts` reads every example on this page from the file it
quotes, and runs the agent's.
