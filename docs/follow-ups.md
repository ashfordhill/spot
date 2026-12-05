# Follow-ups

Work found in the review of the code (unit S7, [plan/review.md](plan/review.md)) that was too
large to do safely in it, or needs the owner. Each says where and what to do.

## 1. A task the hub has `running` with no run on the desk

`Runs.execute` (`apps/desk/src/runs.ts`) tells the hub `start` and only then saves the run. The
review made closing wait for it, but `Runs.close` waits at most 5 s: if the hub's answer to
`start` takes longer while the desk closes, or is lost (the 15 s timeout after the hub did it),
the hub keeps the task `running` with no run on any desk, and nobody can move it again.

- Save the run first (state `running`, `memo.synced` false), then tell the hub; if the hub
  refuses, take the run out again (`Store` has no delete yet).
- And, to heal any such task: when the link connects (`connected` in `app.ts`), finish `stopped`
  every task sent to me that the hub has `running` and that has no run on this desk.

## 2. A hub move that fails while the link stays up

`Runs.sync` marks a run `synced: false` when a call to the hub fails, and `resync` tells it again
only when the event stream connects again (`connected` in `app.ts`). A call that fails while the
stream stays open (a 5xx, the 15 s timeout of a slow hub) is not tried again until the stream
drops, so the sender may see `running` for a run that ended. Call `resync()` from the two-minute
timer in `Runs` too (`recheckAll`'s interval), and test it with a hub that answers one `finish`
with 500.

## 3. `execute` and `say` on an older run of the same task at once

`say` on a `failed` or `stopped` run resumes its agent at once and tells the hub afterwards;
`execute` of the same task (only through the API: the inbox shows only waiting tasks) tells the
hub before it starts its agent. If `execute` reaches the hub first, the older run's agent is
already going too: two agents work on one task, and the older run's hub moves are refused. Hold
both under one lock per task (`execute:<taskId>` is already a lock key in `Runs`), or have `say`
on an ended run tell the hub `start` before it calls `begin`.

## 4. Tests start the installed `claude` and `codex`

`GET /api/agents` runs `claude --version` and `codex --version` (`agents/registry.ts`, through each
adapter's `check`), and Codex's check reads `~/.codex/models_cache.json`. Three desk tests
(`runs.test.ts` "the agents", `extensions.test.ts` "an agent an extension registers…") and every e2e
task box do so. No prompt is sent, but the tests depend on what is installed. Give those desks
adapters with stand-in commands (`claudeCode(path)`, `codex(path)`, as `adapters.test.ts` does), or
run them with a `PATH` that has neither.

## 5. Not tried

- Codex with permission ask or edits, a resumed Codex session, and a `say` to Codex while it
  works (only against the stand-in in `adapters.test.ts`).
- A hub reached over a network, behind TLS (`docs/guide.md` says it needs one).

## 6. For the owner: what the design does not say

- The receiver cannot send back a `failed` or `stopped` task from the screens, though the move
  table allows it; the design names no control for it.
- After the desk restarts, a run's "Spot was closed while this was running…" question is a
  `note` line in the log, not the cream slip an agent's question gets.
- Added without the design naming them (keep or drop): `GET /api/tasks` with no `box`,
  `/spot-tokens.css` in section 6's list, `spot.face` in `/spot-client.js`, `agent` and `model`
  in the ask body, `agent` in `spot.agents.start`, `me` in `config.json`.

# Found by use (unit S9, [plan/use-review.md](plan/use-review.md))

## 7. The folder picker: no way to type or jump

The picker (`apps/web/src/parts/FolderPicker.tsx`) opens at the home folder and goes one folder at
a time. A repository outside home took six presses; `/tmp` on this machine has 22,140 folders,
shown in 1.3 s, and the one wanted had to be found by scrolling. Let the caption's path be written
in (Enter goes there; `GET /api/folders?under=` already takes any path), or jump to the first
folder starting with a typed letter. Both are keyboard; the mouse way would be the saved folders
plus "recent parents". The owner should choose.

## 8. Adding an extension from a folder needs its path typed

Settings' Extensions well (`apps/web/src/settings/Settings.tsx`, `Extensions`) installs one Spot
ships by mouse ("Install", unit S27), but "Add from a folder", for a person's own, is still a path
field and `+`. Offer the folder picker from the `+` when the field is empty (the Folders well
already opens it), so an extension of one's own can be added by mouse alone.

## 9. A file handed back shows no name

On Sent's look box (`ProofLink` in `taskbox/TaskBox.tsx`) and a run's proof rows (`ProofRow` in
`run/Run.tsx`) a file handed back is a bare paperclip whose `title` is the file's id. Attachments
are diamonds with names. A `Proof` holds only the file id. Either the desk adds the name to the
proof's value (a change to `Proof` in the design), or the screens read the name from
`GET /api/files/:id`'s `content-disposition` (a HEAD route would be new), or `Task.result` keeps
the `FileRef`s handed back. Then show them as diamonds under the summary.

Done in unit S12: a file proof has the file's `name` (the hub sets it from its own record when the
run finishes), and the receipt lists each file handed back by name, a paperclip before it; pressing
it opens the file. On Sent's box the bare paperclip is gone (the receipt's lines replace it). A
run's proof rows on its own screen still show the file proof as the paperclip tile.

## 10. Markdown shown as typed

Agents write Markdown. The run's log and the ask panel show it as typed: `**bold**`, backticks,
code fences. Either draw a small part of it (code spans and fences in the mono font, bold) in
`Line` (`run/Run.tsx`) and the ask panel's answers, or leave it: the log is mono already, and the
design names no Markdown.

## 11. The examples' words: "Did it." and "now" (unit S10)

The scripted agent's summary is always "Did it.", so the done cards of the demo's examples (Ash's
Dashboard, Bob's, Ash's Sent) say only that on their second line, and every example's time is
"now" (the hub stamps every move with the time it is made; nothing can be dated back through the
API). Both are honest but thin. A mark such as `[summary: …]` for the scripted agent, or the
summary taken from the prompt's first sentence, would let `tools/examples.mjs` give each done
example words of its own; S11 may judge whether it is worth it.

Done in unit S11 for "Did it.": the scripted agent's summary is The Definition of Done's text, as
met. The times stay "now" on a fresh demo (the hub cannot date a move back).

## 12. The examples' folders are not saved (unit S10)

