import { describe, expect, it } from "vitest";
import { buildFeed } from "./feed.js";
import {
  ACCESS_TOKEN,
  DEVICE_CODE,
  GRAPHQL,
  gitHub,
  limitOf,
  QUESTIONS,
  SCOPES,
  Trouble,
} from "./github.js";
import { MADE_UP_TOKEN, madeUpFetch, madeUpWorld, timeAt } from "./made-up.js";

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
    for (const [name, query] of Object.entries(QUESTIONS)) {
      const variables =
        name === "Heads" ? { q: "author:@me" } : name === "Details" ? { ids: ["I_feed_7"] } : {};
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

  it("counts its times from the moment given: -2d3h is two days and three hours before", () => {
    expect(timeAt("-2d3h", anchor)).toBe("2026-12-03T09:00:00.000Z");
    expect(timeAt("+5m", anchor)).toBe("2026-12-05T12:05:00.000Z");
    expect(() => timeAt("yesterday", anchor)).toThrow();
  });
});
