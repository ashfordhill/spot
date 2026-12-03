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
