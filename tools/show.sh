#!/usr/bin/env bash
# show.sh: puts the last commit into a copy of the repository of its own (~/.cache/spot-show) and
# starts the demo from that copy on the usual ports (4500, 4510, 4511), in place of the one running
# there. The owner can then look at a finished state while agents change this checkout: the copy's
# files do not move under the running demo. The demo's output goes to runs/demo.log.
# SPOT_SHOW_KEEP=1 starts the copy as it is, without moving it to the last commit.
set -u
S=/home/ash/github/spot; C=${SPOT_SHOW:-$HOME/.cache/spot-show}; LOG=$S/runs/demo.log
export PATH=/home/ash/.nvm/versions/node/v24.21.0/bin:$PATH
die(){ echo "show: $*" >&2; exit 1; }
busy(){ ss -ltn | grep -qE ':(4500|4510|4511)\b'; }

# 1. The copy, at this checkout's last commit (before the old demo is stopped, to keep the gap short).
if [ "${SPOT_SHOW_KEEP:-}" = 1 ] && [ -d "$C/.git" ]; then
  :
elif [ -d "$C/.git" ]; then
  git -C "$C" fetch -q origin || die "could not fetch into $C"
  git -C "$C" reset -q --hard origin/main || die "could not move $C to the last commit"
else
  mkdir -p "$(dirname "$C")" || die "could not make $(dirname "$C")"
  git clone -q "$S" "$C" || die "could not copy the repository to $C"
fi
# --offline fails here (pnpm wants its metadata files); --prefer-offline takes the packages from the local store.
( cd "$C" && pnpm install --prefer-offline --frozen-lockfile > "$S/runs/show-install.log" 2>&1 ) \
  || die "pnpm install failed in $C (see runs/show-install.log)"

# 2. Stop the demo on the usual ports. An agent's own demo is started with --ports and is left alone.
pkill -f 'tools/demo\.mjs$' 2>/dev/null
for _ in $(seq 20); do busy || break; sleep 1; done
busy && die "ports 4500, 4510 or 4511 are still taken"

# 3. Start it from the copy and wait for its addresses.
mkdir -p "$S/runs"; : > "$LOG"
( cd "$C" && setsid nohup pnpm demo > "$LOG" 2>&1 < /dev/null & )
for _ in $(seq 240); do grep -q "^Bob: " "$LOG" && break; sleep 1; done
grep -q "^Bob: " "$LOG" || die "the demo did not come up (see runs/demo.log)"
echo "show: commit $(git -C "$C" rev-parse --short HEAD) is up: http://127.0.0.1:4510 (Ash), http://127.0.0.1:4511 (Bob)"
