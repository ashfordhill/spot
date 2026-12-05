# Running Spot

With Spot, one person sends a piece of work, **a Spot**, to another person's coding agent. The
words a person reads call it a Spot; the code, the routes and what is stored keep `task` (unit
S33). Each person runs a **desk**
on their own machine (the screens, their agents, their extensions); a team runs one **hub**, the
shared mailbox the desks talk through. This page is all a new person needs: try it, run a hub for
a team, join it, choose an agent, install an extension. The reference after that says the rest.

Spot needs Node 24 and pnpm 12.16.1, and for real work a coding agent you already use (Claude
Code or Codex) signed in on your machine. To only try it, Docker is enough: see "The demo, with
Docker" below. On the owner's machine:

```sh
export PATH=/home/ash/.nvm/versions/node/v24.21.0/bin:$PATH
pnpm install
```

## Trying it on one machine: `pnpm demo`

```sh
pnpm demo          # fresh homes with examples; tasks you run use Claude Code (or Codex)
pnpm demo --fake   # the same, with the scripted agent as each desk's agent: nothing spent
```

It builds the screens, then starts one hub and two desks, Ash and Bob, joined to it, fills them
with examples, and prints their addresses:

```
Ash: http://127.0.0.1:4510
Bob: http://127.0.0.1:4511
Hub: http://127.0.0.1:4500  Homes: /home/you/github/spot/.spot-dev
Fresh homes with examples each start; --keep keeps the last ones, --empty starts with none.
Ctrl-C stops the hub and both desks.
```

Open both addresses (two windows side by side). Ctrl+C stops all three.

**Fresh homes with examples, each start.** The demo keeps its homes in `.spot-dev/` at the top of
the repository (Git leaves it out): `hub/` is the hub's home, `ash/` and `bob/` the desks'. Each
start deletes those three folders (nothing else in `.spot-dev/`), starts everything again and
fills it with examples (`tools/examples.mjs`), so there is something to look at without writing
Spots first.

**The demo's people and what to try first** (unit S23). A small shop with three repositories
(`shop-web`, `billing`, `feed-service`): Ash (you, the first desk; backend: billing and
feed-service), Bob (the second desk; frontend: shop-web), Priya (data and payments) and Mo
(operations), who have no desk; and (unit S34) Cleo (support), Femi (testing), Jun (design) and
Rosa (the shop's words), who have no desk either and are only sent things. Ash's In (unit S31):
something in each group of New (three sent to Ash, one forwarded, one sent back, one to review)
and two of each in Forwarded and Sent back;
Ash's Dashboard: one running, six that need action (two kinds of stop, a question, a permission, a
failed run and one waiting for Ash's look), six done (one under review); Ash's Out: nine waiting,
from seven people (more faces than a narrow window shows, so that row moves), two forwarded (one
of them twice), three done, from three people. Try first: open "checkout-p95.csv" on "Find out why
checkout p95 doubled on Tuesday" (Dashboard, Needs action), then Accept it or Ask for changes;
answer "Rename the billing feature flags to the new scheme"; allow or refuse what "Backfill the
currency column on orders" wants to run; sign off "Show the delivery estimate on the cart page"
(In, Review); open the receipt of "Write the release notes for 3.1" (Dashboard, Done: the full
trail); look at the files on Artifacts; press a face in Out's Waiting to see only that person's
Spots; in Bob's window, sign off "Add a health endpoint to feed-service". The files the examples speak of have names that say what they are
(`runbook-api-keys.md`, `checkout-p95.csv`, `load-test-report.pdf`, `build.log`,
`cart-estimate.png`), and the scripted agent writes each as its name says. Both desks fill every
place a Spot can be; [the rules](rules.md) say why each is where it is.

**The demo's extensions** (unit S40). Both desks have GitHub, installed and on, as every new desk
has; neither has Tally, which you install in Settings if you want it. Each desk's menu has
GitHub's item under a thin line, on a made-up GitHub (Bob has a made-up account of his own).

**The demo's history is made, not real.** The hub and the desks are started in seed mode
(`SPOT_SEED=1`, which `pnpm demo` sets; the e2e tests start their hub so as well): the examples
give each request its own time and each run made-up figures (worked time, tokens, cost), so the
two days before the demo look lived in. Before those two days, the demo has eight weeks of Spots
already ended (unit S35, `tools/history.mjs`), so Prompt metrics has something to count in every
period: 44 Spots between eight people, done by an agent or by hand, sent back, passed on, some
run with a changed prompt. Each sender writes in their own manner: Ash hedges ("maybe", "I
guess", "for now"), Bob insists ("please", "make sure", "every"), Priya and Mo are brief. Ash's
and Bob's runs of these Spots are on their own desks, so their Dashboards' Done hold them too; the
others' are made at the hub.

The examples run with the scripted agent in three small projects made in `.spot-dev/work/`
(`shop-web`, `billing`, `feed-service`), saved as both desks' folders; nothing is sent outside this
machine. Both desks have the scripted agent for that (`SPOT_SCRIPTED_AGENT=1`), but each desk's own
agent stays Claude Code: a Spot you run (from In, or one you send) uses your real agent, in
a folder you choose. The examples' prompts read as written: how each run goes is given to the
scripted agent as its model, not in the prompt.

**The demo's scripted agent acts** (`SPOT_SCRIPTED_ACTING=1`, unit S18): a line every 350 ms made
from the Spot and what you type, the same each time for the same Spot. It takes in what you say
while it works, answers a question ending in "?" with the files it named, and lists in the ask
panel what the Spot leaves unsaid. It calls no model, runs no command, sends nothing anywhere and
changes nothing in the folder: its files are made up, all but one it hands back. To use it for a
Spot of your own, choose "Demo agent" on the agent chip of its box (it comes last; unit S21).

| Option | Default | What |
| --- | --- | --- |
| `--keep` | off | Keep the homes of the last run as they are and add nothing (people, Spots and settings are still there). |
| `--empty` | off | Start from fresh homes with no examples: to see the screens with nothing in them. Not with `--keep`. |
| `--fake` | off | The scripted agent as each desk's agent (`SPOT_FAKE_AGENT=1`, and each desk's agent setting); the GitHub extension reads a pull request's state from a file (below). |
| `--ports <hub>,<desk>,<desk>` | `4500,4510,4511` | The three ports. |
| `--home <folder>` | `.spot-dev` | The folder holding `hub/`, `ash/`, `bob/` and `work/`. |
| `--no-build` | off | Start on the screens already built in `apps/web/dist`, without building them (the Docker image builds them once; unit S41). |

Without `--fake`, a desk left on the scripted agent by an earlier `--fake --keep` goes back to
Claude Code.

To see every screen in every state at once, with long titles and names, many people and
attachments and a long log, fill a demo with no examples with `tools/seed-demo.mjs` (Bob is left
with nothing). A slow scripted agent keeps the running runs running:

```sh
SPOT_FAKE_DELAY=1000 pnpm demo --fake --empty --home /tmp/spot-look
node tools/seed-demo.mjs --home /tmp/spot-look    # in a second terminal
```

### The demo, with Docker

The same demo as `pnpm demo --fake`, in one image (unit S41): nothing to clone or install but
Docker; no Node, no key, no account.

```sh
docker pull ghcr.io/ashfordhill/spot:latest
docker run --rm -p 127.0.0.1:4510:4510 -p 127.0.0.1:4511:4511 ghcr.io/ashfordhill/spot:latest
```

While it starts it says what it is doing, one line a step (about a minute: the examples are made
at each start), then:

```
Spot's demo is ready. Open each desk in a window of its own:
  Ash  http://localhost:4510
  Bob  http://localhost:4511
```

Open <http://localhost:4510> as Ash and <http://localhost:4511> as Bob, in two windows side by side.

It is the hub and the two desks of `pnpm demo --fake`, filled with the same examples: the made-up
shop, its people and their work. Each desk's agent is the Demo agent, so a Spot you run there is
run by it, and GitHub's page shows the made-up GitHub. Nothing leaves your machine: the image holds
no agent, key, token or sign-in, and nothing in it reads or writes the real GitHub. Each start is a
fresh demo, with times of today; nothing is kept when it stops.

- **Stopping it.** Ctrl-C in its terminal, or `docker stop` with its name or id (`docker ps`
  shows them) from another. It stops within a few seconds.
- **Another port.** Publish each desk on a port of your own, `-p 127.0.0.1:8080:4510 -p
  127.0.0.1:8081:4511`, and open <http://localhost:8080> and <http://localhost:8081>. Inside the
  container they stay 4510 and 4511 (it prints those); the screens work on any port.
- **Your time zone.** The examples' times are in working hours of the container's clock, UTC. Add
  `-e TZ=Europe/Berlin` (your zone) to the `docker run` to have them in yours.
- **Your machine only.** Every command here publishes on `127.0.0.1`, because a desk can run agents
  with your rights and must not be reachable from the network. The hub's port is not published at
  all: the desks reach it inside the container.

To build the image from a clone instead, at the top of the repository:

```sh
docker build -t spot-demo .
docker run --rm -p 127.0.0.1:4510:4510 -p 127.0.0.1:4511:4511 spot-demo
tools/docker-smoke.sh spot-demo    # the image's checks, the same as before it is published
```

How it is made: the `Dockerfile` builds the screens once and holds the workspace's sources, the
extensions and `tools/`. Its entry, `tools/docker-entry.mjs`, runs `tools/demo.mjs --fake
--no-build` as the user `node` under tini, the homes in `/home/node/demo` (the demo's own output in
`/home/node/demo.log`). The desks still listen on 127.0.0.1 inside; once the examples are in,
`tools/docker-forward.mjs` listens on the container's own address at 4510 and 4511 and passes each
connection on to them, and the image is healthy when both answer that way
(`tools/docker-health.mjs`). `.github/workflows/docker.yml` publishes it on a push to `main`, for
amd64 and arm64, as `ghcr.io/<owner>/<repository>`: tagged with the commit, checked by
`tools/docker-smoke.sh`, and only then `latest`.

### The screens

Where each state shows, from both sides, what lights the spot and what the receipt holds:
[the rules on one page](rules.md) (unit S23).

Each screen begins with a small bar across the page: its name, and its controls at the right.
What is under the bar fills the window, at any size, and the part that scrolls runs down to the
window's bottom edge: scrolled to its end, its last row is whole, with the page's usual space after
it (unit S30).

Each Spot is in one place (units S26, S31): In holds what others sent you and what you did with
it when you did not work on it yourself, the Dashboard your own work, Out what you asked of others.
The pages' addresses stay `#/inbox` and `#/sent`.

Every row and card shows its title and no line of text under it (unit S31): what a line used to
say, a chip says, or the head of the column or lane it is in. Since unit S38 no row or card has a
tile: each column's and lane's head is a band of its state's colour with the state's icon, its
name and its count (New is mint, Review blue, Forwarded lilac, Sent back pink, Running aqua, Needs
action red, Done green, Waiting yellow), and the icon is not repeated on every row. Everything else
is one press away. The content is in Figtree; the menu, a screen's large title and a column's head
in the title's type (Space Grotesk in the dark, the system's own in the light).

