# The rules

What Spot does with a task, written from the code as it is after unit S23, for the owner to read
and correct. "The receiver" is the person a task was sent to; "the sender" is the person who sent
it. A task for myself has me as both.

## The three screens

- **Inbox**: everything that needs me, one list in four groups, in this order: New, Paused or
  failed, To review, Sent back. A group shows only when it holds something, under a head line with
  its name and count. The third column is a date: "Received" (New, To review, Sent back) or
  "Since" (Paused or failed). The number beside "Inbox" is how many things the list holds.
- **Dashboard**: my work, four lanes: Todo (the same four groups as the inbox), Running, In
  review, Done.
- **Sent**: what I sent to others, four lanes: Todo (To review, then Sent back), Waiting,
  Running, Done.

Only the latest run of a task is on a board. A run whose task has since moved on (sent back,
passed on, back in my inbox, withdrawn) leaves the board.

**Times on cards.** A running run shows a clock that counts up from its last start, every second,
the same for both people: a failed or stopped run told something starts again, and its clock with
it; an answer, a permission or an artifact does not start it over (S25). A done run shows how long
the agent worked. A task done by hand shows "by hand" instead. Nothing
else on a card shows a time. Inbox rows always give their date.

**Badges.** Only in the Done lanes, the In review lane and on receipts: "Done", "Sent back",
"Forwarded to" (with the face and name), "In review". Nothing in Todo, Running or Waiting has one.

**Orders.** Inbox groups and Todo groups: oldest first. Done: newest first, by when each ended.
Running (Dashboard): latest started first. Sent's other lanes: newest sent first.

## Each state, from both sides

### Waiting (sent, not started)

The receiver
- Inbox, New. Dashboard, Todo, New.
- Tile: the pencil on paper. No badge. No time on the card; the row says when it arrived.
- Pressing opens the task box.
- Can: run it (the prompt can be edited first; agent, folder and permission on chips), ask my own
  agent about it, send it back with a reason, pass it on to someone else (a button, or by dragging
  the row onto a face), or finish it by hand with a link or a file.

The sender
- Sent, Waiting.
- Tile: the hourglass (yellow). No badge, no time.
- Pressing opens the task, read-only.
- Can: withdraw it (the bin).

### Running

The receiver
- Dashboard, Running.
- Tile: the three hopping dots. The clock counts from the last start. No badge.
- Pressing opens the run.
- Can: say something to the agent (heard while it works), stop it.

The sender
- Sent, Running. Same tile, the clock counts from the last start.
- Pressing opens the task, read-only.
- Can: nothing; wait.

### Paused: needs input, needs a permission, waits for an artifact

The receiver
- Inbox, Paused or failed. Dashboard, Todo, Paused or failed.
- Tile: a question bubble (input), a key (permission), the missing artifact's icon or a paperclip
  (artifact). Under the title: the question, what was refused, or "Waiting for an artifact".
- No time on the card; the row's "Since" says when it paused. No badge.
- Pressing opens the run.
- Can: answer in the field; allow or refuse the tool; give a link or a file and "Accept", or
  "Check again"; stop it.

The sender
- Sent, Running: for the hub the task is still running.
- Tile: the dots; its label says what the run needs. No clock: the run is not running (S23 fix).
  No badge.
- Pressing opens the task, read-only. Can: nothing; wait.

### Failed, and stopped

The receiver
- Inbox, Paused or failed. Dashboard, Todo, Paused or failed. Never in Done.
- Tile: the red warning triangle (failed) or the filled square (stopped). Under the title: the
  error, or "Stopped".
- No time on the card; the row's "Since". No badge.
- Pressing opens the run.
- Can: say something, which starts the same run again where it was; open the receipt and write
  the sender a line on it.

The sender
- Sent, Waiting: the task is with the receiver, who must act.
- Tile: the triangle or the square; for a failure, the error. No badge, no time.
- Pressing opens the task, read-only, with the summary and the receipt.
- Can: nothing.

### In review (the task was sent with "Review before done")

The receiver
- Dashboard, In review. Not in the inbox: nothing for me to do.
- Tile: the eye with a check (sky). Under the title: the summary. Badge "In review". No time.
- Pressing opens the run, whose head says "In review by" the sender; for a task done by hand, its
  small read-only box.
- Can: nothing; wait.

The sender
- Inbox, To review. Dashboard, Todo, To review. Sent, Todo, To review.
- Tile: the eye with a check. Under the title: the summary. "From" is the person who did it; the
  row says when it came for review. No badge, no time on the card.
- Pressing opens the review box: the Definition of Done, the prompt as run, the summary, every
  artifact (each opens) and the receipt.
- Can: "Sign off" (it is done), or "Send back" with what should change.

### Returned for changes

