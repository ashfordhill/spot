# Working on Spot

With Spot, one person sends a piece of work, a Spot, to another person's coding agent. The person
who gets the Spot stays in charge: they read it, change the prompt or ask their own agent about it,
then run it or send it back with a reason. It replaces "hey, go do this in xyz repo" on Teams or Slack and the
copying and pasting that follows.

What it is and how it is built is in [docs/plan/design.md](docs/plan/design.md). The look is in
[design/](design/): `tokens.css`, the rail icons and `mockup.html` (open it in a browser). What was
done is in [docs/handoff.md](docs/handoff.md). How to run it is in [docs/guide.md](docs/guide.md).
The demo also runs as one Docker image: the `Dockerfile` at the root, checked by
`tools/docker-smoke.sh` and published by `.github/workflows/docker.yml` (the guide's "The demo,
with Docker").

## Rules

- **Visual record.** Every visual document the owner gives (a sketch, a screenshot, a marked-up
  image) is saved in `.docs/visual/` as `YYYY-MM-DD-<short-name>.<ext>` and added to
  [.docs/VISUAL_IMPROVEMENTS.md](.docs/VISUAL_IMPROVEMENTS.md) under a `## YYYY-MM-DD` heading, as
  the image alone: no text, only the date. Every visual improvement an agent makes is recorded in
  the same file under its date: a screenshot of the result, and nothing else unless one line is
  needed to say which screen it is. Never remove earlier entries or images.
- **The look is decided in `design/`.** Colours, shapes and type come from `design/tokens.css`;
  screens follow `design/mockup.html` and the owner's sketch. If a screen needs something the
  design does not have, add it in the same style and update the mock in the same commit.
  Two themes on one layout, `<html data-theme>`: dark, the default (a calm aubergine dark: thin
  lines, Space Grotesk headings, the spot and small pastels for state; `design/dark.css`), and light
  (the redesign); chosen in Settings, kept in `spot.theme`. The sticker look does not come back.
- **No extras.** Build what the design names. An icon replaces a word wherever the icon is clear
  alone; every icon-only control has a `title` and an `aria-label`. No onboarding tours, no themes
  beyond the two, no analytics.
- **Bins give back.** Whatever a person can put in a bin, they can restore from it with one press,
  to where it was. A new kind of bin comes with its Restore. One exception, the owner's: the GitHub
  extension's bin of comments marked Done, which a new comment empties.
- **The root README belongs to the owner.** Agents never edit it.
- **Node 24 on PATH:** `export PATH=/home/ash/.nvm/versions/node/v24.21.0/bin:$PATH`, then use
  pnpm (12.16.1) for everything.
- **Biome** does lint and formatting: `pnpm format` fixes, `pnpm lint` checks. No ESLint or
  Prettier.
- **Commit locally** on `main` when the checks pass. Stage files by name. **Never push.**
- When you finish a piece of work, add a short entry at the end of
  [docs/handoff.md](docs/handoff.md): what changed, how it was checked, what the next person
  should know. Don't edit earlier entries.
- Leave other projects on this machine alone: Jeeves uses ports 4300, 4310 and 54329; Munkee uses
  4400, 4410 and 54339.

## Checks

1. `pnpm check` (lint, type checks, unit tests).
2. `pnpm test:e2e` once the web app exists.
3. `pnpm --filter @spot/web build` once the web app exists.
4. For anything visible: look at the running app in a browser and try the change by mouse.
5. When the demo, its tools or the `Dockerfile` change: `docker build -t spot-demo .`, then
   `tools/docker-smoke.sh spot-demo`. Name every image and container of Spot's `spot-demo…`.

Unit tests and e2e tests need no network, no Docker and no real agent: they use the scripted
agent. Tests never touch `~/.spot` or `~/.spot-hub`: they set `SPOT_HOME` and `SPOT_HUB_HOME` to
temporary folders.

## Conventions

- pnpm workspace, TypeScript (strict), ESM everywhere. Workspace packages export their source
  directly; there is no build step for internal packages. Relative imports include the
  `.ts`/`.tsx` extension.
- Pin dependency versions exactly. Add a dependency only when the design names it or the work
  cannot be done sensibly without it; say why in the handoff entry.
- The UI uses plain CSS with the tokens. No component library, no CSS framework.
- Every action works by mouse alone. The cursor stays an arrow over things that can be pressed.
- The desk binds to `127.0.0.1` only, in the demo's image too, where a forwarder passes the two
  published ports on to it. Never put keys or tokens in the repository.
- The desk's HTTP API is the extension API: the web app uses nothing an extension could not use.
  When the API changes, [docs/extensions.md](docs/extensions.md) changes with it.
- What one person sends another is "a Spot" in every word a person reads, never "task"; names in
  the code and in the API keep `task`. `packages/core/src/no-task.test.ts` fails when the word comes
  back.

## Ports

| What | Port |
| --- | --- |
| Hub | 4500 |
| Desk | 4510 |
| Web dev server | 4520 |
| Demo: second desk | 4511 |
| Tests: hub, desks | 4501, 4512, 4513 |
| An agent's own demo | 4530, 4531, 4532 |
| The demo's image: Ash's and Bob's desks, published on the host's 127.0.0.1 (its hub's 4500 is not published) | 4510, 4511 |
