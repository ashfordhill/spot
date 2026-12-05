import { describe, expect, it } from "vitest";
import {
  buildFeed,
  GROUPS,
  hunkLines,
  isBot,
  namesMe,
  PER_GROUP,
  prune,
  sinceOf,
  WINDOW_MS,
  withRepos,
} from "./feed.js";

/*
 * The feed's rules (feed.js): which group a conversation is in, what is new, Done and the bin, a
 * resolved thread, the count. The pull requests and issues are written here in GitHub's shapes,
 * small.
 */

const NOW = Date.parse("2026-12-05T12:00:00Z");
const ago = (minutes) => new Date(NOW - minutes * 60_000).toISOString();
const person = (login, bot = false) => ({
  login,
  avatarUrl: `https://avatars.githubusercontent.com/${login}`,
  __typename: bot ? "Bot" : "User",
});
const mention = (login) =>
  `<a class="user-mention notranslate" href="https://github.com/${login}">@${login}</a>`;

let serial = 0;
const comment = (by, minutes, html = "<p>A word.</p>", extra = {}) => ({
  id: `c${++serial}`,
  author: person(by, by.endsWith("[bot]")),
  bodyHTML: html,
  createdAt: ago(minutes),
  url: `https://github.com/o/r/pull/1#issuecomment-${serial}`,
  ...extra,
});

/** A pull request (or, with `issue`, an issue) by `author`, in o/<repo>. */
function node(
  id,
  author,
  { repo = "shop", comments = [], threads = [], issue = false, state = "OPEN", body = "" } = {},
) {
  return {
    __typename: issue ? "Issue" : "PullRequest",
    id,
    number: Number(id.replace(/\D/g, "")) || 1,
    title: `Title of ${id}`,
    url: `https://github.com/o/${repo}/pull/1`,
    state,
    merged: state === "MERGED",
    createdAt: ago(60 * 24 * 3),
    updatedAt: ago(1),
    author: person(author),
    repository: { nameWithOwner: `o/${repo}` },
    bodyHTML: body,
    comments: { nodes: comments },
    ...(issue
      ? {}
      : {
          reviews: { nodes: [] },
          reviewThreads: {
            nodes: threads.map((t, i) => ({
              id: `${id}_t${i}`,
              isResolved: Boolean(t.resolved),
              isOutdated: false,
              path: "src/a.ts",
              line: 12,
              viewerCanReply: true,
              viewerCanResolve: true,
              comments: {
                nodes: t.comments.map((c, j) => ({
                  ...c,
                  diffHunk: "@@ -1,5 +1,6 @@\n a\n b\n-c\n+d\n+e\n f",
                  replyTo: j === 0 ? null : { id: t.comments[0].id },
                })),
              },
            })),
          },
        }),
  };
}

const feedOf = (nodes, more = {}) =>
  buildFeed({
    kept: { nodes: Object.fromEntries(nodes.map((n) => [n.id, n])), requests: more.requests ?? [] },
    me: "ash",
    now: NOW,
    ...more,
  });
const groupOf = (view, id) =>
  view.groups.find((g) => g.items.some((item) => item.id === id))?.key ?? null;