- Done by an agent: the task runs again for the hub. The receiver's run waits for input, in the
  inbox's Paused or failed, asking "<sender> wants changes: <reason>"; the answer field holds the
  reason, to send on as it is or rewritten; the same session goes on. When it ends with its
  artifacts holding it is in review again. The sender sees it in Sent, Running, with no clock.
- Done by hand: it waits again, in the receiver's New; the task box shows "<sender> wants
  changes: <reason>" above the Definition of Done. The sender sees it in Sent, Waiting.
- The card counts it: "returned ×2" from the second time.

### Done

The receiver
- Dashboard, Done.
- A run: the check (mint), the summary, how long the agent worked, the cost, the badge "Done"
  (it lands when it turns done while the screen is open). Pressing opens the run.
- Done by hand: the check, what I did, "by hand", "Done". Pressing opens its small box.
- Can: write the sender a line on the receipt.

The sender
- Sent, Done.
- Tile: the check. The summary, how long the agent worked (nothing for one done by hand), the
  badge "Done".
- Pressing opens the task, read-only: the summary, the artifacts, the receipt.

### Sent back

The receiver (who sent it back)
- Dashboard, Done: the spot-back tile, the reason, the badge "Sent back". No time.
- Pressing opens its small box. Can: nothing more; it comes back to New if the sender sends it
  again.

The sender
- Inbox, Sent back. Dashboard, Todo, Sent back. Sent, Todo, Sent back.
- Tile: the spot-back icon. Under the title: the reason; "From" is who sent it back.
- Pressing opens the box to revise it.
- Can: change it and send it again, or withdraw it (the bin).

### Passed on

- The one who passed it: Dashboard, Done, the spot-forward tile and the badge "Forwarded to"
  the new person. The hub no longer lets them read the task; their desk keeps its own record.
- The new receiver: Inbox, New, as any waiting task, with "via" and the faces of those who
  passed it.
- The sender: the card shows the person it is with now, with a small forward arrow.

### Withdrawn

- Gone from every board, on both sides.

## What lights the spot

The orange spot means "this needs you".
- On the rail, on Inbox alone, while my inbox holds anything; it beats for ten seconds when the
  number goes up. Dashboard and Sent never have one on the rail.
- On the head of a Todo lane (Dashboard, Sent) while that lane holds anything.
- Inside the spot-back and spot-forward icons it is the task itself, being moved.
- Nowhere else.

## Artifacts

- An artifact shows the work: a link (an http or https address), a file handed back, or a pull
  request.
- No task becomes done, or goes to review, without at least one artifact that holds.
- The sender may name the kinds wanted (pull request open, pull request merged, file, link); then
  each one named must hold. Naming none, any one will do.
- A run whose agent says it is done without one waits ("Waiting for an artifact"). The receiver
  can give a link or a file, then "Accept".
- Finishing by hand needs a link or a file.
- A link is checked for its form only and never fetched. A file must be at the hub. A pull
  request is checked for being open or merged.

## Review before done

- A switch in the new-task box, off by default: "You sign off before it counts as done". Not
  shown for a task to myself.
- When such a task would be done, it is in review instead, with its result.
- Only the sender moves it then: sign off (done) or send back with what should change (1 to
  2,000 characters). Nothing else can be done to it while in review.

## A task for myself

- Written in the inbox's quick line, or sent to myself from the task box. "From" says "You".
- It may wait with no Definition of Done; it needs one to be run or passed on, not to be done by
  hand.
- It is never sent back: I remove it instead. It never goes to review. It is on no Sent board.

## The receipt

- It holds: the task (title, sender, receiver, who passed it, the Definition of Done); how it
  ended; when it started and ended; the prompt as sent and as run; every input the receiver gave
  the agent, in order and with its time (answers, messages, permissions, stops, artifacts given
  by hand); the agent and model; how long it worked, its turns and tokens; the cost; the
  artifacts and the files handed back; the summary; the receiver's line to the sender; how many
  times it was sent back and returned.
- Who can read it: the sender and the person the task is with, once a run of it has ended or it
  was done by hand. Nobody else, not even someone who passed it on.
- It opens from a run that has ended, and from the task's box on Sent.

## Who can read a task

Only its sender and the person it is with now. Anyone else is told it does not exist.

## Not decided

Things the code does that no one chose on purpose:
- The hub lets a receiver send back a task whose run failed or was stopped, but no screen offers
  it: from the run, they can only start it again.
- A failed or stopped task sits in the sender's Waiting with nothing the sender can do: withdraw
  is only for a task that waits or was sent back.
- The sender's card of a run that waits for its receiver says so only in its tile's label; its
  second line is still the Definition of Done.
- The receiver can write the line to the sender on a failed or stopped run too, not only a done
  one; never while it is in review.
- A withdrawn task leaves no trace with its receiver.
- The inbox's "Sent back" group heads its date column "Received": it is when it was sent back.
- Running on the Dashboard is latest started first, Sent's lanes newest sent first; no one chose
  either.
