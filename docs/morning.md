# Good morning: Spot (built overnight by nine agents, S1 to S9)

## After your first feedback

What changed for each thing you said (units S10 and S11; pictures in `.docs/visual/`, the review in
`plan/look-review-2.md`):

- "No tasks": every empty place says so in words, and the empty inbox's panel fills the page instead of sitting in its middle. `2026-12-03-s11-inbox-empty-1920.png`
- Examples: each `pnpm demo` starts with them on both desks: tasks waiting, a run in every state (done, failed, running, waiting on you, stopped), Sent in every status; the prompts read as written, a done one says what was done, and the work folders are saved. `2026-12-03-s11-bob-dashboard.png`
- "Send a task": a small bar tops the Inbox, Dashboard, Sent and Settings; Sent's has "Send a task", which opens the new task's box (on every bar instead? question 14). `2026-12-03-s10-sent-large.png`
- Outlines on the dashboard: its lanes are always shown as dashed outlines, each saying "No tasks" when empty. `2026-12-03-s10-dashboard-empty.png`
- Views like Windows Explorer: Large, Thumbnails and List on the Dashboard and Sent, each screen keeping its own. `2026-12-03-s10-dashboard-thumbnails.png`
- The edit icon sits on a white tile with the ink outline. `2026-12-03-s10-inbox.png`
- The page used: the bar spans the page and stays put from screen to screen; the inbox and Settings fill the page (Settings in three columns on a wide window); the lanes fill it, keep their cards whole on a small window, and long names give way. `2026-12-03-s11-settings-1920.png`
- No clutter: nothing else was added: no search, filters, sort or new settings. The demo's scripted agent shows among your agents (hide it? question 15). `2026-12-03-question-scripted-agent-a.png`

### The receipt, the stamp, passing on

Units S12 and S13, then the redesign; reviewed by use in unit S14 (`plan/look-review-3.md`).

- The receipt: on Ash's Dashboard open a finished run ("Write the release notes for 3.1"): under the prompt, what the agent took (worked, start to end, turns, tokens in and out, files, cost), with a line to write to the sender; on Bob's Sent a finished card opens the same receipt with that line. `2026-12-03-s14-run-receipt.png`
- The stamp: a green Done badge by the cost of a done run and on done cards in Large; "Merge the docs for the export job" waits for a proof with a red Not done, and its check button (done by hand) brings Done, once. A big turned stamp instead? Question 5. `2026-12-03-s14-not-done.png`
- Passing on: drag "Bump the SDK to 4.2" in Ash's inbox onto a face that shows right after "Inbox", or open it and press the forward arrow, then a face; Mo's Sent card would follow, and the box says "via" with the faces of who passed it. `2026-12-03-s14-inbox-drag.png`

Tried with real agents (S14, by mouse, a task making `hello-spot.txt` in a folder under /tmp and
handing it back): Claude Code 2.1.332 with haiku: worked 4 s, start to end 4 s, 1 turn, 49,223
tokens in, 495 out, $0.0034 (shown "<$0.01"), the file named; Codex 0.173.0, its default model:
29 s, 1 turn, 149,358 in, 903 out, no cost and no model (Codex gives neither), the file named. The
sender saw the same receipt both times. Not tried with real agents since the receipt came: a run
of several turns (a question, a permission), one that fails or is stopped, one with a pull request.

## Start it

    pnpm demo

It builds the screens and starts a hub and two desks, Ash and Bob (homes in `.spot-dev/`), from fresh homes with
examples each start: tasks waiting, runs in every state (done, failed, running, waiting on you), tasks sent in every status.
The examples ran with the scripted agent; a task you run uses your real agent. `--keep` keeps the last homes as they are
and adds nothing; `--empty` starts with none. Open **http://127.0.0.1:4510** (Ash) and **http://127.0.0.1:4511** (Bob).
To send one yourself, in Bob's window press the arrow tile (Sent), then "Send a task" on the bar; write a task for Ash
and press ▶. `pnpm demo --fake` makes the scripted agent each desk's agent. Ctrl-C stops all three.

## What works