describe("the group a conversation is in", () => {
  it("is none when its only claim is that I opened it (S37): not shown, not counted, not in the bin", () => {
    const opened = [
      node("PR1", "ash", { body: "<p>The change.</p>", comments: [comment("bob", 30)] }),
      node("I2", "ash", { issue: true, body: "<p>It breaks.</p>", comments: [comment("mo", 20)] }),
      node("PR3", "ash", { threads: [{ comments: [comment("priya", 10)] }] }),
    ];
    const { view } = feedOf(opened);
    expect(view.groups.flatMap((g) => g.items)).toEqual([]);
    expect(view.count).toBe(0);
    // Done on it before S37 changes nothing: it is not in the bin either.
    const marks = { "talk:PR1": { done: ago(30), doneAt: ago(25) } };
    expect(feedOf(opened, { marks }).view.bin).toEqual([]);
  });

  it("still finds a reply to my comment, and a mention of me, on what I opened", () => {
    const { view } = feedOf([
      node("PR1", "ash", {
        body: "<p>The change.</p>",
        comments: [comment("ash", 50), comment("bob", 40)],
      }),
      node("I2", "ash", {
        issue: true,
        body: "<p>It breaks.</p>",
        comments: [comment("mo", 30, `<p>${mention("ash")} which build?</p>`)],
      }),
    ]);
    expect(groupOf(view, "talk:PR1")).toBe("replies");
    expect(groupOf(view, "I2")).toBe(null);
    expect(groupOf(view, "talk:I2")).toBe("mentions");
    expect(view.count).toBe(2);
  });

  it("does not take the text I opened it with for a comment of mine", () => {
    const { view } = feedOf([
      node("PR2", "ash", { body: "<p>The change.</p>", comments: [comment("bob", 40)] }),
    ]);
    expect(groupOf(view, "talk:PR2")).toBe(null);
  });

  it("is 'Replies to my comments' for others' comments after mine, on what someone else opened", () => {
    const { view } = feedOf([
      node("PR3", "bob", { comments: [comment("ash", 50), comment("bob", 40)] }),
      // Before my comment: not a reply.
      node("PR4", "bob", { comments: [comment("priya", 60), comment("ash", 50)] }),
    ]);
    expect(groupOf(view, "talk:PR3")).toBe("replies");
    expect(groupOf(view, "talk:PR4")).toBe(null);
  });

  it("is 'Replies to my comments' for a review thread I wrote in, even on my own pull request", () => {
    const { view } = feedOf([
      node("PR5", "ash", { threads: [{ comments: [comment("ash", 50), comment("priya", 10)] }] }),
    ]);
    expect(groupOf(view, "PR5_t0")).toBe("replies");
  });

  it("is 'Mentions of me' for a comment that names me, first of all three", () => {
    const { view } = feedOf([
      node("PR6", "ash", {
        comments: [comment("ash", 50), comment("bob", 10, `<p>${mention("ash")} look</p>`)],
      }),
      node("I7", "mo", {
        issue: true,
        comments: [comment("mo", 10, `<p>cc ${mention("ASH")}</p>`)],
      }),
    ]);
    expect(groupOf(view, "talk:PR6")).toBe("mentions");
    expect(groupOf(view, "talk:I7")).toBe("mentions");
  });

  it("is in one group only, and the groups come in their order", () => {
    const { view } = feedOf([
      node("PR8", "ash", {
        comments: [comment("ash", 50), comment("bob", 10, `<p>${mention("ash")}</p>`)],
      }),
    ]);
    expect(view.groups.map((g) => g.key)).toEqual(["replies", "mentions"]);
    expect(view.groups.map((g) => g.name)).toEqual(["Replies to my comments", "Mentions of me"]);
    expect(view.groups.flatMap((g) => g.items.map((item) => item.id))).toEqual(["talk:PR8"]);
    expect(GROUPS).toHaveLength(2);
  });

  it("never comes of my own comments, nor of comments older than two weeks", () => {
    const { view } = feedOf([
      node("PR9", "ash", { comments: [comment("ash", 5)] }),
      node("PR10", "ash", { comments: [comment("bob", WINDOW_MS / 60_000 + 10)] }),
    ]);
    expect(view.groups.flatMap((g) => g.items)).toEqual([]);
  });

  it("leaves bots out unless they are shown", () => {
    const nodes = [
      node("PR11", "ash", { comments: [comment("ash", 9), comment("shop-ci[bot]", 5)] }),
    ];
    expect(feedOf(nodes).view.groups.flatMap((g) => g.items)).toEqual([]);
    const shown = feedOf(nodes, { settings: { repos: "all", bots: true } }).view;
    expect(groupOf(shown, "talk:PR11")).toBe("replies");
    expect(shown.groups[0].items[0].comments.at(-1).author.bot).toBe(true);
    expect(isBot({ login: "renovate[bot]" })).toBe(true);
    expect(isBot({ login: "x", __typename: "Bot" })).toBe(true);
    expect(isBot({ login: "bob", __typename: "User" })).toBe(false);
  });

  it("holds the chosen repositories only", () => {
    const nodes = [
      node("PR12", "ash", { repo: "shop", comments: [comment("ash", 9), comment("bob", 5)] }),
      node("PR13", "ash", { repo: "billing", comments: [comment("ash", 9), comment("bob", 5)] }),
    ];
    const { view } = feedOf(nodes, { settings: { repos: ["O/Billing"], bots: false } });
    expect(view.groups.flatMap((g) => g.items.map((item) => item.id))).toEqual(["talk:PR13"]);
  });
});