Since unit S32 every state is drawn on the orange dot, the Spot itself (on the heads; on a plain
tile on the run's screen and in Thumbnails, the paper's colour, a thin line, no colour behind it):
**New**, the dot coming into the tray (its head's, the dot with its sparkle); **Review**, the dot
under a magnifying glass; **Sent back**, a round hook back with the dot at its tail; **Stopped**
and **Failed**, one drawing, the big dot with an exclamation mark; **Awaiting**, the hourglass with
the dot at the top; **Running** (and Out's "In progress"), a faint ring with the
dot riding round it, once in 2.4 seconds (still, the dot at the top, if your system asks for less
motion); **Done**, the big dot with a check; **Forwarded**, the hook going on. All eight are in
`design/icons` (`spot-in`, `spot-review`, `spot-back`, `spot-failed`, `spot-awaiting`,
`spot-running`, `spot-done`, `spot-forward`) and side by side on the mock's screen 62.

- **In**: three columns side by side, beginning right under the bar (unit S39): New; Review;
  Forwarded over Sent back, their widths 1.2 to 1 to 1. Where three do not fit (a window about
  1100 wide), New is at the left and Review, Forwarded and Sent back one under another at the
  right; on a narrow window one column: New, Review, Forwarded, Sent back.
  - **New**, on the left: what waits for you, in groups, oldest first, and only when it holds
    something; with nothing, "Nothing new." Each group's head is darker than its rows: a chevron,
    its icon, its name and its count; pressing it folds the group away or opens it again, and this
    browser remembers which are folded. Each row is two lines: the title, and at the right the
    person's face and name; then its chips, and at the right the day and time in your own time
    ("12/03 14:05": month/day and the 24-hour clock).
    - *Sent to you*: the Spots sent straight to you, from others or from yourself, with "Needs:"
      and a chip for each kind it asks for. Pressing one opens it. A row can be dragged onto a face
      to pass the Spot on (below).
    - *Forwarded to you*: a Spot someone passed to you; the same as above, except that the first
      line ends with the way it came, in faces, in place of the sender's face and name (unit
      S40): the sender, the arrow with the orange dot, the first to get it, the spot-forward mark,
      and so on to you. The whole way in words shows when the pointer rests on them ("Mo sent it
      to Priya. Priya passed it to you.").
    - *Sent back to you*: a Spot you sent that came back. Pressing it opens it to be revised and
      sent again, the reason at the top.
  - **Review** (unit S39; "To review", a group of New, before; unit S22): work done on a Spot you
    sent with "Review before done", waiting for you to sign it off, oldest first; its head a band
    in the review colour with the dot under a magnifying glass and its count. A row: the title and
    the person who did it; "Handed back:" and what came back, and when it came. Pressing one opens
    the review box (below). Empty: "Nothing to review." Your own agent's work waiting for your
    look is not here: it is the Dashboard's Needs action.
  - **Forwarded** and **Sent back**, one under the other, newest first: what came to
    you and you passed on, or sent back. A forwarded row shows the way in three faces: who sent
    it, an arrow with the orange dot at its left, you, the spot-forward mark, the one you passed it
    to (the whole way in words
    when the pointer rests on them); a sent-back row, the face of the one you sent it back to.
    Pressing one opens a small box that says what you did, when, to whom, and why; nothing can be
    done in it. Your desk keeps these records itself (the hub no longer lets you read a Spot you
    passed on); a record goes when its Spot comes back to you. Empty: "Nothing forwarded.",
    "Nothing sent back."

  In the menu, In has a count: an orange chip at the right of its name, how many things New and
  Review hold together (unit S39; on the icon's corner when the menu shows icons alone); it beats
  when either rises. The page's own title has no number beside it (unit S38), only the bin; each
  column's head has its own count. The In icon's dot is a ring when New and Review are empty. Under Spot's items, after a thin line, come the extensions' items (below).
- **Dashboard**: your own work, three lanes, always shown, each with its name and count at the
  head: **Running** (your running runs, with the clock), **Needs action** (your runs that stopped
  or failed, and those waiting for your own look at what your agent made, oldest first) and
  **Done** (your own done work, newest first). In Needs action a chip under the title says why a
  run stopped or failed: "Has a question", "Needs a permission", "Needs an artifact", "Stopped by
  you", "Wants changes" (its sender returned it) or "Failed". A run waiting for your look has the
  chip "Review", then a chip for each file it made, with its name: press one to open the file. With nothing in it
  the lane says "Nothing needs action." In Done, work waiting for its sender's sign-off has the
  chip "Under review" with the sender's face; signed off, the chip goes. A card opens the run; a
  Spot you did by hand opens its small box. The menu's Dashboard has a count, drawn as In's: how
  many cards Needs action holds. While a run of yours is running, the orange in the Dashboard's
  icon goes round its four boxes, clockwise, a box a second (unit S32); with nothing running, or if
  your system asks for less motion, it stays on the top-left box. A run whose Spot came back to
  your In, or was sent back, passed on or withdrawn, leaves the board.
- **Out**: what you asked of others, two lanes sharing the width (unit S40; at 420 wide one under
  the other): **Waiting** (someone has it and has not finished: nothing but the title and their
  face while they have not started, the chip "In progress" once they have; nothing else of their
  work, no clock. One its receiver passed on waits here too, with the way it went in faces in
  place of the one face: you, the arrow with the orange dot, the first receiver, the spot-forward
  mark, the one who has it now; the whole way in words when the pointer rests on them) and
  **Done**. Work that came for your review and a Spot sent back to you are in In, not here; so is
  a Spot someone sent you that you passed on (In's Forwarded: other Spots than these). On the bar,
  after the title, the bin (below); the view switch is at the right. Under each lane's head, when
  more than one person has a card in it, a row of faces (unit S34): "All", then a face for each of
  them, most cards first (the pointer on a face says who and how many, "Bob: 3 Spots"). Press a
  face to see only that person's cards in that lane (the count says "2 of 7"); press it again, or
  "All", to see everyone. Each lane keeps its own choice while the app is open, on other screens
  too; a reload starts at "All". When the faces do not fit, turn the mouse wheel over the row to
  move them (the page stays still until they reach the end); a faded end has more faces.
- **Artifacts** (unit S31; a file manager's details view since unit S39), at the menu's foot above
  Settings: every file handed back as an artifact in a Spot you can read, as its sender or as one
  who worked on it. The bar holds the title and the count alone. One panel lists them, the
  columns' names at its head staying put while it scrolls: **Name** (an icon for the file's type,
  tinted: a picture violet, a table green, a text or document blue, any other file grey; the name
  in the mono type), **Spot** (its title), **Kind** ("PNG image", "CSV table", "PDF document",
  "Markdown text", "ZIP file", "File"), **Size** ("820 B", "14 KB", "1.4 MB"; "-" when not known),
  **From** (who made it, "Bob, with Claude Code"; the name alone for a file handed back by hand;
  yours "You, with Claude Code", unit S37) and **Handed back** (the time, "16:40", in Today and
  Yesterday; else the day, "12/02"). The files are in folders: Today, Yesterday, Earlier this week
  (from Monday), Last week, then each month ("November 2026"), newest first, the newest file first
  in each; an empty folder is not shown. Press a folder's head (the chevron, its name, its count)
  to fold it away or open it again: all are open at first, and a folded one stays so while the app
  is open. Pressing the name opens the file in a new tab; pressing the title opens the Spot as
  elsewhere (your run of it, your record, or its box). On a narrow window a row is the name with
  the Spot under it, the face and the time. No search, sorting or deleting. Empty: "No files yet.
  A file handed back as an artifact shows here."
- **Prompt metrics** (unit S35), at the menu's foot just above Artifacts: how prompts are working,
  for you and the people you work with, in counts and single words; nobody's prompts are shown.
  The period at the head's right ("Last 7 days", "Last 30 days", where it opens, "All time") is
  held while the app is open. "You" holds your Spots handled, Spots sent and tokens spent. Three
  boxes follow, a row in each for everyone on the hub (you first): Spots handled (Forwarded, Sent
  back, Done), For each Spot ran (Prompts per Spot, Tokens per Spot) and Of the Spots sent (Came
  back, Prompt changed), each number with a bar, yours in the accent and everyone else's in grey.
  The pointer on a head says what it counts; on a number, whose it is in words. Under them, "Your
  most used words": the words and short phrases of your own prompts in the period, in an oval, the
  most used largest. [The rules](rules.md) say what each counts. On a window wide enough for the
  three boxes side by side (from about 1060 px) the screen fits the window and does not scroll
  (unit S37): the words' box has a fixed height and its words shrink to fit it, and a box with more
  people than fit scrolls its own rows (the wheel or its thin scrollbar), its column names staying
  at its top. On a narrower window the parts stand one under another and the page scrolls.
- **Settings**: three columns on a wide window (You, Theme and Hub; Agent; Folders and
  Extensions), two on a middling one (You, Theme, Hub and Agent; Folders and Extensions), one on a
  narrow one.

Wherever a screen names you, it says "You" ("you" inside a sentence), with your face (unit S37):
on In, the Dashboard, Out, a Spot's box, a run, the receipt, the bins, Artifacts, Prompt metrics
and Tally. Your name is in Settings, where you change it, and it is what others see.

The menu, from the top (unit S39): **Create**, **Dashboard**, **In**, **Out**; after a thin line
the extensions' items; at the foot Prompt metrics, Artifacts and Settings. **Create** is an item
like the others, the orange dot with its sparkle and the word, with a thin line round it ("Create
a Spot" when the pointer rests on it; the dot alone, keeping its line, where the menu shows icons
alone). It opens the **Create page** (`#/create`), and is lit while you are on it. Before you join
a hub it is there but cannot be pressed. **Settings** has your face at its right end (unit S40),
where another item has its count, so that it is clear at all times who "You" are: it changes as
soon as you change your face, and sits on the icon's corner where the menu shows icons alone.
Before you join a hub there is none.

**The Create page** (unit S39; a box over the screen before): one panel of rows, each its label at
the left and what you fill in at the right; pressing a label puts the caret in its field. From the
top: **To** (the faces, "You" first), **Attachments** (what is attached, each with ✕, and "+";
files dropped on the page are attached too), **Title**, **The Definition of Done**, **Prompt**,
**Needs** (the kinds of artifact the Spot asks for: Spot's own on the first line, then each
extension's under a small head with its icon and name), **Review before done** (the switch), and
at the foot **Send**. Send stays off until you have chosen someone, written a title and The
Definition of Done (not needed for a Spot to yourself) and every file is uploaded. After Send the
page is empty again and you are where the Spot went: Out, or In for one to yourself. What you
typed waits for you while the app is open, if you go to another screen and come back; a reload
starts empty. If the hub refuses or cannot be reached, the page says why and keeps what you typed.
On a narrow window each label stands over its field and Send is as wide as the page.

The Dashboard and Out each have a view switch on the bar, and each keeps its own choice:
**Large** (the default: the lanes side by side filling the window; a card is one line, the title,
and at the right the clock, then the face, its name when the pointer rests on it; its
chips on a second line under the title; no badges, no cost, no agent's name: the run's screen and
the receipt say them), **Thumbnails** (a square with the state and the face for each; the title
and the name show when the pointer rests on it) and **List** (one list, a row each, the columns in
line). An empty lane says "No Spots" (Needs action, "Nothing needs action.").

A card shows a time only in the Dashboard's Running: a clock counting each second since the run
started ("02:41", "1:02:41" from an hour on; the run's screen has the same clock in its head).
No other card shows one (unit S31).

**The bin** (unit S30). A Spot you sent and then withdrew ("Withdraw: moves it to the bin", in its
box on Out or in the box of a Spot sent back to you) goes to the bin: in no lane and on no other
screen. The bin is the button after Out's title, with a small quiet count while it holds anything
("The bin: 2 withdrawn Spots" when the pointer rests on it). Pressing it opens "Withdrawn": each
Spot's title, who it was sent to and when you withdrew it, newest first; empty, it says "Nothing
withdrawn." Pressing a row opens the Spot to read. The person it was sent to has no trace of it
while it is in the bin.

**Restore** (unit S36). Whatever you put in a bin you can put back with one press. At the right end
of each row of the bin is Restore, the circle arrow alone; resting the pointer on it says where the
Spot goes: "Restore: sends it to Bob again", or "Restore: back to your In, to change and send
again" for one Bob had sent back to you. Press it and nothing is asked: the row leaves, the box
stays open and the count goes down. The Spot is where it was before you withdrew it, waiting in
Out's Waiting and in Bob's In again (the count beside In goes up, with no reload), or in your In
under "Sent back to you"; nothing else about it changed. You can withdraw it and restore it again.
The box of a Spot opened from the bin has the same Restore at its foot. When the hub cannot be
reached, the box says so and nothing moves. A bin is never emptied.

**A Spot for yourself.** Press "Create" in the menu and choose "You", first among the faces;
for yourself The Definition of Done may be left empty ("optional for yourself" under its label),
and "Review before done" stays off and dim ("Not for a Spot to yourself."). Choosing "You" or
anyone else moves nothing on the page. (Unit
S30 took away the Inbox's quick line and pasting a message into it.) A Spot
of your own waits in your In, under "Sent to you", and is never on Out.
Opened, its Definition of Done is yours to write: while it is empty it is marked, and ▶ and the
forward arrow stay off, since a Spot is run or passed on only with one. There is no send back:
the bin ("Remove: moves it to the bin") removes it, after asking once ("Remove this Spot?").
Removed, it is in In's bin, the button after In's title and count ("The bin: 1 removed Spot"):
"Removed" lists each Spot of your own you removed and when, newest first ("Nothing removed." when
empty); a row opens it to read, and Restore ("Restore: back to your In") puts it back in New under
"Sent to you" (unit S36). Passed on, it is an ordinary Spot from you.

**Done by hand.** Some Spots you do yourself: a merge, a reply, a test by hand. In the box of any
waiting Spot in your In, press the check beside ▶ ("Done by hand"): give a link to what you did
(when the Spot asks for a kind given as a link, the field says what that kind wants, "The pull
request's address"), or a line in "Sent to" for an email (who it went to, and `| <its subject>` if
you like), or attach a file with the paperclip, and, if you like, a line of what you did, then
press the arrow or Enter. The link, the line or the file is the Spot's artifact; exactly one is
needed. Its kind is the first that it holds for (unit S27): first the kinds the Spot asks for in
that form that have not held yet, then your desk's own, Spot's first; so a pull request's address
given on a Spot that asks for an open pull request is the pull request, and any other address is
a Link. The Spot is done (or in review, when its sender asked to review it): on your Dashboard it
is in Done, "by hand", and pressing it shows what you did, when, and the artifact. Its sender sees
it done on Out; its receipt says "Done by hand" where an agent's numbers would be.

**An artifact always** (unit S22). Nothing is done without at least one artifact that shows the
work. The kinds come from your desk (unit S27), Spot's own and those of the extensions you
installed: Spot's are a File handed back, a Link (http or https; Spot checks its form and never
opens it) and an Email (unit S26: a line saying who it went to and its subject; Spot sends no mail
and does not check it: wherever an artifact's state shows, it says "not checked"); GitHub's (an
extension Spot ships, below) are "Pull request · open" and "Pull request · merged", with the GitHub
mark, checked with `gh`. When The Definition of Done asks for kinds, each must hold; when it asks
for none, any one will do. The agent is told so, and how to hand each back. The kinds show as
chips, the same everywhere, after "Needs:" where a Spot asks for them and "Handed back:" where they
came back. Each kind has its colour (unit S38): its icon sits on a small square of the kind's hue
(File a blue, Link a teal, Email an amber, GitHub's open pull request a green and merged a purple),
the chip itself neutral; every kind is as strong as every other, in both themes. The box for a new
Spot offers your own desk's kinds under "Needs", in lines (unit S33): Spot's own File, Link and Email alone on the first; under it a line
for each extension you installed that brings kinds, in the order the menu lists the extensions,
starting with the extension's icon and name (GitHub's: its two pull requests); last, dim, a kind
the Spot asks for already that your desk does not have. Press a chip to turn it on or off.

A Spot can ask for a kind your desk does not have. Its chip is dim, in the words the Spot carries,
and says "From an extension this desk does not have" when the pointer rests on it; when the kind is
of an extension Spot ships, its box and the run's screen end the row with "Install <name>"
("Install GitHub"): one press installs it, and the chip is drawn as the extension's own. Without
it you can still read the Spot, run it and hand back other artifacts; that kind is "not checked"
and does not hold.

A run whose agent says it is done while a kind asked for does not hold (or, with none asked for,
with nothing that holds) waits, in the Dashboard's Needs action with the chip "Needs an artifact".
On its screen, under The Definition of Done: each kind asked for, missing, met or not
checked (a check's note, "It is open, not merged yet.", shows when the pointer rests on that word);
a field for a link (its words those of the link kind asked for, else "A link that shows the
work"), "Sent to" for an email, the paperclip to hand back a file in their place, check again, and
**Accept**, which stays off until, counting what you just gave (one of them at most), at least one
artifact holds. What you give is of the kind found as for done by hand. A kind asked for that did
not hold (a pull request not merged yet) can still be accepted once another artifact holds. What
you gave is on the receipt, "Accepted by hand".

**Your own look at what your agent made** (unit S31). When a run of yours ends and its agent
handed back a file that holds, the Spot does not go on by itself: the run waits for you in the
Dashboard's Needs action, with the chip "Review" and a chip for each file (press one to open it).
Not for a run that hands back only a link, an email or an extension's kind, and not for a Spot
done by hand. Its screen says "Look at what the agent made" under the title, lists the files
under the bar ("The agent made:", "Kept under Artifacts.") and has two buttons: **Accept** (the
main one) lets the Spot go on as it would have at the run's end, done or into its sender's review;
**Ask for changes** opens the field at the foot ("What should the agent change?"): what you write
goes to the agent in the same session and the run is running again. The sender sees nothing of
this: their card stays "In progress". The time it waits for you is not the agent's time on the
receipt.

**Review before done** (unit S22). When you send a Spot to someone else, the switch "Review before
done" in the Create page's last row, just above Send (unit S39; off at first; "You sign off before
it counts as done.") makes
the finished work come back to you before it counts. When their run ends with its artifacts (or
they finish it by hand) it is under review: on their Dashboard in Done with the chip "Under review"
and your face, and in your In's Review column (not on Out; unit S39), counted on In in the menu. Pressing it opens the review box: The
Definition of Done, the prompt, the summary with every artifact (each opens) and the Receipt
button. **Sign off** (the check) and it is done for you both. **Send back** (✕) asks "What should
change?"; write it and press the send-back arrow. Their run then asks them "<your name> wants
changes: <what you wrote>", the field already holding your words to send to the agent as they are
or rewritten; the same session carries on and comes back to you in review. A Spot they did by
hand comes back to their In, its box saying what you want changed. Nothing else can be done to
work in review. The receipt counts it: "Returned".

### Following a run in the screens

Pressing ▶ on a Spot in In runs it. The run is on the Dashboard, in Running with its clock
(when it needs you, was stopped or failed it is in Needs action instead, and the menu's Dashboard
count counts it) and opens at `#/run/<id>`: the log as it is written, what was
refused (✓ allows, ✕ refuses), the artifacts (a link, "Sent to", the paperclip, check again, Accept), the field to say something
to the agent (Enter sends, Shift+Enter makes a new line) and stop. What you say is set in the
agent's own type, in its bubble (unit S30).

Beside the conversation (under it on a narrow window, where the cards go) a list of **what you
sent in this run** (unit S30): your follow-ups, your answers and a sender's "wants changes" you
passed on, not the first prompt; each a small bubble at the right, three lines at most, then its
time, the newest last. Before the first there is nothing, not even a heading. The list takes the
room left beside the cards and scrolls itself, keeping the newest in view. Pressing one scrolls
the conversation to it and marks it with a thin outline that fades. Scrolled up more than a third
of its height from the end, the conversation shows a round down arrow at its foot, above the
field: "Jump to the latest". While you read higher up, new lines do not pull the view down, and the
arrow carries a small dot when something new came; at the end the arrow goes. Before running, the “Ask my agent”
button in the Spot's box asks your own agent about the Spot, in the folder chosen; "use" puts an
answer under the prompt. In In, a Spot sent back opens to be revised and sent again; one to
review, the review box. On Out, a Spot opens to look at it: the prompt as it was run, and once its run has ended the summary (for a failed
run, the reason it failed) with the Receipt button beside its heading.

**The receipt.** When a run ends, a **Receipt** button comes: on the run screen among the chips at
the top (folder, agent, cost), and in the box the sender opens from Out, beside "Summary". It
opens the receipt over the screen; its close button, Escape or a press on the shade closes it. Both
people see the same one. On the left, the numbers: which agent and model did it, the time the agent
worked (time spent waiting for you is not in it), the time from start to end, **Tokens** (unit
S30: one number, what the agent read and wrote added up; resting the pointer on it says
"Everything the agent read and wrote: <in> read, <out> written."), how many times the Spot was
sent back, how many times its sender returned the work for changes ("Returned"), each artifact
with a check or a cross (one nobody checked, an email, "not checked"), each file handed back
(press it to open it), the cost and the outcome badge. A "-" is something the agent did not report
(Codex gives no cost). A time under a second reads "<1 s"; a cost under half a cent (a short run of
a small model) reads "<$0.01". The person who ran it can write the sender one line at the bottom of
the numbers ("A line for …", Enter or the arrow; the edit tile changes it); the sender reads it
under "from …".

On the right, **Prompts** (unit S30; "What the agent was given" before), in order: the prompt as the sender sent it and the
prompt as it was run (one entry, "Prompt, run as sent", when it was not changed), then everything
the person running it gave the agent on the way: what they said ("Said"), their answers to its
questions with the question above in grey ("Answered"), permissions allowed or refused, a run
accepted by hand (with the link or file you gave), a stop. The agent's own words are not in it (they stay in the run's log). Each
entry has who gave it and when, and its words in full; a long one shows its first lines and a
small arrow, and a press opens it whole (another closes it). There are no turns and no follow-ups
on the receipt any more (unit S30). On a window narrower than
700px the receipt fills the window, the numbers above the rest. The button at the top right
copies the whole receipt as JSON (the check shows it was copied); another tool can fetch the same
from `GET /api/tasks/<id>/receipt` on either desk (see [extensions.md](extensions.md)).

**The outcome badge.** On receipts only (unit S31: rows and cards have none; their place says it):
**Done** (mint) only when the Spot was actually done; **Under review** (sky) on work waiting for
its sender's sign-off; **Sent back** (pink) and **Forwarded to** with the person's face and name
(sky), each with its spot icon. The receipt's day and time read "12/03/2026 14:05".

**Passing a Spot on.** A Spot in your In that someone else should do can be passed on instead
of run or sent back: it stays the sender's, only who has it changes. Drag its card with the mouse:
right after "In", the bar says "pass to" and shows the faces of everyone who may get it (not
you, not its sender), each named under it; drop the card on one (it lights as the card comes over
it). Or open it and press the spot-forward button ("Pass it on"), then a face (on a narrow window
this is the easier way). The row leaves your New at once and lands in theirs, under "Forwarded to
you"; yours is in your In's Forwarded list; if the hub says
no, it comes back with the hub's words above the cards. Nothing is asked, and there is no undo: the person who got it
can pass it back. A run you made of it before (one that failed, then was sent back and revised)
stays yours: the next person does not see its receipt, your note or the files you handed back.
Who passed a Spot on shows wherever it does, as the way it went in faces and two marks, no words
(unit S40): at the head of its box, at the right of the title (32px faces), in place of "from" or
"to" and the person; at the head of its run and of your record's box; at the end of its row's
first line under "Forwarded to you"; on your Forwarded list; and on the sender's card in Out's
Waiting. A way of four faces (passed on twice), or a narrow window, puts them under the title.

With `--fake`, a mark at the end of the prompt decides how the scripted agent's run goes (see
"The scripted agent" below): `[ask]` asks a question, `[deny]` is refused a command, `[slow]`
works for a minute, `[hold]` works until it is stopped. It hands back a pull request's address
only when the prompt carries one, `[pr: https://github.com/acme/shop/pull/3]` (any other address it
gives is `https://example.com/result`, which is no pull request's). On Ash's desk, which has GitHub,
that pull request is open until `MERGED` is written to
`.spot-dev/ash/extension-data/github/fake-pr-state`: a Spot asking for a merged one waits; write it
and press check again.

## Running a hub for a team

One person runs the hub where everyone's desk can reach it:

```sh
SPOT_HUB_HOST=0.0.0.0 SPOT_INVITE=<a code you choose> pnpm hub
```

- `SPOT_HUB_HOST`: the address it listens on. The default, `127.0.0.1`, lets only desks on the
  same machine in; `0.0.0.0` lets other machines reach it on port 4500 (`SPOT_HUB_PORT`).
- `SPOT_INVITE`: the one invite code for the whole hub. Without it the hub makes one on its first
  start, keeps it in `hub.json` and prints it each time it starts. Give the code and the hub's
  address (`http://<its machine>:4500`) to your team; anyone with both can join.
- `SPOT_HUB_HOME`: where it keeps people, Spots and files (`~/.spot-hub`).

Only a hub on `127.0.0.1` has been tried. The hub speaks plain HTTP, and each desk's token goes
with every request: a hub reached over a network needs TLS in front of it (a reverse proxy with a
certificate, giving the desks an `https://` address), and should be reachable only by your team.
There are no roles or passwords: the invite is the only key.

## Joining

Each person starts their own desk and opens it:

```sh
pnpm --filter @spot/web build   # the screens, once (pnpm demo does this too)
pnpm desk                       # then open http://127.0.0.1:4510
```

The desk opens on Settings with the Hub well: write the hub's address, the invite and your name
(1 to 24 characters, not taken on the hub), and press Join. In opens. A desk joins one hub;
to join another, start a desk with another `SPOT_HOME`.

Once joined, Settings has six wells:

- **You**: your face, your name (saved when you leave the field), seven colours for the circle
  behind the face, and the dice, which draws a new face. Under the face, two buttons, a person and a
  robot, choose what your face is (unit S38): "A person" or "A robot ninja"; the dice then draws a new face of that
  kind. Everyone sees the change at once.
- **Theme**: the moon (Dark, the default) or the sun (Light); it changes at once and this browser
  keeps it (localStorage `spot.theme`), extension pages too.
- **Hub**: the hub's address; the dot is mint while the desk reaches it, red while it does not.
- **Agent**, **Folders**, **Extensions**: below.

## Choosing an agent

In Settings, the Agent well has a tile for each agent the desk knows: Claude Code and Codex (dull,
with the reason, when not installed), and any an extension adds. Press one to run Spots with it.
Under the tiles:

- **Model**: "default" (the agent's own) or one of its models.
- **Permission**: the lock (ask), the pencil (edits) or the bolt (full): how far the agent may go
  without you. With Claude Code, what goes further waits for you to allow or refuse it in the run;
  what each means for each agent is in "What the three permissions mean" below.

These are what the box of a Spot starts with when you open one; its chips change them for that run.
The Folders well keeps the folders you run Spots in: `+` opens the folder picker, ✕ forgets one.
Choosing a folder in a Spot's box saves it here too.

## Extensions

An extension (unit S27; a "plugin" before) adds to Spot: a page with its own item in the menu,
kinds of artifact a Spot can ask for, agents. It is trusted code that runs with your rights: it can
use your agents, read and write your files and start programs. Install only one you would run
yourself.

Spot ships two, in the repository's `extensions/` folder. A new desk starts with GitHub
installed and on (unit S40); Tally is yours to install. Removed or switched off, GitHub stays so
when the desk starts again, and a desk from before keeps what it has:

- **Tally**: a page that shows, for each person, how many Spots they sent you and what your runs
  for them cost; its item's count is every Spot sent to you.
- **GitHub**: a page with the comments on GitHub that concern you, read inside Spot (unit S28),
  and the artifacts "Pull request · open" and "Pull request · merged", checked with the GitHub CLI
  (`gh pr view`, signed in as you). Its page first says "Connect GitHub": by the GitHub CLI's
  sign-in (when `gh` is signed in here), GitHub's own sign-in with a code (once a client ID is set:
  `SPOT_GITHUB_CLIENT_ID`, or "Advanced" on the page), or a pasted token. Connected, it shows two
  columns: "Comments", in two groups that fold ("Replies to my comments", "Mentions of me"; unit
  S37: a conversation whose only claim is that you opened it is not shown), each read in place,
  and "Review requests". An open conversation ends with a
  field (unit S29): Send posts a reply in a review thread, or a new comment on a pull request's or
  an issue's own comments (they have no threads); "@" (or typing @) lists the people who can be
  named in that repository; "Resolve" resolves a review thread on GitHub, where GitHub lets you;
  the check, "Done", moves it to the bin and changes nothing on GitHub. The bin is in the head
  before Refresh (unit S37), with a small count: it opens "Done", the conversations you put away,
  newest first, each to read. There is no Restore: this is the one bin in Spot that does not give
  back (the owner's word); a new comment in a conversation takes it out of the bin and back into
  the feed, as new, and after two weeks it leaves by itself. A locked conversation has the field off and
  says why. The gear chooses the repositories and whether bots' comments show; its count is the
  new items. How to connect, what each button does on GitHub, and how to set up the sign-in with a
  code, is in [extensions/github/README.md](../extensions/github/README.md). In the demo it starts
  on a made-up GitHub, which takes replies, comments and resolves without going to github.com;
  "Connect a real account" switches that desk to yours.

In Settings, the Extensions well:

- **Installed**: each with its name, version and description, in dim words what it adds ("a page ·
  2 artifact kinds"), a switch that turns it off and on, and ✕ to remove it. Switched off, the line
  stays, dimmer: the same words if the desk knows them from when it was on, else "Off"; so a press
  moves nothing, and the switch stays under the pointer (unit S37). One that failed to load shows
  why, in red.
- **Available**: each one Spot ships that you have not installed, with its description and
  "Install". It loads at once: its item, its page and its kinds are there without a restart.
  Removed, it is back under Available; its data (`<SPOT_HOME>/extension-data/<id>/`) is kept for
  when it is installed again.
- **Add from a folder**: one of your own. Write its folder (an absolute path, holding a
  `spot-extension.json`) and press `+` ("Add the extension"); the warning under it says what it
  means. Or put the folder in `~/.spot/extensions/` (`<SPOT_HOME>/extensions/`); the desk finds it
  when it starts.

In the menu, under Spot's own items and a thin line, each extension that is on and has a page has
its item. Its count, if it has one (Tally's, GitHub's), is in quiet colours: it never beats and
never changes In's count or its dot. A Spot that asks for a kind from one of the extensions Spot ships, and you
have not installed it, offers "Install <name>" where it shows (above).

A desk whose home is from before (it has `plugins/`) carries it over once, when it starts:
`plugins/` and `plugin-data/` become `extensions/` and `extension-data/`, and the settings' list of
plugins its list of extensions, so nothing is lost.

How to write one, and the whole desk API it uses, is in [extensions.md](extensions.md).

# Reference

## The hub

The hub is the team's shared mailbox: people, Spots and files. A team runs one.

```sh
pnpm hub
```

It prints its address and the invite code, for example:

```
Spot hub on http://127.0.0.1:4500
Invite code: 1706f279b8a1fd9a
Home: /home/you/.spot-hub
```

Everyone who joins needs the invite code. Stop the hub with Ctrl+C.

| Variable | Default | What |
| --- | --- | --- |
| `SPOT_HUB_HOME` | `~/.spot-hub` | The hub's folder: `hub.db` (people, Spots, files), `files/` (the bytes), `hub.json` (the invite). |
| `SPOT_HUB_PORT` | `4500` | The port. |
| `SPOT_HUB_HOST` | `127.0.0.1` | The address to listen on. Use `0.0.0.0` to let other machines reach it. |
| `SPOT_INVITE` | made on first start | The invite code. When it is not set, the hub makes one on first start and keeps it in `hub.json`. |
| `SPOT_SEED` | unset | `1`: seed mode (unit S23), for the demo's examples alone: a request's `x-spot-at` header is the time of what it stamps. `pnpm demo` sets it, and the e2e tests on their hub (unit S35: a spec dates a Spot weeks back). |

To try a hub without touching `~/.spot-hub`, give it a folder of its own:

```sh
SPOT_HUB_HOME=/tmp/spot-hub-try pnpm hub
```

### Talking to the hub by hand

Every route but `POST /join` needs `Authorization: Bearer <token>`; the token comes back from
`POST /join`. Errors are `{ "error": "…" }`. The routes are listed in section 5 of
[plan/design.md](plan/design.md).

```sh
HUB=http://127.0.0.1:4500
INVITE=<the invite code>

# Join two people (the avatar may be left out: the hub draws one from the name).
curl -s -X POST $HUB/join -H 'content-type: application/json' \
  -d "{\"invite\":\"$INVITE\",\"name\":\"BobBobber\"}"
curl -s -X POST $HUB/join -H 'content-type: application/json' \
  -d "{\"invite\":\"$INVITE\",\"name\":\"Lady Allady\"}"
# Each answers { token, person }. Keep both tokens and the second person's id.
BOB=<Bob's token>; LADY=<Lady's token>; LADY_ID=<Lady's id>

# Bob uploads a file and sends Lady a task with it. The hub knows no kind of artifact: it keeps
# the kinds asked for, and their labels when given ("labels": {"link": "Link"}), as they come.
curl -s -X POST "$HUB/files?name=load.csv" -H "authorization: Bearer $BOB" \
  -H 'content-type: text/csv' --data-binary @load.csv          # answers a FileRef
curl -s -X POST $HUB/tasks -H "authorization: Bearer $BOB" -H 'content-type: application/json' \
  -d "{\"to\":\"$LADY_ID\",\"title\":\"Add rate limits\",\"prompt\":\"\",
       \"done\":{\"text\":\"Every route answers 429 past 60 calls.\",\"proofs\":[\"link\"]},
       \"fileIds\":[\"<the file's id>\"]}"

# Lady reads her tasks, one task, the file, and listens for changes.
curl -s $HUB/tasks -H "authorization: Bearer $LADY"
curl -s $HUB/tasks/<task id> -H "authorization: Bearer $LADY"
curl -s $HUB/files/<file id> -H "authorization: Bearer $LADY"
curl -s -N $HUB/events -H "authorization: Bearer $LADY"
```

Files are at most 25 MB. Send them as the raw body with their own `content-type`.

## The desk

Each person runs their own desk. It speaks to the hub for them, keeps their settings and serves
the screens (once they are built: `pnpm --filter @spot/web build`).

```sh
pnpm desk
```

It prints its address and whether it has joined a hub:

```
Spot desk on http://127.0.0.1:4510
Home: /home/you/.spot
Not joined to a hub yet: POST /api/join, or join from the screens.
```

The desk listens on `127.0.0.1` and nowhere else, and it refuses requests whose `Host` or `Origin`
is not this machine (`127.0.0.1` or `localhost`), so a web page elsewhere cannot use it. Stop it
with Ctrl+C.

| Variable | Default | What |
| --- | --- | --- |
| `SPOT_HOME` | `~/.spot` | The desk's folder: `config.json` (the hub's address, this desk's token there and who you are on it; readable by you only), `desk.db` (settings; runs and their logs; asks), `tasks/<task id>/` (`in/`: the attachments, `out/`: files the agent hands back), `extensions/` (extensions found when the desk starts) and `extension-data/<id>/` (each extension's own data; unit S27, carried over once from `plugins/` and `plugin-data/`). |
| `SPOT_PORT` | `4510` | The port. |
| `SPOT_SCRIPTED_AGENT` | unset | `1` adds the scripted agent (below), and changes nothing else. |
| `SPOT_FAKE_AGENT` | unset | `1` adds the scripted agent, and the GitHub extension asks nobody: it reads a pull request's state from `<SPOT_HOME>/extension-data/github/fake-pr-state` instead of asking `gh` (below), and its page reads and connects to the made-up GitHub (unit S28). |
| `SPOT_GITHUB_CLIENT_ID` | unset | The client ID of a GitHub OAuth app with the device flow on: the GitHub extension offers "Sign in with GitHub" (unit S28; [extensions/github/README.md](../extensions/github/README.md)). |
| `SPOT_FAKE_DELAY` | `30` (`350` acting) | The scripted agent's time between steps, in ms. |
| `SPOT_SCRIPTED_ACTING` | unset | `1`: the scripted agent acts (its lines made from the Spot, 350 ms apart; unit S18). The demo sets it. |
| `SPOT_SEED` | unset | `1`: seed mode (unit S23), for the demo's examples alone: a request's `x-spot-at` header is the time of what it does (passed on to the hub), and a run of the scripted agent may be started with pretend figures; the GitHub extension starts on the made-up GitHub (unit S28). Only `pnpm demo` sets it on a desk. |

To try a desk without touching `~/.spot`, give it a folder of its own. Two desks on one machine
need a port and a folder each:

```sh
SPOT_HOME=/tmp/spot-ash SPOT_PORT=4510 pnpm desk
SPOT_HOME=/tmp/spot-bob SPOT_PORT=4511 pnpm desk
```

`pnpm dev` starts a hub, a desk and the screens' Vite server together, the hub and the desk each
started again when its code changes and the screens as you edit them. Open
`http://127.0.0.1:4520`: the Vite server passes `/api`, `/extensions`, `/spot-client.js` and
`/spot-tokens.css` on to the desk. It reads the same variables as `pnpm hub` and `pnpm desk`, so it uses `~/.spot` and
`~/.spot-hub` unless you set `SPOT_HOME` and `SPOT_HUB_HOME`.

While the hub cannot be reached, the desk keeps what it knows, `GET /api/state` says
`"connected": false`, and anything that needs the hub answers 502. It tries again every 3 s and,
once it is back, loads people and Spots again.

### Joining a hub with curl

The screens do this from Settings; by hand it is one call. A desk joins once: to join another hub,
start a desk with another `SPOT_HOME` (or stop it and delete its `config.json`).

```sh
DESK=http://127.0.0.1:4510
curl -s -X POST $DESK/api/join -H 'content-type: application/json' \
  -d '{"hubUrl":"http://127.0.0.1:4500","invite":"<the invite code>","name":"Ash"}'
# Answers the state: { me, hub: { url, connected }, people, signals }.
curl -s $DESK/api/state
```

Before joining, `me` is null and the routes for me, Spots and files answer
409 `{ "error": "not joined" }`.

### Using a desk by hand

Every route is listed in [extensions.md](extensions.md). With two desks joined (Ash on 4510, Bob
on 4511):

```sh
ASH=http://127.0.0.1:4510; BOB=http://127.0.0.1:4511
ASH_ID=<Ash's id, from GET $ASH/api/state>; BOB_ID=<Bob's id, from GET $BOB/api/state>
LADY_ID=<a third person's id, from people in the same state>

# Ash attaches a file and sends Bob a task. Its kinds are among GET $ASH/api/artifact-kinds
# ("file", "link", "email"; "github:pr-open" once GitHub is installed); the desk adds each label.
curl -s -X POST "$ASH/api/files?name=load.csv" -H 'content-type: text/csv' --data-binary @load.csv
curl -s -X POST $ASH/api/tasks -H 'content-type: application/json' \
  -d "{\"to\":\"$BOB_ID\",\"title\":\"Add rate limits\",\"prompt\":\"\",
       \"done\":{\"text\":\"Every route answers 429 past 60 calls.\",\"proofs\":[\"link\"]},
       \"fileIds\":[\"<the file's id>\"]}"

# Bob's In (signals.inbox in his state is now 1; signals.dashboard counts his Needs action), the
# file, and his event stream.
curl -s "$BOB/api/tasks?box=inbox"
curl -s $BOB/api/files/<file id> -o load.csv
curl -s -N $BOB/api/events

# Bob sends it back; it shows as rejected in Ash's sent box (In, "Sent back to you"). Ash revises it, or withdraws it.
curl -s -X POST $BOB/api/tasks/<task id>/reject -H 'content-type: application/json' \
  -d '{"reason":"Wrong repository."}'
curl -s "$ASH/api/tasks?box=sent"
curl -s -X POST $ASH/api/tasks/<task id>/revise -H 'content-type: application/json' \
  -d '{"title":"Add rate limits to feed-service","prompt":"","done":{"text":"…","proofs":[]}}'
curl -s -X POST $ASH/api/tasks/<task id>/withdraw
# Ash puts it back from the bin (unit S36): where it was, sent back to Ash (rejected) again.
curl -s -X POST $ASH/api/tasks/<task id>/restore

# Bob passes a waiting task on to Lady instead (not to himself, not to Ash, who sent it). It leaves
# his In's New and lands in hers ("Forwarded to you"); Ash's sent box has it with Lady, the way
# Ash → Bob ⤳ Lady in faces (Out, Waiting).
curl -s -X POST $BOB/api/tasks/<task id>/pass -H 'content-type: application/json' \
  -d "{\"to\":\"$LADY_ID\"}"

# Once a run of Bob's has ended (done, failed or stopped), he writes Ash one line on its receipt;
# Ash's desk hears the task with result.note set ("" takes it away).
curl -s -X PUT $BOB/api/tasks/<task id>/note -H 'content-type: application/json' \
  -d '{"note":"Notes are in the file. The upgrade guide still needs a human."}'

# The receipt as data, from either desk: the numbers, both prompts and what Bob gave the agent,
# with sentBack, returned and followUps.
curl -s $ASH/api/tasks/<task id>/receipt

# A task for oneself (to: one's own id; the Definition of Done may be empty while it waits), then
# done by hand with a link as its artifact (or "fileId" of an uploaded file, or "text":
# "Dana <dana@shop.example.test> | Staging outage" for an email sent, instead; exactly one).
curl -s -X POST $ASH/api/tasks -H 'content-type: application/json' \
  -d "{\"to\":\"$ASH_ID\",\"title\":\"Merge the hotfix branch\",\"prompt\":\"\",\"done\":{\"text\":\"\",\"proofs\":[]},\"fileIds\":[]}"
curl -s -X POST $ASH/api/tasks/<task id>/done-by-hand -H 'content-type: application/json' \
  -d '{"summary":"Merged after the review.","link":"https://git.example.test/shop-web/pull/482"}'

# Review before done: Ash sends Bob a task with "review": true. When Bob's run ends with an
# artifact it is in-review; Ash signs it off, or returns it with what should change.
curl -s -X POST $ASH/api/tasks/<task id>/sign-off
curl -s -X POST $ASH/api/tasks/<task id>/return -H 'content-type: application/json' \
  -d '{"reason":"Say it in seconds, not as a date."}'

# A run of Bob's waiting for an artifact: he accepts it with a link (or "fileId", or "text").
curl -s -X POST $BOB/api/runs/<run id>/done -H 'content-type: application/json' \
  -d '{"link":"https://ci.example.test/builds/24"}'

# A run of Bob's that made a file waits for his look (needs-look): he accepts it with nothing,
# or asks for changes by saying something to it.
curl -s -X POST $BOB/api/runs/<run id>/done -H 'content-type: application/json' -d '{}'
curl -s -X POST $BOB/api/runs/<run id>/say -H 'content-type: application/json' \
  -d '{"text":"Put the hours in the first column."}'

# Every file handed back in a task Bob can read, newest first (the Artifacts screen).
curl -s $BOB/api/artifacts

# Prompt metrics for the last 7 days (or 30d, all): everyone's numbers and Bob's own words.
curl -s "$BOB/api/metrics?period=7d"

# Settings, and the folders under a folder (for the folder picker).
curl -s $ASH/api/settings
curl -s -X PATCH $ASH/api/settings -H 'content-type: application/json' \
  -d '{"permission":"ask","folders":["/home/you/code/feed-service"]}'
curl -s "$ASH/api/folders?under=/home/you/code"
```

## Agents and runs

When a Spot is run, the desk starts the receiver's own coding agent in the folder they chose, on
their machine, signed in as they are. Spot holds no model keys. The run's first message is the
Spot (title, prompt, The Definition of Done, attachment paths) and how to report back; each later
turn carries the agent's session on.

### Which agents work

| Agent | Id | Needs | Tried |
| --- | --- | --- | --- |
| Claude Code | `claude-code` | `claude` on `PATH`, signed in | Yes, with 2.1.332 (below) |
| Codex | `codex` | `codex` on `PATH`, signed in | Yes, with codex-cli 0.172.0: one run (below) |
| The scripted agent, shown as "Demo agent" and listed last (S21) | `fake` | `SPOT_SCRIPTED_AGENT=1` or `SPOT_FAKE_AGENT=1` | Every test; the demo's examples |

`GET /api/agents` says which are installed (`ok`), their version and the models they can be set
to: Claude Code's `opus`, `sonnet`, `haiku`, `fable`; Codex's are read from its own list
(`~/.codex/models_cache.json`). A model left unset is the agent's own default.

### What the three permissions mean

| Permission | Claude Code | Codex |
| --- | --- | --- |
| ask (lock) | `--permission-mode manual`: it may read and run commands Claude Code counts as read-only (such as `git status`); anything else is refused at once and the run waits (`needs-permission`) for you to allow or refuse it. Allowing adds the tool to `--allowedTools` for the rest of the run. | `--sandbox read-only`: it may read and run commands that change nothing. Codex has no refusals to settle: what the sandbox stops fails inside the turn. |
| edits (pencil) | `--permission-mode acceptEdits`: file edits are allowed; commands it does not count as safe are refused and wait for you, as above. (Tried: below.) | `--sandbox workspace-write`: it may change files in the folder and the Spot's `in/` and `out/`. |
| full (bolt) | `--permission-mode bypassPermissions`: anything, without asking. | `--sandbox danger-full-access`: anything. |

Asking your agent about a Spot uses a fourth, "read": Claude Code's plan mode, Codex's read-only
sandbox. It changes nothing.

Claude Code is started with `--permission-prompts none`, so nothing it would ask about waits on
a prompt nobody can answer: it is refused, listed in the run, and settled between turns. It is
started with the desk's environment less every variable whose name begins with `CLAUDE`, so a
desk started from inside a Claude Code session behaves like one started by hand; its sign-in does
not need any of them.

### Speaking to an agent while it works

Claude Code takes what you say during a turn into that turn: it reads the message after the tool
it is running and answers it before it ends. Codex cannot take a message in during a turn: what
you say is held, and when the turn ends its session is resumed with it before the run settles.
On a run that is waiting for you (or failed, or stopped), what you say starts the agent again
with its session carried on.

### Artifacts

What the screens call an artifact the code, the stored data and the routes still call a proof
(`proofs`, `needs-proof`). The kinds are the desk's (unit S27): one registry,
`GET /api/artifact-kinds`, that Spot's own File, Link and Email are added to the same way as an
extension's (GitHub's `github:pr-open` and `github:pr-merged`); the hub knows none. The run prompt
tells the agent how to hand back each kind asked for, on a line of its report (`FILE: <path>`,
`LINK: <address>`, `EMAIL: <who it went to> | <its subject>`, `PR: <address>`). A run whose agent
says it is done is checked against The Definition of Done, and whatever it hands back beyond the
kinds asked for counts too: with none asked for, any one artifact that holds is enough.

- A file handed back is uploaded to the hub for the sender, but only from inside the run's folder
  or the Spot's `out/`: a `FILE:` line naming anything else is noted in the log and left alone.
- A link must be an `http://` or `https://` address.
- An email is one line of text, `<who it went to> | <its subject>` (the subject may be left out),
  1 to 500 characters. Spot sends no mail and checks none: it holds when given, "not checked".
- GitHub, when installed, asks `gh pr view <address> --json state` (9 s). An open pull request holds
  when it is open or merged, and when `gh` cannot say (no `gh`, not signed in, another host), with a
  note saying so; a merged one only when it is merged. An address not shaped like a pull request's
  (`<host>/<owner>/<repo>/pull/<number>`) holds for neither.
- A kind's check has 10 s; one that throws or takes longer does not hold, "not checked", with a
  note. A kind the desk does not have is "not checked" and does not hold.

A run missing an artifact waits (`needs-proof`, in the Dashboard's Needs action, "Needs an
artifact"); the desk checks again every two minutes, as soon as the hub is back after being away,
or when you press check again; or you give a link, a file or a line of text and press Accept
(`POST /api/runs/<id>/done` with `{ "link" }`, `{ "fileId" }` or `{ "text" }`, one at most), of the
kind found as for done by hand. The hub refuses a run finished as done with no artifact that holds
(422). Spots and runs kept before unit S27 read `pr-open` and `pr-merged` as GitHub's kinds.

A run whose agent is done with a file that holds waits for its maker's own look (`needs-look`,
unit S31; the Spot stays `running` at the hub, with `needs: "look"`): `POST /api/runs/<id>/done`
with `{}` accepts it, and the Spot is done or goes to review; saying something to it (`POST
/api/runs/<id>/say`) lets go of what it handed back and the same session runs again. A file
handed back keeps its size, who made it and when (`size`, `by`, `at` on the artifact), which the
Artifacts screen shows (`GET /api/artifacts`). The run prompt says that a file handed back is kept
under Artifacts.

### Cost, time and tokens

Claude Code reports the cost of its session in dollars, and the run, the hub and the sender see
it. Codex reports no cost: the run's cost is left empty.

The desk counts the rest itself, the same for every agent (`Run.usage`, and the Spot's result for
the sender): the turns it handed the agent, and the time the agent worked, from handing it a turn
until the turn ended or the run was stopped, added up (waiting for you is not counted). The tokens
are the agent's own totals for the run: Claude Code's from the `modelUsage` of its `result` lines
(input, cache written and cache read in; output out; its `usage` there is the last turn's alone),
Codex's from the `usage` of `turn.completed` (already a running total), the scripted agent's 1200
in and 300 out a turn. The hub is given all of it when the run ends, done, failed or stopped. The
receipt keeps the time and both token numbers, not the turns (unit S30).

### What you gave the agent

A run also keeps what you gave its agent while it ran, in order (`Run.inputs`, unit S17): what you
said (while it worked, or to start it again after it failed or was stopped), your answers to its
questions with each question, the permissions you allowed or refused (the tool and its input), a
run accepted by hand (the link or file given, else the kinds that had not held) and a stop. The agent's replies are not kept
there. The hub is given them with the result whenever the run ends, so the sender sees them on the
receipt; a run started again keeps what it had and adds to it. Each text keeps 20,000 characters at
most, and a run 500 inputs at most (the receipt then says the rest were not kept).

### The scripted agent

`SPOT_SCRIPTED_AGENT=1 pnpm desk` adds `fake`, shown as "Demo agent" (last in every list of
agents), which runs no model: it follows marks in the
prompt and otherwise does the Spot, handing back the artifacts The Definition of Done asks for
(with none asked for, a link; its acted way hands back a notes file instead), with
The Definition of Done's text as its summary. Each turn costs $0.01 and 1200 tokens in, 300 out. A mark decides how the run's first turn ends; put it at
the end of the prompt, on a line of its own, or give it as the model (`"model": "hold"` in the
execute body), which leaves the prompt as it was written (the demo's examples do this). Several
marks give one to each turn, in the order written (unit S17): `[ask] [fail] [deny]` asks, then
(after the answer) fails, then (said again) is refused a push, then (allowed) is done; as the
model, part them with commas (`"model": "ask,fail,deny"`). Turns past the marks are done:

| Mark | The turn |
| --- | --- |
| `[ask]` | ends asking "Which branch should I use?" (needs input) |
| `[deny]` | is refused `Bash git push` (needs a permission) |
| `[fail]` | ends `SPOT: failed` ("The tests cannot pass.") |
| `[crash]` | ends with an error ("agent crashed") |
| `[silent]` | ends with no report (needs input) |
| `[slow]` | says "Working…" for a while (200 steps of ten times the delay), then is done |
| `[noproof]` | says it is done but hands back no artifact (waiting for an artifact) |
| `[hold]` | says its two lines ("Looking at the Spot.", "Read README.md"), then never ends until the run is stopped; it says "Heard: …" for what it is told |

A mark may give its words (unit S23; the demo's examples give their texts word for word this
way): `[ask: the question]`, `[deny: Tool input]` (the tool refused), `[fail: why]`; and for the
turn that is done, `[summary: what it did]`, `[file: the name of the file it hands back]`,
`[link: the address it gives]`, `[email: who it went to | its subject]` (unit S26; without it, a
Spot that asks for an email gets one to its sender about its title), and for an extension's kind
its report line's word in small letters (unit S27): `[pr: https://github.com/acme/shop/pull/3]`.
An address it must give with no mark for it is `https://example.com/result`, which is no pull
request's: a Spot asking for a pull request needs the `[pr: …]` mark. As the model, write them as
in a prompt:
`"model": "[ask: Rename them there too?] [file: notes.md]"`. Its model is `demo-1`.

`SPOT_FAKE_DELAY` is the time between its steps (30 ms). This is its plain way: short and fixed,
for the tests.

**Its acted way** (unit S18), with `SPOT_SCRIPTED_ACTING=1` (the demo sets it for both desks; the
tests do not): the same marks end the first turn, but the lines are made from the Spot and a seed
from its title, 350 ms apart (`SPOT_FAKE_DELAY` still wins). A first turn restates the job, looks
around (`Read README.md`, `Grep "<word>"`, `Read src/<name>.ts`, with what each gave back under
it; a title about documents works on `docs/<name>.md`, one about the database on
`migrations/<name>.sql`, one about the container image on the `Dockerfile`), says what it will change, works (`Edit`, `Write`, `Bash pnpm test` and its count), then ends
as its mark says, in words that fit: `[ask]` asks one of four questions (which branch, the old way
behind a flag, which of two files, may it change a failing test), `[deny]` is refused the push,
publish or write its last step needs, `[fail]` names the test that cannot pass. A later turn
answers what began it ("Using …" after an answer, "Noted: …" and the change after a message, the
refused tool run after an allow, something else after a refusal) and is done. A message said
while it works is carried out once it has said what it will change; one ending in "?" is answered
at once with where it is, the files it named and what is left. `[hold]` adds a work line every
20 s, up to 150, and takes in what it is told. Asked about a Spot (the ask panel), it answers the
kind of question, then lists "Before running I would check:" what is missing (no prompt, no
folder or file named, an artifact the prompt does not mention, a Definition of Done with nothing to
check it by, "fast" or "clean" with no measure), or "Nothing is missing that I can see."
`PUT /api/agents/fake/delay` sets its pace for a while (the examples use it to run at 20 ms).

`SPOT_FAKE_AGENT=1` adds it too, and then the GitHub extension (when installed) reads a pull
request's state from `<SPOT_HOME>/extension-data/github/fake-pr-state` (`OPEN` when there is none):
write `MERGED` there to merge it. Otherwise (`SPOT_SCRIPTED_AGENT=1` too) it asks
`gh pr view <address> --json state` for GitHub addresses.

### Running a Spot by hand

```sh
DESK=http://127.0.0.1:4510
curl -s -X POST $DESK/api/tasks/<task id>/execute -H 'content-type: application/json' \
  -d '{"prompt":"Create hello.txt containing the word spot.","folder":"/home/you/code/repo",
       "agent":"claude-code","model":"haiku","permission":"edits"}'      # answers the Run
curl -s $DESK/api/runs/<run id>                 # its state
curl -s "$DESK/api/runs/<run id>/log?after=0"   # what the agent did
curl -s -X POST $DESK/api/runs/<run id>/say -H 'content-type: application/json' \
  -d '{"text":"Also check the coupon test."}'
curl -s -X POST $DESK/api/runs/<run id>/permit -H 'content-type: application/json' -d '{"allow":true}'
curl -s -X POST $DESK/api/runs/<run id>/stop
curl -s -X POST $DESK/api/tasks/<task id>/ask -H 'content-type: application/json' \
  -d '{"text":"Which file would you change?","folder":"/home/you/code/repo"}'
curl -s $DESK/api/tasks/<task id>/ask           # the question and the answer
```

### What was tried (2026-12-02)

With a hub and one desk on this machine, Spots sent to oneself, a new git repository under /tmp,
the model `haiku`:

1. Claude Code, permission full, "Create hello.txt containing the word spot.": done in 4 s,
   $0.0033, the file there.
2. Claude Code, permission ask, "Run `git status` and tell me the branch name.": done, nothing
   refused. Claude Code counts `git status` as read-only and allows it even in `manual` mode.
3. Claude Code, permission ask, "Run `sleep 15 && date > when.txt`, then read it": refused at
   once, listed in the run as `Bash: sleep 15 && date > when.txt && cat when.txt`
   (`needs-permission`). Allowed: the agent was resumed with `--allowedTools Bash` and ran it.
   During the 15 s sleep it was told "Also tell me how many lines README.md has.": it took the
   message in during the same turn and answered both. The cost after resuming was the session's
   total ($0.0050), not the last turn's.
4. Asking Claude Code about a Spot (plan mode): it read the repository, answered, and changed
   nothing. Plan mode answered with `claude-sonnet-5-5` although `haiku` was asked for, so that
   ask cost $0.066.
5. Codex, permission full, the Spot of 1, with its default model: done in 13 s, the file there,
   no cost given.

On 2026-12-03, with `pnpm demo` (Ash and Bob), a new git repository under /tmp and `haiku`: Bob
sent Ash "Add a hello script" (The Definition of Done "hello.sh prints hello", a file to hand
back); Ash ran it with Claude Code, permission edits. It wrote `hello.sh` and a copy in `out/`
(edits are allowed), then was refused `chmod +x hello.sh && ./hello.sh …` (`needs-permission`).
Allowed, it ran the script and ended `SPOT: done` with the `FILE:` line: done in 22 s, $0.0063,
`hello.sh` handed back, and Bob's desk read it (`#!/usr/bin/env bash`, `echo "hello"`).

## Checks

```sh
pnpm check                      # Biome, type checks, unit tests
pnpm format                     # let Biome fix the formatting
pnpm test:e2e                   # the screens in Chromium, by mouse (Playwright)
pnpm --filter @spot/web build   # the screens, into apps/web/dist
```

`pnpm test:e2e` builds the screens and starts a hub (4501) and two desks (4512 Ash, 4513 Bob) of
its own (not the demo: no examples, only what the tests make) with the scripted agent, in a
temporary folder that is also their `HOME`; it stops them and removes the folder at the end. It needs Playwright's Chromium
(`pnpm exec playwright install chromium` once).

The unit tests need no network and touch neither `~/.spot` nor `~/.spot-hub`: each test gives the
hub and every desk a temporary folder.
