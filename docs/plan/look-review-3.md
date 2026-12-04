# The receipt, the stamp and passing on, reviewed in the redesigned workspace (unit S14)

Written 2026-12-03. Units S12 (the receipt and the stamp) and S13 (pass it on) were built in the
earlier look; the workspace redesign (commit `c0052d4`) then changed every screen. This review uses
the three things as the owner will, in the redesign, and fixes what was wrong. The redesign stands:
where the briefs of S12 and S13 speak of looks, the redesign wins; where they speak of behaviour,
they hold.

How it was looked at: `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s14`, both desks, by mouse
in Chromium (Playwright, with its scrollbars shown, as a desktop browser draws them) at 1920×1080,
1440×900, 1100×700 and 420×800. To the examples I added a third person joined to the hub directly
(Cleo), then nine more (fourteen in all, one named "Maximiliana Fortescue-Ng", 24 characters), a
title of 120 characters, a chain of four passes, and Ash and Bob renamed to 24 characters for a
while. Real agents: Claude Code 2.1.332 with haiku and Codex 0.173.0, once each. The scripts and
every shot are in `/tmp/s14/` (shots in `/tmp/s14/shots/`); the pictures named below without a
folder are in `.docs/visual/`.

Commits: `63a37f0` (the hub, desk and core fixes), `a1270f7` (the screens and the mock), `da79e3b`
(a mouse test), then the records.

## 1. The rules of S12 and S13, one by one

"Holds" was checked against the code and the running app after the redesign; "broken" was found
so and fixed (the commit and its test say how); "replaced by the redesign" is a rule of looks the
redesign answers in its own way, left as it is.

### S12: the receipt and the stamp

| Rule | Now | What I did |
| --- | --- | --- |
| 1.1 `Usage` (`workMs`, `turns`, `tokensIn`, `tokensOut`); `Run.usage`; `TaskResult` gains usage, agent, start, end, note | holds | Checked in `@spot/core` and on the hub's rows |
| `workMs`: each turn from handing over to `turn-end` (or the stop), added up; waiting for the person not in it | holds, but broken at one edge | A desk closed while a turn's proofs were checked lost that turn's time (a run read 1 turn, 0 ms). The turn's numbers are now kept as it ends (`runs.ts`), with a test that closes a desk mid-check |
| `turns`: the turns handed to the agent | holds | 1 for each real run, 2 for a run asked a question (unit test) |
| `tokensIn`/`tokensOut`: totals for the run, null when none | holds | Claude Code from `modelUsage` (49,223 / 495), Codex from `turn.completed` (149,358 / 903), the scripted agent 1,200 / 300. A Claude Code with no `modelUsage` would under-count after a resume: follow-up 29 |
| Old tasks and runs read with zeros, "", "" | holds | The S12 tests; a reviewer agent loaded a pre-S12 `hub.db` row and `desk.db` run again |
| 1.2 the adapters' `turn-end` gains the tokens | holds | Recorded lines in `adapters.test.ts`; the two real runs |
| 1.3 a failed and a stopped task get a result; the sender sees their numbers | holds | Bob's box on Ash's failed and stopped runs shows every number and no badge |
| 1.4 the note: the receiver only, once ended; 403 the sender, 409 otherwise; both desks hear it | holds | 404 for anyone else (S12's decision). "One line" let U+2028, U+2029 and U+0085 through: now every line break is refused, with a test |
| 3.1 the receipt as a till slip (zigzag, mono, dotted leaders, title font) | replaced by the redesign | A white card with light rules |
| 3.1 what it lists: title, day and time, Agent, Model (left out when null), Worked, Start to end, Turns, Tokens in/out ("-" when null), the proofs, the files handed back (each opens), Cost ("-" when none), the note | holds | Checked line by line against the run's log and clock (section 3a). Codex gives no model: the line is left out |
| Durations "45 s", "1 min 12 s", "14 min", "2 h 5 min" | broken under a second | "0 s" for the scripted agent's turns: now "<1 s" (`ago.ts`, unit and mouse tests) |
| Cost to two places | misleading under half a cent | Claude Code with haiku cost $0.0034 and read "$0.00" on the receipt, the card and the run's chip: now "<$0.01" (my choice: the brief said nothing) |
| 3.2 the receiver's receipt under the Prompt on the run's screen; the sender's in the box from Sent, in place of the cost and file chips; nothing new while running; not on cards | holds | The Summary under it was cut at 1440×900: section 3 |
| 3.3 the receiver's field "A line for <sender>", the arrow, Enter; the note with an edit tile | holds | The field's weight was the earlier look's (600): now the other fields' |
| 3.3 the sender reads the note under "from <receiver>"; nothing when "" | holds | "from" is plain dim text in the redesign (no hand style) |
| 4.1 a rubber stamp: doubled ink outline, -8°, title font, 30px and 15px | replaced by the redesign | A small mint or red badge. Whether to have the stamp back is the owner's question 5 |
| 4.2 DONE when the run is done (by hand too); NOT DONE while waiting for a proof; none otherwise | holds | By mouse: a `[noproof]` run read "Not done", done by hand read "Done"; failed and stopped show none |
| 4.3 DONE on the receipt beside the cost; NOT DONE on The Definition of Done of the run's screen; small on Large cards of the Dashboard and Sent; not in Thumbnails or List | holds | Nothing covered or cut at the four sizes; on a narrow card the badge takes a line of its own (S12's decision) |
| 4.4 it lands once while the screen is open; one already there does not move; never with reduced motion | holds | Measured in the page: the badge had the `lands` animation once, after "done by hand", and none on coming back or reloading. The motion itself (2.2× and -20°) is replaced by the redesign's short slide |

