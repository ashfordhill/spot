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
- 404: no such task, file or route.
- 409: `{ "error": "not joined" }` from the me, tasks and files routes before the desk has joined
  a hub; `already joined` from `POST /api/join` after; a name that is taken.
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

### Events

`GET /api/events` is a stream of server-sent events. Each has a name and JSON data; a comment line
comes every 25 s to keep it open.

| Event | Data | When |
| --- | --- | --- |
| `state` | the state, as `GET /api/state` | when anything in it changed: me, people, the hub's link, a signal |
| `task` | the `Task` | when one of my tasks arrived or changed |