The examples run in `.spot-dev/work/` (shop-web, billing, feed-service), but those folders are not
added to either desk's Folders setting, so running one of Ash's waiting tasks means browsing to
them (or choosing a folder of one's own). `seedExamples` could `PATCH /api/settings` with them; it
was left out because the brief did not name it.

Done in unit S11: `seedExamples` saves the three work folders on both desks.

## 13. Faces of one colour (unit S10)

`defaultAvatar` draws the colour from the name, and Ash, Bob, Priya and Mo all come out yellow. The
demo now joins Bob with lilac and the examples give Priya pink and Mo aqua. Anyone joining through
the screens still gets the colour of their name (they can change it in Settings).

## 14. A build changes a demo running from the same checkout (unit S10)

A desk reads `apps/web/dist` on each request, so `pnpm --filter @spot/web build` (the checks, or
another demo starting) changes what an already running demo of the same checkout shows after a
reload, and for a moment during the build the page is not there. `tools/show.sh` (added while S10
worked) runs the owner's demo from a copy in `~/.cache/spot-show`, which avoids it; a demo started
with `pnpm demo` in this checkout still has it. Each `show.sh` now also starts from fresh homes
with examples, since it runs `pnpm demo`.

## 15. Small things about the lanes (unit S10)

- Sent's lanes keep the store's order, newest sent first, so "Finished" is newest sent first, not
  newest finished. The Dashboard's is by when the run started.
- A square in Thumbnails names its task only by `title` (shown on hover) and its accessible name;
  there is no tooltip for the keyboard.
- The Dashboard reads the agents' names from `GET /api/agents` each time it opens, which runs
  `claude --version` and `codex --version` on the desk; a run of an agent no longer listed shows its
  id.
- Ash's Sent holds two waiting tasks in the examples: "Rewrite the importer in Go" (at Priya) and
  "Add a dark mode to the docs site", which is the one waiting in Bob's inbox.

## 16. The List view's page below a few rows (unit S11)

In List, the Dashboard and Sent are one list at the top of the page area: with nothing in them (or
a few rows) the window below is bare (`/tmp/s11/shots/r1e/1920/ash-dashboard-list.png` in S11's
review). Large and Thumbnails frame the page with the lanes' outlines; List does not. One way: put
the list inside one dashed outline that fills the page area (as a lane does), so List keeps the
page's shape too. Left because a list with its head lines and "No tasks" rows reads clearly as it
is, and a dashed outline around dashed rows is busy; the owner may want it.

## 17. A stopped run's card has an empty second line (unit S11)

The design gives a stopped run nothing on its second line, so its card in Large has a blank line
between the title and the facts (`.docs/visual/2026-12-03-s10-dashboard-large.png`, "Move the cron
jobs to the queue"). A sent task that was stopped shows The Definition of Done there. The run could
show its folder (as a running one does) or The Definition of Done's text; left as the design has it.

## 18. Two questions about the look (unit S11)

`docs/plan/look-questions.md` 3 ("Send a task" on every bar, or on Sent's alone) and 4 (the scripted
agent shown among the agents in the demo, or hidden unless chosen). Each is one word; neither is
built.

# Found in unit S12 (the receipt and the stamp)

## 19. The examples' receipts say "0 s"

The scripted agent takes about a tenth of a second a turn (`SPOT_FAKE_DELAY`, 30 ms a step), so
every example's receipt says "Worked 0 s" and "Start to end 0 s" (`.docs/visual/2026-12-03-s12-*`).
It is what was measured. A demo started with `SPOT_FAKE_DELAY=1000` shows seconds; the examples
could also be given a delay of their own, which would make `pnpm demo` slower to fill.

Done in unit S14: a time under a second reads "<1 s".

## 20. A stopped turn reports no tokens

A turn that is stopped never gives its `turn-end`, so the tokens it used are not counted (Claude
Code's next `result` in the same session would give them, as its totals carry over; a stopped run
that is never carried on keeps the totals of its last finished turn, or none). Its time is counted.

## 21. The receipt on a small window

At 1100×700 the receipt is below the fold of a run's right column (the column scrolls), and in the
sender's box it is under the prompt, the prompt as run and the summary, so the box's middle scrolls
to it. Nothing is cut; the owner may want the receipt higher (above the Prompt slip) or the box
wider.

Unit S14: the run's right column is as wide as the receipt (360px) where the window has room, so
at 1440×900 only a long run's Summary is under the fold; at 1100×700 the column still scrolls.

## 22. The stamp beside a narrow card's facts

When a Large card is too narrow for its facts and the small stamp on one line (the Dashboard's
three lanes at a 1100px window), the stamp goes down to a line of its own at the card's lower right,
so that card is a little taller than its neighbours. The alternative was to hide the agent's name on
stamped cards; nothing is hidden now.

## 23. Claude Code without `modelUsage`

The session's tokens come from `modelUsage` (seen in 2.1.332). A Claude Code whose `result` lines
have no `modelUsage` has each result's `usage` added up, within one process only: after a resume
the count starts again from that turn. Only the installed version was tried.

## 24. Dragging in Firefox (unit S13)

An inbox card is a `<button draggable>`. Chromium (the browser the mouse tests and my looking used)
starts a drag from it; Firefox has long started no drag from a button. Not tried there. If the
owner uses Firefox, the card could become a draggable element holding the button, or the box's
"Pass it on" is the way.

## 25. The drag's picture is the browser's own (unit S13)

While a card is dragged the browser draws a faded copy of the whole card under the pointer: the
only see-through thing besides the shade, and a wide one on a wide inbox. `setDragImage` could give
a small solid picture of its own (the card's edit tile, or the sender's face) instead.

## 26. "via" on the Dashboard and a run's screen (unit S13)

A task passed on to me shows who passed it in its box and on its inbox card; once I run it, its run
card on the Dashboard and the run's screen show the sender's face alone, as the brief named only the
box, the inbox card and Sent. The run could carry `via` from its task, or read the task's.

## 27. What a passed task leaves on the desk that passed it (unit S13)

A task passed on leaves the desk's memory and its files are no longer the passer's to read, but an
ask transcript about it (in `desk.db`) and attachments downloaded for asking (`tasks/<id>/in/`) stay
on that desk. So does a run of it from before it was sent back and revised; a failed one of those
still counts on the passer's Dashboard spot (the spot counts a failed run unless its task is sent
back, and a revised task waits again: the same before S13).

Done in unit S14 for the spot (a failed run counts only while its task stands failed with me) and
for what the next person could read (a pass clears the earlier run's result, prompt and cost). The
ask transcript and the downloaded attachments stay on the passer's desk, as before.

## 28. "Why?" on a long prompt (unit S13)

The row of faces keeps the height of the slot it replaces, so the box and its buttons stay put
when "Pass it on" is pressed. "Why?" (from before S13) takes the prompt slot's least height
instead: when the prompt is longer than that, the box gets shorter as ✕ is pressed and ✕ moves up
from under the pointer. The same few lines would keep it put.

# Found in unit S14 (review of the receipt, the stamp and passing on)

## 29. Claude Code without `modelUsage`, again

Follow-up 23, confirmed by reading `agents/claude-code.ts`: the fallback count lives in one process,
so after a resume a run's tokens go down to that turn's (`runs.ts` keeps the last numbers given).
The fix: have the adapter report the fallback as one turn's numbers and let `runs.ts` add those up,
or give the adapter the run's totals so far. Only matters for a Claude Code that has no
`modelUsage`; 2.1.332 has it.

## 30. A stored task that does not fit the schema

`readTask` (`apps/hub/src/store.ts`) gives back the raw row when the schema refuses it (a title over
120 characters written by hand, say). Such a row has no `via` default, and passing it answers 500.
Normal rows from before S12 and S13 read fine. Either refuse such rows with a clear error or fill
the defaults before checking.

## 31. A failed task's reason in the sender's box

The sender's box on a failed task shows the receipt (what it took) but not why it failed: that is
on the card's second line and in the receiver's log only. The box could show the `failed` event's
text in a red-edged slip above the receipt, as the run's screen shows `run.error`.

Done in unit S17: the box's Summary shows a failed run's reason (the `failed` event's text), with
the Receipt button beside its heading.

## 32. Names in the "pass to" row

The faces in the bar are named under them (a `title` does not show while a card is dragged); a name
longer than about ten characters ends in "…" there ("Maximili…"). Two lines, as the box's row has
them, would make the row taller than the bar: it overhangs the bar now by 8px each side.

## 33. The box's receipt is narrower than its slots

In the sender's box the receipt keeps its 360px and stands in the middle, under slots as wide as
the box (514px). Wide, its labels and numbers would be far apart; as it is, it reads as a slip of
its own. Left as the redesign drew it.

No longer applies (unit S17): the receipt is not drawn in the box; it opens as a pop-up of its own.

## 35. The theme before joining (unit S15)

Before the desk has joined, Settings shows the Hub well alone (design section 8), so the Theme well
comes only once joined. Someone who wants Light from the first screen can join first, or the Theme
well could stand under the Hub well there too.

## 37. An extension's page on its own that does not import /spot-client.js (unit S15)

The extension screen puts the theme on its page, and /spot-client.js does from inside the page. A
page that does neither and is opened outside Spot's frame shows the default, dark, whatever the
person chose. Tally imports the client.

## 38. The mock's own dark rules (unit S15)

`design/mockup.html` links `design/dark.css`, as the app does, but some of its static markup is its
own (the inbox's `.panel`, titles as `h3`, fields as `div.in`, `.sticker.dull`), so a short block of
dark rules after the link serves those. A screen added to the mock in the app's markup needs none.

## 39. A failed run waits for me, but its screen only lets me speak (unit S16)

A failed run is in "Needs you" because I can say something to start it again, send the task back
or pass it on. Its screen has the field to say something; there is no control to send a failed
task back (the table allows it; follow-up 6), and the table allows no pass of a failed task (pass
is only from `waiting`). Sending back from a failed run's screen would be a button and the "Why?"
slot, as in the task box.

## 40. A record of a send-back or pass is made by this desk only (unit S16)

The desk keeps a `Handled` when the hub answers a `reject` or `pass` made through it. One made
another way (`curl` at the hub with the desk's token) makes none, and one whose answer is lost
(the hub moved the task, the desk got a 502) makes none either. Making the record from the hub's
event (the task's last `rejected` or `passed` event by me) would cover both, but would also bring
back records for tasks sent back before S16 the first time an older desk loads its list.

## 41. The handled records only grow (unit S16)

A record goes only when its task comes back to me, so the list grows with every send-back and pass,
and the whole of it travels in every `state` event. A month of use is a few hundred small rows; a
limit (the newest 100 in the state, all in `GET /api/handled`) would keep the event small.

## 42. A failed run whose task came back to me leaves the board (unit S16)

When a task whose run failed is sent back and revised, or comes back otherwise, it is in my inbox
again and its failed run leaves the Dashboard (as the Dashboard's spot stops counting it), until I
run it again. The run's screen is still at `#/run/<id>`, but nothing on the board leads to it.

## 43. The person on a narrow Large card (unit S16)

The person unit (a 30px face, the name under it) is 52px wide, about 20px more than the face alone
was, so at 1100px, with the Dashboard's three lanes, a title has about 105px a line and long ones
are cut after two lines. A Large card could put the unit on the card's last line at that width,
but the owner asked for it at the top.

## 44. Faces: every part by chance (unit S16)

Each part of a face comes from the seed alone, so any mix can come (long hair, earrings and a
beard together); the dice in Settings is the only way to change it. The mock's faces are four
symbols (`f1` to `f4`) copied from `avatarSvg` for BobBobber, Priya, Mo and Cleo: they change only
by hand if the drawing does.

## 45. The in-between weights in the dark (unit S16b)

app.css asks for weights the system font draws (450, 550, 650). IBM Plex Sans was loaded at 400,
500 and 600, so the browser took the nearest: 450 drew at 500, 550 and 650 at 600. Since unit S38
the content is Figtree, a variable font (300 to 900), which draws each weight as asked in both
themes, so 450 is 450: the rules below still set running text back to 400 in the dark. `design/dark.css`
sets running text (second lines, the prompt, fields, the ask transcript) back to 400 and the rail's
names to 500; names and labels at 550 (the person on a row, an extension's name, the facts) stay
semibold. If they read heavy, a weight token for labels in app.css would settle it in both themes.

## 46. The hopping dots in the dark (unit S16b)

The brief says nothing bounces, lifts or drops; the running tile's three dots still hop (design
section 8 names them), as a "working" sign does in most products. A fade instead of the hop is one
rule in `design/dark.css` if the owner wants the dark theme stiller.

## 47. A choice of a few as one bordered group (unit S16b)

The view switch is one bordered group. Settings' Theme and the permission are separate chips in both
themes (the light theme's layout, which S16b keeps): in the dark the chosen one is `--accent-soft`
with light words and the others dim, as the brief has it, but they are not joined into one group.
Joining them would change the layout in both themes.

## 48. The receipt of an older run of a task (unit S17)

The hub keeps one result for a task, its latest run's, so the receipt is the task's. A run's screen
shows the Receipt button only on the task's latest run: an older run (an extension that executed the
task again) has no receipt of its own to open. `GET /api/tasks/:id/receipt` could take a run id and
build the receipt from that run, as the receiver's desk already does when the hub is away.

## 49. A receipt asked while the hub has missed this desk's last finish (unit S17)

The desk's receipt route waits until the hub has been told how this desk's run ended, then asks the
hub. If telling it failed (the hub was away a moment) and the hub is back before the desk's link
says so, the hub answers with the result it has, which may be an earlier run's or none (404). The
run's log has the `error` line, and the desk tells the hub again when its link is back. The route
could answer from the desk's own run while that run is not yet told.

## 50. Inputs only from the desk's own moves (unit S17)

`Input.by` lets the type hold an extension's inputs, but nothing adds one: an extension moves a run
through the same routes (`say`, `permit`, `done`, `stop`), which record the desk's person as `by`.
The hub checks an input's shape, not that `by` is the task's receiver.

## 51. "Copy as JSON" says it only with its icon (unit S17)

The button shows a check for a second; a screen reader hears nothing. A polite live region saying
"Copied" would tell it, which the brief left out ("nothing else is added"). Like every box, the
receipt does not hold the keyboard inside it (Tab can reach the page behind).

## 52. A stranger's 403 on the receipt route (unit S17)

The brief gives the receipt route 403 for anyone who is neither of a task's people; every other task
route answers them 404, so as not to say the task exists. Ids are random UUIDs, so little is told,
but the two could be made the same.

## 53. Only the scripted agent gives `out` lines (unit S18)

The log kind `out` (what a tool gave back) comes only from the scripted agent's acted way. Claude
Code's stream-json has the tool results (`tool_result` blocks in `user` messages) and Codex's
`item.completed` has a command's output; the two adapters could give their first line or two as
`out` events, so a real run's log reads the same way.

## 54. The acted agent's files come from the title, not the prompt (unit S18)

Its file names (`src/<name>.ts`, its test, `docs/<name>.md`) are made from the title, so the same
task always goes the same way. A prompt that names a file (`Split jobs/export/run.ts …`) is quoted
in its plan line but the work still goes in `src/export-job.ts`. It could use the first path the
prompt names, which would let an edited prompt change where the work goes.

## 55. A short acted run leaves a few seconds to say something (unit S18)

A done turn lasts five to ten seconds at 350 ms a line; once it ends, the run's screen has no say
field (a done run takes nothing more). To say something while it works, open the run as soon as
it starts and type at once, or give it a `[hold]` or `[slow]` mark. A slower pace for runs the
person starts (`PUT /api/agents/fake/delay` already sets one) would be the plain answer.

## 56. The examples answer the acted agent's questions by a fixed list (unit S18)

`answerTo` in `tools/examples.mjs` gives the examples' answers for each of the four questions the
acted way can ask. A new kind of question in `apps/desk/src/agents/acting.ts` needs an answer there
too, or the example answers it as if it asked about the failing test.

## 57. An acted session the desk has forgotten (unit S18)

What the acted way remembers of a session (the files it named, where it was) is kept in the desk's
process. After the desk starts again, a later turn of an older run begins "Picking up where I was."
and works from what that turn's message says, which is not the task: its file names are made from
the message instead. The desk could pass the task's message along when it resumes a session the
agent does not know.

## 58. The scripted agent's pace is the whole desk's (unit S18)

`PUT /api/agents/fake/delay` paces every run of the desk's scripted agent, including one the person
starts while the seeding runs at 20 ms. The demo prints its addresses only after the seeding has
given the pace back, so nobody sees it, but an extension using the route would pace them all. The
pace could be given per run instead (an execute option), at the cost of a field in the desk API.

## 59. Writing the Definition of Done of a task of my own is a revise (unit S19)

The task box keeps what I write in The Definition of Done of a task of my own with `revise` (I am
its sender), just before it runs, is passed on or is done by hand. A revise adds a `revised`
event, so the inbox's Received for that task would read the time it was written if it stayed
there (it does not: each of those moves takes it out of the inbox). A move of its own (or a
`done` field on `execute` and `pass`) would keep the history plainer.

## 60. A typed title past 120 characters is cut as a pasted one is (unit S19)

The brief cuts a pasted first line at 120 characters and puts the rest at the top of the prompt.
The quick line does the same for a typed line (there is no `maxLength` on the field), so nothing
typed is lost. The field could stop at 120 instead, as the new-task box's title does.

## 61. A file attached as an artifact and then taken off stays on the hub (unit S19)

The paperclip in the done-by-hand row uploads the file as soon as it is chosen, as the new-task
box's attachments do. Taken off with its ✕, or left when the box closes, it stays on the hub,
readable only by the one who uploaded it. Nothing cleans up files no task names.

## 62. A link given as an artifact is held without a look (unit S19)

A task done by hand lists its artifact among the result's proofs as held. A link is checked only
to be a well-formed http or https address; Spot never opens it (the examples' address is made up).
S22's review before done could have the sender look at it before the task counts as done.

## 63. A task done by hand on the Dashboard lives in the desk's own record (unit S19)

The "by hand" card comes from the desk's `Handled` record, as S16's sent-back and forwarded cards
do; the hub keeps the task itself, done, with `result.byHand`. A desk that loses `desk.db` loses
the card, though the task is still on the hub. The desk could rebuild its by-hand records from the
hub's done tasks whose result says `byHand` and whose last `done` event is mine.

## 64. Sent says "by hand" only in the receipt (unit S19)

On the sender's Sent a task done by hand is a done card with no time (no agent worked on it) and
no word saying how it was done; its receipt says "Done by hand". The Dashboard's card says "by
hand" where a run's names its agent. Sent's cards name no agent, so the same word was left out
there; it could stand in the cost's place.

## 65. Follow-ups count the last run only (unit S19)

`followUps` is the number of inputs of the task's last run (but `stop`); a task run again after a
failure or a send-back counts only the run that ended last, since a new run clears the result.
`sentBack` counts every send-back the task ever had. Keeping the inputs of earlier runs would let
the receipt count them all.

## 66. "To review" is a place only (unit S21)

The todo set's groups are New, Paused or failed and Sent back; `TODO_GROUPS` in
`packages/core/src/todo.ts` and the screens leave a commented place for S22's "To review" between
the second and the last, and Sent's "Todo" lane holds only what was sent back until then. Nothing
of reviewing was built.

## 67. In Thumbnails the face covers the spot-back icon's spot (unit S21)

A Thumbnails square puts the person's face over the lower right corner of its state tile; the
spot-back icon's spot is at its lower right, so on a sent-back square the spot is hidden and only
the arrow shows (spot-forward's spot, at the left, stays seen). The square's `title` and
`aria-label` still say it. The face could sit at the lower left for that tile, or the tile could
be drawn a little larger there.

## 68. Before the hub answers, a paused run whose task is not known counts (unit S21)

The rule keeps a paused or failed run in the todo set while its task is still with me. Until the
desk has the hub's whole list (the web app: until the hub says it is connected), a run whose task
is not known is taken as still with me unless the desk's own record says I sent it back, passed it
on or did it by hand. A run whose task the sender withdrew while my desk was away shows in "Paused
or failed" until the hub is reached again.

## 69. Each group is oldest first, the Dashboard's "Todo" too (unit S21)

The brief gives the groups' order, not the order inside one. The inbox kept its oldest first, and
the Dashboard's "Todo" lane follows the inbox (the old "Needs you" was newest first). "Since" for a
paused run is `Run.since`, so a run that asked a second question moves down.

## 70. Runs kept before S21 have no `since` (unit S21)

A run stored before `since` was added reads its `endedAt`, else its `startedAt`. A run that was in
needs-input or needs-permission from before shows its start under "Since", not when it asked.

## 71. Results written before S21 say "Scripted agent" (unit S21)

The agent's shown name is copied into a task's result when the run ends. Results the hub kept from
before keep the old name, "Scripted agent", in their receipts; new ones say "Demo agent". The
examples are made again on each `pnpm demo`, so only a kept home (`--keep`) shows the old name.

## 72. The spot icons at 16px (unit S21)

Both icons were looked at at 16 and 24px in both themes. At 16px (the badges, "via", a passed-on
card) the 5px spot is about 3.3px across and still reads; under 16px it would not. The icons are not
used smaller.

## 73. A timing test in the desk can fail on a busy machine (unit S21)

`apps/desk/src/runs.test.ts`, "adds up the time each turn worked", failed once in this unit under a
full `pnpm check` and passed on every run after. It measures real time around two timed turns and a
one-second wait, with bounds of a few tenths of a second (`workMs` under 1000, start to end over
1300). On a machine busy with the other test files those bounds can be missed; wider ones, or a
fake clock, would end it.

## 74. No note while the work is in review (unit S22)

The brief says nothing else can be done to a task in review, so the receiver cannot write the
sender a line on its receipt until it is signed off (the receipt shows no field; the hub answers
409). A line beside the work under review could help the sender read it; allowing `note` from
`in-review` in the machine's table, and the field on the receipt, would give it.

## 75. A returned run starts its artifacts afresh; the hub keeps the old result meanwhile (unit S22)

When the work is returned, the receiver's desk clears the run's artifacts and summary, so the new
ending is checked on its own. The hub's task keeps its earlier `result` (summary, artifacts, note)
while it runs again, until the next finish replaces it; the sender's receipt shows the earlier one
in that time.

## 76. Accept on a run that needs input is in the API only (unit S22)

`POST /api/runs/:id/done` accepts a run in `needs-input` as well as `needs-proof` (as "done by hand"
did). The run's screen shows the artifact row only while it waits for an artifact; a run that asks
a question is answered, not accepted, from the screens.

## 77. A return with no run on the receiver's desk (unit S22)

A return reopens the latest done run of the task on the receiver's desk. If that desk has no such
run (its `desk.db` was lost, or the run was made on another desk of theirs), the task is `running`
on the hub with nothing to carry on: the receiver cannot run it again (it is not waiting, failed or
stopped) and the sender cannot withdraw it. Letting the desk start a new run of a returned task, or
the sender take it back, would end it.

## 78. The demo's examples have no task in review (unit S22)

`tools/examples.mjs` was only kept working here (every example that ends done hands back an
artifact); S23 rewrites it. Until then a fresh `pnpm demo` shows no "In review" card nor "To review"
row until a task is sent with the switch on and run.

## 79. A pull request beyond the kinds asked for counts unless closed (unit S22)

With no kind asked for, a `PR:` line counts as an artifact when `gh` says it is open or merged; a
closed one is left out. Without `gh` (or for another host) any address counts, as `pr-open` always
has. A link is checked for its form alone and never fetched, as the brief says.

## 80. The run's title is cut sooner when it says "In review by" (unit S22)

At 1100x700 the run's head holds the chips, the Receipt button and "In review by" with the sender,
so a long title is cut with "…" earlier than on a running run (its whole text shows when the
pointer rests on it). The head could put the chips on a line of their own when room is short, as it
does under 960px.

## 81. The rules' "Not decided" list waits for the owner (unit S23)

`docs/rules.md` ends with what the code does that no one chose: a failed or stopped task can be
sent back at the hub but not from a screen; the sender cannot withdraw a failed or stopped task;
the sender's card of a run that waits for its receiver says so only in its tile's label; the line
to the sender may be written on a failed or stopped run; a withdrawn task leaves no trace with its
receiver; the inbox's "Sent back" date column is headed "Received"; the order of Running and of
Sent's lanes. Each needs the owner's word, then the code and the page follow it.

## 82. A seeded run's first ending keeps the time it was told (unit S23)

A seeded run with pretend figures works out its times again at each turn's end: the pretend work
is shared among its pretend turns by their lines. A run with more than one ending (example 17:
done, returned, done again) told the hub its first ending at the end of the whole pretend work; once
the second turn has ended, the run's own log puts the first turn's end earlier. The hub's event and
the log then differ by a minute or two. Nothing shows both side by side; a fix would give each
pretend turn its own share up front (a `pretend` per turn).

## 83. "This morning" before the morning (unit S23)

The tasks that wait arrived "this morning": from 08:30, ten minutes apart, when the demo starts
after about 10:15; before that, in the hour before the demo starts, which at night is not a working
hour. The two days before are the two working days before (a Monday's are the Thursday and Friday).

## 84. The acted agent still names code files for some tasks (unit S23)

The scripted agent's acted way (S18) works on `src/<name>.ts` and runs `pnpm test` unless the title
names a document (docs, notes, readme, changelog, copy, guide, wiki, runbook). "Bump the Node image
to 24 in shop-web" so edits `src/node-image.ts`, not the Dockerfile. Its lines fit the task's words
but not always its kind of work; a few more kinds (an image, a migration, a query) would fix most.

## 85. Ash's Sent "Waiting" holds three (unit S23)

The brief lists 21 and 22 in Ash's "Waiting"; it also asks for a task from Ash waiting in Bob's
"New" ("Add a dark mode to the docs site"), which is then waiting on Ash's Sent too. The examples'
test counts three there.

## 86. A long paste is cut without a word (unit S25)

The prompt field of the new-task box, the receive box's prompt, the run's field and the ask panel
stop at 20,000 characters (`maxLength`): a longer paste (a whole log, say) is cut
where it reaches the limit, and nothing says so. A line under the field when it is full, or the
hub's own refusal, would.

## 87. "No number or name to check it by" for a check that is a test run (unit S25)

The demo agent's answer to "what is unclear here?" flags a Definition of Done with no number,
capital or path in it (`checkUncheckableDone` in `acting.ts`). "Each failure is logged and the log
tests pass" is flagged, though passing tests are the check. "tests pass", "builds", "is green"
could count as a check.

## 88. A failed example's last test run has nothing under it (unit S25)

A seeded run that fails (example "Make the product search endpoint twice as fast") ends with
`Bash pnpm test` and then the failure in the agent's words; the run's log has no "2 failed" line
under the command, as the other test runs have. S23 chose the words; a line under it would read
better.

## 89. A title breaks at its hyphen (unit S25)

A title in a box wraps where the browser may, so "Add a health endpoint to feed-service" reads
"feed-" / "service" over two lines. A name with a hyphen could be kept whole (a non-breaking
hyphen when drawn, or `white-space: nowrap` on such words).

## 90. Follow-ups count the inputs kept (unit S25)

Past 500 inputs a run keeps the first 500 and says "More than 500 inputs: the rest were not
kept."; its Follow-ups then reads 500 (a run told 520 things). The true count could be kept beside
the cut.

## 91. A pull request address with no host (unit S25)

A pull request artifact holds at an http or https address (`36a8385`); `http:///foo` is one, with
no host. `new URL` takes it. Checking for a host would refuse it.

## 92. The losing move of a two-tab race says nothing (unit S25)

Two tabs on one task, one sending it back with a reason, the other passing it on, pressed at once:
when the pass wins, the send-back tab's box closes as the task leaves the inbox, and the reason
typed is lost without a word. When the send-back wins the other slip says why ("You cannot pass
this task on now: it has been sent back."), but only when its answer comes before the box closes.

## 93. A sender's running card that waits shows no sign of it (unit S25)

A sent task whose run waits for its receiver (a question, a permission, an artifact) stays in
Sent's "Running" with the running dots and no clock (the rules, S23); only the tile's label says
what it needs. The sender cannot tell at a glance it is not working. Its own tile (the receiver's
question, key or paperclip) would show it.

Follow-up 84 is answered for the database (an index, a column, a backfill, a migration: a file
under `migrations/`) and the container image (the `Dockerfile`), by `a489bee`; other kinds of work
still get `src/<name>.ts`.

Follow-up 93 is answered by unit S26 (`decd47e`): a sent task whose run over there waits for its
receiver, was stopped or failed is in Sent's "Waiting", not "Running", with the hourglass (the
failed tile for a failure) and why on its second line, in the receiver's name ("Bob's run has a
question", "Bob's run failed: …"). Follow-up 81's list changed with it: the sender's card now says
why, and the "Sent back" row's time says "Sent back" in its title; the rest still waits for the
owner.

## 94. An email's subject is the agent's alone (unit S26)

An email artifact may carry its subject (`Proof.subject`), but only an agent's `EMAIL: <who> |
<subject>` line gives one: done by hand and Accept have "Sent to" and no subject field (the API
takes `email: { to, subject }`). The chip says who it went to and never the subject; the receipt
neither. A second field, and the subject in the chip's `title`, would show it.

## 95. An email is never checked (unit S26)

Spot sends no mail and reads none: an email holds when it says who it went to, and every screen
that shows an artifact's state says "not checked". A check (a mail provider's sent folder, an
extension) would be a field of its own on the proof, so emails kept now stay readable.

## 96. One artifact by hand (unit S26)

Done by hand takes exactly one artifact and Accept at most one: someone who merged a pull request
and emailed the person cannot give both by hand. Several at once would need the by-hand row to
list what was given, as the run's artifact rows do.

## 97. A run opened from the Inbox lights the Dashboard (unit S26)

A stopped or failed run is in the Inbox's right column, but its screen (`#/run/<id>`) lights
Dashboard in the menu, as every run's screen does, and its back arrow goes to the Dashboard. The
menu could light where the run is (the Inbox while it waits for me).

## 98. Older board screens in the mock have two lanes (unit S26)

The mock's screens 21, 22, 23, 32 and 39 (the Dashboard's thumbnails, list, empty board and the
boxes of what I handled) were drawn before "In review" (S22); with Todo gone they show Running and
Done. Screen 20 has all three. They could be redrawn with the In review lane.

## 99. The Inbox's rows at 1100 put the person under the lines (unit S26)

At 1100 wide each of the two columns is about 400px; a row with its person and time at the right
left the title 140px and cut it after a word or two. Under 440px a column's rows put the person
and the time under the lines (the 420 layout). The owner may want them at the right and the
titles shorter, or the columns stacked sooner.

Follow-ups 79 and 94 changed with unit S27. A `PR:` line beyond the kinds asked for is read only on
a desk with the GitHub extension installed, and counts when its open check holds; an address not
shaped like a pull request's does not, with or without `gh`. An email by hand is a line of text,
"<who it went to> | <its subject>", so the subject can be given by hand too, and the chip says it
("Email · sent to Dana | Outage").

## 100. A kind's check runs in the desk, and its 10 s is a timer only (unit S27)

An extension's `check` (`apps/desk/src/extensions/kinds.ts`) runs in the desk's own process, with
no sandbox, as everything an extension does. The 10 s is a race against a timer (`within`): past
it the artifact is "not checked" and does not hold, but a check that never resolves keeps its
promise, and whatever it holds, alive, and the desk cannot stop it; a check that blocks (work done
without awaiting) holds up the whole desk. A check could be given an `AbortSignal`, or run in a
worker the desk can end.

## 101. "Install" only for an extension Spot ships (unit S27)

A kind the desk lacks offers "Install <name>" only when its prefix names an extension in the
repository's `extensions/` folder. A task asking for a kind of a person's own extension, added from
a folder, reaches someone without it saying only "From an extension this desk does not have",
with no way to get it from there. A kind could carry where its extension comes from, or the dim
chip's title could name the extension's id.

## 102. An open and a merged pull request may both be asked (unit S27)

S26's picker cleared one pull request chip when the other was chosen. The picker now knows no kind,
so the rule went with it: a task may ask for both. They hold together only once the pull request is
merged (open holds for merged too), so such a task waits until then, or is accepted by hand. An
extension could say which of its kinds exclude each other, or the owner may decide the rule is not
needed.

## 103. The scripted agent's address is no pull request's (unit S27)

The scripted agent fills an address it must give with no mark for it with
`https://example.com/result` (`LINK_ADDRESS` in `apps/desk/src/agents/acting.ts`), which GitHub's
kinds refuse: it is not shaped like a pull request's. A demo or test prompt that needs a pull
request to hold carries a `[pr: https://github.com/…]` mark (or gives it in the run's model). The
agent could take an address shaped as the line's word asks, but it knows no kind, as Spot does not.

## 104. A plain link by hand on a task asking for a pull request (unit S27)

Done by hand or Accept with a link, on a task that asks for an open pull request: the desk tries
the pull request kind first, then the desk's own Link (`givenProof` in `apps/desk/src/proofs.ts`).
A pull request's address is taken as the pull request; any other address falls to Link, and the
pull request stays missing (Accept still takes the run as done once the Link holds; done by hand
finishes with the Link). The field's words are the pull request's ("The pull request's address"),
so someone giving another link learns it became a Link only from the chip afterwards. The row
could say which kind a link will be before it is given.

## 105. The bin only grows (unit S30)

A withdrawn task stays in the sender's bin for good: the brief asked for no putting back and no
emptying, and the hub keeps every withdrawn task. Over months the bin's list could grow long; it
shows all, newest first, scrolling inside its box. The owner may want a way to empty it, to put a
task back (a withdrawn task cannot be sent again today: a new one has to be written), or a limit
on how far back it reaches.

Unit S36: putting back is done (Restore, in both bins, and In has a bin of its own). Emptying a
bin, and a limit on how far back it reaches, are still the owner's question.

## 106. "Your prompts" are read from the run's log (unit S30)

The list beside a run is the log's `me` lines, one for each `say` (what I said, my answers, a
sender's "wants changes" passed on); the receipt's "Prompts" are the run's `inputs` of kind
`message` and `answer`. They are the same today, since every `say` writes both; a run's log is
kept on the receiver's desk only, so a sender looking at the receipt sees the prompts there and
nowhere else. If a later unit lets a prompt come into a run another way, both places must learn it.

## 107. The jump's threshold is a third of the conversation's height (unit S30)

"Jump to the latest" shows once the conversation is scrolled more than a third of its visible
height from the end, and new lines stop pulling the view down at the same point (`useBottom` in
`apps/web/src/parts/useBottom.ts`). Nearer the end than that, a new line still brings the view down
and there is no button. The owner said "when it's scrolled up to a point"; the point was chosen,
not asked.

## 108. Not built in S30: the new state icons and the filter by teammate on Sent

The owner asked for both in the same message as S30's changes, and is choosing each from options.
They are a later unit's.

## 109. Out's opened box shows more of the other person's run than its card (unit S31; a question for the owner)

A card in Out's Waiting says only whether the receiver has started ("In progress") or not (the
hourglass): no clock, nothing of a stop, a failure, their look at what their agent made, or the
changes I asked for (the owner: "that way it'll seem less like surveillance software"). Pressing
the card still opens the task's box as before S31 ("look"): once a run has ended it shows the
summary, a failed run's reason and the Receipt button, and the receipt shows the run's time,
tokens, cost and the receiver's prompts. Should the box say as little as the card while the task
is not done, and keep the rest until it is done?

## 110. "Ask for changes" lets go of the files the run made (unit S31)

When I ask for changes on a run waiting for my look, the run forgets what it handed back, so the
next ending is checked afresh (as a sender's return does). The files stay at the hub, but they leave
the run's screen and the Artifacts screen until the agent hands back again; an agent that hands
back the same path makes a new file. The owner may want earlier versions kept on Artifacts, marked
as replaced.

## 111. "Accept" after my look is not among the receipt's Prompts (unit S31)

Accepting a run that waited for my look records no input: nothing was given, and the receipt's
"Accepted by hand" is for an artifact the person gave. "Ask for changes" is recorded, as what I
said. If the owner wants the look itself on the receipt ("Looked at and accepted, Dec 4, 2:05 PM"),
it is a new kind of input.

## 112. No Stop while a run waits for my look (unit S31)

The run's screen offers only "Accept" and "Ask for changes" while the run waits for my look: the
agent is not working, and the brief names those two buttons. The desk's `stop` route still takes
such a run (it becomes `stopped`, in Needs action as "Stopped by you"). Nothing on the screens
reaches it.

## 113. The Artifacts screen reads the whole list each time a task or a run changes (unit S31)

`GET /api/artifacts` is worked out from every task the desk knows and its own runs, and the screen
reads it again on each change. With thousands of tasks this would want a list the desk keeps, or
paging. The owner said organisation can come later.

## 114. Older files show what is known (unit S31)

A file handed back before S31 has no `size`, `by` or `at` on its artifact: the Artifacts screen
shows no size, the task's receiver as its maker (with the agent named in the task's result), and
when the task ended. A file handed back by hand before S19's records has no maker but the receiver
either. Nothing goes back to fill these in.

## 115. The menu's head before joining a hub is there, and cannot be pressed (unit S32)

S30 left Send a task out of the menu until the desk joined a hub; the banner above it still said
"Spot". S32 took the banner away and made Send a task the menu's head, so before joining the head
is shown, off (`disabled`), and the name stays at the top of the menu. If the owner would rather
it went to Settings' Hub well, or was left out as before, it is one line in `Rail.tsx`.

## 116. The two marks are drawn nowhere in the app (unit S32)

`design/icons/spot.svg` (the dark theme's mark) and `mark.svg` (the light's) were the banner's.
With the banner gone nothing in the app draws them; the app keeps its copies (the theme test still
holds them equal to `design/icons/`), and the page has no favicon. The brief said the favicon and
`mark.svg` do not change, so both files stay as they are.

## 117. An extension cannot draw Spot's tiles without copying them (unit S32)

`/spot-tokens.css` gives an extension `--spot` and the new `--on-spot`, but the tile's rule
(`.state` in the web app's `app.css`) and the eight drawings live in the web app; no extension
draws a state today. If one should, the tile's rule and the drawings could be served alongside
the tokens.

## 118. In the Thumbnails view the face can hide Running's dot as it goes round (unit S32)

A thumbnail lays the person's face over the lower right of the state's tile, as it did before
S32. Running's dot passes under the face for part of each turn. Nothing is lost (the tile is named
"Running" and the ring shows), but the face could sit a little lower if the owner minds.

## 119. Old rules left in the mock (unit S32)

The mock keeps a few rules and symbols no screen now uses: the hopping dots' sizes in In's heads
and the List view's strips, the banner's `r-spot` and `d-spot` symbols (the marks' drawings),
and S26's tile icons `eye-check`, `warn`, `glass` and `stop-filled` (`check` still serves
buttons; the stop button draws `stop`). They do no harm; a tidy of the mock could take them out.

## 120. Should the code and the API say Spot too? A question for the owner (unit S33)

Since S33 every word a person reads says "a Spot"; the code, the API and what is stored keep
`task`, as the brief said. Renaming them as well is possible, and it would break this:

- **Every extension, and anything else built on the desk's API.** The extension API is the desk's
  HTTP API: the routes under `/api/tasks` (fourteen of them, from `/api/tasks/:id/execute` to
  `/withdraw`), the event stream's `task` event, and the fields `task`, `taskId` and the receipt's
  `"task"` key. GitHub's `main.js` and Tally's page use them; an extension made outside the
  repository would stop working on the day it changed. The way through is to answer to both names
  for a while and say so in `docs/extensions.md`.
- **Desks and the hub of different ages.** The hub speaks the same words to every desk. A desk
  renamed before its hub (or the other way) would not understand it, so the hub would have to
  answer to both names until every desk had moved.
- **What is stored.** The hub's database keeps a `tasks` table; the desk's store has `task_id`
  columns in its runs, asks and handled tables. Renaming them needs a migration that runs once
  on start, and a way back for a desk that is put back to an older Spot.
- **The code.** The `Task` type, `TaskBox`, `taskLines`, `apps/web/src/taskbox/` and the rest: a
  large mechanical change that touches nearly every file. It is easy to do but hard to merge with
  work going on at the same time, so it is best done between units.

If the owner wants it, the word check (`packages/core/src/no-task.test.ts`) could then check code
names as well. Until then, `docs/extensions.md` says once near its top that a Spot is a `task` in
the API.

## 121. Comments in the code still say task (unit S33)

The brief left comments alone. Where a comment quoted the words on a screen ("Send a task" in
`Rail.tsx`, `TaskBox.tsx` and `app.css`), the quote was changed to match the screen; every other
comment still says task, as the code's names do, and so do the names of the tests (the e2e's
"a task withdrawn on Out is in the bin", say); what the tests look for on the screen says Spot.
The prose of `docs/plan/design.md` also keeps "task" where it means the code's `Task` and in "task
box", the name of the component.

## 122. What the word check cannot see (unit S33)

`no-task.test.ts` tells words from code without a parser (its head says how). It would miss the
word where the words are built at run time from pieces that are each code-like (a lowercase
`"task"` joined to other words, say), and it reads one string inside a template as words only
when the template's own text is words. It does not read the desk's and hub's API answers that
are only data, or `docs/extensions.md` (whose prose speaks of the `task` in the API on purpose),
`docs/plan/design.md` or the mock; those were changed by hand. Its list of exceptions is empty.

## 123. An extension's page must say Spot too (unit S33)

The word check reads every file under `extensions/`, so the GitHub page S28 is to build (and any
page an extension brings) fails the check if it says task. `docs/extensions.md` says so for
extensions made outside the repository too, but nothing can check those.

## 124. The order of the extensions' lines in the picker (unit S33)

The lines under Spot's own follow the order of the menu, which is the order the extensions were
installed. Nothing lets a person reorder them; if the owner wants GitHub always first, or the
lines sorted by name, it is one line in `pickLines` (`apps/web/src/parts/Proofs.tsx`).

## 125. The other faces turn grey, not see-through (unit S34)

On the options board the faces not chosen are see-through (`.fbtn.dim`, opacity .45). The app lets
nothing but the shade be see-through (`theme.test.ts`), so while a face is chosen the others are
drawn grey (`filter: grayscale(0.9)`) until the pointer is on them. If the owner prefers them faded
into the lane, it is one rule in `app.css` and a change to that test.

## 126. Whose face stands for a Spot passed on and then done (unit S34)

The brief: in "Waiting" and "Done" the face is the one the Spot was sent to. A Spot I sent to Bob
that Bob passed to Mo, and Mo did, is in Done with Mo's face on its card (`to`). The row counts
it as Mo's, the face the card shows, so pressing a face never shows a card with another face on
it (`outFaceOf` in `places.ts`). If the owner means the first person it was sent to, it is that
one function (`via[0] ?? to`), and then the card's face should change with it.

## 127. When a lane's row goes, its choice goes too (unit S34)

A lane whose cards are all one person's has no row. When a choice leaves its lane that way (Mo
was chosen, and Bob's last card left, so all that is left is Mo's), the lane goes back to "All"
as it does when the chosen person's last card leaves; when someone else's card comes back, the
row shows "All" chosen, not Mo. Nobody chose this; it keeps a choice from holding where no row
shows it.

## 128. A face for someone the desk does not know (unit S34)

The row draws a face for each person in the desk's list of people. A card whose person is not in
that list (it cannot happen on one hub today) has no face on its card and none in the row; it
shows under "All" only.

## 129. The e2e hub keeps the people the row's test adds (unit S34)

`apps/web/e2e/teammates.spec.ts` joins six people to the test hub, so that Ash's "Waiting" has
more faces than a window 420 wide shows, and nobody can leave a hub. Specs that count the people
on the hub (the faces to pass a Spot to, in `pass.spec.ts`) must run before it; they do, as the
specs run in the order of their names. It puts its six Spots in the bin when it ends.

## 130. More people in the demo (unit S34)

The demo now has eight people: the four of unit S23 and Cleo, Femi, Jun and Rosa, who only ever
receive a Spot from Ash (so Out's rows show, one of them too long for a narrow window). They are
in every face picker (Send a Spot, pass it on) and will be in Prompt metrics (S35) with little to
show. If the owner wants a smaller cast, fewer of them will do as long as Ash's "Waiting" keeps six
people or more (the row then still moves at 420 wide).

## 131. "Done" on a GitHub comment is not a bin: a question for the owner (unit S36)

The rule since S36 is that whatever a person can put in a bin, they can restore from it. The GitHub
extension's "Done" on a pull request comment (unit S28, whose brief is written and which is not
built yet) puts the comment away on that page; it is not a bin, and S36 did not touch it. Should
what is put away there have a way back too, with one press, or is marking a comment Done different
from putting it away?

Answered by the owner on 2026-12-05 (unit S37): "'done' on a comment can go in the trash for the
GitHub Extension, no restoration though. And that's fine if a fresh comment on the chain puts it
back into the list, that's expected behavior." Done puts a conversation in GitHub's own bin, which
lists it and has no Restore; a new comment empties it from the bin. It is the one exception to
"Bins give back", written so in AGENTS.md, docs/rules.md and docs/plan/design.md.

## 132. A restored Spot is "Received" when it came back (unit S36)

`receivedAt` counts the `restored` event as it counts `sent`, `revised` and `passed`: a Spot
withdrawn and restored shows its receiver, in New, the time it came back, and sorts in New by it.
The other way, the time it was first sent, would put it among older rows as if it had never left.
Nobody chose; it is the simplest that says what happened on the receiver's side.

## 133. A Spot handed back for changes keeps its "wants changes" after the bin (unit S36)

A Spot done by hand and returned for changes is `waiting` with its receiver; withdrawn and
restored, it is `waiting` again, and `lastReturn` (the receipt's and the box's "wants changes")
looks past the `withdrawn` and `restored` pair to the `returned` before it, so the reason stays.
Restore goes back by the events: the last one that is not `withdrawn` or `restored` says where.

## 134. The e2e spec for the bins runs after settings.spec.ts (unit S36)

`apps/web/e2e/trash.spec.ts` has Bob run a Spot of Ash's, and Tally (in `settings.spec.ts`) adds
up what Bob's runs of Ash's Spots cost, so the bins' spec is named to run after it (the specs run
in the order of their names). It runs after `teammates.spec.ts` too, which leaves six Spots in
Out's bin: it counts from what the bin holds when it starts.

## 135. A hub that answers late may still make the move (unit S36, seen by mouse)

Looking at Restore by mouse, the demo's hub was paused while Restore was pressed: after 15 s the
bin's box said "The hub at http://127.0.0.1:4530 did not answer in time." and nothing moved. When
the hub went on, it made the restore it had been sent, and the desk, told by the hub's event, moved
the Spot out of the bin. The screens then agree with the hub, but the slip had said nothing moved.
Every move to the hub works this way (withdraw, send back, pass on, run), not only Restore; a hub
that cannot be reached at all makes no move. The owner may want the slip to say the move may still
happen, or the desk to ask the hub afterwards.


## 136. GitHub's "Done" has no way back but a new comment (unit S28; see 131)

S28 built "Done" as its brief says: it puts a conversation away on the page, nothing changes on
GitHub, and the conversation comes back when someone writes in it again. Nothing lists what was
put away, so there is no Restore. Whether "Done" is a bin under the rule "bins give back" (131) is
still the owner's to say; if it is, a list of what was put away with a Restore on each row is the
next step.

Answered by the owner on 2026-12-05 (unit S37; 131): it is a bin, and it does not give back. S37
built the list (the bin's box "Done", newest first) without a Restore; the way back stays a new
comment in the conversation.

## 137. Does `commenter:@me` find a pull request where I only wrote in a review thread? (unit S28)

The feed asks GitHub the four searches its brief names. "Replies to my comments" in a review thread
needs the pull request to be found: by `author:@me` (mine), `mentions:@me`, or `commenter:@me`.
Whether `commenter:` counts a comment made only inside a review thread could not be seen: the
account of this machine had none to look at. If it does not, a fifth search, `reviewed-by:@me
updated:>=<day>`, finds those pull requests (a thread comment belongs to a review).

## 138. Many repositories chosen: the searches ask for everything (unit S28)

GitHub keeps a search to 256 characters. With "Only these", the repositories are named in each
search (`repo:owner/name`) while they fit; past that the searches ask for every repository and the
feed keeps only the chosen ones. It costs more of GitHub's limit, not more on the page.

## 139. "Sign in with GitHub" needs an OAuth app of the owner's (unit S28)

The device sign-in is offered only once a client ID is set (`SPOT_GITHUB_CLIENT_ID`, or "Client ID"
under "Advanced"); none ships with Spot. A client ID is not a secret, so one OAuth app of the
owner's could be named in the extension for everyone, if the owner wants Spot to offer the sign-in
with nothing to set up. `extensions/github/README.md` says how to make one.

## 140. The made-up GitHub's times start when a desk first uses it (unit S28)

Its comments are written as "3 hours before" a moment kept in the data folder (`made-up-since`),
set the first time the desk reads the made-up GitHub. The demo's fresh homes start new each time;
a home kept with `--keep` sees its made-up comments age, and after two weeks they leave the feed.
Deleting `made-up-since` brings them back.

## 141. The feed's page and the next unit (unit S28)

The foot of an open conversation is left empty for S29's reply field; `viewerCanReply` and
`viewerCanResolve` are asked for and kept with each thread (in `feed.json`) but not yet shown or
used. Reviews that say nothing (an approval with no words) are not comments and make no item; a
review's own words are part of the pull request's talk.

## 142. Who reads whose numbers: a question for the owner (unit S35)

Everyone on a hub reads everyone's numbers on Prompt metrics, their own included, as the owner
said for now ("I think that should be a manager sort of thing but since we are prototyping don't
worry about that. everyone can see everyone for now. including the self."). Before a team uses it,
the owner decides who may read whose: a manager's view (and how a hub knows its managers), each
person their own only, or as now. The hub's `GET /metrics` is the one place to change; a person's
words already go to that person alone.

## 143. A tighter cloud: d3-cloud (unit S35)

Core's `oval` places the words on a spiral from the middle, each in the first place where its box
touches no other (boxes, not the letters' shapes), so a small word does not sit in the hollow of a
large one. d3-cloud 2.0.1 (BSD-3-Clause) packs by the letters' pixels and is the way to a tighter
cloud if the owner wants one; it would be a new dependency, so S35 did not add it.

## 144. Words in other languages (unit S35)

The left-out list (`LEFT_OUT` in `packages/core/src/words.ts`) is English. A prompt in another
language counts its every word, its commonest ones included, so its cloud fills with "de", "la",
"und". A list for each language a team writes in, chosen by the words found, would mend it.

## 145. The heads of the three boxes are 11px where it is tight (unit S35)

Between a page of 1128px and 1400px, and under 560px, the three boxes' insides are tighter: their
column heads at 11px (12px elsewhere), less room for the name, the number in 38px. In the light
theme's type ("Prompt changed" is wider in system-ui) that is what keeps each head whole at 1180px.
A shorter name for a column would let the heads stay 12px.

## 146. The demo's history asks for links so its runs end done (unit S35)

The scripted agent, acting, hands back a notes file, so a run of it waits for the person's look.
The history's tasks that Ash and Bob run on their own desks ask for a link instead, which the
scripted agent's marks give (`[link: https://git.example.test/shop/notes]`), so each ends done
without a look and Artifacts is unchanged. Their Dashboards' Done and Out's Done hold these tasks
too (Ash's Done 10, Out's Done 18); the examples test says so.

## 147. `--rest` sits with the other dark tokens in tokens.css (unit S35)

The brief named `design/tokens.css` and `design/dark.css` for `--rest`. Every dark token is in
tokens.css's `:root` (the theme test wants the same names in the dark and the light block), and
dark.css holds only the dark theme's rules, so `--rest` is in tokens.css, #7e7e8b in `:root` and
#6b7488 in the light block. dark.css has the boxes' inset (`--well`) alone.

## 148. The e2e hub runs in seed mode (unit S35)

To count a period, `metrics.spec.ts` dates two tasks 20 and 40 days back with `x-spot-at`, so the
e2e tests start their hub with `SPOT_SEED=1` (their desks not). No other spec sends the header, so
nothing else changes; a spec that wants a desk's times in the past would need its desk in seed
mode too.

## 149. "Prompt changed" counts the last start alone (unit S35)

A task sent back, revised and started again counts as changed if its last start ran a prompt that
is not the prompt as last sent. An earlier start with a changed prompt does not count. The hub
counts every task on each request (`store.allTasks()`); a hub with many thousands of tasks would
want the numbers kept as tasks change.


## 150. GitHub: no editing, deleting, reactions, preview or unresolving (unit S29)

The foot of an open conversation sends a reply or a new comment and resolves a review thread;
nothing more. Editing or deleting one's own comment, reactions, a preview of GitHub's markup and
"Unresolve" (`unresolveReviewThread`, `viewerCanUnresolve`) are not built: the owner asked for
reply, resolve and @, and a resolved thread leaves the feed, so there is nothing to unresolve from.

## 151. Finished by hand with an address that is not the kind asked for (unit S29's review)

A Spot asking for "Pull request · merged", finished by hand with the address of a pull request
that is still open, is done: the address does not hold as a merged pull request, so it is taken
as the next kind of that form that holds, a Link (docs/rules.md, "What is given by hand"), and
finishing by hand is refused only when it holds for none. The Spot's box shows the requested chip
and the Link handed back, and nothing says the merged pull request was not given. Whether
finishing by hand should be refused, or say so, when a kind asked for does not hold, is the
owner's to say; Accept on a run already takes a kind that does not hold "so".

## 152. An extension's page while it is off; its files still served (unit S29's review)

`#/extension/<id>` for an extension switched off shows an empty page with no words; the menu has
no item for it then, so only an old link or a bookmark leads there. The desk also still serves
the extension's files (`/extensions/<id>/...`) while it is off, though its routes are gone. Both
want a decision: a line "<name> is switched off" with a way to Settings, and whether the files
should stop.

## 153. An available extension's own icon (unit S29's review)

Under Settings, Available, GitHub and Tally show the puzzle piece until they are installed:
nothing of an extension that is not installed is served (S27), so its icon cannot be. The handbook
now says so. Showing their own icons would want a route that serves a shipped extension's icon
alone before it is installed.

## 154. The handbook does not say how to style a page (unit S29's review)

A page loads `/spot-tokens.css`, but the handbook names only a few tokens (`--card`, `--text`,
`--line-dim`, the rail's) and the classes `.sticker`, `.well` and `.press` without what they do. A
reviewer who wrote an extension from the handbook alone got a page that looked nothing like Spot:
`--desk`, `--text-dim`, `--font-title` and `--font-body` were not named, `.press` left a grey
browser button and `.well` a box without padding. A short section listing the tokens a page may
use (a table drawn from `design/tokens.css`) and what each class gives would close it. Smaller gaps
the same reviewer found: `spot.api` cannot call the extension's own routes (404), `spot.tokens` is
a whole address, a folder that cannot be read is named after the folder, and the artifact row puts
the kind's `hint` before the value ("Throwaway · the word · …") where the handbook says the hint
labels the field.

## 155. Removing an extension is one press, with no way back but adding it again (unit S29's review)

✕ removes an extension at once. One Spot ships goes back under Available, its data kept (GitHub
comes back still connected); one added from a folder is forgotten, and its path must be typed
again. It is not a bin, so "Bins give back" does not ask for a Restore, but a confirmation or an
"Add it back" for a folder would be kind.

## 156. The remove question's two buttons share the trash icon (unit S29's review)

"Remove this Spot?" offers "Keep it" and "Remove it", both drawn with the trash can, told apart by
their titles. The mock draws them so (design/mockup.html, screen 47); a different icon for
"Keep it" is the owner's choice.

## 157. Kept as they are, after the review (unit S29's review)

- The empty bin's title reads "The bin: 0 withdrawn Spots" (Out) or "0 removed Spots" (In): S30's
  tests ask for it, and it says what it is.
- An email handed back reads "Email · sent to <who> | <subject>", the bar the agent wrote
  (`EMAIL: <who> | <subject>`) shown as it is: S26 and S27's tests ask for it. Its chip now has
  all its words in its title and more room in a Spot's box.
- `packages/core/src/no-task.test.ts` reads neither `docs/extensions.md` nor `design/mockup.html`,
  and looks for "task" alone; a sweep by hand found "proof" in one error and two sentences of the
  handbook (fixed). A test for the other old words ("proof", "plugin", "Paused") would keep them
  out.
- The no-network guard (`tooling/no-network.js`) runs in the unit tests' own processes. The e2e
  desks are processes of their own, kept from GitHub by `SPOT_FAKE_AGENT=1`, which
  `extensions/github/no-network.test.js` checks reaches nothing.

## 158. Prompt metrics and Artifacts: what the review saw and left (unit S29's review)

- The most used words hold the halves of folder names: a hyphen does not leave a run of characters
  out (only a digit, a slash, an underscore, an at sign or a dot does), so `shop-web` and
  `feed-service` count as "shop", "web", "feed" and "service" when three prompts name them. They
  are that person's own words and no other's, so nothing leaks; whether a hyphenated name should
  count is the owner's to say, as is the list of left-out words (`LEFT_OUT` in
  `packages/core/src/words.ts`), which keeps "which", "each", "every" and "no" on purpose: S35 left
  out only the articles, pronouns, "be", "have", "do", the commonest prepositions, "and" and "or".
- At 420 wide the cloud is taller than wide (about 1.4 to 1.8 times), where its stretch asks for
  1.1: with few words on a narrow screen there is not room for an oval.
- On Artifacts at 1100 wide a file's short name is cut ("health.m…") while the "Made by" column has
  room; the whole name is in the chip's title. S37 changes this screen.
- Not reached by hand in the review, though tests cover them: a lane of Out falling back to "All"
  when its person's last card leaves (S34's tests), a Dashboard icon starting and stopping without
  a reload, and Prompt metrics' line for a period with nothing in it.

## 159. What a switched-off extension adds is known only while the desk runs (unit S37)

Settings shows, for a switched-off extension, what it added the last time it was on (`wouldAdd`),
dimmer still. The desk keeps that in its memory alone: after the desk starts again, an extension
that is off says "Off" until it is switched on once. The desk does not start a switched-off
extension to find out (the brief). Keeping the counts in `settings.json` beside `enabled` would
remember them across restarts; nobody asked for it.

## 160. The cloud keeps its stretch in a box of a fixed height (unit S37)

"Your most used words" is now fitted to a box 260 px tall at 1440 × 900: the words shrink together
until the oval (2.7 times as wide as tall, S35's) fits the height, so the cloud is about 520 px wide
in a box of about 1120, with room at both sides. A wider stretch in a low box would keep the words
larger; S35's oval was the owner's pick, so it is unchanged. A narrow window keeps 1.1 and the top
18.

## 161. GitHub's bin box covers the extension's page, not the menu (unit S37)

The box "Done" and its shade are drawn by the extension's own page, inside its frame, so the menu
stays clear and can be pressed while the box is open (Spot's own bins shade the whole window). The
page cannot draw over the app's menu without the app's help; nobody chose otherwise.

## 162. The mock's older screens keep their older heads (unit S38)

S38 drew its look on new screens, 78 to 84 (In at 1440 and at 420, the Dashboard, Out, a Spot's
box, the kinds' colours, Settings' You with the robot ninja). The older screens kept their words
("Needs:", the times, no pill beside "In") and GitHub's screens follow S38 through their shared
rules, but their heads, tiles and chips are as their unit drew them: they are the record of that
unit. If the owner wants every screen redrawn, it is a pass over screens 18 to 77.

## 163. A box's head and a bin's row had no tile to keep (unit S38)

The brief said the state's tile stays "on the run screen's head, a box's head and a bin's row".
The run's screen keeps it; a Spot's box and a bin's row never had one (S30, S36), so none was added
("no extras"). Say so if one is wanted.

## 164. The face's two choices stand under the face (unit S38)

"A person" and "A robot ninja" are two icons alone (their `title` and `aria-label` the words), as
the theme's chips, under the large face in Settings' You, the dice at the face's corner as before;
the brief put them "beside the dice". Under the face reads as a choice of what the face is and
leaves the name and the colours' line as they were. The mock's screen 84 draws it so.

## 165. In's sections fold (unit S38)

A section's head in In (Sent to you, Forwarded to you, ...) folds its rows away when pressed, kept
in the browser (`spot.in.folded`), as the owner's K1 board did. A folded group still counts in
New's band and the menu.

## 166. Artifacts' folders stay folded while the app is open, In's sections in the browser (unit S39)

The brief keeps a folded folder of Artifacts "while the app is open": it is in the store
(`filesFolded`), and a reload opens them all again. In's sections (S38) are kept in the browser
(`spot.in.folded`) and outlive a reload. The two differ on purpose; if the owner wants one rule, it
is a line in either place.

## 167. A week on Artifacts starts on Monday (unit S39)

"Earlier this week" is from Monday to the day before yesterday and "Last week" the Monday to Sunday
before it; Yesterday wins over both, even on a Monday. The folders' names and the months' are in
English, as the rest of the app. A file whose time is not known is under "Earlier", last. A week
that starts on Sunday, or a locale's own, would be a change in `folderOf` alone.

## 168. Artifacts has no sorting by its columns' heads (unit S39)

The listing looks like a file manager's details view, and a file manager sorts by pressing a
column's head. The brief names no sorting (and S31's owner said "Can figure out organization
later."), so the heads are words, not buttons, and the order is newest first in every folder.

## 169. The mock's older screens keep "Send a Spot" and two columns (unit S39)

Screens 85 to 91 draw the menu with Create, the Create page, In's three columns and Artifacts'
folders. The older screens keep the menu's head "Spot", the box for a new Spot, In's two columns and
Artifacts' flat list, as their units drew them (as in 162).

## 170. What is typed on the Create page goes with a reload (unit S39)

The brief keeps the page's draft while the app is open (the store's `draft`), and a reload starts
empty; attachments already uploaded are left on the desk with nothing pointing at them, as the box
left them when it was closed. Keeping the draft across a reload would be `localStorage`, and the
uploads' ids with it.

## 171. A Spot can still be made with no kind of artifact (unit S40)

Every demo example now asks for one kind at least, as the owner asked ("an opened spot should
have like..the needed artifact type shouldn't it?"). The app does not ask it of a person: the
Create page's Send is on with no chip chosen (`readyToSend` does not look at `proofs`), and the
hub and the desk take a Spot whose Definition of Done has no kind (`proofs` may be empty; only an
empty Definition of Done to someone else is refused). Should Send wait for a kind, as it waits for
a title and a Definition of Done? It is a line in `readyToSend` and one in the hub's check.

## 172. A record's box shows none of the Spot's parts (unit S40)

The box of a record (In's Forwarded and Sent back, the Dashboard's done by hand) shows the title,
the way or the sender, what I did and why; not "Needs:", the Definition of Done or the prompt,
because the desk's record does not keep them (the hub no longer lets me read a Spot I passed on).
Keeping them would mean writing them into the record when it is made.

## 173. A run's screen shows no attachments (unit S40)

Eight examples now have files attached, and their boxes show them. The run's screen shows the
Definition of Done, the prompt and what the run handed back, but not the files the Spot came with.

## 174. Where the way in faces gives way (unit S40)

At a run's head, a Spot in review keeps "Under review by" and the sender's face (who signs it off),
not the way. On Out's Done, a Spot that was passed on keeps one face, the one who did it, as it did
(the brief puts the way on cards "where another card has one face" in Waiting). A square in the
Thumbnails view has room for one face, the one who has it now, and its title gives the whole way
in words.

## 175. GitHub is there from the start by its own word (unit S40)

S27's rule is that Spot names no kind of artifact and no extension (`no-kind.test.ts`). So the
desk does not name GitHub as the one a new desk starts with: GitHub's manifest says
`"onByDefault": true`, and a new desk installs each extension Spot ships that says so. One added
from a folder is never installed by it. The dim chip with "Install GitHub" now shows only on a
desk that removed GitHub (the demo's two desks both have it; extensions.spec.ts removes it to see
the chip).

## 176. Two things the mock does not draw (unit S40)

No box head with a way of four faces is drawn; the CSS for it is in the mock and screen 92's label
says where it goes. On the mock's 420-wide screens 51, 79, 86 and 91, In's count on the icon's
corner is hidden by a rule that was there before S40 (the Settings face shows through it); the app
shows the count.

## 177. The image's workflow has not run (unit S41)

`.github/workflows/docker.yml` was read line by line against Jeeves's `docker.yml` (the same
actions, pinned to the same commits) and its YAML parsed, but it has never run: the repository has
no remote, and `actionlint` is not on this machine. Before the first push to `main`: the
repository's name on GitHub (the image's name follows it, follow-up 181). After the first run: the
package's visibility on ghcr.io (a new package may start private; it must be public for `docker
pull` without signing in), and that the arm64 half built, which this machine could not try (its
buildx has no QEMU; registering one would change the shared machine's kernel settings).

Done on 2026-12-05 by the session that talks with the owner: the repository is
`ashfordhill/spot`, public; the workflow's first run (commit 989d40b) passed, both halves, amd64
and arm64; `ghcr.io/ashfordhill/spot:latest` pulls without signing in, and `tools/docker-smoke.sh`
passes against the pulled image. `actionlint` was never run.

## 178. A real agent in the container (unit S41)

The image runs the Demo agent only (`--fake`): it holds no Claude Code, no Codex, no key and no
sign-in, and the brief kept it so. Running a person's real agent in a container (its sign-in, the
rights it runs with, the folders it would work in, and the desk's 127.0.0.1 with a forwarder in
front) is a question for the owner and another unit.

## 179. The examples' times in the image follow its clock, UTC (unit S41)

The examples are spread over working hours of the clock they are made on (`tools/examples.mjs`
uses the process's own zone), and a container's is UTC: seen from Chicago, "this morning"'s Spots
arrived at 02:31. The guide says to add `-e TZ=<zone>` to `docker run` for one's own; the README's
two lines leave it out. A page cannot tell the container its zone before the examples are made.

## 180. One `docker run` for both desks, not a line for Ash and one for Bob (unit S41)

The owner asked for "1 line as 'Ash' and another as 'Bob'". Not built: the examples are made by
driving both desks at once on one hub (`seedExamples` needs both addresses), so a container for
Ash alone could not make them. Two containers could share one hub only through a network made
first (a third command), or by the second joining the first's network (`--network
container:<name>`), which cannot publish a port of its own: the first line would have to publish
Bob's port too, and could not make the examples until the second line had been run. One command
and two addresses is as short to type and cannot be run by halves.

## 181. The image's name is the repository's (unit S41)

The workflow names the image after the repository (`ghcr.io/${{ github.repository }}`,
lowercased), so it needs no change if the repository is named otherwise. The name is written out,
as `ghcr.io/ashfordhill/spot`, in two places only: docs/guide.md ("The demo, with Docker") and the
snippet at the head of S41's handoff entry (for the owner's README). If the repository is not
`ashfordhill/spot`, those two (and the README) change with it.
