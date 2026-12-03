# Running Spot

Spot needs Node 24 and pnpm 12.16.1. On the owner's machine:

```sh
export PATH=/home/ash/.nvm/versions/node/v24.21.0/bin:$PATH
pnpm install
```

## The hub

The hub is the team's shared mailbox: people, tasks and files. A team runs one.

```sh
pnpm hub
```

It prints its address and the invite code, for example:

```
Spot hub on http://127.0.0.1:4500
Invite code: 1706f279b8a1fd9a
Home: /home/you/.spot-hub
```

Everyone who joins needs the invite code. Stop the hub with Ctrl+C.

| Variable | Default | What |
| --- | --- | --- |
| `SPOT_HUB_HOME` | `~/.spot-hub` | The hub's folder: `hub.db` (people, tasks, files), `files/` (the bytes), `hub.json` (the invite). |
| `SPOT_HUB_PORT` | `4500` | The port. |
| `SPOT_HUB_HOST` | `127.0.0.1` | The address to listen on. Use `0.0.0.0` to let other machines reach it. |
| `SPOT_INVITE` | made on first start | The invite code. When it is not set, the hub makes one on first start and keeps it in `hub.json`. |

To try a hub without touching `~/.spot-hub`, give it a folder of its own:

```sh
SPOT_HUB_HOME=/tmp/spot-hub-try pnpm hub
```

### Talking to the hub by hand

Every route but `POST /join` needs `Authorization: Bearer <token>`; the token comes back from
`POST /join`. Errors are `{ "error": "…" }`. The routes are listed in section 5 of
[plan/design.md](plan/design.md).

```sh
HUB=http://127.0.0.1:4500
INVITE=<the invite code>

# Join two people (the avatar may be left out: the hub draws one from the name).
curl -s -X POST $HUB/join -H 'content-type: application/json' \
  -d "{\"invite\":\"$INVITE\",\"name\":\"BobBobber\"}"
curl -s -X POST $HUB/join -H 'content-type: application/json' \
  -d "{\"invite\":\"$INVITE\",\"name\":\"Lady Allady\"}"
# Each answers { token, person }. Keep both tokens and the second person's id.
BOB=<Bob's token>; LADY=<Lady's token>; LADY_ID=<Lady's id>

# Bob uploads a file and sends Lady a task with it.
curl -s -X POST "$HUB/files?name=load.csv" -H "authorization: Bearer $BOB" \
  -H 'content-type: text/csv' --data-binary @load.csv          # answers a FileRef
curl -s -X POST $HUB/tasks -H "authorization: Bearer $BOB" -H 'content-type: application/json' \
  -d "{\"to\":\"$LADY_ID\",\"title\":\"Add rate limits\",\"prompt\":\"\",
       \"done\":{\"text\":\"Every route answers 429 past 60 calls.\",\"proofs\":[\"pr-open\"]},
       \"fileIds\":[\"<the file's id>\"]}"

# Lady reads her tasks, one task, the file, and listens for changes.
curl -s $HUB/tasks -H "authorization: Bearer $LADY"
curl -s $HUB/tasks/<task id> -H "authorization: Bearer $LADY"
curl -s $HUB/files/<file id> -H "authorization: Bearer $LADY"
curl -s -N $HUB/events -H "authorization: Bearer $LADY"
```

Files are at most 25 MB. Send them as the raw body with their own `content-type`.

## The desk

Each person runs their own desk. It speaks to the hub for them, keeps their settings and serves
the screens (once they are built: `pnpm --filter @spot/web build`).

```sh
pnpm desk
```

It prints its address and whether it has joined a hub:

```
Spot desk on http://127.0.0.1:4510
Home: /home/you/.spot
Not joined to a hub yet: POST /api/join, or join from the screens.
```

The desk listens on `127.0.0.1` and nowhere else, and it refuses requests whose `Host` or `Origin`
is not this machine (`127.0.0.1` or `localhost`), so a web page elsewhere cannot use it. Stop it
with Ctrl+C.

