# The plan

- [design.md](design.md): what Spot is and how it is built. Every unit builds part of it.
- [units/](units/): one brief for each unit. `common.txt` goes in front of every brief.
- `tools/run-plan.sh` runs them in order, each with a fresh agent, and keeps its log in `runs/log`.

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

Read before the plan was written: the owner's request and sketch, and Munkee's tooling files.
Nothing was built or run beforehand except `design/mockup.html`, which was opened and looked at.
