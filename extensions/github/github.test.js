import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildFeed } from "./feed.js";
import {
  ACCESS_TOKEN,
  BODY_MAX,
  DEVICE_CODE,
  GRAPHQL,
  gitHub,
  limitOf,
  QUESTIONS,
  SCOPES,
  Trouble,
} from "./github.js";
import { MADE_UP_TOKEN, madeUpFetch, madeUpMe, madeUpWorld, timeAt } from "./made-up.js";

/*
 * Every call to GitHub (github.js), with a `fetch` of the test's own, and the made-up GitHub that
 * answers in its place (made-up.js). Nothing reaches the network.
 */

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** A fetch that answers from `answers` in turn and notes what it was asked. */
function scripted(...answers) {
  const asked = [];
  const fetch = async (url, init = {}) => {
    asked.push({
      url: String(url),
      method: init.method ?? "GET",
      headers: new Headers(init.headers),
      body: init.body === undefined ? null : String(init.body),
    });
    const next = answers.shift();
    if (next instanceof Error) throw next;
    return typeof next === "function" ? next(url, init) : next;
  };
  return { fetch, asked };
}

const refusalOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("It did not refuse.");
};

describe("asking GitHub's API", () => {
  it("asks who the token belongs to: one POST to api.github.com/graphql, the token as bearer", async () => {
    const { fetch, asked } = scripted(
      json(200, {
        data: {
          viewer: { login: "someone", avatarUrl: "https://avatars.githubusercontent.com/u/1" },
        },
      }),
    );
    expect(await gitHub(fetch).viewer("t0ken")).toEqual({
      login: "someone",
      avatarUrl: "https://avatars.githubusercontent.com/u/1",
    });
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe("https://api.github.com/graphql");
    expect(asked[0].method).toBe("POST");
    expect(asked[0].headers.get("authorization")).toBe("bearer t0ken");
    expect(JSON.parse(asked[0].body).query).toBe(QUESTIONS.Viewer);
  });

  it("says a token GitHub does not take is refused, in GitHub's words", async () => {
    const { fetch } = scripted(json(401, { message: "Bad credentials" }));
    const error = await refusalOf(gitHub(fetch).viewer("wrong"));
    expect(error).toBeInstanceOf(Trouble);
    expect(error.kind).toBe("refused");
    expect(error.message).toBe("Bad credentials");
  });

  it("says GitHub did not answer when it cannot be reached or fails", async () => {
    for (const answer of [new TypeError("fetch failed"), json(502, {}), new Response("<html>")]) {
      const error = await refusalOf(gitHub(scripted(answer).fetch).viewer("t"));
      expect(error.kind).toBe("away");
    }
  });

  it("reads GitHub's limit: the reset time, retry-after, or a RATE_LIMITED answer", async () => {
    const now = 1_000_000;
    const reset = json(
      403,
      { message: "API rate limit exceeded" },
      {
        "x-ratelimit-remaining": "0",
        "x-ratelimit-reset": "2000",
      },
    );
    let error = await refusalOf(gitHub(scripted(reset).fetch, { now: () => now }).viewer("t"));
    expect([error.kind, error.until]).toEqual(["limit", 2_000_000]);

    const retry = json(429, { message: "secondary rate limit" }, { "retry-after": "30" });
    error = await refusalOf(gitHub(scripted(retry).fetch, { now: () => now }).viewer("t"));
    expect([error.kind, error.until]).toEqual(["limit", now + 30_000]);

    const graphql = json(200, {
      errors: [{ type: "RATE_LIMITED", message: "API rate limit exceeded" }],
    });
    error = await refusalOf(gitHub(scripted(graphql).fetch, { now: () => now }).viewer("t"));
    expect([error.kind, error.until]).toEqual(["limit", now + 60_000]);

    // A 403 that is no limit is GitHub's own refusal, in its words.
    const forbidden = json(403, { message: "Resource not accessible by integration" });
    error = await refusalOf(gitHub(scripted(forbidden).fetch).viewer("t"));
    expect([error.kind, error.message]).toEqual(["said", "Resource not accessible by integration"]);
    expect(limitOf(forbidden, now)).toBeNull();
  });

  it("follows a search's pages, up to the most it is asked for", async () => {
    const page = (ids, next) =>
      json(200, {
        data: {
          search: {
            pageInfo: { hasNextPage: next !== null, endCursor: next },
            nodes: ids.map((id) => ({ id, __typename: "Issue" })),
          },
        },
      });
    const { fetch, asked } = scripted(
      page(["a", "b"], "c1"),
      page(["c", "d"], "c2"),
      page(["e"], null),
    );
    const found = await gitHub(fetch).search("t", "mentions:@me", 3);
    expect(found.map((one) => one.id)).toEqual(["a", "b", "c"]);
    expect(asked.map((one) => JSON.parse(one.body).variables)).toEqual([
      { q: "mentions:@me", after: null },
      { q: "mentions:@me", after: "c1" },
    ]);
  });

  it("asks for details ten at a time, and uses a partial answer for what it holds", async () => {
    const ids = Array.from({ length: 12 }, (_, i) => `n${i}`);
    const { fetch, asked } = scripted(
      json(200, { data: { nodes: ids.slice(0, 10).map((id) => ({ id })) } }),
      json(200, {
        data: { nodes: [{ id: "n10" }, null] },
        errors: [
          { type: "NOT_FOUND", message: "Could not resolve to a node with the global id of 'n11'" },
        ],
      }),
    );
    const found = await gitHub(fetch).details("t", ids);
    expect(found.map((one) => one.id)).toEqual(ids.slice(0, 11));
    expect(asked.map((one) => JSON.parse(one.body).variables.ids.length)).toEqual([10, 2]);
  });

  it("asks only github.com: the API, the device sign-in, and GitHub's pictures", async () => {
    const { fetch, asked } = scripted(
      json(200, { data: { viewer: { login: "x", avatarUrl: null } } }),
      json(200, {
        device_code: "d",
        user_code: "U",
        verification_uri: "https://github.com/login/device",
        expires_in: 900,
        interval: 5,
      }),
      json(200, { error: "authorization_pending" }),
      new Response(new Uint8Array([137, 80]), { headers: { "content-type": "image/png" } }),
    );
    const hub = gitHub(fetch);
    await hub.viewer("t");
    await hub.deviceCode("client");
    await hub.deviceToken("client", "d");
    await hub.picture("https://avatars.githubusercontent.com/u/1?v=4");
    expect(asked.map((one) => new URL(one.url).hostname)).toEqual([
      "api.github.com",
      "github.com",
      "github.com",
      "avatars.githubusercontent.com",
    ]);
  });

  it("gives a picture only from GitHub's hosts, over https, and only an image", async () => {
    const hub = gitHub(scripted().fetch);
    for (const url of [
      "http://avatars.githubusercontent.com/u/1",
      "https://example.com/a.png",
      "https://githubusercontent.com.example.com/a.png",
      "javascript:alert(1)",
      "not an address",
    ]) {
      expect((await refusalOf(hub.picture(url))).kind, url).toBe("said");
    }
    const html = scripted(new Response("<script>", { headers: { "content-type": "text/html" } }));
    expect((await refusalOf(gitHub(html.fetch).picture("https://github.com/x.png"))).message).toBe(
      "That is not a picture.",
    );
  });
});