### S13: pass it on

| Rule | Now | What I did |
| --- | --- | --- |
| 1.1 `pass`: the receiver, while waiting, `{ to }`; `to` changes, still waiting, event `passed`, the passer added to `via`; old tasks read `via` [] | holds | |
| Not to yourself, not the sender, only someone on the hub, only while waiting; may go round | holds | By use: Ash → Cleo → Ash → Priya; "via" read Ash, Cleo, Ash |
| What the next person can read | broken | After a run that failed, a send-back and a revise, the next person could read the earlier receiver's note to the sender, the prompt they ran and the files they handed back. A pass now clears `result`, `runPrompt` and `costUsd` (core and hub tests) |
| 1.2 the hub's route: 200; 403 the sender; 404 anyone else, the passer included; 409 not waiting; 400 a refused `to` | holds | |
| The sender, the old and the new receiver are told; the sender's card changes without a reload | holds | Bob's Sent card followed each pass of the chain live |
| Files: the new receiver reads the attachments, the old one no longer | holds | |
| 1.3 the desk's route; the new receiver's inbox spot | holds | The passer's Dashboard spot stayed lit for good by an earlier failed run of the task: fixed (a failed run counts only while its task stands failed with me), with a test |
| 3.1 a card picked up with the mouse (HTML drag and drop, arrow cursor) | holds | |
| The faces at the right of the bar, "pass to" in the hand style, a mint ring | replaced by the redesign, then moved | The faces stood 1,064px from the card at 1440 (more at 1920), unnamed (a `title` does not show mid-drag), and the mint ring hardly showed on the light bar. Now right after "Inbox" (442px), each named under it, the lit one with the focus ring (section 3e) |
| Everyone but me and the sender, in the new-task box's order; name as `title` | holds | |
| The face under the card grows; a drop passes; anywhere else nothing; the faces go when the drag ends | holds | Dropped on empty space, on its own card, on the words "pass to", and Escape mid-drag: nothing passed, the faces went |
| More faces than fit scroll sideways | holds | Fourteen people on the hub (twelve to pass to): all twelve fit at 1440 and 1920; at 1100 and 420 the row scrolls, by the wheel or by holding the card near its end |
| Nobody to pass to: nothing shows | holds | Unit test |
| 3.2 the box's third button: paper, `IconArrowForwardUp`, "Pass it on", beside send back | holds | |
| The row of faces in the Why? place, "pass to" in the hand style, names under faces; a face passes and closes; again puts it away; ✕ and ↪ swap; not shown with nobody | holds | "pass to" is now the slot's caption "Pass to", as the box's other slots have theirs |
| 3.3 the card leaves at once; no question; a refusal puts it back with the hub's words | holds | A pass pressed as the sender withdrew it: the card stayed gone (withdrawn) and the slip said "A task is passed on while it waits: it is withdrawn." |
| 3.4 "via" and the faces in every box | holds, but broke with long words | A 120-character title, a 24-character name and four faces: the title ran to nine lines, the name read "Bartholo mew…", the faces scrolled sideways. Now the person and "via" go under a long title together (section 3g) |
| The arrow on the inbox card after the sender's face | holds, moved | It followed the name, and a name on two lines pushed it next to the time; now right after the face, as Sent's List has it |
| Sent's Large card: the person it is with now and the arrow; List: the arrow before the name; the same lane | holds | |
| 3.5 nothing more (no passing from the Dashboard, no undo, no note) | holds | |

## 2. The code of S12 and S13

A second agent read `8293115..4f0139c` for ways to read or change a task one should not, and wrote
throwaway tests to prove each finding; I checked each and fixed the real ones:

