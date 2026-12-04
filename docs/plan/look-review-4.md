# The owner's evening, reviewed by use (unit S25)

Written 2026-12-04. Units S15 to S23 answered what the owner said through the evening of
2026-12-03, in four messages. This review used the result as the owner will, sentence by sentence,
and fixed what was wrong. "Done" is strict: the owner would not have to say it again.

How it was looked at: my own demo (`node tools/demo.mjs --ports 4530,4531,4532 --home
/tmp/spot-s25`, with a HOME of its own under `/tmp/s25/home`), both desks, by mouse in Chromium
(Playwright, scrollbars shown) at 1920×1080, 1440×900, 1100×700 and 420×800 in the dark theme and
at 1440×900 in the light. Every screen of both desks and every run's screen was taken and looked
at (82 pictures at the start, more after each fix); the hand cursor was looked for on every
pressable thing of every screen (none). The machine restarted at 07:11 and `/tmp` went with it:
the scripts were written again and every picture was taken again from fresh examples. The scripts
and every shot are in `/tmp/s25/` (`drive/*.mjs`, `shots/`); the pictures named below are in
`.docs/visual/`, all dark at 1440×900 unless said.

Commits: the code review's five (`36a8385`, `5d1f3ac`, `ba7fd1e`, `d0bbde6`, `c39e6cc`), then by
use: `c7366af` (the receiver's clock), `2d5a56a` and `f919c76` (the demo's agent: what it quotes,
"carry on", sessions kept across a restart), `084971e` (a refused move in the screens' words),
`1a3c431` (the quick line's order), `2fb9a05` (the box's chips on one line), `c3f0798` (the
demo's logs), `3d64768` (the ask panel's field), `2af8429` (the Forwarded badge in the light),
`a489bee` (the demo's agent works on migrations and the Dockerfile), then the records.

## 1. What the owner asked, one by one

### The first message

| The owner's words | Now | Picture | What I did |
| --- | --- | --- | --- |
| "the app is looking a little too generic again and we should have a dark theme by default" | done | `2026-12-04-s25-ash-dashboard.png`, `2026-12-04-s25-beside.png` | Nothing to fix. A first visit is dark (nothing stored); see 3a |
| "'Finished' should be 'done' so we don't need 'Done' badge" | done | `2026-12-04-s25-ash-dashboard.png` | The last lane is "Done" on the Dashboard and Sent. The badge stayed (the owner's later words, below, ask for it larger) |
| "if something is error'd, it should be in the 'needs you' column" | done | `2026-12-04-s25-ash-inbox.png` | A failed run is in "Todo", group "Paused or failed" (the column was renamed later), with its reason under the title |
| "The assigner icon should also have the assigner name." | done | `2026-12-04-s25-ash-dashboard.png` | Every card and row: the face with the name under or beside it; "You" for my own tasks |
| "maybe it could be a button you can pop-up instead of a longass box in the finished task" | done | `2026-12-04-s25-receipt.png` | "Receipt" on the run's bar and in the Sent box opens it over the screen; Escape and ✕ close it |
| "the receipt can include the initial prompts and any other user inputs from their agents [...] an audit trail [...] scraped by another tool" | done | `2026-12-04-s25-receipt.png`, `2026-12-04-s25-real-receipt-bob.png` | The prompt as sent and as run (one when the same), then every answer, message, allow, refusal, stop and return in order, each with who and when; "Copy as JSON" gives the same JSON as `GET /api/tasks/:id/receipt`, for both people (checked with a real Claude Code run too). Five holes in what the hub kept were closed (section 2) |
| "If a task was sent back or forwarded, it should go into the finished column, for the assignee anyway." | done | `2026-12-04-s25-ash-dashboard.png` | In "Done" the moment it is done (checked live in a second window) and out of it when the task comes back |
| "show like 'sent back' or 'forwarded to [badge/name]' [...] done is only used when it was actually done" and "(which should be larger)" | done | `2026-12-04-s25-icons.png`, `2026-12-04-s25-light-dashboard.png` | "Sent back", "Forwarded to" with the face and name, "Done" only for done work, 14px. In the light theme at 1440 it read "Forwarded to Pri…": its spacing is tighter now (`2af8429`), the name whole |
| "not sure why there's minutes/timers on non-running and non-finished tasks" | done | `2026-12-04-s25-bob-sent.png` | Only a running run has a clock; a done card has how long it worked; nothing else has a time |
| "The badge/assigner and name should be together, not their icon and name at the bottom." | done | `2026-12-04-s25-ash-dashboard.png` | Face and name together at the card's top right |
| "Inbox received column should show date and time received (no year, just month, day, hour, minute and AM/PM)" | done | `2026-12-04-s25-ash-inbox.png` | "Dec 4, 8:31 AM". The "Paused or failed" group's column says "Since", the time the run stopped |
| "the agent text and outputs and chatbox should be semi-functional since I want to explore the whole 'reviewing the prompt that was done' thing" | done | `2026-12-04-s25-running.png`, `2026-12-04-s25-ask.png` | The demo's agent answers what is said and asked (S18's six tries pass, 3f). Fixed: after a desk restart it had forgotten its sessions and took an allow for a new task (`f919c76`); "Carry on, and …" lost the rest (`2d5a56a`); quotes were cut mid-word (`2d5a56a`, `c3f0798`); it read its own marks out (`2d5a56a`); a message stood between a tool and what it gave back (`c3f0798`); the ask panel opened as an empty well with nothing to say what to do (`3d64768`); it edited `src/*.ts` for an index, a backfill and a Node image (`a489bee`) |

### Later that evening

| The owner's words | Now | Picture | What I did |
| --- | --- | --- | --- |
| "give the people proper fake icons, not that scribble" | done | `2026-12-04-s25-faces.png` | 32 faces at 28px in both themes: each reads as a person (skin, hair, glasses, beard), no two alike side by side |
| "Spot should also have self-assignment to help keep track of this stuff" | done | `2026-12-04-s25-quick-line.png`, `2026-12-04-s25-own-task.png` | The quick line: one line, a pasted chat message of several lines, 200 in a row; run, finish by hand, pass on, remove; never on my Sent; nobody else can read it. Fixed: 200 written quickly reached the inbox out of order (`1a3c431`) |
| "keep metrics like 'how many times did this have to get sent back?'" | done | `2026-12-04-s25-receipt.png` | The receipt counts Sent back, Returned and Follow-ups; right after two send-backs and three inputs (unit tests and by use). Past 500 inputs the count is of the 500 kept (follow-up 90) |
| "oh god the styling is too unprofessional now [...] needs a balance, it can't look like a video game" | done | `2026-12-04-s25-beside.png` | See 3a |

### Late that night

| The owner's words | Now | Picture | What I did |
| --- | --- | --- | --- |
| "instead of 'needs you' it should be 'todo'" | done | `2026-12-04-s25-ash-dashboard.png` | |
| "the orange dots on the left for the icons should only be lit up for the inbox" | done | `2026-12-04-s25-ash-dashboard.png` | One spot, on Inbox, lit while the todo set has something; no other orange but the spot inside the two spot icons |
| "not sure why 'scripted agent' is everywhere. take that crap out" | done | `2026-12-04-s25-ash-dashboard.png` | No agent on any card or row. It is named where an agent must be (the box's agent chip, Settings, the receipt), as "Demo agent", model `demo-1` |
| "If a task is in a 'stopped' or paused state, it shouldnt' be in 'finished'. it should be in todo." | done | `2026-12-04-s25-ash-inbox.png` | "Paused or failed" in the inbox and the Dashboard's Todo; for the sender, Sent's "Waiting" |
| "for forward and sent back icons, you could have like the orange dot in a custom icon" | done | `2026-12-04-s25-icons.png` | spot-back and spot-forward, on the tile and the badge, clear at 16px in both themes |
| "For running tasks, the mm:ss should be increasing since it's running" | done | `2026-12-04-s25-clocks.png` | Counts every second on both desks, the same number on each. Fixed: the receiver's clock counted from the first start after a failed run was told something (hours), the sender's from the last start (`c7366af`). Whether it should start over after an answer is question 6 |
| "an option when creating a task that is like 'review before done?' [...] it should show 'in review' state" | done | `2026-12-04-s25-review-box.png` | The switch in the new-task box; "In review" lane and badge for the receiver, "To review" for the sender; sign off, or send back with what should change; tried both ways, with a return and then a sign-off |
| "the work would always need some sort of artifact, even if it's just a URL, when done" | done | `2026-12-04-s25-artifact.png` | A run that ends with none waits ("Waiting for an artifact"), a link typed or a file handed back finishes it; by hand needs one too. The hub now keeps an artifact as held only when it holds (section 2) |
| "In the todo task list I suppose you could categorize the types" | done | `2026-12-04-s25-ash-inbox.png` | New, Paused or failed, To review, Sent back, in the inbox and both "Todo" lanes |
| "not sure why 'Not done' is marked for a todo item in the dummy data" | done | `2026-12-04-s25-ash-dashboard.png` | No "Not done" anywhere |
| "Some of these examples don't make sense [...] really need to have better dummy data that follows the rules" | done | `2026-12-04-s25-running.png` | Every task and run on both desks opened and read (3f4); each is in its place. What did not read right was fixed in the agent (above) and the seeding (`c3f0798`) |

## 2. The code of S16 to S23

Read from the commit before S16's first to S23's last, by a reviewer agent and by me, then tried
against a running hub and desks. Found and fixed, each with a test:

- A pull request artifact held at any text: "#12", "none", "javascript:…" made a task done. Now
  only at an http or https address (`36a8385`).
- A finish could store an artifact marked held that did not hold, beside a good one: the hub now
  sets each one's `ok` itself (`5d1f3ac`).
- A finish's inputs kept the `by` its body gave: a receipt could show the sender allowing
  `git push --force`. The hub stamps them as the receiver's (`ba7fd1e`).
- A finish's times were kept as given ("garbage", "soon") and the sender's boards read them: now
  ISO times only (`d0bbde6`).
- Accept took a file I could read but had not uploaded (the task's own attachment): the desk said
  done, the hub refused, the run stuck. Now only a file of mine (`c39e6cc`).
- Two tabs racing a send-back and a pass showed "A task is passed on while it waits: it is
  rejected." Every refused move now says why in the screens' words: "You cannot pass this task on
  now: it has been sent back." (`084971e`).

Holds (by the reviewer's reading and tests, and by use wherever the screens reach it): seed mode is refused without `SPOT_SEED=1` (and ignores the header when off); only the
sender signs off or returns, and a desk closed meanwhile catches up when it starts; a task to
myself is in my inbox, not on my Sent, and 404 for anyone else; by hand only by the receiver,
while the task waits with them, with an artifact, and the sender sees "by hand" and the artifact;
the counts after two send-backs and three inputs; the handled records are made, removed, kept
across a restart, and read nothing of another person's task; the inputs are recorded at every
moment, in order, at most 500, readable by the two people only (403 for anyone else, a passer too),
cleared after a pass and kept when a run starts again; old rows of every changed table read.

## 3. By use

**a. The dark theme.** Every text reads on its fill (the dimmest, the card's second line, is
still clear at 1440). Nothing of the sticker look is left: lines are 1px, no hard shadow, no
pastel card (pastel only on the small state tiles, the badges and the faces), the body font is
plain and the headings Space Grotesk. No hand cursor. The only orange is the inbox's spot and the
spot inside the two spot icons (and the rail's Spot mark). Beside the light Dashboard and S15's
(`2026-12-04-s25-beside.png`): it has the light one's calm layout and density, with the character
in a few places (the aubergine, the spot, the heading font, the pastel tiles, the faces), where
S15 put it everywhere (thick outlines, lilac panels, chunky type, stamps). It sits between the two,
nearer the light one: a tool, not a game. I think that is what "a balance" asked; if anything is
missing it is warmth, not seriousness.

**b. The light theme** is the redesign of `f8dc0cb`: put beside `2026-12-03-workspace-*.png`, the
same rail, bar, lanes, cards, table and boxes; what differs is what S16 to S23 added (faces with
names, the badges, the groups, "Todo", the clock, the quick line). Fixed: the Forwarded badge cut
a short name on a Large card at 1440 (`2af8429`).

**c. The theme switch**: at once (36 ms), remembered (`spot.theme`), set before the first paint
(no flash on reload), and Tally follows it both ways (`2026-12-04-s25-theme.png`).

**d. The boards**: every state in its lane on both desks (checked against the rules page's
table); sent back and forwarded cards in "Done" the moment I did it, in a second window, and gone
when the task came back; the badge right for each; no badge and no time where there should be
none; names with faces everywhere; the clock counting on both desks (`2026-12-04-s25-clocks.png`);
Received as asked. A sender's card for a run that waits on its receiver stays in Sent's "Running"
with no clock, as the rules say; only its tile's label says what it needs (follow-up 93).

**e. The receipt**: the button in both places, the pop-up from both people, every kind of input
(answer, message, allow, refusal, stop, return), a prompt of 300 lines and a title of 120
characters at 1440 and 420×800, Escape closes it, "Copy as JSON" is valid and equal to the route's
for both people.

**f. The demo's agent**, S18's six tries by mouse: (a) "use the staging bucket instead" taken in
within about half a second, the next lines use it; (b) "what have you changed so far?" answered
with the files named (`2026-12-04-s25-running.png`); (c) the needs-input example answered, done,
the question and answer in its receipt; (d) the needs-permission example allowed, the tool run,
done; (e) a new task from Bob, the Demo agent chosen, "what is unclear here?" asked
(`2026-12-04-s25-ask.png`), the prompt edited, run, told something, the receipt from both desks;
(f) the same with no prompt. (c) and (d) also after restarting the desks: that is where an allow
was taken for a new task, fixed in `f919c76`.

**f2. Tasks for myself**: as in section 1. The faces sheet: `2026-12-04-s25-faces.png`.

**f3. The rules**, each by mouse on both desks: the todo set and its groups; the one spot; stopped
and failed work in "Todo" and the sender's "Waiting"; the clock; no agent on a card; an artifact
always (a run ending with none waits, a link given by hand finishes it); review before done from
both sides, with a return and a sign-off; the two spot icons at 16px. All hold.

**f4. The demo's tasks**, every one opened on both desks and its log read as text: title, prompt,
Definition of Done, log, summary, artifact and receipt agree, and the times are believable. Fixed:
a message said while a run works stood between a tool and what it gave back, and a quote of the
prompt was cut mid-sentence (`c3f0798`); the index, the backfill and the Node image worked on
`src/*.ts`, and the image's failing test read "…is on node" (`a489bee`).

**g. Trying to break it**
- Send back and pass on the same task in two tabs: one wins. The other tab's box follows live and
  closes; when its press reaches the hub first, the slip says why in the screens' words (fixed).
- A desk restarted mid-run: "Spot was closed while this was running. Say something to carry on.";
  "carry on" finishes it; the receipt is right ("run as sent" is when it was sent).
- A task passed round three people: each passer keeps a "Forwarded to" card; each gets 404 on the
  task and 403 on the receipt.
- 14 people on the hub (one named "Maximiliana Fortescue-Ng"): the new-task box's people and the
  pass row wrap and scroll, the drag bar fits twelve at 1440 and scrolls the rest
  (`2026-12-04-s25-people.png`).
- A run with 520 things said: 500 kept, "More than 500 inputs: the rest were not kept.", the
  receipt opens in about 0.2 s (`2026-12-04-s25-inputs-500.png`).
- The chips: with a folder and an agent chosen the ask chip fell alone onto a second line; now one
  line (`2fb9a05`, `2026-12-04-s25-chips.png`).

## 4. A real agent

Claude Code 2.1.337, model haiku, permission "ask", in `/tmp/s25/real/greet` (a small module and
its test, under git), all by mouse: Bob sent Ash "Add a goodbye to the greetings" (a file asked
for); Ash chose the folder from the picker, permission "ask", and ran it; said "Keep the same
comment style as hello, please." while it worked; two edits were refused (`2026-12-04-s25-real-refused.png`)
and allowed, then a Bash command refused and allowed; done in 31 s, 3 turns, 259,346 tokens in,
4,400 out, $0.0094, `greet.js` handed back, `node test.js` printing "2 passed"
(`2026-12-04-s25-real-run.png`). The receipt lists the prompt (run as sent), then Said, Allowed
(the two edits), Allowed (the Bash), in order and with their times
(`2026-12-04-s25-real-receipt-ash.png`); Bob's is the same (`2026-12-04-s25-real-receipt-bob.png`):
the route gave the same bytes on both desks, and "Copy as JSON" in each window equals it. The
long Bash command is cut at 200 characters with "…" in the receipt, as the run's log has it.
Not tried with a real agent: answering a question (haiku asked none), Codex, a failed or stopped
real run.

## 5. Left

Question 6 in `look-questions.md` (the clock after an answer). Follow-ups 86 to 93.