describe("an item", () => {
  it("has its title, repository, state, a short link to the newest comment and its time", () => {
    const newest = comment("priya", 3);
    const { view } = feedOf([
      node("PR14", "ash", {
        repo: "billing",
        state: "MERGED",
        comments: [comment("ash", 12), comment("bob", 9), newest],
      }),
    ]);
    const [item] = view.groups[0].items;
    expect(item).toMatchObject({
      title: "Title of PR14",
      repo: "billing",
      full: "o/billing",
      state: "merged",
      type: "pr",
      at: newest.createdAt,
      link: { text: "billing#14", url: newest.url },
      new: true,
    });
    expect(item.comments.map((c) => c.author.login)).toEqual(["ash", "bob", "priya"]);
  });

  it("of a review thread shows its file, line and the last lines of its diff", () => {
    const { view } = feedOf([
      node("PR15", "ash", { threads: [{ comments: [comment("ash", 50), comment("priya", 10)] }] }),
    ]);
    const [item] = view.groups[0].items;
    expect(item.thread).toEqual({ path: "src/a.ts", line: 12, hunk: ["-c", "+d", "+e", " f"] });
    expect(hunkLines("@@ -1 +1 @@\n a\n+b", 4)).toEqual([" a", "+b"]);
  });

  it("shows up to three earlier comments for context, the news marked", () => {
    const old = [comment("bob", 100), ...[99, 98, 97, 96].map((m) => comment("ash", m))];
    const { view } = feedOf([node("PR16", "bob", { comments: [...old, comment("bob", 2)] })]);
    const [item] = view.groups[0].items;
    expect(item.comments.map((c) => [c.author.login, c.news, c.mine])).toEqual([
      ["ash", false, true],
      ["ash", false, true],
      ["ash", false, true],
      ["bob", true, false],
    ]);
  });

  it("comes newest first in each group, fifty at most", () => {
    const many = Array.from({ length: PER_GROUP + 5 }, (_, i) =>
      node(`PR${100 + i}`, "ash", { comments: [comment("ash", 2000), comment("bob", 1000 - i)] }),
    );
    const items = feedOf(many).view.groups[0].items;
    expect(items).toHaveLength(PER_GROUP);
    expect(items.map((item) => item.at)).toEqual(
      [...items.map((item) => item.at)].sort().reverse(),
    );
  });
});