describe("the device sign-in", () => {
  it("asks for a code with the client ID and the scopes, as JSON", async () => {
    const { fetch, asked } = scripted(
      json(200, {
        device_code: "dev-123",
        user_code: "WDJB-MJHT",
        verification_uri: "https://github.com/login/device",
        expires_in: 899,
        interval: 5,
      }),
    );
    expect(await gitHub(fetch).deviceCode("Iv1.abc")).toEqual({
      deviceCode: "dev-123",
      userCode: "WDJB-MJHT",
      verificationUri: "https://github.com/login/device",
      expiresIn: 899,
      interval: 5,
    });
    expect(asked[0].url).toBe(DEVICE_CODE);
    expect(asked[0].method).toBe("POST");
    expect(asked[0].headers.get("accept")).toBe("application/json");
    expect(Object.fromEntries(new URLSearchParams(asked[0].body))).toEqual({
      client_id: "Iv1.abc",
      scope: SCOPES,
    });
    expect(SCOPES).toBe("repo read:org");
  });

  it("reads GitHub's four answers while it waits: pending, slow down, expired, denied; then the token", async () => {
    const { fetch, asked } = scripted(
      json(200, { error: "authorization_pending" }),
      json(200, { error: "slow_down", interval: 10 }),
      json(200, { error: "expired_token" }),
      json(200, { error: "access_denied" }),
      json(200, { access_token: "gho_new", token_type: "bearer", scope: "repo,read:org" }),
    );
    const hub = gitHub(fetch);
    expect(await hub.deviceToken("Iv1.abc", "dev-123")).toEqual({ wait: "pending" });
    expect(await hub.deviceToken("Iv1.abc", "dev-123")).toEqual({ wait: "slower", interval: 10 });
    let error = await refusalOf(hub.deviceToken("Iv1.abc", "dev-123"));
    expect([error.kind, error.message]).toEqual([
      "ended",
      "The code ran out before it was used. Start again.",
    ]);
    error = await refusalOf(hub.deviceToken("Iv1.abc", "dev-123"));
    expect([error.kind, error.message]).toEqual([
      "ended",
      "The sign-in was turned down on GitHub.",
    ]);
    expect(await hub.deviceToken("Iv1.abc", "dev-123")).toEqual({ token: "gho_new" });
    expect(asked[0].url).toBe(ACCESS_TOKEN);
    expect(Object.fromEntries(new URLSearchParams(asked[0].body))).toEqual({
      client_id: "Iv1.abc",
      device_code: "dev-123",
      grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    });
  });
});

