# The look, reviewed (unit S8)

Written 2026-12-03. Every screen and state was filled by `tools/seed-demo.mjs` (a running
`SPOT_FAKE_DELAY=1000 pnpm demo --fake`, `HOME` and homes under /tmp), photographed with Playwright
at 1440×900 and 1100×700, looked at, and compared with `design/mockup.html` (photographed the same
way) and the owner's sketch. Shots are named `/tmp/s8/shots/<round>/<width>/<name>.png`: round `r1`
is the app as S8 found it, `r2` to `r5` the rounds of fixing, `final` the last. The mock's screens
are `/tmp/s8/mock/mock-01.png` to `mock-17.png` before and `/tmp/s8/mock2/` after. Rounds from `r3`
on were taken with scroll bars showing, as the owner's browser shows them (Playwright hides them by
default).

Every item below is a defect that was fixed, or was looked at and is not one (with why), or is a
question of taste in [look-questions.md](look-questions.md). No defect is open.

## Across the screens

| # | What fell short | Seen in (r1) | Now |
| --- | --- | --- | --- |
| 1 | Every `agent` line of a run's log was drawn as a cream Settings agent tile (82 px tall, centred, light text on cream: unreadable). S6's `.agent` rule (and `.me`) was not scoped, and a log line's class is its kind. | `run-*.png`, both sizes | Fixed: Settings' rules are `.agents .agent` and `.settings .me`; a unit test fails if any rule names a log kind's class on its own. |
| 2 | Orange used for things that do not need you: the keyboard's focus ring, and what I said (the "me" slip in the log and in the ask panel). | `focus-*.png`, `ask-panel.png` | Fixed: the ring is the lilac line on the dark and ink inside a sticker; what I said is a lilac slip. |
| 3 | See-through colour: anything dull was the colour at 45 % over what is under it (a muddy green Join and plugin `+` on the dark wells; a grey-teal ▶ and grey ask chip on the box); the empty inbox's spot at 35 % turned brown. | `settings-join.png`, `settings-bottom.png`, `receive-long.png`, `inbox-empty.png` | Fixed: dull is a solid `--card-dim` fill with ink on it (5.33:1); the empty spot is a solid dot in the dashed outline's colour. A unit test fails on any opacity or see-through colour but the shade's. |
| 4 | Light outlines on dark: the lilac `+` of the new-task card and of Folders, and the lilac folder icons in Settings. | `sent.png`, `settings.png` | Fixed: each icon is ink on a paper tile (the `+` card's tile is a state tile's size; Folders' rows use the plugins' picture tile). |
| 5 | Text below 4.5:1: placeholders in `--line-dim` on a well (2.78:1); the words "from" and "to" in `#6b5fc4` on the card (2.68:1, and a colour not in the tokens). | `settings-join.png`, `receive-*.png` | Fixed: placeholders `--text-dim` (7.79:1); a token `--hand: #463a9c` (4.63:1). |
| 6 | At 1100 px the grids of three 330 px columns did not fit: cards ran under the rail and off the right edge, the left ones unreachable. Tally's page the same. | `sent.png`, `dashboard-full.png`, `tally.png` at 1100 | Fixed: as many 330 px columns as fit (three at 1440, two at 1100), and the main area centres only what fits (`safe center`). |
| 7 | The browser's own scroll bars (grey, with arrows) on the desk and inside the cream slots. | `r3/*/run-500.png`, `r3/*/receive-files.png` | Fixed: thin bars with a solid thumb, the dim line's colour on the dark and ink on a sticker (tokens.css, so plugins have it too). |
| 8 | A name of 24 characters was cut to "Bartholome…" under its face, with no way to read it. | `inbox-full.png`, `receive-plain.png` | Fixed: a name may take two lines under its face (24 characters fit in 76 px). |

Looked at and not defects:
- Hover lifts a sticker 1 px and deepens its shadow (`transform`, no layout moves); cards and tiles
  lighten. `hover-card.png`, `hover-tile.png`, `hover-round.png`.