| Variable | Default | What |
| --- | --- | --- |
| `SPOT_HOME` | `~/.spot` | The desk's folder: `config.json` (the hub's address, this desk's token there and who you are on it; readable by you only) and `desk.db` (settings; runs and their logs). |
| `SPOT_PORT` | `4510` | The port. |

To try a desk without touching `~/.spot`, give it a folder of its own. Two desks on one machine
need a port and a folder each:

```sh
SPOT_HOME=/tmp/spot-ash SPOT_PORT=4510 pnpm desk
SPOT_HOME=/tmp/spot-bob SPOT_PORT=4511 pnpm desk
```

`pnpm dev` starts a hub and a desk together, each started again when its code changes. It reads
the same variables as `pnpm hub` and `pnpm desk`.

While the hub cannot be reached, the desk keeps what it knows, `GET /api/state` says
`"connected": false`, and anything that needs the hub answers 502. It tries again every 3 s and,
once it is back, loads people and tasks again.

### Joining a hub with curl

The screens do this from Settings; by hand it is one call. A desk joins once: to join another hub,
start a desk with another `SPOT_HOME` (or stop it and delete its `config.json`).

```sh
DESK=http://127.0.0.1:4510
curl -s -X POST $DESK/api/join -H 'content-type: application/json' \
  -d '{"hubUrl":"http://127.0.0.1:4500","invite":"<the invite code>","name":"Ash"}'
# Answers the state: { me, hub: { url, connected }, people, signals }.
curl -s $DESK/api/state
```

Before joining, `me` is null and the routes for me, tasks and files answer
409 `{ "error": "not joined" }`.

### Using a desk by hand

Every route is listed in [plugins.md](plugins.md). With two desks joined (Ash on 4510, Bob on
4511):

```sh
ASH=http://127.0.0.1:4510; BOB=http://127.0.0.1:4511
BOB_ID=<Bob's id, from GET $BOB/api/state>

# Ash attaches a file and sends Bob a task.
curl -s -X POST "$ASH/api/files?name=load.csv" -H 'content-type: text/csv' --data-binary @load.csv
curl -s -X POST $ASH/api/tasks -H 'content-type: application/json' \
  -d "{\"to\":\"$BOB_ID\",\"title\":\"Add rate limits\",\"prompt\":\"\",
       \"done\":{\"text\":\"Every route answers 429 past 60 calls.\",\"proofs\":[\"pr-open\"]},
       \"fileIds\":[\"<the file's id>\"]}"

# Bob's inbox (signals.inbox in his state is now 1), the file, and his event stream.
curl -s "$BOB/api/tasks?box=inbox"
curl -s $BOB/api/files/<file id> -o load.csv
curl -s -N $BOB/api/events

# Bob sends it back; it shows as rejected in Ash's sent box. Ash revises it, or withdraws it.
curl -s -X POST $BOB/api/tasks/<task id>/reject -H 'content-type: application/json' \
  -d '{"reason":"Wrong repository."}'
curl -s "$ASH/api/tasks?box=sent"
curl -s -X POST $ASH/api/tasks/<task id>/revise -H 'content-type: application/json' \
  -d '{"title":"Add rate limits to feed-service","prompt":"","done":{"text":"…","proofs":[]}}'
curl -s -X POST $ASH/api/tasks/<task id>/withdraw

# Settings, and the folders under a folder (for the folder picker).
curl -s $ASH/api/settings
curl -s -X PATCH $ASH/api/settings -H 'content-type: application/json' \
  -d '{"permission":"ask","folders":["/home/you/code/feed-service"]}'
curl -s "$ASH/api/folders?under=/home/you/code"
```

## Checks

```sh
pnpm check     # Biome, type checks, unit tests
pnpm format    # let Biome fix the formatting
```

The unit tests need no network and touch neither `~/.spot` nor `~/.spot-hub`: each test gives the
hub and every desk a temporary folder.
