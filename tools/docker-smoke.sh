#!/usr/bin/env bash
# tools/docker-smoke.sh <image> [<port> <port>]: checks Spot's demo image (unit S41), the same here
# as in .github/workflows/docker.yml before an image is called latest.
#
# It starts the image as the guide says, publishing Ash's desk and Bob's on the host's loopback at
# the two ports given (default 4510 and 4511), and checks: it becomes healthy and prints the two
# addresses; both desks answer, as Ash and as Bob; the page and its script load; Ash's In has the
# examples; a Spot Ash sends through the desk's route arrives on Bob's desk; only the two desks'
# ports are published and the hub's is closed on the container's address; nothing runs as root.
# Then `docker stop` (SIGTERM) stops it within a few seconds; started again it is a fresh demo as
# good as the first; and SIGINT (what Ctrl-C sends) stops it within a few seconds too.
#
# It needs docker, curl and node. The container is named spot-demo-smoke-<pid> and removed at the
# end, whatever happens; its output is shown when a check fails.
set -euo pipefail

IMAGE=${1:?"usage: tools/docker-smoke.sh <image> [<Ash's port> <Bob's port>]"}
ASH_PORT=${2:-4510}
BOB_PORT=${3:-4511}
NAME=spot-demo-smoke-$$
ASH=http://127.0.0.1:$ASH_PORT
BOB=http://127.0.0.1:$BOB_PORT
# How long a start may take: the examples are made each start.
START_SECONDS=${SPOT_SMOKE_START_SECONDS:-300}
# How long a stop may take: "within a few seconds".
STOP_SECONDS=8

say() { echo "smoke: $*"; }
fail() {
  echo "smoke: FAILED: $*" >&2
  exit 1
}
finish() {
  local status=$?
  if [ "$status" -ne 0 ]; then
    echo "smoke: the container's output:" >&2
    docker logs "$NAME" 2>&1 | tail -80 >&2 || true
  fi
  docker rm -fv "$NAME" >/dev/null 2>&1 || true
  exit "$status"
}
trap finish EXIT

get() { curl --fail --silent --show-error --max-time 10 "$@"; }

# Reads JSON on stdin and prints what the JavaScript expression makes of it (`it` is the JSON).
js() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const it=JSON.parse(s);const v=('"$1"');process.stdout.write(typeof v==="string"?v:JSON.stringify(v))})'; }

healthy() {
  local waited=0 health
  while :; do
    [ "$(docker inspect --format '{{.State.Running}}' "$NAME")" = true ] ||
      fail "the container stopped while it started"
    health=$(docker inspect --format '{{.State.Health.Status}}' "$NAME")
    [ "$health" = healthy ] && break
    [ "$waited" -ge "$START_SECONDS" ] && fail "not healthy after ${START_SECONDS}s (it is $health)"
    sleep 2
    waited=$((waited + 2))
  done
  say "healthy after about ${waited}s"
}

check_running_demo() {
  docker logs "$NAME" 2>&1 | grep -q "Ash  http://localhost:4510" || fail "the output does not give Ash's address"
  docker logs "$NAME" 2>&1 | grep -q "Bob  http://localhost:4511" || fail "the output does not give Bob's address"

  [ "$(get "$ASH/api/state" | js 'it.me.name')" = Ash ] || fail "the desk at $ASH is not Ash's"
  [ "$(get "$BOB/api/state" | js 'it.me.name')" = Bob ] || fail "the desk at $BOB is not Bob's"
  say "both desks answer: Ash at $ASH, Bob at $BOB"

  local page script
  page=$(get "$ASH/")
  grep -q '<div id="root">' <<<"$page" || fail "Ash's page is not Spot's"
  script=$(grep -o 'src="/assets/[^"]*\.js"' <<<"$page" | head -1 | cut -d'"' -f2)
  [ -n "$script" ] || fail "Ash's page names no script"
  get "$ASH$script" --output /dev/null || fail "Ash's page's script does not load"
  get "$BOB/" | grep -q '<div id="root">' || fail "Bob's page is not Spot's"
  say "the page and its script load"

  local waiting
  waiting=$(get "$ASH/api/tasks?box=inbox" | js 'it.length')
  [ "$waiting" -ge 1 ] || fail "Ash's In has no examples"
  say "Ash's In has the examples ($waiting new)"
}

