# The rules

What Spot does with a task, written from the code as it is after unit S30, for the owner to read
and correct. "The receiver" is the person a task was sent to; "the sender" is the person who sent
it. A task for myself has me as both.

## The three screens

One place for each task (S26): a task is on one screen at a time, in one group or lane.

- **Inbox**: what needs me, in two columns side by side (one under the other in a narrow window,
  Requests first). Left, **Requests**: New, Review, Sent back. Right, **Stopped or failed**:
  Stopped, Failed. Each column is a table with its name and count at the head; a group shows only
  when it holds something, under a small head line with its name and count; a column with nothing
  in it says so in one dim line ("Nothing new, nothing to review, nothing sent back." / "None of
  your runs is stopped or failed."). Each row: its state's tile, the title, one or two lines of
  why, the artifacts asked for or handed back, the person and the date ("Received", "Since" or
  "Sent back" in its title). The number beside "Inbox" is both columns together.
- **Dashboard**: my work that does not need me now, three lanes: Running, In review, Done.
- **Sent**: what I asked of others that does not need me now, three lanes: Waiting, Running,
  Done. On its bar, after the title, the bin: what I sent and withdrew (S30).

**Send a task** is the first thing in the menu, above Inbox, on every screen (S30): the orange
spot with a dark plus, and the words. It opens the new-task box over the screen I am on and lights
no menu item. Where the menu shows icons alone, it is the spot, titled "Send a task".

There is no Todo lane: what needs me is in the Inbox, and only there. Only the latest run of a
task is on a board. A run whose task has since moved on (sent back, passed on, back in my inbox,
withdrawn) leaves the board.

**Tiles.** Every row and card starts with its state's tile, one icon for each state, named by its
title: New (the spot coming in, paper), Review (the eye with a check, sky), Sent back (the spot
going back, paper), Stopped (a filled rounded square, yellow), Failed (the warning triangle, red),
Awaiting (the hourglass, lilac: someone else has to act), Running (three hopping dots, aqua; still
for a person who asks for less motion), Done (the check, mint), Forwarded (the spot going on,
paper).

**Times on cards.** A running run shows a clock that counts up from its last start, every second,
the same for both people: a failed or stopped run told something starts again, and its clock with
it; an answer, a permission or an artifact does not start it over (S25). A done run shows how long
the agent worked. A task done by hand shows "by hand" instead. Nothing else on a card shows a time.
Inbox rows always give their date.

**Badges.** Only in the Done lanes, the In review lane and on receipts: "Done", "Sent back",
"Forwarded to" (with the face and name), "In review". Nothing in Running or Waiting has one.

**Orders.** Inbox groups: oldest first. Done: newest first, by when each ended. Running
(Dashboard): latest started first. Sent's Waiting and Running: newest sent first.

## Each state, from both sides

### Waiting (sent, not started)

The receiver
- Inbox, Requests, New.
- Tile: New. Under the title: the Definition of Done, then "Requested artifact:" and its chips. No
  badge. The row says when it arrived.
- Pressing opens the task box.
- Can: run it (the prompt can be edited first; agent, folder and permission on chips), ask my own
  agent about it, send it back with a reason, pass it on to someone else (a button, or by dragging
  the row onto a face), or finish it by hand with a link, a file or a line of text (an email's
  "Sent to").

The sender
- Sent, Waiting.
- Tile: Awaiting. Under the title: the Definition of Done. No badge, no time.
- Pressing opens the task, read-only.
- Can: withdraw it ("Withdraw: moves it to the bin").

### Running

The receiver
- Dashboard, Running.
- Tile: Running. Under the title: the folder. The clock counts from the last start. No badge.
- Pressing opens the run.
- Can: say something to the agent (heard while it works), stop it.

The sender
- Sent, Running. Tile: Running, the clock counts from the last start.
- Pressing opens the task, read-only.
- Can: nothing; wait.

### Stopped: a question, a permission, an artifact, stopped by me

The receiver
- Inbox, Stopped or failed, Stopped.
- Tile: Stopped, whatever the kind of stop. Under the title, which kind: "Has a question: <the
  question>", "Needs a permission before it can go on.", "Needs an artifact: <the labels of the
  kinds missing>." (for example "File", "Pull request · merged"), "Stopped by you.".
- The row's "Since" says when it stopped. No badge.
- Pressing opens the run.
- Can: answer in the field; allow or refuse the tool; give a link, a file or a line of text (an
  email's "Sent to") and "Accept", or "Check again"; stop it; say something to a stopped run, which
  starts it again where it was.

The sender
- Sent, Waiting: no agent works on it; it is with the receiver.
- Tile: Awaiting. Under the title, why, in the receiver's name: "Bob's run has a question", "Bob's
  run needs a permission", "Bob's run needs an artifact", "Bob's run was stopped". No clock, no
  badge.
- Pressing opens the task, read-only. Can: nothing; wait.

### Failed

The receiver
- Inbox, Stopped or failed, Failed. Never in Done.
- Tile: Failed. Under the title: the error. No badge.
- Pressing opens the run.
- Can: say something, which starts the same run again where it was; open the receipt and write
  the sender a line on it.

The sender
- Sent, Waiting.
- Tile: Failed. Under the title: "Bob's run failed: <the error>". No badge, no time.
- Pressing opens the task, read-only, with the summary and the receipt.
- Can: nothing.

### In review (the task was sent with "Review before done")

The receiver
- Dashboard, In review. Not in the inbox: nothing for me to do.
- Tile: Awaiting. Under the title: the summary. Badge "In review". No time.
- Pressing opens the run, whose head says "In review by" the sender; for a task done by hand, its
  small read-only box.
- Can: nothing; wait.

The sender
- Inbox, Requests, Review. Not on Sent.
- Tile: Review. Under the title: the summary, then "Handed back:" and a chip for each artifact
  that holds. "From" is the person who did it; the row says when it came for review.
- Pressing opens the review box: the Definition of Done, the prompt as run, the summary, every
  artifact (each opens) and the receipt.
- Can: "Sign off" (it is done), or "Send back" with what should change.

### Returned for changes

- Done by an agent: the task runs again for the hub. The receiver's run waits for input, in the
  inbox's Stopped, its line "<sender> wants changes: <reason>"; the answer field holds the reason,
  to send on as it is or rewritten; the same session goes on. When it ends with its artifacts
  holding it is in review again. The sender sees it in Sent, Waiting: "You asked Bob for changes:
  <reason>".
- Done by hand: it waits again, in the receiver's New; the task box shows "<sender> wants
  changes: <reason>" above the Definition of Done; the Dashboard's record of it goes. The sender
  sees it in Sent, Waiting, with the same line.
- The card counts it: "returned ×2" from the second time.

### Done

The receiver
- Dashboard, Done.
- A run: Done tile, the summary, how long the agent worked, the cost, the badge "Done" (it lands
  when it turns done while the screen is open). Pressing opens the run.
- Done by hand: Done tile, what I did, "by hand", "Done". Pressing opens its small box.
- Can: write the sender a line on the receipt.

The sender
- Sent, Done.
- Tile: Done. The summary, how long the agent worked (nothing for one done by hand), the badge
  "Done".
- Pressing opens the task, read-only: the summary, the artifacts, the receipt.

### Sent back

The receiver (who sent it back)
- Dashboard, Done: the Sent back tile, the reason, the badge "Sent back". No time.
- Pressing opens its small box. Can: nothing more; it comes back to New if the sender sends it
  again.

The sender
- Inbox, Requests, Sent back. Not on Sent.
- Tile: Sent back. Under the title: the reason; "From" is who sent it back.
- Pressing opens the box to revise it.
- Can: change it and send it again, or withdraw it: it goes to the bin.

### Passed on

- The one who passed it: Dashboard, Done, the Forwarded tile and the badge "Forwarded to" the new
  person, while it waits with them or anyone after. The hub no longer lets them read the task;
  their desk keeps its own record. If it comes back to them, it is in their New again, and the
  record goes.
- The new receiver: Inbox, New, as any waiting task, with "via" and the faces of those who passed
  it.
- The sender: Sent, where its status puts it; the card shows the person it is with now, with a
  small forward arrow.

### Withdrawn

The sender (S30)
- In the bin, on Sent's bar after the title, and nowhere else: in no lane, on no other screen. The
  bin's button carries a small quiet count while it holds anything; its title says "The bin: <n>
  withdrawn tasks".
- Pressing the bin opens "Withdrawn": each task's title, who it was sent to and when it was
  withdrawn, newest first. Empty, it says "Nothing withdrawn."
- Pressing a row opens the task, read-only. Can: nothing more; there is no putting back and no
  emptying the bin.

The receiver
- Gone from every screen.

### A task for myself

- Inbox (New, Stopped, Failed) or Dashboard (Running, Done; never In review); never on Sent.

## What lights the spot

The orange spot means "this needs you", and the task itself where it moves.
- The menu has one count, on the Inbox: at the right edge of its item, a small round chip in the
  spot's colour with a dark number, how many things the Inbox holds (both columns); nothing at
  zero. It beats for ten seconds when the number goes up. Where the menu shows icons alone, the
  chip sits on the icon's corner.
- The Inbox's icon is the spot coming in: its dot is orange while the Inbox holds anything, a
  hollow ring when it is empty.
- The Dashboard's icon is the stencil with its top-left square in the spot's colour; Sent's is the
  spot going out, its dot always orange. These are part of their drawings: nothing changes them.
- Inside the New, Sent back and Forwarded tiles, and the badges, the spot is the task itself, being
  moved.
- Nowhere else: no lane head and no other menu item lights.

## Artifacts

- An artifact shows the work. Its kinds are the desk's (S27): one registry, to which Spot's own
  File (a file handed back), Link (an http or https address) and Email (a line of text: who it went
  to, and its subject) are added the same way as an extension's: GitHub's "Pull request · open" and
  "Pull request · merged". Nothing else in Spot names a kind; the hub knows none.
- One chip for each kind, the same everywhere: the kind's icon and its label ("File" with the
  paperclip, "Link", "Email" with the envelope, GitHub's with the GitHub mark). Where a row or a box
  lists the kinds a task asks for, the list is labelled "Requested artifact:"; where it lists what
  came back, "Handed back:". A line of text handed back reads "<label> · <the field's words> <the
  text>" ("Email · sent to Dana"). The new-task box's picker is labelled "Requested artifact" and
  offers the sender's own desk's kinds, Spot's first, then each extension's in the order
  registered. No row or card shows an attachment mark.
- A task carries the label of each kind it asks for, so a desk or a hub without the kind can still
  say it.
- No task becomes done, or goes to review, without at least one artifact that holds. The hub
  refuses it otherwise, reading what the desk's check found.
- The sender may name the kinds wanted; then each one named must hold. Naming none, any one will
  do. A task may ask for an open and a merged pull request both.
- What holds: the desk checks each artifact's form (an http or https address, one line of 1 to 500
  characters, a file at the hub), then its kind's check, if the kind has one (10 s). A link is
  checked for its form only and never fetched. A file must be at the hub. An open pull request
  holds when it is open or merged, and when `gh` cannot say (with a note saying so); a merged one
  only when it is merged; an address not shaped like a pull request's holds for neither.
- "Not checked": a kind with no check (Email) holds when it is given, and wherever an artifact's
  state is shown it says "not checked", in dim words. A check that throws or takes longer than
  10 s does not hold, and is "not checked", with a note. Spot sends no mail and reads none.
- A kind the desk does not have: its chip is dim, in the label the task carries, titled "From an
  extension this desk does not have". When the kind is of an extension Spot ships, the task box and
  the run's screen end the row with "Install <name>"; one press installs it, and nothing is
  installed without that press. Without it the person can still read the task, run it and hand
  back other artifacts; that kind is "not checked" and does not hold.
- A run whose agent says it is done while a kind asked for does not hold, or with none that holds,
  waits (Stopped, "Needs an artifact: …"). The receiver can give a link, a file or a line of text
  ("Sent to"), then "Accept"; at most one at a time. Accept takes the run as done once at least one
  artifact holds, counting what was given; a kind asked for that still does not hold is accepted so.
- Finishing by hand needs exactly one: a link, a file, or a line of text.
- What is given by hand (finishing by hand, or Accept) is of the first kind it holds for: first the
  kinds the task asks for in that form (a link, a file, a line of text) that have not held yet,
  then the desk's kinds of that form, Spot's first. When it holds for none it is of the first kind
  tried and does not hold (finishing by hand is then refused: "What was handed back does not
  hold"). So a pull request's address given on a task asking for an open pull request is the pull
  request, and any other address is a Link.
- The agent reports each kind on a line of its own: `FILE: <path>`, `LINK: <address>`,
  `EMAIL: <who it went to> | <its subject>`, GitHub's `PR: <address>`.

## Review before done

- A switch at the foot of the new-task box, the last thing above the buttons (S30), off by
  default: "You sign off before it counts as done". For a task to myself it stays where it is, off
  and dim, and cannot be turned on: "Not for a task to yourself." Choosing myself or anyone else
  moves nothing in the box.
- When such a task would be done, it is in review instead, with its result.
- Only the sender moves it then: sign off (done) or send back with what should change (1 to
  2,000 characters). Nothing else can be done to it while in review.

## A task for myself

- Sent to "You" from "Send a task", at the head of the menu. The inbox's quick line ("A task for
  myself", and pasting into the inbox) is gone (S30). "From" says "You".
- It may wait with no Definition of Done; it needs one to be run or passed on, not to be done by
  hand.
- It is never sent back: I remove it instead. It never goes to review. It is on no Sent board.

## The receipt

- It holds: the task (title, sender, receiver, who passed it, the Definition of Done); how it
  ended; when it started and ended; the agent and model; how long it worked; its tokens; the cost;
  the artifacts and the files handed back; the summary; the receiver's line to the sender; how
  many times it was sent back and returned.
- **Prompts** (S30): the prompt as sent and as run, then every prompt the receiver sent after it
  (what they said, their answers, a sender's "wants changes" passed on) and every other input
  (permissions, stops, artifacts given by hand), in order, each with its time and its words in
  full. A long one shows its first lines and opens whole with a press.
- **Tokens** (S30): one line, what the agent read and wrote added up; its title says "Everything
  the agent read and wrote: <in> read, <out> written." The JSON keeps both numbers (`tokensIn`,
  `tokensOut`).
- No turns and no follow-ups (S30), on any screen or in the JSON. A receipt kept before, with
  them, is read without them.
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
- The receiver can write the line to the sender on a failed or stopped run too, not only a done
  one; never while it is in review.
- A withdrawn task leaves no trace with its receiver.
- A run opened from the Inbox's right column has the menu's Dashboard lit, as every run's screen
  does.
- Running on the Dashboard is latest started first, Sent's lanes newest sent first; no one chose
  either.
