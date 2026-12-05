# The mock of 2026-12-05

The source of the board the owner was shown after their look of 2026-12-05 (it is a page on
another service; this is its template, not runnable here). `@@HELMET@@`, `@@SYMBOLS@@`,
`@@FACES@@`, `@@OPTSYM@@` and `@@OPTCSS@@` mark where the shared files of
[../mock-2026-12-04](../mock-2026-12-04) are put in (`helmet.css`, `symbols.html`, `optsym.html`,
`opt.css`).

`Next.tpl.html` is one board with a working menu (Create, Dashboard, In, Out, GitHub, Artifacts)
and, above it, rows of numbered choices. The owner chose on 2026-12-05: "F4, S0, T1, H3, R0, K1,
C3, M2, A2 V1, N2", and the board now opens on those (`fresh()` in its script; each is marked
with a tick, the others kept to compare). `pictures/the-board-with-its-choices.png` shows it.
The choices are classes on the board's root (`.sp`), so each can be read in its styles:

| Letter | What it chooses | Classes |
| --- | --- | --- |
| F | The content's type: IBM Plex Sans (now), Inter, Source Sans 3, Atkinson Hyperlegible Next, Figtree, Geist, DM Sans. The menu and a screen's large title keep Space Grotesk. | `f0` to `f6` |
| S | Its size: 14 px (now) or 15 px | `s0`, `s1` |
| T | Titles inside a page or a box: Space Grotesk (now) or the content's type | `t0`, `t1` |
| H | A column's head: as now; the state's tile; a large icon and a rule in the state's colour; a band in the state's colour | `h0` to `h3` |
| R | The state's icon on each row and card: gone (the head has it) or kept (now) | `r0`, `r1` |
| K | A section's head against its rows: flat (now); head darker; head lighter; head in the accent; rows as cards in a well | `k0` to `k4` |
| C | The kinds of artifact: one colour (now); the icon in its kind's colour; the chip tinted; the icon on its colour | `c0` to `c3` |
| M | Create in the menu: the banner (now); an item like the others; an item with a line round it | `m0` to `m2` |
| A | Artifacts as a file listing, in folders by Spot, by day or by person | `a1` to `a3` |
| W | The colour of New's head in In, after "I don't like that brown color": mint, green, none, orange (as it was). The owner chose W2, mint | `w0` to `w3` |
| B | How heavy a row's and a card's title is, after "a little too bold/thick": 600 (as it was), 500, 400. The owner chose B2, 400 | `b0` to `b2` |
| Z | How small the chips are, after "a lot of color and icons going on": as they were, smaller, smallest. The owner chose Z2, the smallest | `z0` to `z2` |
| D | How a time's clock is written, after "MM/DD hh:mm format": 12/05 16:10 (what S38 is told) or 12/05 4:10 PM. Open | in the script: `clock` |
| N | The owner's face: three robot ninjas (`#n1` hooded, `#n2` masked, `#n3` visor) | in the script: `ninja` |

What the owner changed after choosing, and the board now shows: work of my own agent that waits
for my look stays in the Dashboard's "Needs action" ("since Review is an action"), with the chip
"Review"; In's "Review" column holds only what others handed back for my sign-off; the number
beside "In" is everything under New and under Review; the bins are smaller and stand off from
the count. (The letter V, which asked what Review holds, is gone from the board.)

After a second look the owner asked for more, and the board shows it: a row's time at its foot,
at the right, level with its chips; "Requested artifact:" named "Requested:"; the names beside
faces smaller; on the Create page Attachments above Title and Requested under Prompt, with an
extension's name as a small head over its own kinds so that every chip begins at one left edge.

After a third look ("Swap "Requested" for Needs" and B2, Z2, W2. Change the timestamp to be
MM/DD hh:mm format, maybe shrink it a bit too. Don't have the counts next to the headers for
In/Dashboard [...] the -> arrow should have a little orange dot on the left side"): the label is
"Needs:"; a time is written 12/05 16:10 and is smaller; "In" has no number beside its title (the
menu has it; the columns keep theirs; the Dashboard's title never had one); and in the row of
faces of a forwarded Spot the first arrow carries the orange dot at its left (`#w-to`).

After seeing the look built (S38), with a picture of a box's head that read "from Mo, via"
("for forwarded, maybe make this more clear? just use icons? like Priya -> Mo (fwd) -> You", and
"the settings menu option on the left should maybe include the user's icon"): a Spot forwarded
to me shows the way it came in faces and no words, on its row under "Forwarded to you" and at
the head of its box (press that row; `pictures/a-forwarded-spots-box.png`), and my face stands
at the right of Settings in the menu. Unit S40 builds both. Later that day ("rm the 'forwarded'
section from Out. this is covered by the In page already"): Out has two lanes, Waiting and Done,
and a Spot I sent that its receiver passed on is in Waiting with its way in faces
(`pictures/out.png`). S40 builds that too.

What is on the board without a choice, because the owner said it in words: the menu's order
(Create, Dashboard, In, Out); Create as a page of its own with its labels on the left; the GitHub
page with two groups and a bin for Done that does not give back; Artifacts without its line of
description and with "You" for my own files; a Spot's box with room above "Needs:" and smaller
chips.

The kinds' colours (`--k-file`, `--k-link`, `--k-mail`, `--k-open`, `--k-merged`) share one
lightness and one strength in each theme and differ by hue alone: dark, OKLCH lightness 0.80 and
chroma 0.12; light, 0.50 and 0.13. An extension that asks for a colour of its own gives a hue;
Spot sets the lightness and the strength, so a lime green asked for is drawn as a soft green
(the strip at the foot of the board's choices shows four such).

`pictures/`: `in.png`, `in-light.png`, `dashboard.png`, `out.png`, `create.png`, `github.png`,
`github-done-bin.png`, `artifacts.png`, `a-spots-box.png` (dark unless named, 1440 wide), each
as the owner chose it, and `the-face.png`, the robot ninja (N2) at each size on both grounds.
Unit S37 builds from the two GitHub pictures; S38 the look (the type, the heads, rows without
tiles, sections, the kinds' colours, the bins, the face); S39 the menu, the Create page, In's
"Review" column and Artifacts.
