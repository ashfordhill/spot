# GitHub, in Spot

The comments on GitHub that concern you, read inside Spot, and the reviews asked of you. Open
GitHub from the menu (install it first in Settings, under Extensions).

## Connecting

Until it is connected, the page says "Connect GitHub" and offers the ways this machine has:

- **Use the GitHub CLI's sign-in.** Offered when the GitHub CLI is signed in here (`gh auth login`);
  it names the account. One press connects. Spot asks `gh auth token` for the token whenever it
  looks, and keeps none.
- **Sign in with GitHub.** GitHub's device sign-in. Offered once a client ID is set (below). Spot
  shows a code; open https://github.com/login/device, type it and agree. Spot connects by itself.
- **Paste a token.** A personal access token (classic) with the `repo` scope (and `read:org` to
  see an organisation's repositories). A token GitHub does not take is refused with GitHub's reason.

A token you paste, or the one the device sign-in gives, is kept in the extension's data folder
(`<SPOT_HOME>/extension-data/github/token`), readable by you alone (mode 0600). It is never sent to
the hub, written in a log line, or given to the page: the page only learns whether GitHub is
connected, as whom and how. The head shows your picture and login; "Disconnect" forgets the token
and the feed. If GitHub stops taking the token, the page goes back to "Connect GitHub" and says why.

In the demo (`pnpm demo`), the page starts on a made-up GitHub, said in the head; "Connect a real
account" leads to the same ways and switches that desk to your own account.

## Setting up "Sign in with GitHub"

The device sign-in needs the client ID of a GitHub OAuth app with the device flow switched on.
Make one once:

1. On GitHub: Settings → Developer settings → OAuth Apps → New OAuth App. Any name; the homepage
   and callback addresses can be `http://127.0.0.1:4510` (the device flow does not use them).
2. On the app's page, tick **Enable Device Flow** and save.
3. Copy its **Client ID** (no secret is needed).

Then give Spot the client ID, either way:

- for every person on this desk: start the desk with `SPOT_GITHUB_CLIENT_ID=<client id>`;
- or on the page: "Advanced", then "Client ID", then Save.

The desk's own (`SPOT_GITHUB_CLIENT_ID`) wins; the field then shows it and cannot be changed. The
sign-in asks for the scopes `repo` and `read:org`.

## What it shows

Two columns, as In has. **Comments**, in three groups that fold (folded ones stay folded):

- **On what I opened**: others' comments on a pull request or issue you opened;
- **Replies to my comments**: others' comments after yours, in a review thread or on what someone
  else opened;
- **Mentions of me**: a comment that names you with @.

A conversation (one review thread, or the comments on one pull request or issue) is in the first
group that holds, in that order: a mention first, then a reply, then what you opened. Your own
comments never make an item. Press an item to read it in place: a review thread shows its file,
its line and the last lines of its diff, then the comments, the earlier ones dimmer. The short link
(`shop-web#41`) opens the newest comment on GitHub. A new item has a small dot until you open it.
"Done" (a check) puts an item away here (nothing changes on GitHub) until someone writes in it
again; a thread resolved on GitHub goes by itself. **Review requests**: open pull requests that ask
for your review.

The gear opens the settings: **Repositories** ("All I can see", or "Only these", ticked from your
repositories, newest pushed first) and **Show comments by bots** (off at first).

## How it asks

Every minute while Spot runs, at once when the page opens, and on Refresh, it asks GitHub's GraphQL
API: four searches (`author:@me`, `commenter:@me`, `mentions:@me`, each since its last look, and
`is:open is:pr review-requested:@me`), then the comments of what changed, ten at a time. What it
learnt is kept, so the page fills at once.

Its limits: two weeks back; 50 conversations in a group; 50 review requests; the last 30 comments
of a conversation, the last 30 reviews and review threads of a pull request; 300 repositories in
the settings. When GitHub's limit is reached it waits until the time GitHub gives.

A comment's text is GitHub's own HTML, made safe before it is shown (`view/safe.js`): only the tags
of written text are kept, links open in a new tab, pictures come through the desk.
