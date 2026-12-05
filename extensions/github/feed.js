/*
 * The feed's rules (unit S28), pure: from what GitHub said (the pull requests and issues, as the
 * Details question answers them, and the heads of the review requests) to what the page draws.
 *
 * A conversation is one review thread, or the comments on one pull request or issue (its "talk":
 * the text it was opened with, its comments and the reviews that say something). It is in one group
 * only, the first of these that holds, and only for comments by others in the last two weeks:
 *
 *   mentions  a comment by someone else names me with @
 *   replies   a comment by someone else after one of mine, in a review thread or in the talk of a
 *             pull request or issue, whoever opened it (the text I opened one with is not a
 *             comment of mine: an answer to a comment is an answer to what I wrote in the talk)
 *
 * Since S37 there is no third group, "On what I opened" (the owner: "remove the 'On What I opened'
 * section"): a conversation whose only claim was that I opened its pull request or issue is in no
 * group, not counted and not in the bin.
 *
 * Those comments are the conversation's news. My own never make an item; a bot's only when bots
 * are shown. An item is new until it is opened (or I have answered on GitHub since). "Done" puts
 * it away here, in the bin (S37: `bin`, newest done first), until someone writes in it again; the
 * bin gives nothing back (the owner's one exception to "bins give back"), and what is older than
 * the feed reaches leaves it with the feed. A review thread resolved on GitHub goes as if done but
 * is not in the bin (that is GitHub's state, not something put away here), and comes back, saying
 * "resolved", if someone writes in it after.
 *
 * What can be written in it (unit S29): a review thread takes a reply where GitHub says I may
 * (`viewerCanReply`), and is resolved where it says I may (`viewerCanResolve`); a pull request's or
 * an issue's own comments have no threads, so what is written there is a new comment, unless the
 * conversation is locked. Only a review thread can be resolved.
 */

export const GROUPS = [
  { key: "replies", name: "Replies to my comments" },
  { key: "mentions", name: "Mentions of me" },
];

/** How far back the feed reaches. */
export const WINDOW_MS = 14 * 24 * 60 * 60 * 1000;
/** Conversations in a group, at most. */
export const PER_GROUP = 50;
/** Review requests, at most. */
export const REQUESTS = 50;
/** Comments a conversation holds, at most (the questions ask for the last 30). */
export const COMMENTS = 30;
/** The lines of a review thread's diff that are shown. */
export const HUNK_LINES = 4;
/** Earlier comments shown before a conversation's news, for context. */
export const BEFORE = 3;

const same = (a, b) => String(a ?? "").toLowerCase() === String(b ?? "").toLowerCase();

/** A bot: GitHub says so, or its login ends in "[bot]". */
export const isBot = (author) =>
  author?.__typename === "Bot" || /\[bot\]$/i.test(String(author?.login ?? ""));

/** Does this comment, as GitHub draws it, name `login` with @ (GitHub's user-mention link)? */
export function namesMe(html, login) {
  if (!login) return false;
  const escaped = String(login).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const link = new RegExp(
    `<a\\b[^>]*\\bclass="[^"]*\\buser-mention\\b[^"]*"[^>]*>\\s*@${escaped}\\s*</a>`,
    "i",
  );
  return link.test(String(html ?? ""));
}

/** "open", "merged" or "closed". */
export function stateOf(node) {
  if (node.merged || node.state === "MERGED") return "merged";
  return node.state === "CLOSED" ? "closed" : "open";
}

/** GitHub's reasons for a lock, in words. */
const LOCK_WORDS = {
  OFF_TOPIC: "off topic",
  RESOLVED: "resolved",
  SPAM: "spam",
  TOO_HEATED: "too heated",
};

/** Why nothing can be written in a conversation, in one line; null when something can. */
export function replyRefusal(conversation) {
  const { head, thread } = conversation;
  if (head.locked) {
    const why = LOCK_WORDS[head.lockReason] ?? null;
    return `Locked on GitHub${why ? ` as ${why}` : ""}: it takes no new comments.`;
  }
  if (thread && !thread.canReply) return "GitHub does not let you reply in this thread.";
  return null;
}

