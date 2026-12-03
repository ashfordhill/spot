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

## Checks

```sh
pnpm check     # Biome, type checks, unit tests
pnpm format    # let Biome fix the formatting
```

The unit tests need no network and touch neither `~/.spot` nor `~/.spot-hub`: each test gives the
hub a temporary folder.