- No hand cursor: every element of every screen, box and run was scanned for a computed `pointer`
  cursor (the app and Tally's frame): none.
- Data arriving: `GET /api/agents` answers in 14 ms here, so the receive box's agent chip and
  Settings' agent tiles appear without a visible shift.
- The faces' orange strokes (`#f08c00`) are drawing colours from the design and the owner's sketch
  (Keymaster99's scribble), not a surface or a signal.
- The ask chip is yellow, as in the mock.
- Corner radii: one for each kind of thing (cards 22/20 by size as in the mock, slots 20, chips 10,
  tiles 16, state tiles 13 and 9); outline weights are the edge (2.5 px) on stickers and 2 px on
  the small ones (chips, small squares, slips), as in the mock.
- Lilita from fontsource draws the 14 px captions a little narrower than the mock's file (noted by
  S4); the design names fontsource's package, so it stays.

## Screen by screen

### Inbox (`inbox-full`, `inbox-empty`, `hover-card`, `focus-card`)
- Long titles end in "…" on one line, as the mock's rule has it; the card now also carries the
  whole title as its `title`, so it can be read on hover.
- Names: item 8. Empty: item 3. Focus: item 2. Nothing else falls short of mock 1 and 9.

### The task box, receive (`receive-files`, `receive-long`, `receive-plain`)
- With 20 attachments, or a long title and a 300-line prompt at 700 px, the box was taller than
  the window: ✕, the chips and ▶ were pushed under its bottom edge and cut (`r1/*/receive-files`,
  `r1/1100/receive-long`). Fixed: the slots between the top and the buttons scroll as one, so the
  top and the buttons always show.
- The 20 diamonds wrapped into ragged rows of four to six. Fixed: even 84 px columns; more than
  two rows scroll inside the slot (the third row peeks to say so).
- "from": item 5. Dull ▶ and ask chip: item 3.

### Send back (`send-back`, `send-back-empty`)
- As mock 7. The arrow is dull (solid) until a reason is written.

### The folder picker (`folder-picker`)
- As mock 8. Its own middle scrolls if there are many saved folders, as the task box's.
- The two shades: question 1.

### The ask panel (`ask-panel`)
- At 1100 px the box and panel (916 px together) were centred on the window and covered the rail,
  and the title was scrolled out of the top (`r1/1100/ask-panel`). Fixed: boxes are centred on the
  main area (right of the rail), as the panel and grids are, and the box's middle scrolls. This also
  puts the task box squarely over the inbox panel at 1440.
- What I asked: item 2.

### Compose (`compose`, `compose-empty`)
- With 12 people, six faces showed and the rest hid in a sideways scroll with no bar; the sixth
  face touched the box's edge (`r1/1440/compose`). Fixed: the faces wrap into rows of six (two rows
  for twelve; more scroll down).
- The prompt slot was 170 px where mock 6 has 120 px. Fixed (compose and revise).

### Revise (`revise`)
- As mock 13, with the prompt slot fixed as in compose.

### Look (`look-done`, `look-waiting`, `look-long`)
- A 300-line prompt ran off the bottom of the box (`r1/1440/look-long`). Fixed: long text keeps
  to 320 px and scrolls in its slot.

### Dashboard (`dashboard-full`, `dashboard-empty`)
- At 1100: item 6. Otherwise as mock 3 and 15.

### A run, in each state (`run-running`, `run-500`, `run-needs-input`, `run-needs-permission`, `run-needs-proof`, `run-done`, `run-done-long`, `run-failed`, `run-stopped`)
- Item 1 hid every agent line.
- The proof rows said "pull request open", "file" and "link" beside icons that are clear alone,
  where the same proofs on the task box's chips say only "open" or "merged". Fixed: a row says what
  its chip says (the paperclip and the link stand alone); the full name is the tile's label and
  `title`. The mock's rows follow.
- A long title ends in "…" with its `title` (`run-done-long`). The 500-line log scrolls and keeps
  to the bottom.

### Sent (`sent`, `sent-empty`)
- Items 4 and 6. The rail's Sent icon carries an orange circle: question 2.

### Settings (`settings`, `settings-bottom`, `settings-join`, `focus-field`)
- Items 3, 4, 5 and 7.

### Tally (`tally`)
- Item 6 (its own stylesheet, `plugins/tally/view/tally.css`).

## Contrast, measured

Text on the dark (needs 4.5:1): `--text` on desk 14.77, well 16.08, panel 12.53; `--text-dim` on
desk 7.15, well 7.79, panel 6.06; `--line` on desk 6.86, well 7.47; `--red` (errors) on well 5.62,
desk 5.16. The quiet Settings tile's icon, `--line` on `--rail`: 4.52.

Ink on every pastel: card 9.47, card-up 11.42, card-dim 5.33, paper 17.11, mint 14.22, spot 8.63,
red 5.57, yellow 14.67, sky 12.09, lilac 10.97, pink 12.60, peach 13.63, aqua 13.33. `--hand` on
the card 4.63.

The focus ring: `--line` on desk 6.86, panel 5.82, rail 4.52; ink on the card 9.47.

## Open

Nothing that is a defect. Two questions of taste are in [look-questions.md](look-questions.md),
with a screenshot of each way; the app keeps the first way of each until the owner says.
