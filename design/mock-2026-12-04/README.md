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
- `Options.tpl.html`, `optsym.html`, `opt.css`, `optdefs.js`: the icon options. `optsym.html` holds
  every drawing by its id; `opt.css` the turning ring and the inks. The owner's picks are in the
  units' briefs, not here.
  The board also holds the ways the Dashboard's menu icon can move while something runs (five
  ways, three paces: `.dash` in `opt.css`), which the owner is choosing between.
- `Metrics.tpl.html`: a "Prompt metrics" screen, shown to the owner with made-up numbers
  (`pictures/prompt-metrics.png`, `pictures/prompt-metrics-you-and-bob.png`). It holds two
  choices that are the owner's to make: people compared one measure at a time as bars, or every
  measure at once as a table; "sent back" as a list of who to whom, or as a grid. In no brief
  yet. Its charts use the accent for the people in question and a grey for the rest; the orange
  is never a chart's colour: it stays the Spot itself.