# 1. The first start.
say "starting $IMAGE on $ASH_PORT and $BOB_PORT"
docker run -d --name "$NAME" -p "127.0.0.1:$ASH_PORT:4510" -p "127.0.0.1:$BOB_PORT:4511" "$IMAGE" >/dev/null
healthy
check_running_demo

# A Spot sent by Ash arrives on Bob's desk.
bob_id=$(get "$ASH/api/state" | js 'it.people.find((one) => one.name === "Bob").id')
title="Smoke check $(date +%s)"
sent=$(get -X POST "$ASH/api/tasks" -H 'content-type: application/json' \
  --data "{\"to\":\"$bob_id\",\"title\":\"$title\",\"prompt\":\"\",\"done\":{\"text\":\"It is in Bob's In.\",\"proofs\":[]},\"fileIds\":[]}" |
  js 'it.id')
[ -n "$sent" ] || fail "Ash's desk did not send the Spot"
arrived=false
for _ in $(seq 30); do
  if get "$BOB/api/tasks?box=inbox" | js "it.some((one) => one.id === \"$sent\")" | grep -q true; then
    arrived=true
    break
  fi
  sleep 1
done
[ "$arrived" = true ] || fail "the Spot Ash sent did not arrive on Bob's desk"
say "a Spot sent by Ash arrives on Bob's desk"

# Only the two desks are published; the hub is closed on the container's own address.
published=$(docker port "$NAME" | cut -d' ' -f1 | sort | tr '\n' ' ')
[ "$published" = "4510/tcp 4511/tcp " ] || fail "published: $published"
docker exec "$NAME" node -e '
  const net = require("node:net");
  const own = Object.values(require("node:os").networkInterfaces()).flat()
    .find((one) => !one.internal && one.family === "IPv4").address;
  const socket = net.connect(4500, own);
  socket.on("connect", () => { console.error(`the hub answers on ${own}:4500`); process.exit(1); });
  socket.on("error", () => process.exit(0));
' || fail "the hub can be reached from outside the container"
say "only the two desks' ports are published; the hub's is closed"

# Nothing runs as root.
root_processes=$(docker exec "$NAME" sh -c 'grep -l "^Uid:[[:space:]]*0[[:space:]]" /proc/[0-9]*/status 2>/dev/null | wc -l')
[ "$root_processes" -eq 0 ] || fail "$root_processes processes run as root"
say "nothing runs as root"

# 2. docker stop (SIGTERM).
started=$(date +%s%N)
docker stop --timeout 30 "$NAME" >/dev/null
took=$((($(date +%s%N) - started) / 1000000))
code=$(docker inspect --format '{{.State.ExitCode}}' "$NAME")
[ "$code" -eq 0 ] || fail "docker stop: it ended with $code"
[ "$took" -lt $((STOP_SECONDS * 1000)) ] || fail "docker stop took ${took} ms"
say "docker stop: stopped in ${took} ms"

# 3. A second start: a fresh demo, as good as the first.
docker start "$NAME" >/dev/null
healthy
check_running_demo
get "$BOB/api/tasks?box=inbox" | js "it.some((one) => one.id === \"$sent\")" | grep -q false ||
  fail "the second start is not a fresh demo: the Spot sent before is still there"
say "started again: a fresh demo"

# 4. SIGINT, what Ctrl-C sends.
started=$(date +%s%N)
docker kill --signal INT "$NAME" >/dev/null
docker wait "$NAME" >/dev/null
took=$((($(date +%s%N) - started) / 1000000))
code=$(docker inspect --format '{{.State.ExitCode}}' "$NAME")
[ "$code" -eq 0 ] || fail "Ctrl-C: it ended with $code"
[ "$took" -lt $((STOP_SECONDS * 1000)) ] || fail "Ctrl-C took ${took} ms"
say "Ctrl-C (SIGINT): stopped in ${took} ms"

say "passed"