/** The last `n` lines of a diff's hunk, its "@@" line left out. */
export function hunkLines(hunk, n = HUNK_LINES) {
  return String(hunk ?? "")
    .split("\n")
    .filter((line) => !line.startsWith("@@"))
    .slice(-n);
}

const comment = (c, extra = {}) => ({
  id: c.id,
  author: {
    login: c.author?.login ?? "ghost",
    avatarUrl: c.author?.avatarUrl ?? null,
    bot: isBot(c.author),
  },
  html: c.bodyHTML ?? "",
  at: c.createdAt ?? c.submittedAt,
  url: c.url ?? null,
  ...extra,
});

const byTime = (a, b) => String(a.at).localeCompare(String(b.at));

/** A pull request's or an issue's conversations: its talk, then each review thread. */
export function conversationsOf(node) {
  const type = node.__typename === "PullRequest" ? "pr" : "issue";
  const head = {
    nodeId: node.id,
    type,
    number: node.number,
    title: node.title,
    url: node.url,
    state: stateOf(node),
    repo: node.repository?.nameWithOwner ?? "",
    author: node.author?.login ?? "ghost",
    locked: Boolean(node.locked),
    lockReason: node.activeLockReason ?? null,
  };
  const talk = [];
  if (node.bodyHTML) {
    talk.push(
      comment(
        {
          id: `${node.id}:opening`,
          author: node.author,
          bodyHTML: node.bodyHTML,
          createdAt: node.createdAt,
          url: node.url,
        },
        { opening: true },
      ),
    );
  }
  for (const c of node.comments?.nodes ?? []) if (c) talk.push(comment(c));
  for (const review of node.reviews?.nodes ?? []) {
    // A review says something in the talk only with words of its own; its lines are its threads.
    if (review?.bodyHTML) talk.push(comment(review, { review: review.state ?? null }));
  }
  talk.sort(byTime);
  const out = [{ id: `talk:${node.id}`, kind: "talk", head, thread: null, comments: talk }];
  for (const thread of node.reviewThreads?.nodes ?? []) {
    if (!thread) continue;
    const comments = (thread.comments?.nodes ?? []).filter(Boolean).map((c) => comment(c));
    comments.sort(byTime);
    out.push({
      id: thread.id,
      kind: "thread",
      head,
      thread: {
        path: thread.path ?? "",
        line: thread.line ?? thread.originalLine ?? null,
        hunk: hunkLines(thread.comments?.nodes?.find(Boolean)?.diffHunk),
        resolved: Boolean(thread.isResolved),
        outdated: Boolean(thread.isOutdated),
        canReply: Boolean(thread.viewerCanReply),
        canResolve: Boolean(thread.viewerCanResolve),
      },
      comments,
    });
  }
  return out;
}

/**
 * The group a conversation is in, and its news; null when it is in none.
 * `since`: an ISO time; comments before it do not count.
 */
export function placeOf(conversation, me, { bots = false, since = "" } = {}) {
  const others = conversation.comments.filter(
    (c) => !same(c.author.login, me) && (bots || !c.author.bot) && String(c.at) >= since,
  );
  if (others.length === 0) return null;
  const named = others.filter((c) => namesMe(c.html, me));
  if (named.length > 0) return { group: "mentions", news: named };
  // What I wrote: my comments and reviews, not the text I opened it with.
  const mine = conversation.comments.filter((c) => same(c.author.login, me) && !c.opening);
  if (mine.length > 0) {
    const first = String(mine[0].at);
    const after = others.filter((c) => String(c.at) > first);
    if (after.length > 0) return { group: "replies", news: after };
  }
  // That I opened it is no claim of its own (S37).
  return null;
}

const shortName = (repo) => String(repo).split("/").pop() ?? "";

