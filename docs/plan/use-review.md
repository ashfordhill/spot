# Spot, reviewed by use (unit S9)

Written 2026-12-03. Spot was used as two people, Bob and Ash, through the whole story, by mouse:
Playwright drove the two desks of `pnpm demo --home /tmp/s9/spot` (real agents) in Chromium at
1440×900, pressing what a person would press and nothing else (no API call skipped a step). The
agent was Claude Code 2.1.332 with the model `haiku`, in a new git repository `/tmp/s9/hello-repo`.
Every step was photographed; the final shots are in the visual record under 2026-12-03 (`story-*`).

## The two numbers

- **Opening Spot to "task sent": 9 presses** (Bob, a task with one file and a proof): Sent on the
  rail, the `+` card, Ash's face, the Title slot, the dashed diamond, the file in the file dialog,
  The Definition of Done slot, the file chip, ▶. Without a file: 7.
- **Inbox to "task running": 14 presses** (Ash, the first task): the card, the ask chip (dull: it
  did nothing), the folder chip, up, up, `tmp`, `s9`, `hello-repo`, ✓, the ask chip, the ask
  field, ↑, the Prompt slot, ▶. Of these, 1 did nothing, 6 were the folder and 3 the question.
  The second task, with the folder saved and the permission changed to ask: **6** (the card, the
  folder chip, the saved folder, the permission chip twice, ▶). With a saved folder and the
  permission as it is: 4.
- Before that, once: Settings, the model select, `haiku` (the task box has no model chip).

A press is one mouse press; pressing into a field before writing counts; typing does not.

## The story, as it went

a. Bob opened Spot on an empty inbox, went to Sent, wrote the task in the compose box and sent it.
   The card showed at once with the yellow hourglass.

b. Ash saw the spot on Inbox, opened the card, pressed the ask chip (dull, nothing happened), chose
   the folder through the picker, asked "Is there anything in this repository that hello.sh should
   fit in with?" and had an answer in 6 s, wrote a prompt, left the permission on edits (the saved
   one) and pressed ▶. The box closed on an empty inbox.

c. Ash opened the run from the dashboard (the sky tile with the hopping dots), said "Please put a
   one-line comment at the top saying what the script is for." while it worked (the lilac slip
   came at once; the agent did it), and watched it: Claude Code was refused one Bash command (chmod
   and running the script), the run went to needs-permission (the spot on Dashboard), ✓ allowed it,
   and it ended done 18 s after ▶, $0.0064, `hello.sh` handed back, the paperclip row mint.

d. Bob went to Sent, saw the mint check, opened it: "Prompt as run" (the prompt Ash wrote, as Bob
   had written none), the summary and a mint paperclip chip. Pressing the chip opened a blank tab
   and saved `hello.sh` to Downloads instead of showing it (item 12; fixed).

e. Bob sent "Add a goodbye script". Ash pressed ✕ and typed the reason; the letters went nowhere
   and the box flickered between Prompt and Why? (item 10; fixed). Pressing into the slot, Ash
   wrote "Which repository should it go in? And should it print goodbye or bye?" and sent it back.
   Bob saw the spot on Sent and the red ↩ tile, opened the revise box with the reason on its red
   slip, added to The Definition of Done, wrote a prompt and sent it again. Ash opened it, chose the
   saved folder in one press, pressed the permission chip twice to reach the lock (ask) and ran it.
   Claude Code was refused Bash and Write together; one ✓ allowed both; done 20 s after ▶, $0.01,
   `goodbye.sh` handed back. Before the ✓, the log said "SPOT: failed" (item 11; fixed).

f. Ash went to Settings, wrote `/home/ash/github/spot/plugins/tally` in the plugins field, pressed
   `+`; the Tally tile came on the rail at once; pressed it: "Bob · 2 · $0.01". 4 presses.

**The story again, after the fixes** (fresh homes, a fresh repository `/tmp/s9/final/hello-repo`,
the same presses; the record shots are from this run): 9 presses to "task sent", 14 from the inbox
to "task running". The reason went into Why? as it was typed straight after ✕. The first run was
refused one Bash command, allowed, done in 18 s ($0.0064); this time the agent handed back two
files, both named `hello.sh` (the repository's and the out folder's copy), so Bob saw two bare
paperclips (item 13). The chip opened the script as text in its tab. The second run, with "ask",
was refused Write and Bash together, allowed once, done in 15 s ($0.0055). The agent wrote a
question to Ash after its report ("Say if you want a commit on main, or a branch instead."), which
is why the log keeps words after the report (item 11). Tally: "Bob · 2 · $0.01".

Also tried, by the same screens: a third task run with **Codex** 0.172.0 (its own default model,
permission edits): no refusal, done in about two minutes, `thanks.sh` handed back; no cost chip, as
Codex reports none; the model chip says `codex`.

