import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ACCESS_TOKEN, DEVICE_CODE, DEVICE_PAGE, GRAPHQL } from "./github.js";

/*
 * The made-up GitHub (unit S28): a second source that answers the same questions as the real one,
 * from made-up/made-up.json, in GitHub's own shapes. It is a `fetch`, given to github.js in the
 * real one's place, so everything above it (the questions, the rules, the page) is the same code.
 * The demo reads it, and so does every test: nothing reaches GitHub.
 *
 * Its people are the demo's (Bob, Priya, Mo and the demo's own person, Ash, who is "me") and a bot;
 * its repositories shop-web, billing and feed-service, and two more to tick. Its pictures are files
 * of the extension (made-up/*.svg), its addresses on a made-up host, never fetched. Its times are
 * from the moment it was first used on a desk (kept in the data folder as `made-up-since`), so the
 * same comment keeps the same time while the desk lives.
 *
 * It takes one token, MADE_UP_TOKEN (its stand-in for the GitHub CLI hands it out), and refuses
 * any other as GitHub does: 401, "Bad credentials". Its device sign-in gives a code, says
 * "authorization_pending" once, then a token.
 */

export const MADE_UP_TOKEN = "made-up-token";
const content = JSON.parse(
  readFileSync(new URL("./made-up/made-up.json", import.meta.url), "utf8"),
);
const FACES = "/extensions/github/made-up/";

/** "-2d3h40m" (or "+5m") from `anchor`, as an ISO time. */
export function timeAt(offset, anchor) {
  const match = /^([+-])((?:\d+[dhm])+)$/.exec(String(offset));
  if (!match) throw new Error(`made-up.json: ${offset} is not a time like -2d3h.`);
  const units = { d: 86_400_000, h: 3_600_000, m: 60_000 };
  let ms = 0;
  for (const [, n, unit] of match[2].matchAll(/(\d+)([dhm])/g)) ms += Number(n) * units[unit];
  return new Date(anchor + (match[1] === "-" ? -ms : ms)).toISOString();
}

/** When the made-up GitHub was first used on this desk: kept, so its times stay put. */
export function anchorOf(home, now = Date.now()) {
  const path = join(home, "made-up-since");
  try {
    const kept = Date.parse(readFileSync(path, "utf8").trim());
    if (Number.isFinite(kept)) return kept;
  } catch {
    // Not used here before.
  }
  mkdirSync(home, { recursive: true });
  writeFileSync(path, new Date(now).toISOString());
  return now;
}

const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** The made-up world, its times from `anchor`: GitHub's shapes, built once. */
export function madeUpWorld(anchor) {
  const at = (offset) => timeAt(offset, anchor);
  const me = content.me;
  const who = (login) => {
    const person = content.people[login] ?? {};
    return {
      login,
      avatarUrl: person.picture ? `${FACES}${person.picture}` : null,
      __typename: person.bot ? "Bot" : "User",
    };
  };
  const mention = (html) =>
    new RegExp(`class="[^"]*user-mention[^"]*"[^>]*>@${me}<`, "i").test(html);

  const nodes = content.conversations.map((one) => {
    const url = `${content.host}/${one.repo}/${one.type === "pr" ? "pull" : "issues"}/${one.number}`;
    let n = 0;
    const comment = (c, more = {}) => {
      n += 1;
      return {
        id: `${one.id}_${n}`,
        author: who(c.by),
        bodyHTML: c.html,
        createdAt: at(c.at),
        url: `${url}#${more.diffHunk === undefined ? "issuecomment-" : "discussion_r"}${one.number}${n}`,
        ...more,
      };
    };
    const comments = (one.comments ?? []).map((c) => comment(c));
    const reviews = (one.reviews ?? []).map((r) => {
      n += 1;
      return {
        id: `${one.id}_${n}`,
        author: who(r.by),
        state: r.state,
        bodyHTML: r.html,
        submittedAt: at(r.at),
        url: `${url}#pullrequestreview-${one.number}${n}`,
      };
    });
    const threads = (one.threads ?? []).map((t, i) => {
      const list = [];
      for (const c of t.comments) {
        list.push(comment(c, { diffHunk: t.hunk, replyTo: list[0] ? { id: list[0].id } : null }));
      }
      return {
        id: `${one.id}_thread_${i + 1}`,
        isResolved: Boolean(t.resolved),
        isOutdated: Boolean(t.outdated),
        path: t.path,
        line: t.outdated ? null : t.line,
        originalLine: t.line,
        viewerCanReply: true,
        viewerCanResolve: one.author === me || t.comments.some((c) => c.by === me),
        comments: { nodes: list },
      };
    });
    const times = [
      at(one.opened),
      ...(one.merged ? [at(one.merged)] : []),
      ...comments.map((c) => c.createdAt),
      ...reviews.map((r) => r.submittedAt),
      ...threads.flatMap((t) => t.comments.nodes.map((c) => c.createdAt)),
    ].sort();
    const node = {
      __typename: one.type === "pr" ? "PullRequest" : "Issue",
      id: one.id,
      number: one.number,
      title: one.title,
      url,
      state: one.state === "merged" ? "MERGED" : one.state === "closed" ? "CLOSED" : "OPEN",
      createdAt: at(one.opened),
      updatedAt: times.at(-1),
      author: who(one.author),
      repository: { nameWithOwner: one.repo },
      bodyHTML: one.body ?? "",
      comments: { nodes: comments },
    };
    if (one.type === "pr") {
      Object.assign(node, {
        merged: one.state === "merged",
        mergedAt: one.merged ? at(one.merged) : null,
        reviews: { nodes: reviews },
        reviewThreads: { nodes: threads },
      });
    }
    // What the searches read, not part of GitHub's answer.
    const everyone = [node, ...comments, ...threads.flatMap((t) => t.comments.nodes)];
    const search = {
      wrote:
        comments.some((c) => c.author.login === me) ||
        reviews.some((r) => r.author.login === me) ||
        threads.some((t) => t.comments.nodes.some((c) => c.author.login === me)),
      named: everyone.some((one) => mention(one.bodyHTML ?? "")),
      reviewers: one.reviewers ?? [],
    };
    return { node, search };
  });

  const head = ({ node }) => {
    const { comments, reviews, reviewThreads, bodyHTML, mergedAt, ...rest } = node;
    return rest;
  };

  /** A search as GitHub reads one: each qualifier must hold; several `repo:` are any of them. */
  function search(q) {
    const words = String(q).split(/\s+/).filter(Boolean);
    const repos = words.filter((w) => w.startsWith("repo:")).map((w) => w.slice(5).toLowerCase());
    return nodes.filter(({ node, search: s }) =>
      words.every((word) => {
        if (word === "author:@me") return node.author.login === me;
        if (word === "commenter:@me") return s.wrote;
        if (word === "mentions:@me") return s.named;
        if (word === "review-requested:@me") return s.reviewers.includes(me);
        if (word === "is:open") return node.state === "OPEN";
        if (word === "is:pr") return node.__typename === "PullRequest";
        if (word.startsWith("updated:>=")) return node.updatedAt >= stamp(word.slice(10));
        if (word.startsWith("repo:"))
          return repos.includes(node.repository.nameWithOwner.toLowerCase());
        return true;
      }),
    );
  }

  const repositories = content.repositories.map((repo) => ({
    nameWithOwner: repo.name,
    pushedAt: at(repo.pushed),
  }));

  return { me, nodes, head, search, repositories };
}