describe("the made-up GitHub", () => {
  const anchor = Date.parse("2026-12-05T12:00:00Z");

  it("answers every question the real one is asked, by its name", async () => {
    const fetch = madeUpFetch(anchor);
    const VARIABLES = {
      Heads: { q: "author:@me" },
      Details: { ids: ["I_feed_7"] },
      Reply: { thread: "PR_shopweb_39_thread_1", body: "Thanks." },
      Comment: { subject: "I_feed_7", body: "Thanks." },
      Resolve: { thread: "PR_shopweb_41_thread_1" },
      Mentionable: { owner: "shop", name: "billing", q: "" },
    };
    for (const [name, query] of Object.entries(QUESTIONS)) {
      const variables = VARIABLES[name] ?? {};
      const res = await fetch(GRAPHQL, {
        method: "POST",
        headers: { authorization: `bearer ${MADE_UP_TOKEN}` },
        body: JSON.stringify({ query, variables }),
      });
      const body = await res.json();
      expect(body.errors, name).toBeUndefined();
      expect(body.data, name).toBeTruthy();
    }
    // Through github.js, as the feed asks.
    const hub = gitHub(fetch);
    expect(await hub.viewer(MADE_UP_TOKEN)).toMatchObject({ login: "ash" });
    expect((await hub.repositories(MADE_UP_TOKEN)).map((repo) => repo.name)).toContain(
      "shop/billing",
    );
    expect((await hub.search(MADE_UP_TOKEN, "is:open is:pr review-requested:@me")).length).toBe(2);
    expect(
      (await hub.details(MADE_UP_TOKEN, ["PR_shopweb_41"]))[0].reviewThreads.nodes.length,
    ).toBe(2);
  });

  it("refuses any other token, as GitHub does", async () => {
    const error = await refusalOf(gitHub(madeUpFetch(anchor)).viewer("ghp_wrong"));
    expect([error.kind, error.message]).toEqual(["refused", "Bad credentials"]);
  });

  it("signs in by the device flow: a code, one wait, then its token", async () => {
    const hub = gitHub(madeUpFetch(anchor));
    const code = await hub.deviceCode("made-up-client");
    expect(code.userCode).toBe("SPOT-2026");
    expect(await hub.deviceToken("made-up-client", code.deviceCode)).toEqual({ wait: "pending" });
    expect(await hub.deviceToken("made-up-client", code.deviceCode)).toEqual({
      token: MADE_UP_TOKEN,
    });
  });

  it("reads a search as GitHub does: each qualifier, the time, the repositories", () => {
    const world = madeUpWorld(anchor);
    const ids = (q) =>
      world
        .search(q)
        .map((one) => one.node.id)
        .sort();
    expect(ids("is:open is:pr review-requested:@me")).toEqual(["PR_billing_20", "PR_shopweb_39"]);
    expect(ids("author:@me repo:shop/billing")).toEqual(["PR_billing_18"]);
    // Nothing written in the last minute.
    expect(ids(`mentions:@me updated:>=${new Date(anchor + 60_000).toISOString()}`)).toEqual([]);
  });

  it("holds what the demo shows: its people and repositories, and every case of the feed", () => {
    const world = madeUpWorld(anchor);
    const nodes = Object.fromEntries(world.nodes.map(({ node }) => [node.id, node]));
    const people = new Set(
      world.nodes.flatMap(({ node }) => [
        node.author.login,
        ...node.comments.nodes.map((c) => c.author.login),
        ...(node.reviewThreads?.nodes ?? []).flatMap((t) =>
          t.comments.nodes.map((c) => c.author.login),
        ),
      ]),
    );
    for (const one of ["ash", "bob", "priya", "mo", "shop-ci"]) expect(people).toContain(one);
    const repos = new Set(world.nodes.map(({ node }) => node.repository.nameWithOwner));
    for (const one of ["shop/shop-web", "shop/billing", "shop/feed-service"])
      expect(repos).toContain(one);

    const { view } = buildFeed({ kept: { nodes, requests: [] }, me: "ash", now: anchor });
    for (const group of view.groups)
      expect(group.items.length, group.key).toBeGreaterThanOrEqual(3);
    const threads = world.nodes.flatMap(({ node }) => node.reviewThreads?.nodes ?? []);
    expect(
      threads.some((t) => t.path && t.line && t.comments.nodes[0].diffHunk.includes("\n")),
    ).toBe(true);
    expect(threads.some((t) => t.isResolved)).toBe(true);
    // An issue naming me; a bot's comment; a merged pull request with a reply after the merge.
    expect(
      world.nodes.some(({ node, search }) => node.__typename === "Issue" && search.named),
    ).toBe(true);
    expect(
      world.nodes.some(({ node }) =>
        node.comments.nodes.some((c) => c.author.__typename === "Bot"),
      ),
    ).toBe(true);
    const merged = world.nodes.find(({ node }) => node.merged)?.node;
    expect(merged.comments.nodes.some((c) => c.createdAt > merged.mergedAt)).toBe(true);
    expect(world.search("is:open is:pr review-requested:@me")).toHaveLength(2);
  });

  it("may be Bob's account on Bob's desk (unit S40): made-up-me in the data folder", async () => {
    const home = mkdtempSync(join(tmpdir(), "spot-made-up-me-"));
    try {
      // Nothing written: Ash, its own.
      expect(madeUpMe(home)).toEqual({
        login: "ash",
        avatarUrl: "/extensions/github/made-up/ash.svg",
      });
      writeFileSync(join(home, "made-up-me"), "Bob\n");
      expect(madeUpMe(home)).toEqual({
        login: "bob",
        avatarUrl: "/extensions/github/made-up/bob.svg",
      });
      // One with no picture, a bot, or nobody: Ash.
      for (const who of ["cleo", "shop-ci", "nobody"]) {
        writeFileSync(join(home, "made-up-me"), who);
        expect(madeUpMe(home).login, who).toBe("ash");
      }
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
    const hub = gitHub(madeUpFetch(anchor, { me: "bob" }));
    expect(await hub.viewer(MADE_UP_TOKEN)).toMatchObject({ login: "bob" });
    // Bob's own: what he opened, what he wrote in, what names him; not Ash's.
    const world = madeUpWorld(anchor, "bob");
    const ids = (q) =>
      world
        .search(q)
        .map((one) => one.node.id)
        .sort();
    expect(ids("author:@me")).toEqual(["PR_shopweb_39"]);
    expect(ids("commenter:@me")).toContain("PR_shopweb_41");
    expect(ids("is:open is:pr review-requested:@me")).toEqual([]);
  });

  it("counts its times from the moment given: -2d3h is two days and three hours before", () => {
    expect(timeAt("-2d3h", anchor)).toBe("2026-12-03T09:00:00.000Z");
    expect(timeAt("+5m", anchor)).toBe("2026-12-05T12:05:00.000Z");
    expect(() => timeAt("yesterday", anchor)).toThrow();
  });
});

// ── the writes (unit S29) ────────────────────────────────────────────────────

/** What a GraphQL call was sent: the question's name and its variables. */
const sentOf = (asked) => {
  const { query, variables } = JSON.parse(asked.body);
  return { name: /^\s*(?:query|mutation)\s+(\w+)/.exec(query)?.[1], query, variables };
};

describe("writing to GitHub (unit S29)", () => {
  const comment = {
    id: "IC_1",
    author: { login: "ash", avatarUrl: null, __typename: "User" },
    bodyHTML: "<p>Thanks.</p>",
    createdAt: "2026-12-05T12:00:00Z",
    url: "https://github.com/o/r/pull/1#discussion_r1",
  };

  it("replies in a review thread: addPullRequestReviewThreadReply with the thread and the words as typed", async () => {
    const { fetch, asked } = scripted(
      json(200, { data: { addPullRequestReviewThreadReply: { comment } } }),
    );
    const body = "**Yes**, after.\n\n- one\n- `two` @priya";
    expect(await gitHub(fetch).reply("t0k3n", "PRRT_1", body)).toEqual(comment);
    expect(asked).toHaveLength(1);
    expect(asked[0].url).toBe(GRAPHQL);
    expect(asked[0].method).toBe("POST");
    expect(asked[0].headers.get("authorization")).toBe("bearer t0k3n");
    const sent = sentOf(asked[0]);
    expect(sent.name).toBe("Reply");
    expect(sent.query).toContain(
      "addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $thread, body: $body })",
    );
    expect(sent.variables).toEqual({ thread: "PRRT_1", body });
  });

  it("comments on a pull request or an issue: addComment with its id and the words as typed", async () => {
    const { fetch, asked } = scripted(
      json(200, { data: { addComment: { commentEdge: { node: comment } } } }),
    );
    expect(await gitHub(fetch).comment("t0k3n", "I_1", "Seen.")).toEqual(comment);
    const sent = sentOf(asked[0]);
    expect(sent.name).toBe("Comment");
    expect(sent.query).toContain("addComment(input: { subjectId: $subject, body: $body })");
    expect(sent.variables).toEqual({ subject: "I_1", body: "Seen." });
  });

  it("resolves a review thread: resolveReviewThread with its id", async () => {
    const { fetch, asked } = scripted(
      json(200, { data: { resolveReviewThread: { thread: { id: "PRRT_1", isResolved: true } } } }),
    );
    expect(await gitHub(fetch).resolve("t0k3n", "PRRT_1")).toEqual({
      id: "PRRT_1",
      isResolved: true,
    });
    const sent = sentOf(asked[0]);
    expect(sent.name).toBe("Resolve");
    expect(sent.query).toContain("resolveReviewThread(input: { threadId: $thread })");
    expect(sent.variables).toEqual({ thread: "PRRT_1" });
  });

  it("asks who can be named in a repository: mentionableUsers, narrowed, eight at most", async () => {
    const nodes = Array.from({ length: 10 }, (_, i) => ({
      login: `p${i}`,
      name: i === 0 ? null : `P ${i}`,
      avatarUrl: `https://avatars.githubusercontent.com/u/${i}`,
    }));
    const { fetch, asked } = scripted(
      json(200, { data: { repository: { mentionableUsers: { nodes } } } }),
    );
    const found = await gitHub(fetch).mentionable("t0k3n", "shop/billing", "p");
    expect(found).toHaveLength(8);
    expect(found[0]).toEqual({
      login: "p0",
      name: null,
      avatarUrl: "https://avatars.githubusercontent.com/u/0",
    });
    const sent = sentOf(asked[0]);
    expect(sent.query).toContain("mentionableUsers(query: $q, first: 8)");
    expect(sent.query).toContain("nodes { login name avatarUrl(size: 64) }");
    expect(sent.variables).toEqual({ owner: "shop", name: "billing", q: "p" });
    // A repository that is no owner/name is asked of nobody.
    const none = scripted();
    expect(await gitHub(none.fetch).mentionable("t0k3n", "billing", "")).toEqual([]);
    expect(none.asked).toEqual([]);
  });

  it("refuses a write in GitHub's words when GitHub gives any error, even with data", async () => {
    const { fetch } = scripted(
      json(200, {
        data: { addComment: null },
        errors: [
          { type: "UNPROCESSABLE", message: "Unable to create comment because issue is locked." },
        ],
      }),
      json(200, { data: { addPullRequestReviewThreadReply: null } }),
      json(401, { message: "Bad credentials" }),
      new TypeError("fetch failed"),
      json(
        403,
        { message: "rate limited" },
        { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1800000000" },
      ),
    );
    const hub = gitHub(fetch);
    const locked = await refusalOf(hub.comment("t", "I_1", "x"));
    expect([locked.kind, locked.message]).toEqual([
      "said",
      "Unable to create comment because issue is locked.",
    ]);
    const nothing = await refusalOf(hub.reply("t", "PRRT_1", "x"));
    expect([nothing.kind, nothing.message]).toEqual([
      "said",
      "GitHub did not say it made the reply.",
    ]);
    expect((await refusalOf(hub.resolve("t", "PRRT_1"))).kind).toBe("refused");
    expect((await refusalOf(hub.comment("t", "I_1", "x"))).kind).toBe("away");
    const limit = await refusalOf(hub.comment("t", "I_1", "x"));
    expect([limit.kind, limit.until]).toEqual(["limit", 1_800_000_000_000]);
  });

  it("takes a comment of up to 65,536 characters, as GitHub does", () => {
    expect(BODY_MAX).toBe(65_536);
  });
});

describe("the made-up GitHub's writes (unit S29)", () => {
  const anchor = Date.parse("2026-12-05T12:00:00Z");
  const base = mkdtempSync(join(tmpdir(), "spot-github-made-up-"));
  afterAll(() => rmSync(base, { recursive: true, force: true }));
  const at = Date.parse("2026-12-05T12:30:00Z");

  it("makes a reply and a comment as GitHub would: there on the next look, by me, in GitHub's markup", async () => {
    const fetch = madeUpFetch(anchor, { now: () => at });
    const hub = gitHub(fetch);
    const reply = await hub.reply(
      MADE_UP_TOKEN,
      "PR_shopweb_41_thread_1",
      "Yes: a price change clears `catalog:<id>`.\n\n@priya, <b>see</b> the test.",
    );
    const [before] = await hub.details(MADE_UP_TOKEN, ["PR_shopweb_41"]);
    const first = before.reviewThreads.nodes[0].comments.nodes[0];
    expect(reply).toMatchObject({
      author: { login: "ash", __typename: "User" },
      createdAt: new Date(at).toISOString(),
      replyTo: { id: first.id },
    });
    expect(reply.diffHunk).toContain("cache.set(key, list, { ttl: HOUR });");
    expect(reply.bodyHTML).toBe(
      '<p dir="auto">Yes: a price change clears <code class="notranslate">catalog:&lt;id&gt;</code>.</p>\n' +
        '<p dir="auto"><a class="user-mention notranslate" data-hovercard-type="user" href="https://github.example.test/priya">@priya</a>, &lt;b&gt;see&lt;/b&gt; the test.</p>',
    );
    const comment = await hub.comment(MADE_UP_TOKEN, "I_feed_7", "On it.");
    expect(comment.bodyHTML).toBe('<p dir="auto">On it.</p>');

    const [pr, issue] = await hub.details(MADE_UP_TOKEN, ["PR_shopweb_41", "I_feed_7"]);
    const thread = pr.reviewThreads.nodes.find((t) => t.id === "PR_shopweb_41_thread_1");
    expect(thread.comments.nodes.at(-1)).toEqual(reply);
    expect(issue.comments.nodes.at(-1)).toEqual(comment);
    expect(pr.updatedAt).toBe(new Date(at).toISOString());
    expect(issue.updatedAt).toBe(new Date(at).toISOString());
  });

  it("resolves a thread I may resolve; refuses one I may not, the locked conversation and an empty body", async () => {
    const fetch = madeUpFetch(anchor);
    const hub = gitHub(fetch);
    expect(await hub.resolve(MADE_UP_TOKEN, "PR_shopweb_39_thread_1")).toEqual({
      id: "PR_shopweb_39_thread_1",
      isResolved: true,
    });
    const [pr] = await hub.details(MADE_UP_TOKEN, ["PR_shopweb_39"]);
    expect(pr.reviewThreads.nodes[0]).toMatchObject({ isResolved: true, viewerCanResolve: false });
    // Bob's thread on Mo's pull request: I wrote nothing in it, so it is not mine to resolve.
    const notMine = await refusalOf(hub.resolve(MADE_UP_TOKEN, "PR_feed_12_thread_1"));
    expect(notMine.message).toBe("ash does not have permission to resolve this thread.");
    const [locked] = await hub.details(MADE_UP_TOKEN, ["I_billing_22"]);
    expect([locked.locked, locked.activeLockReason]).toEqual([true, "RESOLVED"]);
    const refused = await refusalOf(hub.comment(MADE_UP_TOKEN, "I_billing_22", "Done?"));
    expect([refused.kind, refused.message]).toEqual([
      "said",
      "Unable to create comment because issue is locked.",
    ]);
    expect((await refusalOf(hub.comment(MADE_UP_TOKEN, "I_feed_7", "  "))).message).toBe(
      "Body can't be blank",
    );
    // What it was sent, refused or not, in order.
    expect(fetch.sent.map((one) => [one.name, one.refused])).toEqual([
      ["Resolve", null],
      ["Resolve", "ash does not have permission to resolve this thread."],
      ["Comment", "Unable to create comment because issue is locked."],
      ["Comment", "Body can't be blank"],
    ]);
  });

  it("offers the demo's people to mention, narrowed by login or name, and knows its repositories", async () => {
    const hub = gitHub(madeUpFetch(anchor));
    const all = await hub.mentionable(MADE_UP_TOKEN, "shop/shop-web", "");
    expect(all.map((one) => one.login)).toEqual([
      "ash",
      "bob",
      "priya",
      "mo",
      "cleo",
      "femi",
      "jun",
      "rosa",
    ]);
    expect(all.find((one) => one.login === "priya")).toEqual({
      login: "priya",
      name: "Priya",
      avatarUrl: "/extensions/github/made-up/priya.svg",
    });
    expect(
      (await hub.mentionable(MADE_UP_TOKEN, "shop/billing", "PRI")).map((p) => p.login),
    ).toEqual(["priya"]);
    expect(await hub.mentionable(MADE_UP_TOKEN, "shop/billing", "zz")).toEqual([]);
    // A repository it does not have: GitHub answers with an error, and nobody is offered.
    expect(await hub.mentionable(MADE_UP_TOKEN, "shop/nothing", "")).toEqual([]);
  });

  it("keeps what it was sent in a file, and plays it again when it starts", async () => {
    const keep = join(base, "made-up-sent.json");
    const first = madeUpFetch(anchor, { keep, now: () => at });
    await gitHub(first).comment(MADE_UP_TOKEN, "I_feed_9", "Before the merge step.");
    await gitHub(first).resolve(MADE_UP_TOKEN, "PR_shopweb_41_thread_1");
    const kept = JSON.parse(readFileSync(keep, "utf8"));
    expect(kept.map((one) => [one.name, one.variables])).toEqual([
      ["Comment", { subject: "I_feed_9", body: "Before the merge step." }],
      ["Resolve", { thread: "PR_shopweb_41_thread_1" }],
    ]);

    const again = madeUpFetch(anchor, { keep });
    expect(again.sent).toHaveLength(2);
    const [issue, pr] = await gitHub(again).details(MADE_UP_TOKEN, ["I_feed_9", "PR_shopweb_41"]);
    expect(issue.comments.nodes.at(-1)).toMatchObject({
      id: "I_feed_9_sent_1",
      bodyHTML: '<p dir="auto">Before the merge step.</p>',
      createdAt: new Date(at).toISOString(),
    });
    expect(pr.reviewThreads.nodes[0].isResolved).toBe(true);
  });

  it("does not answer at all while it is told to be away", async () => {
    let away = true;
    const hub = gitHub(madeUpFetch(anchor, { away: () => away }));
    expect((await refusalOf(hub.viewer(MADE_UP_TOKEN))).kind).toBe("away");
    away = false;
    expect(await hub.viewer(MADE_UP_TOKEN)).toMatchObject({ login: "ash" });
  });
});