describe("new, opened, done, coming back", () => {
  const first = node("PR20", "ash", { comments: [comment("ash", 40), comment("bob", 30)] });
  const later = { ...first, comments: { nodes: [...first.comments.nodes, comment("mo", 5)] } };

  it("is new until it is opened; the count is the new items", () => {
    let { view, marks } = feedOf([first]);
    expect(view.groups[0].items[0].new).toBe(true);
    expect(view.count).toBe(1);
    marks = { ...marks, "talk:PR20": { seen: view.groups[0].items[0].at } };
    ({ view } = feedOf([first], { marks }));
    expect(view.groups[0].items[0].new).toBe(false);
    expect(view.count).toBe(0);
    // Someone writes again: new again.
    ({ view } = feedOf([later], { marks }));
    expect(view.groups[0].items[0].new).toBe(true);
  });

  it("is not new when I answered on GitHub after it", () => {
    const answered = node("PR21", "ash", {
      comments: [comment("ash", 40), comment("bob", 30), comment("ash", 10)],
    });
    expect(feedOf([answered]).view.groups[0].items[0].new).toBe(false);
  });

  it("goes with Done, and comes back when someone writes in it again", () => {
    const { view } = feedOf([first]);
    const marks = { "talk:PR20": { done: view.groups[0].items[0].at } };
    expect(feedOf([first], { marks }).view.groups[0].items).toEqual([]);
    expect(feedOf([first], { marks }).view.count).toBe(0);
    expect(feedOf([later], { marks }).view.groups[0].items.map((i) => i.id)).toEqual(["talk:PR20"]);
  });

  it("leaves by itself when its thread is resolved, and comes back, resolved, when someone writes after", () => {
    const open = node("PR22", "ash", {
      threads: [{ comments: [comment("ash", 50), comment("bob", 20)] }],
    });
    let { view, marks } = feedOf([open]);
    expect(view.groups[0].items.map((i) => i.id)).toEqual(["PR22_t0"]);
    const thread = open.reviewThreads.nodes[0];
    const resolved = {
      ...open,
      reviewThreads: { nodes: [{ ...thread, isResolved: true }] },
    };
    ({ view, marks } = feedOf([resolved], { marks }));
    expect(view.groups[0].items).toEqual([]);
    // Resolved on GitHub is GitHub's state, not something put away here: not in the bin.
    expect(view.bin).toEqual([]);
    const writtenAfter = {
      ...resolved,
      reviewThreads: {
        nodes: [
          {
            ...thread,
            isResolved: true,
            comments: {
              nodes: [
                ...thread.comments.nodes,
                { ...comment("priya", 2), diffHunk: "", replyTo: null },
              ],
            },
          },
        ],
      },
    };
    ({ view } = feedOf([writtenAfter], { marks }));
    expect(view.groups[0].items.map((i) => [i.id, i.resolved])).toEqual([["PR22_t0", true]]);
  });

  it("forgets what was done with a conversation no longer kept", () => {
    const { marks } = feedOf([first], {
      marks: { "talk:gone": { done: ago(9) }, "talk:PR20": { seen: ago(40) } },
    });
    expect(Object.keys(marks)).toEqual(["talk:PR20"]);
  });
});

describe("the bin (S37): what Done put away, a line each to read", () => {
  const talk = node("PR50", "bob", {
    repo: "billing",
    state: "MERGED",
    comments: [comment("ash", 60), comment("bob", 50)],
  });
  const thread = node("PR51", "ash", {
    threads: [{ comments: [comment("ash", 45), comment("priya", 40)] }],
  });
  const issue = node("I52", "mo", {
    issue: true,
    comments: [comment("mo", 35, `<p>${mention("ash")} look</p>`)],
  });
  const done = (view, id, at) => ({
    done: view.groups.flatMap((g) => g.items).find((i) => i.id === id).at,
    doneAt: at,
  });

  it("holds what Done was pressed on: its mark, title, repository and number, file, and when", () => {
    const { view } = feedOf([talk, thread, issue]);
    const marks = { "talk:PR50": done(view, "talk:PR50", ago(20)) };
    const after = feedOf([talk, thread, issue], { marks }).view;
    expect(after.bin).toEqual([
      {
        id: "talk:PR50",
        kind: "talk",
        type: "pr",
        state: "merged",
        title: "Title of PR50",
        repo: "billing",
        full: "o/billing",
        number: 50,
        ref: "billing#50",
        file: null,
        at: ago(50),
        doneAt: ago(20),
      },
    ]);
    // Out of the feed, and out of its count.
    expect(after.groups.flatMap((g) => g.items.map((i) => i.id))).not.toContain("talk:PR50");
    expect(after.count).toBe(2);
    // Nothing on a line can be pressed or given back: the line has no address and no move.
    expect(Object.keys(after.bin[0])).not.toContain("link");
  });

  it("comes newest done first; a mark kept before S37 has no time and comes last", () => {
    const { view } = feedOf([talk, thread, issue]);
    const marks = {
      "talk:PR50": done(view, "talk:PR50", ago(20)),
      PR51_t0: done(view, "PR51_t0", ago(10)),
      "talk:I52": { done: done(view, "talk:I52").done },
    };
    const { bin } = feedOf([talk, thread, issue], { marks }).view;
    expect(bin.map((line) => [line.id, line.doneAt])).toEqual([
      ["PR51_t0", ago(10)],
      ["talk:PR50", ago(20)],
      ["talk:I52", null],
    ]);
    expect(bin[0]).toMatchObject({ kind: "thread", type: "pr", file: "src/a.ts" });
    expect(bin[2]).toMatchObject({ kind: "talk", type: "issue", ref: "shop#52" });
  });

  it("lets go of a conversation when someone writes in it again: it is in the feed, new", () => {
    const { view } = feedOf([talk]);
    const marks = { "talk:PR50": done(view, "talk:PR50", ago(20)) };
    expect(feedOf([talk], { marks }).view.bin.map((line) => line.id)).toEqual(["talk:PR50"]);
    const again = { ...talk, comments: { nodes: [...talk.comments.nodes, comment("priya", 5)] } };
    const after = feedOf([again], { marks }).view;
    expect(after.bin).toEqual([]);
    expect(after.groups[0].items.map((i) => [i.id, i.new])).toEqual([["talk:PR50", true]]);
  });

  it("lets go of what is older than the feed reaches (two weeks)", () => {
    const { view } = feedOf([talk]);
    const marks = { "talk:PR50": done(view, "talk:PR50", ago(20)) };
    const later = { now: NOW + WINDOW_MS };
    expect(feedOf([talk], { marks, ...later }).view.bin).toEqual([]);
  });

  it("holds only the repositories chosen, as the feed does", () => {
    const { view } = feedOf([talk]);
    const marks = { "talk:PR50": done(view, "talk:PR50", ago(20)) };
    const settings = { repos: ["o/shop"], bots: false };
    expect(feedOf([talk], { marks, settings }).view.bin).toEqual([]);
  });

  it("is empty with nothing done", () => {
    expect(feedOf([talk, thread, issue]).view.bin).toEqual([]);
  });
});

