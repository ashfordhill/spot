# GitHub, in Spot

The comments on GitHub that concern you, read and answered inside Spot, and the reviews asked of
you. Open GitHub from the menu (install it first in Settings, under Extensions).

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

Two columns, as In has. **Comments**, in two groups that fold (folded ones stay folded):

- **Replies to my comments**: others' comments after yours, in a review thread or on a pull
  request or issue, whoever opened it;
- **Mentions of me**: a comment that names you with @.

A conversation (one review thread, or the comments on one pull request or issue) is in the first
group that holds: a mention first, then a reply. Your own comments never make an item, and the
text you opened a pull request or issue with is not a comment of yours. That you opened it is not
enough by itself: a comment on your pull request that neither answers a comment of yours nor names
you is not shown (there was a group "On what I opened" until the owner took it away, 2026-12-05).
Press an item to read it in place: a review thread shows its file, its line and the last lines of
its diff, then the comments, the earlier ones dimmer. The short link (`shop-web#41`) opens the
newest comment on GitHub. A new item has a small dot until you open it. "Done" (a check) moves an
item to the bin (below); a thread resolved on GitHub goes by itself. **Review requests**: open pull
requests that ask for your review.

### The bin

The bin in the head, before Refresh, holds what you pressed Done on, with its count (its title says
"The bin: 3 conversations done"). It opens the box "Done": each conversation's mark (pull request
or issue), its title, the repository and number, and when you put it away, newest first. A line is
only read: it is not pressed and has no Restore. This is the one bin in Spot that does not give
back, by the owner's word ("no restoration though"): a conversation leaves the bin when someone
writes in it again (it is then in the feed, new) or when it is older than the feed reaches (two
weeks). A thread resolved on GitHub is not in it: that is GitHub's state, not something you put
away.

## Replying, resolving, mentioning

An open conversation ends with a field and a row of buttons. What each does on GitHub, as you,
only when you press it:

- **Send** (or Ctrl+Enter) posts what you wrote, as you wrote it (GitHub's own markup; there is no
  preview). In a review thread the field says "Reply in this thread": the words become a reply in
  that thread (GitHub's `addPullRequestReviewThreadReply`). On a pull request's or an issue's own
  comments it says "Comment on this pull request" (or "issue"): those comments have no threads, so
  the words become a new comment on the pull request or issue (`addComment`). The comment GitHub
  made shows at once and the item counts as read. If GitHub does not take it, the words stay in the
  field and one line under it says GitHub's reason.
- **@**, or typing `@`, opens a small list of the people who can be named in that repository
  (`mentionableUsers`), narrowed as you type. Pick one with the mouse, or with the arrows and Enter:
  it writes `@login`, and GitHub tells that person when the comment is posted. Escape closes the
  list. If GitHub cannot be asked, the list does not open.
- **Resolve** resolves the review thread on GitHub (`resolveReviewThread`) and it leaves the feed.
  It shows only on a review thread GitHub lets you resolve: only a review thread can be resolved.
- **Done** (the check in the item's row) changes nothing on GitHub: it moves the item to the bin
  until someone writes in it again.

Where GitHub takes no reply (a locked conversation, or a thread you may not reply in), the field
and its buttons are off and one dim line says why, for instance "Locked on GitHub as resolved: it
takes no new comments."

The token needs the `repo` scope to write (the CLI's sign-in and the device sign-in have it). In the
demo the made-up GitHub takes the same three writes and keeps a record of them in
`<SPOT_HOME>/extension-data/github/made-up-sent.json`; nothing goes to github.com. To see someone
else write (a conversation in the bin coming back, say), add a comment by one of its people to
`made-up-incoming.json` there, a list of `{ "by": "priya", "on": "<a pull request's, an issue's or
a review thread's id>", "html": "<p>…</p>" }`: each new one is written in the next time it is
asked.

The gear opens the settings: **Repositories** ("All I can see", or "Only these", ticked from your
repositories, newest pushed first) and **Show comments by bots** (off at first).

## How it asks

Every minute while Spot runs, at once when the page opens, and on Refresh, it asks GitHub's GraphQL
API: four searches (`author:@me`, `commenter:@me`, `mentions:@me`, each since its last look, and
`is:open is:pr review-requested:@me`), then the comments of what changed, ten at a time. What you
opened is asked for still: a reply in a review thread on your own pull request may be found by it
alone. What it
learnt is kept, so the page fills at once. It writes to GitHub only when you press Send or
Resolve, one call for each press; the list of people to mention is asked as you type, a moment
after the last key.

Its limits: two weeks back; 50 conversations in a group; 50 review requests; the last 30 comments
of a conversation, the last 30 reviews and review threads of a pull request; 300 repositories in
the settings. When GitHub's limit is reached it waits until the time GitHub gives.

A comment's text is GitHub's own HTML, made safe before it is shown (`view/safe.js`): only the tags
of written text are kept, links open in a new tab, pictures come through the desk.
