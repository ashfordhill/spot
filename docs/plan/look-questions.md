# Questions about the look, for the owner

Written 2026-12-03 by the review of the look (unit S8). Each is a matter of taste, not a defect:
the app keeps the first way until you choose. The pictures are in `look-questions/`.

## 1. The shade behind a box

When a box is open (the task box, the folder picker), the screen behind it is darkened by a shade
that lets it show through, as the mock has it. Every other surface is one solid colour, and through
the shade the stickers behind turn muddy (the mint tile grey, the orange spots brown). The other way
is a solid shade: the dotted desk itself, with only the box on it.

| As it is: see-through | Solid: the desk |
| --- | --- |
| ![](look-questions/shade-see-through.png) | ![](look-questions/shade-solid.png) |

The solid way is one rule in `apps/web/src/theme/app.css` (`.shade`) and the mock.

## 2. The orange circle in the Sent icon

The Sent icon (from your sketch) is an arrow rising from an orange circle. Orange is the spot and
means "this needs you"; when Sent has its spot, the tile shows two orange dots. The other way draws
the circle in paper with its ink outline.

| As it is: orange | Paper |
| --- | --- |
| ![](look-questions/sent-icon-orange.png) | ![](look-questions/sent-icon-paper.png) |

The paper way changes `design/icons/sent.svg` (and its copy in `apps/web/src/icons/`).

## 3. "Send a task" on every bar, or on Sent's alone (unit S11)

"Send a task" is on Sent's bar, as you asked ("a small one and like 'Send a task'"). From the Inbox
or the Dashboard you press the arrow tile (Sent) first. The other way puts the same mint button at
the right of every screen's bar, so a task can be sent from wherever you are. It is the same
control in more places, not a new one; the inbox's bar has room for it.

| As it is: on Sent alone | On every bar (here the Inbox) |
| --- | --- |
| ![](../../.docs/visual/2026-12-03-question-send-a-task-a.png) | ![](../../.docs/visual/2026-12-03-question-send-a-task-b.png) |

One word: **Sent** or **every**.

## 4. The scripted agent among your agents (unit S11)

`pnpm demo` gives both desks the scripted agent, which runs the examples (and carries on the ones
waiting on you when you answer them). So Settings shows it as a third agent, and the agent chip in
the task box cycles through it too. The other way leaves it out of Settings and the chip unless it
is the agent chosen; the examples would still run and answer as now.

| As it is: shown | Left out unless chosen |
| --- | --- |
| ![](../../.docs/visual/2026-12-03-question-scripted-agent-a.png) | ![](../../.docs/visual/2026-12-03-question-scripted-agent-b.png) |

One word: **shown** or **hidden**.

## 5. The Done badge, or a Done stamp (unit S14)

You liked "a big 'DONE' rubber stamp" that "lands on the card". The redesign made it a small
status badge: a mint pill saying "Done" beside the receipt's cost and at the end of a done card's
facts ("Not done" in red while a proof is awaited). The other way is a stamp drawn in the
redesign's own green and type: larger, its outline doubled, turned a few degrees. It is drawn in
the mock only (screens 37 and 38 of `design/mockup.html`); on a narrow card it takes room from the
facts, as B shows.

| As it is: the badge | A stamp, larger and turned |
| --- | --- |
| ![](../../.docs/visual/2026-12-03-question-stamp-a.png) | ![](../../.docs/visual/2026-12-03-question-stamp-b.png) |

One word: **badge** or **stamp**.

**Answered** (2026-12-03, unit S16). The owner: "Maybe instead of the 'done' badge (which should be
larger) it should show like 'sent back' or 'forwarded to [badge/name]'". So: the badge, larger. It
is one outcome badge wherever it shows (Large cards, List rows, the receipt, the run's Definition
of Done): its words in the title font at 14px, a sticker in the dark theme and the redesign's pill
in the light, never turned; "Done", "Not done", "Stopped", "Sent back", "Forwarded to" and the
person's face and name. The stamp drawn for this question (the mock's screens 37 and 38) is out of
the mock; the two pictures above stay as the record of the question.

## 6. The clock after an answer (unit S25)

You asked for a clock on running tasks that counts up. A run that stops to ask you something, or
to be allowed a tool, has no clock while it waits (it is not running). Once you answer, it runs
again, and its clock goes on from the run's start: the time it waited for you is in it. Here a run
asked, waited 1 min 49 s for its answer, then worked on: A reads 03:27, B would read 01:39 (B is
drawn: the page with that card's clock set to the time since the answer). A run told something
after it failed or was stopped already starts over (that is a new start).

| As it is: from the run's start | From the answer |
| --- | --- |
| ![](../../.docs/visual/2026-12-04-s25-question-clock-a.png) | ![](../../.docs/visual/2026-12-04-s25-question-clock-b.png) |

One word: **start** or **answer**.