describe("review requests", () => {
  it("are their own column: title, repository, who opened it, when; never counted", () => {
    const head = {
      __typename: "PullRequest",
      id: "PR30",
      number: 30,
      title: "Round tax per line",
      url: "https://github.com/o/billing/pull/30",
      state: "OPEN",
      merged: false,
      createdAt: ago(60),
      author: person("priya"),
      repository: { nameWithOwner: "o/billing" },
    };
    const { view } = feedOf([], { requests: [head] });
    expect(view.requests).toEqual([
      {
        id: "PR30",
        title: "Round tax per line",
        repo: "billing",
        full: "o/billing",
        number: 30,
        state: "open",
        link: { text: "billing#30", url: "https://github.com/o/billing/pull/30" },
        by: { login: "priya", picture: "https://avatars.githubusercontent.com/priya" },
        at: ago(60),
      },
    ]);
    expect(view.count).toBe(0);
  });
});

describe("the searches", () => {
  it("know a mention by GitHub's own link, whatever the case", () => {
    expect(namesMe(`<p>${mention("Ash")} hi</p>`, "ash")).toBe(true);
    expect(namesMe("<p>@ash in words, not a link</p>", "ash")).toBe(false);
    expect(namesMe(`<p>${mention("ashley")}</p>`, "ash")).toBe(false);
  });

  it("name the chosen repositories when they fit in GitHub's 256 characters", () => {
    expect(withRepos("author:@me", "all")).toBe("author:@me");
    expect(withRepos("author:@me", ["o/a", "o/b"])).toBe("author:@me repo:o/a repo:o/b");
    const many = Array.from({ length: 40 }, (_, i) => `owner/repository-${i}`);
    expect(withRepos("author:@me", many)).toBe("author:@me");
  });

  it("look two weeks back at first, then from the last look less ten minutes", () => {
    expect(sinceOf(null, NOW)).toBe("2026-11-21T12:00:00Z");
    expect(sinceOf("2026-12-05T11:00:00.000Z", NOW)).toBe("2026-12-05T10:50:00Z");
    // Never more than two weeks back.
    expect(sinceOf("2026-01-01T00:00:00Z", NOW)).toBe("2026-11-21T12:00:00Z");
  });

  it("forget what was last written to more than two weeks ago", () => {
    const fresh = node("PR40", "ash");
    const stale = { ...node("PR41", "ash"), updatedAt: ago(WINDOW_MS / 60_000 + 1) };
    const kept = prune({ nodes: { PR40: fresh, PR41: stale }, requests: [] }, NOW);
    expect(Object.keys(kept.nodes)).toEqual(["PR40"]);
  });
});