/** A search's time, a day or a moment, as an ISO time to compare. */
const stamp = (text) => {
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : text;
};

/**
 * The made-up GitHub as a `fetch`: the GraphQL API, the device sign-in. `anchor` is the moment its
 * times are counted from.
 */
export function madeUpFetch(anchor) {
  const world = madeUpWorld(anchor);
  let polls = 0;

  async function graphql(init) {
    const auth = String(new Headers(init?.headers).get("authorization") ?? "");
    if (auth.replace(/^bearer\s+/i, "") !== MADE_UP_TOKEN) {
      return json(401, { message: "Bad credentials" });
    }
    const { query, variables = {} } = JSON.parse(String(init?.body ?? "{}"));
    const name = /^\s*query\s+(\w+)/.exec(String(query))?.[1];
    if (name === "Viewer") {
      return json(200, {
        data: { viewer: { login: world.me, avatarUrl: `${FACES}${world.me}.svg` } },
      });
    }
    if (name === "Repos") {
      return json(200, {
        data: {
          viewer: {
            repositories: {
              pageInfo: { hasNextPage: false, endCursor: null },
              nodes: world.repositories,
            },
          },
        },
      });
    }
    if (name === "Heads") {
      const found = world.search(variables.q).map(world.head);
      found.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      return json(200, {
        data: { search: { pageInfo: { hasNextPage: false, endCursor: null }, nodes: found } },
      });
    }
    if (name === "Details") {
      const ids = variables.ids ?? [];
      return json(200, {
        data: {
          nodes: ids.map((id) => world.nodes.find((one) => one.node.id === id)?.node ?? null),
        },
      });
    }
    return json(200, { errors: [{ message: `The made-up GitHub was not asked ${name}.` }] });
  }

  return async function fetch(url, init) {
    const address = String(url);
    if (address === GRAPHQL) return graphql(init);
    if (address === DEVICE_CODE) {
      polls = 0;
      return json(200, {
        device_code: "made-up-device",
        user_code: "SPOT-2026",
        verification_uri: DEVICE_PAGE,
        expires_in: 900,
        interval: 5,
      });
    }
    if (address === ACCESS_TOKEN) {
      polls += 1;
      if (polls === 1) return json(200, { error: "authorization_pending" });
      return json(200, { access_token: MADE_UP_TOKEN, token_type: "bearer", scope: "repo" });
    }
    return json(404, { message: "Not Found" });
  };
}

/** The made-up GitHub's stand-in for `gh auth token`. */
export const madeUpGh = async () => MADE_UP_TOKEN;
