# The plan

- [design.md](design.md): what Spot is and how it is built. Every unit builds part of it.
- [units/](units/): one brief for each unit. `common.txt` goes in front of every brief.
- `tools/run-plan.sh` runs them in order, each with a fresh agent, and keeps its log in `runs/log`.
  With unit names it runs only those: `tools/run-plan.sh s10 s11`.
- `tools/show.sh` copies the last commit to `~/.cache/spot-show` and starts the demo from that
  copy on the usual ports, so the owner can look at a finished state while agents work here.

| Unit | What |
| --- | --- |
| S1 | The workspace, `@spot/core` and the hub |
| S2 | The desk, without agents and plugins |
| S3 | Agents and runs |
| S4 | Screens: the shell, the inbox, the task box, Sent |
| S5 | Screens: the dashboard, a run, the ask panel, the rest of Sent |
| S6 | Settings and plugins |
| S7 | Review of the code |
| S8 | Review of the look |
| S9 | Review by use, and `docs/morning.md` for the owner |
| S10 | The owner's first feedback (2026-12-03): examples in the demo, top bars, lanes, three views, fuller pages |
| S11 | Review of the look after S10 |
| S12 | The receipt and the stamp (ideas the owner picked, 2026-12-03) |
| S13 | Pass it on: a waiting task handed to someone else |
| S14 | Review of S12 and S13 by use, after the owner's redesign of the look (commit c0052d4) |

Read before the plan was written: the owner's request and sketch, and Munkee's tooling files.
Nothing was built or run beforehand except `design/mockup.html`, which was opened and looked at.