## What was found

Kinds: **find** a control was hard to find · **nothing** a press showed nothing · **state** a state
could not be told without words · **presses** more presses than it should · **broken** looked
broken, slow or out of line · **unclear** a word or icon was unclear.

| # | Where | Kind | What | Now |
| --- | --- | --- | --- | --- |
| 1 | Opening Spot | find | Spot opens on the Inbox; sending a task starts from the `+` card on Sent. A first-time sender has to know the arrow over a dot is Sent (its title says so on hover). | As designed; noted. |
| 2 | Task box, receive | find | The model is chosen only in Settings; the box has agent and permission chips but no model. | As designed; noted. |
| 3 | Task box, receive | nothing | The ask chip and ▶ are dull until a folder is chosen, and pressing them does nothing. Nothing says it is the folder that is missing: the folder chip is a bare icon among the others. | Question for the owner (morning page). |
| 4 | Folder picker | presses, find | The picker opens at the home folder. A repository under `/tmp` took 5 presses and ✓; `/tmp` here holds 22,140 folders, listed in 1.3 s, and `s9` had to be found by scrolling. There is no way to type a path or jump by letter. | Follow-up 7. |
| 5 | Folder picker | — | Once chosen, the folder is saved and is one press the next time. | Good. |
| 6 | Ask panel | unclear | The answer and the run log show the agent's Markdown as typed: backticks, `**bold**`, code fences. | Follow-up 10. |
| 7 | Ask panel | unclear | The field at the bottom is an empty dark box with no word; the run's field says "Say something to the agent". | Left: it opened from the ask chip, and ↑ beside it; noted. |
| 8 | After ▶ Run | nothing, presses | The box closes on the empty inbox. Nothing says the run started or where it went (a running run has no spot); opening it takes Dashboard and the card. | Question for the owner. |
| 9 | A run, the cost | state | A haiku run costs under half a cent for most of its life, so the chip says $0.00 while it works (then $0.01). Watching the cost shows nothing moving. | Question for the owner. |
| 10 | Send back | broken | After ✕ the Why? slot was meant to take the focus (`autoFocus`), but React reused the prompt's field for it, so the focus stayed on ✕: typing went nowhere, and every space pressed ✕ again. | Fixed: the two slots are keyed apart. Unit test (focus in Why?, prompt kept) and the e2e send-back now types straight after ✕. |
| 11 | A run, the log | unclear, state | The agent's report (`SPOT: done`, `SUMMARY:`, `FILE:`; `SPOT: ask`, `QUESTION:`) was printed at the end of its words. While a run waited for a permission its log said "SPOT: failed", and the run then ended done. What the report says is shown elsewhere (the summary, the question slip, the error). | Fixed: `withoutReport` in `@spot/core` (beside `parseReport`) takes out the `SPOT:` line and the report's fields and keeps every other word, before or after. Unit tests in core and the run screen. |
| 12 | Sent, look | broken | The file handed back (`hello.sh`) was stored as `application/octet-stream`; pressing its chip opened a blank tab and saved the file. Any script or source file would do this. | Fixed: a file the desk hands back whose type it does not know goes as `text/plain; charset=utf-8` when its bytes are UTF-8 text, so the tab shows it. Desk test. |
| 13 | Sent, look | unclear | The file handed back is a bare paperclip chip; nothing says which file, and its title is the file's id. Attachments show diamonds with names. When the agent hands back two files of one name (it did), Bob sees two paperclips and cannot tell them apart. | Follow-up 9. |
| 14 | Opening Spot (Bob) | state | Nothing says a task Bob sent is done until he opens Sent (done does not need him, so no spot). | As designed. |
| 15 | Permission chip | unclear, presses | The lock means "ask first"; it reads as "locked" or read-only. From edits to ask is two presses round the cycle. Its title says "Permission: ask". | Question for the owner. |
| 16 | A run, the log | — | Tool lines carry the task folders' full paths (`/tmp/…/tasks/<id>/out/…`), long but true. | Noted. |
| 17 | Settings, Plugins | presses | Adding a plugin means typing its folder's full path; the folder picker is not offered. | Follow-up 8. |
| 18 | Everywhere | — | No hand cursor; nothing jumped when data came; every press answered within a second but the `/tmp` listing (1.3 s); no error in either page's console in the whole story. | Good. |

The rest worked as the design says, the first time: the spot on Inbox, Dashboard (needs
permission) and Sent (sent back), live without reloading; the inbox card leaving when the task was
run or sent back; the say slip; allow and refuse; the mint proof row; "Prompt as run"; revise with
the reason; the saved folder; Tally's tile and totals.