- **A pass handed over the earlier run** (fixed, `63a37f0`): `apply("pass")` kept `result` (with
  the note, the summary and the file proofs), `runPrompt` and `costUsd`, and the hub lets "the two
  people now" read the files in `result.proofs`. So after B's failed run, a send-back and a revise,
  C, who got the task from B, could read B's note to A, B's own prompt and B's file. Now cleared on
  a pass. Test: `apps/hub/src/app.test.ts` "pass, after a run that went before".
- **The passer's Dashboard spot** (fixed): a failed run counted unless its task was sent back; after
  a pass the desk no longer knows the task, so it counted for good. Now a failed run counts while
  its task stands failed with me (or running, while the hub is yet to hear). Test: `runs.test.ts`
  "a failed run needs me only while…".
- **A turn's time lost when the desk closes during a proof check** (fixed): the turn was taken off
  the list and its time added only in memory. Test: `runs.test.ts` "keeps the time a turn worked…".
- **A note on two lines** through U+2028 and friends (fixed). Test: `schemas.test.ts`.
- Claude Code without `modelUsage` under-counts after a resume (follow-up 29), and a hand-broken
  stored row with no `via` gives a 500 on a pass (follow-up 30): left, both outside normal use.

What holds: every route's who and when (404, then 403, 409, 400); the one who passed a task has no
move left and cannot read it or its files; `fileIds` and file proofs must be the caller's own
uploads, and a proof's name is the hub's; extra keys in a body are dropped (no forging `via`, `to`
or `note` through finish or revise); the stream tells the passer once, on the pass, and nobody
earlier in the chain afterwards; usage adds up across waits, stops, restarts and a run carried on
after failing; old rows load.

## 3. By use