/**
 * A line of the bin (S37): the conversation's mark (pull request or issue, as its state draws it),
 * its title, the repository and number (`ref`; a review thread's file too, as its row in the feed
 * names it), and when Done was pressed (null for a mark kept before S37). A line to read: nothing
 * on it is pressed, and nothing gives it back.
 */
function binned(conversation, mark, at) {
  const { head } = conversation;
  return {
    id: conversation.id,
    kind: conversation.kind,
    type: head.type,
    state: head.state,
    title: head.title,
    repo: shortName(head.repo),
    full: head.repo,
    number: head.number,
    ref: `${shortName(head.repo)}#${head.number}`,
    file: conversation.thread?.path ?? null,
    at,
    doneAt: typeof mark.doneAt === "string" ? mark.doneAt : null,
  };
}

/** Is this repository in the choice ("all", or a list of `owner/name`)? */
export const chosen = (repos, repo) =>
  repos === "all" || !Array.isArray(repos) || repos.some((one) => same(one, repo));

/**
 * What the page draws. `kept`: `{ nodes: { [id]: node }, requests: head[] }`; `marks`: `{ [item id]:
 * { seen?, done?, doneAt?, resolved? } }` (`done`: the newest comment's time when Done was pressed;
 * `doneAt`, S37: when it was pressed, which a mark kept before S37 does not have). Returns `{ view,
 * marks }`: the marks with what this look learnt (a thread found resolved), to be kept. `view.bin`
 * (S37) is what Done put away and nobody has written in since: a line each to read.
 */
export function buildFeed({
  kept,
  me,
  settings = { repos: "all", bots: false },
  marks = {},
  now = Date.now(),
  picture = (url) => url,
}) {
  const since = new Date(now - WINDOW_MS).toISOString();
  const next = structuredClone(marks);
  const groups = Object.fromEntries(GROUPS.map((group) => [group.key, []]));
  const bin = [];
  /** Every conversation kept: what was done with any other is forgotten. */
  const known = new Set();

  for (const node of Object.values(kept?.nodes ?? {})) {
    const inChoice = chosen(settings.repos, node.repository?.nameWithOwner ?? "");
    for (const conversation of conversationsOf(node)) {
      known.add(conversation.id);
      if (!inChoice) continue;
      const place = placeOf(conversation, me, { bots: settings.bots, since });
      if (!place) continue;
      const newest = place.news[place.news.length - 1];
      const at = String(newest.at);
      const mark = next[conversation.id] ?? {};
      const thread = conversation.thread;
      // Resolved on GitHub: put away as if done, until someone writes in it after.
      if (thread?.resolved) {
        if (mark.resolved === undefined) mark.resolved = at;
        next[conversation.id] = mark;
        if (at <= mark.resolved) continue;
      } else if (mark.resolved !== undefined) {
        delete mark.resolved;
        next[conversation.id] = mark;
      }
      if (mark.done !== undefined && at <= mark.done) {
        bin.push(binned(conversation, mark, at));
        continue;
      }
      const mineLast = conversation.comments.filter((c) => same(c.author.login, me)).at(-1);
      const seen = [mark.seen ?? "", mineLast ? String(mineLast.at) : ""].sort().at(-1) ?? "";
      const news = new Set(place.news.map((c) => c.id));
      const firstNews = conversation.comments.findIndex((c) => news.has(c.id));
      const from = Math.max(0, firstNews - BEFORE);
      const shown = conversation.comments.slice(from);
      const refusal = replyRefusal(conversation);
      groups[place.group].push({
        id: conversation.id,
        group: place.group,
        kind: conversation.kind,
        type: conversation.head.type,
        title: conversation.head.title,
        repo: shortName(conversation.head.repo),
        full: conversation.head.repo,
        number: conversation.head.number,
        state: conversation.head.state,
        link: {
          text: `${shortName(conversation.head.repo)}#${conversation.head.number}`,
          url: newest.url ?? conversation.head.url,
        },
        at,
        new: at > seen,
        resolved: Boolean(thread?.resolved),
        outdated: Boolean(thread?.outdated),
        thread: thread ? { path: thread.path, line: thread.line, hunk: thread.hunk } : null,
        // S29: what a reply is here (a reply in the thread, or a new comment on the pull request or
        // issue), whether it can be written and why not; whether GitHub lets me resolve the thread.
        reply: {
          to: conversation.kind === "thread" ? "thread" : conversation.head.type,
          can: refusal === null,
          why: refusal,
        },
        canResolve: Boolean(thread?.canResolve) && !thread?.resolved,
        comments: shown.map((c, i) => ({
          id: c.id,
          author: {
            login: c.author.login,
            picture: picture(c.author.avatarUrl),
            bot: c.author.bot,
          },
          at: c.at,
          html: c.html,
          url: c.url,
          news: news.has(c.id),
          // Before the news, for context (dimmer); what came after it (my reply) is not.
          earlier: from + i < firstNews,
          mine: same(c.author.login, me),
          opening: Boolean(c.opening),
          review: c.review ?? null,
        })),
      });
    }
  }

  for (const id of Object.keys(next)) if (!known.has(id)) delete next[id];
  for (const key of Object.keys(groups)) {
    groups[key] = groups[key].sort((a, b) => b.at.localeCompare(a.at)).slice(0, PER_GROUP);
  }
  const requests = (kept?.requests ?? [])
    .filter((head) => chosen(settings.repos, head.repository?.nameWithOwner ?? ""))
    .map((head) => ({
      id: head.id,
      title: head.title,
      repo: shortName(head.repository?.nameWithOwner ?? ""),
      full: head.repository?.nameWithOwner ?? "",
      number: head.number,
      state: stateOf(head),
      link: {
        text: `${shortName(head.repository?.nameWithOwner ?? "")}#${head.number}`,
        url: head.url,
      },
      by: {
        login: head.author?.login ?? "ghost",
        picture: picture(head.author?.avatarUrl ?? null),
      },
      at: head.createdAt,
    }))
    .sort((a, b) => String(b.at).localeCompare(String(a.at)))
    .slice(0, REQUESTS);

  bin.sort(
    (a, b) =>
      String(b.doneAt ?? "").localeCompare(String(a.doneAt ?? "")) || b.at.localeCompare(a.at),
  );

  const count = Object.values(groups).reduce(
    (sum, items) => sum + items.filter((item) => item.new).length,
    0,
  );
  return {
    view: {
      groups: GROUPS.map((group) => ({ ...group, items: groups[group.key] })),
      requests,
      count,
      bin,
    },
    marks: next,
  };
}