- Sending a task (title, prompt, The Definition of Done with its proofs, files); it reaches the other desk at once, with the spot.
- Receiving: edit the prompt, ask your own agent about it, choose folder, agent and permission, run it; or send it back with a reason, and the sender revises or withdraws it.
- Runs: a live log, saying something while it works, stop, allow or refuse what was refused, the cost, proofs checked before it counts as done.
- Sent shows every task's state; a done one shows the prompt as run, the summary and the files handed back.
- Settings (you, hub, agent, model, permission, folders, plugins) and the Tally plugin.
- `pnpm check` (364 unit tests), `pnpm test:e2e` (13, by mouse) and the build pass; the code (S7) and the look (S8) were reviewed.

## Tried with real agents

- **Claude Code** 2.1.332, model haiku, through both desks' screens by mouse, the whole story twice (S9). Permission edits: one Bash command refused, allowed, done in 18 s, $0.006, `hello.sh` handed back and read by the sender. Permission ask: Write and Bash refused together, one ✓, done in 15 s. Asking the agent about a task: answered in 6 s. A word said mid-run was taken into the same turn.
- **Codex** 0.172.0, its own default model: permission full through the API (S3, done in 13 s) and edits through the screens (S9, done in about two minutes, file handed back, no refusal). Codex reports no cost, so no cost chip.

## Not working, or not tried

- Not tried: Codex with permission ask, resuming a Codex session, saying something to Codex mid-run; a real pull request proof (`gh`; only a stand-in); a hub on another machine (it needs TLS in front); macOS or Windows.
- The folder picker goes one folder at a time from home, no typing (follow-up 7); a file handed back is a bare paperclip with no name (9); adding a plugin needs its path typed (8); agents' Markdown shows as typed (10).
- Rare races, not seen in use: a desk closing mid-start, a hub failing while the link stays up, two agents on one task (follow-ups 1 to 3).

## Questions for you (a word each, most important first)

1. After ▶ Run, go straight to the run's screen instead of staying on the inbox? (yes / no)
2. The shade behind an open box: see-through as now, or the solid desk? (see-through / solid; `plan/look-questions.md`)
3. The circle in the Sent icon: orange as in your sketch, or paper, since orange means "needs you"? (orange / paper)
4. A cost under a cent reads "$0.00" for most of a haiku run: show "<$0.01"? (yes / no)
5. ▶ and the ask chip are dull until a folder is chosen, with nothing saying why: should their title say "Choose a folder first"? (yes / no)
6. The folder picker: let a path be typed in? (yes / no)
7. A model chip in the task box (now the model is only in Settings)? (yes / no)
8. Let the receiver send back a task that failed or was stopped (the rules allow it; no control for it now)? (yes / no)
9. The lock for permission "ask": keep it? (yes / no)
10. Draw a little Markdown (bold, code) in the log and the ask panel? (yes / no)
11. What you say to the agent is a lilac slip, not orange as the design's text had it: keep lilac? (yes / no)
12. Claude Code's "ask" refuses at once and lists what it wanted, instead of waiting at a prompt: keep? (yes / no)
13. Keep the small additions the design did not name (follow-up 6: `GET /api/tasks` with no box, `spot.face`, `/spot-tokens.css`, `me` in `config.json`)? (yes / no)
14. "Send a task" on every screen's bar, or on Sent's alone? (every / Sent; `plan/look-questions.md` 3)
15. In the demo, the scripted agent among your agents in Settings and the task box: shown, or hidden unless chosen? (shown / hidden; `plan/look-questions.md` 4)

## Decided without you (design section 11)

1. A hub and a desk, not one hosted app: the receiver's agent runs on the receiver's machine.
2. Spot drives the agent you already have through its command line and holds no model keys.
3. The receiver chooses the folder a task runs in; the sender can only name it in the prompt.
4. The receiver's edited prompt is kept, and the sender can read it.
5. The Definition of Done is the agent's finishing rule; Spot checks the proofs; a missing proof holds the task at "needs you".
6. Permissions are settled between turns, not in the middle of a tool call.
7. A plugin is trusted code with the whole API and the agents; there is no sandbox.
8. One invite code per hub; no roles, teams or passwords.
9. The repository has no remote and was never pushed.

More: `docs/plan/use-review.md` (tonight's use: 9 presses to send, 14 inbox to running), `docs/follow-ups.md`, `docs/handoff.md`.