**a. A run to done.** Bob wrote Ash a task by mouse (title, The Definition of Done with a file,
prompt); Ash chose a saved folder and the scripted agent and ran it. The run: `workMs` 205, from
start to end 298 ms, log lines from 0.12 s to 0.27 s after the start; the receipt said Worked
"<1 s" (was "0 s"), Start to end "<1 s", 1 turn, 1,200 and 300 tokens, the file `result.txt` (the
scripted agent's name for it) and $0.01, with Done. Ash wrote "Merged into the release branch,
thanks." with Enter; Bob's box showed the same lines and the note under "from Ash"
(`2026-12-03-s14-sent-receipt.png`).

**b. Failed and stopped.** Both people see every number; no badge. A stopped scripted run has no
tokens ("-"): its turn never ended (follow-up 20).

**c. Waiting for a proof.** "Not done" by the check buttons; done by hand: "Done" by the cost with
the landing animation once; back to the Dashboard and again to the run, and after a reload: still,
no animation (`2026-12-03-s14-not-done.png`).

**d. The Dashboard and Sent in Large.** The badges at the end of the facts, or on a line of their
own on a narrow card; nothing covered or cut at 1920, 1440, 1100 or 420
(`2026-12-03-s14-dashboard.png`, `2026-12-03-s14-sent.png`).

**e. Passing.** Ash dragged a task of Bob's onto Cleo; Cleo (through the hub) passed it back to Ash;
Ash passed it to Priya with the box's button. Bob's Sent card followed every step without a reload
("Passed on by Ash, Cleo, Ash"), the List row had the arrow before the name, and his box said "to
Priya via" Ash, Cleo, Ash in order.

**f. Trying to break it.** Escape mid-drag (the faces go at once, nothing passes); a drop on empty
space, on its own card or on the words "pass to" (nothing); the sender withdrawing while the card
was held (the card and the faces went; the drop did nothing, no error); a pass pressed in the very
moment the sender withdrew it (the hub refused it; its words showed on the slip); the box open in
two tabs and passed from one (the other's box closed); the box open in one tab while the other
dragged the card away (it closed). Fourteen people on the hub: see "More faces than fit" in the
table.

**g. 120 characters and 24.** On the receipt: the title on two lines with "…" (the whole in its
`title`), "from Ashworth Penhaligon-Rees" on one line, "A line for Bartholomew…" cut by the field.
In the box's top it broke; fixed (`2026-12-03-s14-box-via.png`).

**h. 420×800.** The box's button passes a task (the twelve faces scroll in the slot); dragging
works too: the row covers the bar's heading while the card is held, so it has the whole width
(`2026-12-03-s14-compact-drag.png`). The receipt fits the column, and the run's page scrolls as
one (`2026-12-03-s14-compact-receipt.png`).

**The three things seen at 1440×900:**

- "Worked 0 s", "Start to end 0 s": now "<1 s".
- The Summary under the receipt cut off: the column did scroll (by the wheel; its thin scrollbar
  shows in a desktop browser), but its whole Summary was under the fold. The column is now as wide
  as the receipt (360px) where the window has room (25% of it, at least 290px), so fewer lines
  wrap. Measured at 1440×900: the examples' ended runs fit whole but one, the run with a file
  handed back and a note, whose Summary is 25px under the fold (it was 84px), as is the real Claude
  Code run's (22px); the column scrolls for them. At 1920×1080 every one fits
  (`2026-12-03-s14-run-receipt.png`).
- The faces far from the card: judged awkward by use (a 1,064px drag at 1440 to an unnamed 32px
  target, more at 1920), so moved next to the heading: see S13 3.1 above
  (`2026-12-03-s14-inbox-drag.png`). The row overhangs the bar a little instead of making it
  taller, so the cards under the pointer never move (measured at the four sizes).

## 4. Real agents

The same task twice from Bob, run by Ash by mouse in a folder under /tmp, The Definition of Done
asking for a file: "Write a file named hello-spot.txt holding one line: Hello from Spot."

- **Claude Code** 2.1.332, `haiku` (it ran `claude-haiku-5-5`), permission edits: one Bash command,
  done. Worked 4 s (4,080 ms; the log's lines from 1.9 s to 4.1 s after the start), Start to end
  4 s (4,155 ms), 1 turn, 49,223 tokens in (cache reads counted), 495 out, $0.0034, which read
  "$0.00" until this unit and reads "<$0.01" now; `hello-spot.txt` named and opening. Bob's box: the
  same lines (`2026-12-03-s14-run-receipt.png`).
- **Codex** 0.173.0, its default model, permission edits: done in 29 s (29,241 ms worked, 29,323
  start to end), 1 turn, 149,358 tokens in, 903 out; no cost (Cost "-") and no model (the line
  left out), as Codex reports neither; `hello-spot.txt` named. Bob's box the same
  (`2026-12-03-s14-codex-sent-receipt.png`).

## 5. The look

**Do they use the redesign's surfaces, type, spacing and colours, from `design/tokens.css`?** Yes,
after these: the small faces ("pass to", "via") had the earlier look's 2px ink outline (now the
1px every face has); the lit face had S13's mint ring, made for the old dark bar and nearly
invisible on the light one (now the focus ring, `--line`, its name in the accent); the note's field
was bold like the earlier look's fields and its arrow drawn at stroke 3 (now the fields' weight
and the icons' stroke); two comments still spoke of the dark bar and the ink outline. In the mock:
the note's field with a 2px ink border, the note in bold italics, the round button with an outline
and a drop shadow, `.side.room` (the room S12 left for a stamp over the column's corner) and the
inline "pass to": all gone. No literal colour is left in the styles of the three (checked: every
colour is a token). `2026-12-03-s14-mock-drag.png` is the mock's drag as it now is.

**Does the receipt tell "how much time/tokens/cost the agent executing the task took" at a
glance, for both viewers?** Yes: Worked, Start to end, Turns, Tokens in and out, and Cost (in
bold, with the badge) are the same lines in the same order on the run's screen and in the sender's
box. What kept it from a glance was fixed: "0 s" and "$0.00" read as nothing; now "<1 s" and
"<$0.01". The receipt's title repeats the heading just above it on both screens; S12 lists it, so
it stays.

**Is passing easy to find without being told, and quiet when not in use?** The box's ↪ sits beside
✕ in every task opened from the inbox, with "Pass it on" as its tooltip: found without being told.
Dragging is not announced (nothing says a card can be picked up), which keeps the inbox quiet; once
a card is held, the faces appear right where the eye is, named. When nothing is held there is
nothing of passing on the screen but the ↪ in the box and the small arrow on a passed card.

**Useless options or clutter?** None added: the note is one field that turns into the note, the
badge is a word, passing is one button and a drag. The "file ✓" line and the file's own line say
two things (the proof held; here is the file), so both stay.

**The mock.** Screens 29 to 36 now match the app: the receipt's field and note, the column's width,
the faces after the heading with their names and the focus ring, the arrow after the face, the box's
top that wraps, the pass row's caption. Screens 37 and 38 draw the stamp question.

## 6. The owner's question

The owner liked "a big 'DONE' rubber stamp" that "lands on the card"; the redesign made it a badge.
Nothing was changed. The two ways, on a done card and on a receipt, are question 5 in
[look-questions.md](look-questions.md) (`2026-12-03-question-stamp-a.png`,
`2026-12-03-question-stamp-b.png`); B is drawn in the mock only. One word: **badge** or **stamp**.