/**
 * The search for each part of the feed: `<base> updated:>=<since>`, and the repositories chosen.
 * `mine` (what I opened) is no group of its own since S37, but a reply to my comment in a review
 * thread on my own pull request may be found by it alone (docs/follow-ups.md, 137).
 */
export const SEARCHES = { mine: "author:@me", wrote: "commenter:@me", mentions: "mentions:@me" };
export const REQUESTED = "is:open is:pr review-requested:@me";

/** GitHub keeps a search to 256 characters: the repositories are named in it only when they fit. */
export function withRepos(query, repos) {
  if (!Array.isArray(repos) || repos.length === 0) return query;
  const named = `${query} ${repos.map((repo) => `repo:${repo}`).join(" ")}`;
  return named.length <= 256 ? named : query;
}

/** The time a search asks from: the last look less ten minutes, else two weeks back. */
export function sinceOf(lookedAt, now) {
  const from = lookedAt ? Date.parse(lookedAt) - 10 * 60 * 1000 : now - WINDOW_MS;
  return new Date(Math.max(from, now - WINDOW_MS)).toISOString().replace(/\.\d{3}Z$/, "Z");
}

/** Forgets what is older than the window: kept small. */
export function prune(kept, now) {
  const since = new Date(now - WINDOW_MS).toISOString();
  const nodes = Object.fromEntries(
    Object.entries(kept.nodes ?? {}).filter(([, node]) => String(node.updatedAt) >= since),
  );
  return { ...kept, nodes };
}
