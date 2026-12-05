# The mock of 2026-12-04

Sources of the interactive mock the owner was shown (it is a page on another service; these are
its templates, not runnable here). `@@NAME@@` marks where a shared file is put in.

- `Main.tpl.html`, `Icons.tpl.html`, `helmet.css`, `symbols.html`: the first mock, built as S26.
- `Screens.tpl.html`: the screens as S30 and S31 are to build them: the menu with "In" and
  "Out"; In with "New" in its groups and the lists "Forwarded" and "Sent back"; the Dashboard
  with "Needs action" between "Running" and "Done", and "Under review" inside Done; Out with
  "Forwarded" (the way in three faces) and the bin; the Artifacts screen; a run waiting for my
  look. Rows and cards show a title, chips and a face, with no line of text. `pictures/` shows
  each as it was drawn (dark, 1440 wide; one in the light theme): `in.png`, `dashboard.png`,
  `dashboard-light.png`, `out-with-the-bin-open.png`, `artifacts.png`,
  `run-waiting-for-my-look.png`.
- `Screens-with-restore.tpl.html`: the same board with what S36 is to build: Restore on each
  row of the bin on Out, and a bin on In for a Spot of my own that I removed
  (`pictures/bin-on-out-with-restore.png`, `pictures/bin-on-in-with-restore.png`). It is kept
  beside `Screens.tpl.html`, which stays as S31 was given it.
- `Options.tpl.html`, `optsym.html`, `opt.css`, `optdefs.js`: the icons, the Dashboard icon's ways
  of moving and the teammate filter, with every option the owner was shown; what they chose is
  marked on the board and written in the units' briefs (S32 the icons and the Dashboard's icon,
  S34 the filter: way A). `optsym.html` holds every drawing by its id; `opt.css` the turning
  ring, the inks and the Dashboard icon's motion (`.dash`).
- `Metrics.tpl.html`: the "Prompt metrics" screen as the owner chose it, with made-up numbers
  and words: a box "You" (handled, sent, tokens spent), a table of seven measures for each
  person with no head and no key (the Spot's dot stands for the word in its heads), and "Your
  most used words" as a cloud in the shape of an oval (the function `oval` in its script lays
  the words out along a spiral from the middle). S35 builds it as the board opens
  (`pictures/prompt-metrics.png`, `pictures/prompt-metrics-light.png`). Its "Mock controls"
  hold six ways to set a number beside its bar (`.b1` to `.b6` in its styles; `.b0` is how it
  was), which the owner is choosing from: S35 builds B1 unless its brief says otherwise. The
  earlier goes are in this folder's history.
