# The look after the owner's first feedback, reviewed (unit S11)

Written 2026-12-03. Unit S10 answered the owner's message of 2026-12-03 (design section 12). This
review looks at the result as the owner will, against their own words, one by one.

How it was looked at: `pnpm demo --ports 4530,4531,4532 --home /tmp/spot-s11` (and `--empty`), both
desks, by mouse in Chromium (Playwright) at 1920×1080, 1440×900 and 1100×700: every screen, every
view of the Dashboard and Sent, the task box from the inbox, the new task's box, a run, Settings, and
Settings before joining (a lone desk). Then a demo filled by `tools/seed-demo.mjs` (twelve people,
one named with 24 characters, a title of 120 characters) with 30 more runs in one lane made with
the scripted agent. Shots outside the repository are `/tmp/s11/shots/<round>/<width>/<desk>-<screen>.png`:
round `r1` is the app as S10 left it, `r1e` the same with `--empty`, `r1s` the seeded demo with 30
runs, `r2s` and `r3s` the rounds of fixing, `r4` and `r5` after, `r6e` empty after. The pictures
named below without a folder are in `.docs/visual/`.

Every item is answered, then marked **fixed** (with the picture of the result), **as it should be**,
or **a question** (in [look-questions.md](look-questions.md), answerable in one word).

## a. "No tasks" in words; "just a random spot on the page"

