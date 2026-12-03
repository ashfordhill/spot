#!/usr/bin/env bash
# run-plan.sh [unit ...]: runs units of docs/plan/units one after another, each with a fresh
# Opus 5.5 agent (the "builder" role of the owner's agent launcher: Opus, full permissions, no web).
# It waits out usage limits and carries on. Safe to start again: finished units are skipped.
# State and replies are kept in runs/ (not committed); the log is runs/log.
set -u
S=/home/ash/github/spot; U=$S/docs/plan/units; R=$S/runs; LOG=$R/log; mkdir -p "$R"
RA=/home/ash/github/munkee-setup/design/run-agent.sh
export PATH=/home/ash/.nvm/versions/node/v24.21.0/bin:$PATH
say(){ echo "$(date '+%F %T') $*" >> "$LOG"; }
stop(){ say "STOPPED: $*"; echo "SPOT PLAN STOPPED: $*"; exit 1; }
finished(){ grep -q -m1 -E '^[*#` ]*(DONE|BLOCKED)' "$1" 2>/dev/null; }
ok(){ grep -q -m1 -E '^[*#` ]*DONE' "$R/$1.reply" 2>/dev/null; }
refused(){ # a run that hit its own time limit (exit 124, no record) was not refused
  if [ ! -s "$1.json" ] && grep -q "^exit 124" "$1.time" 2>/dev/null; then return 1; fi
  node -e '
  const fs=require("fs");let j;try{j=JSON.parse(fs.readFileSync(process.argv[1]+".json","utf8"))}catch{process.exit(0)}
  const t=String(j.result??"");
  if(j.is_error&&(t.trim()===""||/limit|overload|rate|quota|capacity|credit|\b5\d\d\b/i.test(t)))process.exit(0);
  process.exit(1)' "$1"; }
lost(){ grep -q -i "no conversation found" "$1.json" "$1.err" 2>/dev/null; }
agent(){ local name=$1 role=$2 cwd=$3 prompt=$4 min=$5; shift 5
  local out="$R/$name" n tries=0
  [ -f "$out.done" ] && return 0
  { echo "Carry on with this task from where you are and finish it. Here it is again, in case it did not reach you whole:"; echo; cat "$prompt"; } > "$out.again.txt"
  n=$(ls "$out"-[0-9]*.time 2>/dev/null | wc -l)
  while :; do
    if [ "$n" -gt 0 ] && finished "$out-$n.txt"; then break; fi
    n=$((n + 1))
    if [ ! -f "$out.session" ]; then
      cat /proc/sys/kernel/random/uuid > "$out.session"; say "$name start"
      "$RA" "$role" "$cwd" "$prompt" "$out-$n" "$min" --session-id "$(cat "$out.session")" "$@" >> "$LOG" 2>&1
    else
      say "$name resume (file $n)"
      "$RA" "$role" "$cwd" "$out.again.txt" "$out-$n" 120 --resume "$(cat "$out.session")" "$@" >> "$LOG" 2>&1
    fi
    if finished "$out-$n.txt"; then break; fi
    if refused "$out-$n"; then
      if lost "$out-$n"; then rm -f "$out.session"; fi
      say "$name: the service refused or the session was cut off; waiting 30 minutes"; sleep 1800
    else
      tries=$((tries + 1)); if [ "$tries" -gt 5 ]; then say "$name gave up: six replies without DONE"; return 1; fi
    fi
  done
  cp "$out-$n.txt" "$out.reply"; date > "$out.done"; say "$name finished: $(head -c 60 "$out.reply" | head -1)"; }

# With no arguments, the first nine units; otherwise the units named (for example: s10 s11).
units=("$@"); [ ${#units[@]} -eq 0 ] && units=(s1 s2 s3 s4 s5 s6 s7 s8 s9)
say "plan begins: ${units[*]}"
for u in "${units[@]}"; do
  cat "$U/common.txt" "$U/$u.txt" > "$R/$u.prompt.txt"
  agent "$u" builder "$S" "$R/$u.prompt.txt" 300
  ok "$u" || stop "$u did not finish (see runs/$u.reply)"
  say "$u is at commit $(git -C "$S" rev-parse --short HEAD)"
done
date > "$R/done"; say "units done: ${units[*]}"; echo SPOT PLAN DONE