- Every empty place says "No tasks": the empty inbox ("No tasks" over "Tasks sent to you land
  here."), every empty lane in Large and Thumbnails (in its middle) and in List (a dashed row).
  **As it should be** (`r1e/*/ash-*.png`).
- One screen was still a random spot: the empty inbox. At 1440 and 1920 it was a 104px dashed
  outline in a panel 1100px wide in the middle of the top, and the rest of the window bare
  (`r1e/1920/ash-inbox.png`). **Fixed**: the panel spans the page area and fills it down to 14px
  above the bottom, as the lanes do, so the page has its shape with nothing in it
  (`2026-12-03-s11-inbox-empty-1920.png`, `2026-12-03-s10-inbox-empty.png`).

## b. Examples on a fresh `pnpm demo`, on both desks

- Ash's desk had every one: three tasks waiting; runs done (two), failed, running, needing input,
  needing a permission, waiting for a proof, stopped; on Sent a task sent back, waiting, running,
  done, failed. **As it should be.**
- Bob's desk did not: on the Dashboard only running, done and failed ("Needs you: No tasks"), and on
  Sent nothing sent back, done or stopped (`r1/1440/bob-dashboard-large.png`,
  `r1/1440/bob-sent-large.png`). **Fixed**: Bob's desk holds every state too: three more runs that
  need him (from Mo and Priya), one he stopped, a task of his that Ash sent back, and two of Ash's
  examples now come from Bob, so his Sent has one done and one stopped
  (`2026-12-03-s11-bob-dashboard.png`, `2026-12-03-s11-bob-sent.png`).
- The examples did not read naturally: the scripted agent's mark ended every prompt that ran
  ("[noproof]", "[hold]" on a line of its own), on the run's Prompt and the sender's look box
  (`r1/1920/ash-run.png`, `r1/1440/bob-run.png`). **Fixed**: the mark goes to the scripted agent as
  the run's model, and the prompts are as written (`2026-12-03-s11-run-prompt.png`).
- Every done example said only "Did it." (S10's follow-up 11; `r1/1440/ash-dashboard-large.png`).
  **Fixed**: the scripted agent's summary is The Definition of Done's text, as met ("GET /health
  answers 200 with the version."; `2026-12-03-s10-dashboard-large.png`).
- The examples' folders were not saved (S10's follow-up 12): to run a waiting example with the real
  agent meant browsing to `.spot-dev/work/`. **Fixed**: both desks have `shop-web`, `billing` and
  `feed-service` saved (`2026-12-03-s10-settings.png`).
- Every example's time is "now" on a fresh demo: the hub stamps a move when it is made, and the
  API cannot date one back. **As it should be** (honest; it reads "8 min" after eight minutes).

## c. Sending a task: a small bar at the top with "Send a task"

- Sent's bar has it at the top right: a mint sticker with the plus and the words, beside the view
  switch; it opens the box headed "Send a task" (`2026-12-03-s10-sent-large.png`,
  `2026-12-03-s10-new-task.png`). **As it should be.**
- It is on Sent alone: from the Inbox or the Dashboard you press the arrow tile first. Putting the
  same button on every bar could go either way. **A question** (3), with pictures.

## d. Outlines that give the dashboard a shape when empty or nearly so

- In Large and Thumbnails the three lanes fill the page with dashed outlines, each saying "No
  tasks" when empty (`2026-12-03-s10-dashboard-empty.png`); with one run (Bob's Running lane, before)
  the other lanes still frame the page. **As it should be.**
- In List the empty dashboard is three head lines with three dashed rows at the top and the window
  bare below (`r1e/1920/ash-dashboard-list.png`). It is a list, as Explorer's details are; its rows
  say "No tasks". Left as it is (in [follow-ups](../follow-ups.md), 16).

## e. The three views, on the Dashboard and Sent

- They work on both screens, each clearly different: Large, cards of three lines; Thumbnails, 76px
  squares with no words; List, 48px rows whose
  columns line up down the list (`2026-12-03-s10-dashboard-*.png`, `2026-12-03-s10-sent-*.png`).
  Each is worth having: Large says the most, Thumbnails shows the most at once, List reads like a
  table. **As it should be.**
- The choice survives a reload, each screen its own (checked by mouse: the Dashboard on Thumbnails
  and Sent on List, reloaded on Sent, both kept). Every card, square and row opened what it should:
  42 presses on each desk, each opening its own run (Dashboard) or its own box (Sent).

## f. The edit icon standing out from its card

- It sits on a paper tile with the ink outline, on the blue card (`2026-12-03-s10-inbox.png`).
  **As it should be.**

## g. The page used, at each of the three sizes

1. **The bar moved from screen to screen.** On the Dashboard and Sent it spanned the page area; on
   the Inbox it was 1100px wide and centred, on Settings 1058px. At 1920 the screen's name stood at
   x 132 on the Dashboard, 476 on the Inbox and 498 on Settings (`r1/1920/ash-*.png`), and pressing
   the rail made it jump. **Fixed**: every bar spans the page area.
2. **Dead areas.** At 1920 the inbox was a column of 1100px in the middle, 350px bare at each side
   and half the window bare under it (`r1/1920/ash-inbox.png`); at 1440 the same, 107px each side.
   Settings was a pair of 520px columns in the middle at 1920 (`r1/1920/ash-settings.png`) and one
   480px column at 1100 (`r1/1100/ash-settings.png`). **Fixed**: the inbox's panel spans and fills
   the page area, its cards as wide as it (`2026-12-03-s11-inbox-1920.png`); Settings fills the
   width in three columns from a page area of 1300px (You and Hub; Agent; Folders and Plugins) and
   two from 860px (`2026-12-03-s11-settings-1920.png`, `2026-12-03-s10-settings.png`).
3. **Cut off: Sent at 1100×700.** Four lanes do not fit there at 250px, so they stand two to a
   row, and each row was given half the room: a lane holding two cards cut the second through its
   chips (`r1/1100/ash-sent-large.png`, Waiting and Finished). **Fixed**: a row is as tall as its
   fullest lane and the rows share what is left; a lane is cut only when its cards are more than
   the room under the bar, and then it scrolls inside while the page area scrolls to the next row
   (`2026-12-03-s11-sent-1100.png`).
4. **Cut off: a card's facts with a name of 24 characters.** At 1100 "Bartholomew Quillfeather"
   and "Scripted agent" filled the line and the cost and "now" were cut in half ("$0.01 | n",
   `r1s/1100/ash-dashboard-large.png`). **Fixed**: the two names give way, cut with "…" (their whole
   text is the chip's title); the cost and how long ago always show whole
   (`2026-12-03-s11-facts-1100.png`).
- Nothing scrolls sideways and nothing overlaps on any screen at any size (every screen, view, box
  and run checked by script: no element wider than its scroll box, the page no wider than the
  window). The Dashboard's three lanes stay side by side at 1100; the task box and the new task's
  box keep their top and buttons in view at 700 high (their middle scrolls); a run's log well and
  side column fill the page at every size. **As they should be.**

## h. Useless options, clutter; icons where they are clear

- Nothing S10 added is a useless option: the view switch and "Send a task" were asked for; the
  inbox's number and the lanes' counts are words, not controls. The view switch is icons alone
  (each with its title and label); "Send a task" keeps its words, the owner's own. **As it should
  be.**
- One extra the demo brings: the scripted agent shows as a third agent in Settings and a third
  stop on the task box's agent chip. The examples need it (answering run d, allowing e, carry on
  with it), so it must stay registered; whether it should show unless chosen is **a question** (4).
- Every example card has the chip "Scripted agent": it repeats, but it is true and says which runs
  are examples. **As it should be.**

## i. The same hand

- The two families hold: stickers (cards, squares, rows, tiles, chips, the view switch, "Send a
  task") with ink outlines and hard shadows; wells and panels (the bars, the inbox panel, Settings'
  wells, the log); the lanes are dashed outlines like the empty card. Lilita for names, titles and
  heads. Orange only where something needs you: the rail's spots, the "Needs you" and "Sent back"
  lane marks, the needs-you state tiles, the small spot on a running tile (and, as before, the
  circle of the Sent icon, S8's question 2). No hand cursor anywhere (every element of every screen
  checked). Compared with `design/mockup.html` screens 18 to 26 and S10's pictures: the same
  surfaces, sizes and type. **As it should be.** The mock now also has screens 27 (Settings in three
  columns) and 28 (Sent at 1100×700), and 18, 19 and 26 follow the fixes above.

## By use

- **Lanes scroll on their own.** With 31 runs in Ash's Running lane, a wheel over it scrolled that
  lane (600px) and nothing else, at all three sizes; the lane ends 14px above the window's bottom.
  On Sent at 1100×700 (rows), the wheel over the first row scrolls the page area to the second,
  whose 31-card lane is as high as the room and scrolls inside.
- **A title of 120 characters and a name of 24** break nothing: the inbox card keeps the title on
  one line with "…" (whole on hover), the name on two lines under the face; Large clamps the title to
  two lines; Thumbnails has no words; List cuts each column with "…"; the facts as in g4.
- **The keyboard's place** is visible on every new control: the view switch's buttons (an ink ring
  inside the chosen button's edge), "Send a task", cards, squares, rows and inbox cards (the lilac
  ring) (`r1/focus/*.png`).
- **The examples' prompts read naturally** now that no mark ends them (b).
- No console error on any screen of either desk at any size.

## Left

In [follow-ups](../follow-ups.md): 16 (the List view's bare page below few rows), 17 (a stopped
run's card has an empty second line, as the design says), and S10's 11 to 15 as they stand.
