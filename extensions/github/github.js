/*
 * Every call to GitHub, in one module (unit S28). It is given the `fetch` it uses, so the tests and
 * the made-up GitHub (made-up.js) answer in GitHub's place and nothing reaches the network. Only
 * github.com: the GraphQL API, the device sign-in and the pictures GitHub draws.
 *
 *   viewer(token)                     who the token belongs to: { login, avatarUrl }
 *   repositories(token)               the account's repositories, newest pushed first (300 at most)
 *   search(token, query)              heads of the pull requests and issues a search finds (100)
 *   details(token, ids)               each pull request's or issue's comments, reviews and threads
 *   reply(token, threadId, body)      a reply in a review thread (S29): the comment GitHub made
 *   comment(token, subjectId, body)   a new comment on a pull request or an issue (S29)
 *   resolve(token, threadId)          resolves a review thread (S29): { id, isResolved }
 *   mentionable(token, repo, query)   the people who can be named in a repository (S29), 8 at most
 *   deviceCode(clientId)              starts the device sign-in
 *   deviceToken(clientId, code)       asks whether the person has agreed yet
 *   picture(url)                      a picture GitHub draws (a face, an image in a comment)
 *
 * What goes wrong is a `Trouble`: "away" (GitHub did not answer), "refused" (it does not take the
 * token: 401, with its reason), "limit" (its limit is reached; `until` says when to ask again),
 * "said" (anything else it refused, in its words), "ended" (the device sign-in is over).
 *
 * The three writes (unit S29) are made only when a person presses a button on their own desk: a
 * reply, a comment, a resolve. Nothing else here writes to GitHub.
 */

export const GRAPHQL = "https://api.github.com/graphql";
export const DEVICE_CODE = "https://github.com/login/device/code";
export const ACCESS_TOKEN = "https://github.com/login/oauth/access_token";
export const DEVICE_PAGE = "https://github.com/login/device";
/** What the device sign-in asks for: private repositories, and the organisations' members. */
export const SCOPES = "repo read:org";

/** How long one call may take. */
const TIMEOUT_MS = 20_000;
/** A picture's bytes at most. */
const PICTURE_BYTES = 5 * 1024 * 1024;
const PICTURE_TYPES = new Set(["image/png", "image/jpeg", "image/gif", "image/webp"]);
/** Where GitHub keeps the pictures it draws: faces, and images in comments. */
export const PICTURE_HOST = /(?:^|\.)githubusercontent\.com$|^github\.com$/;

export class Trouble extends Error {
  /**
   * @param {"away" | "refused" | "limit" | "said" | "ended"} kind
   * @param {string} message
   * @param {number | null} until  for "limit": when to ask again (ms since 1970)
   */
  constructor(kind, message, until = null) {
    super(message);
    this.kind = kind;
    this.until = until;
  }
}

// ── the questions ─────────────────────────────────────────────────────────────

const WHO = "login avatarUrl(size: 64) __typename";
const HEAD = `id number title url state createdAt updatedAt author { ${WHO} } repository { nameWithOwner }`;
/** Whether the conversation takes comments (S29): locked, only those GitHub lets in can write. */
const LOCK = "locked activeLockReason";
const COMMENT = `id author { ${WHO} } bodyHTML createdAt url`;

/**
 * Each question is named (`query <Name>`, `mutation <Name>`): the made-up GitHub answers by the
 * name. `QUESTIONS` lists them, so a test can see that it answers every one.
 */
export const QUESTIONS = {
  Viewer: "query Viewer { viewer { login avatarUrl(size: 64) } }",
  Repos: `query Repos($after: String) {
  viewer {
    repositories(first: 100, after: $after, orderBy: { field: PUSHED_AT, direction: DESC },
      affiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER],
      ownerAffiliations: [OWNER, COLLABORATOR, ORGANIZATION_MEMBER]) {
      pageInfo { hasNextPage endCursor }
      nodes { nameWithOwner pushedAt }
    }
  }
}`,
  Heads: `query Heads($q: String!, $after: String) {
  search(type: ISSUE, query: $q, first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      __typename
      ... on PullRequest { ${HEAD} merged }
      ... on Issue { ${HEAD} }
    }
  }
}`,
  Details: `query Details($ids: [ID!]!) {
  nodes(ids: $ids) {
    __typename
    ... on PullRequest {
      ${HEAD} merged mergedAt bodyHTML ${LOCK}
      comments(last: 30) { nodes { ${COMMENT} } }
      reviews(last: 30) { nodes { id author { ${WHO} } state bodyHTML submittedAt url } }
      reviewThreads(last: 30) {
        nodes {
          id isResolved isOutdated path line originalLine viewerCanReply viewerCanResolve
          comments(last: 30) { nodes { ${COMMENT} replyTo { id } diffHunk } }
        }
      }
    }
    ... on Issue { ${HEAD} bodyHTML ${LOCK} comments(last: 30) { nodes { ${COMMENT} } } }
  }
}`,
  Reply: `mutation Reply($thread: ID!, $body: String!) {
  addPullRequestReviewThreadReply(input: { pullRequestReviewThreadId: $thread, body: $body }) {
    comment { ${COMMENT} replyTo { id } diffHunk }
  }
}`,
  Comment: `mutation Comment($subject: ID!, $body: String!) {
  addComment(input: { subjectId: $subject, body: $body }) {
    commentEdge { node { ${COMMENT} } }
  }
}`,
  Resolve: `mutation Resolve($thread: ID!) {
  resolveReviewThread(input: { threadId: $thread }) { thread { id isResolved } }
}`,
  Mentionable: `query Mentionable($owner: String!, $name: String!, $q: String!) {
  repository(owner: $owner, name: $name) {
    mentionableUsers(query: $q, first: 8) { nodes { login name avatarUrl(size: 64) } }
  }
}`,
};

/** The longest comment GitHub takes. */
export const BODY_MAX = 65_536;

// ── asking ──────────────────────────────────────────────────────────────────────

const header = (res, name) => res.headers?.get?.(name) ?? null;

/** GitHub's own words in an answer that is not what was asked for, else null. */
async function reasonOf(res) {
  try {
    const body = await res.json();
    if (typeof body?.message === "string") return body.message;
    if (typeof body?.error_description === "string") return body.error_description;
    if (Array.isArray(body?.errors) && typeof body.errors[0]?.message === "string") {
      return body.errors[0].message;
    }
  } catch {
    // Not JSON.
  }
  return null;
}

/** When GitHub says its limit is reached: the time to ask again (ms), else null. */
export function limitOf(res, now) {
  const retry = Number(header(res, "retry-after"));
  if (Number.isFinite(retry) && retry > 0) return now + retry * 1000;
  if (header(res, "x-ratelimit-remaining") === "0") {
    const reset = Number(header(res, "x-ratelimit-reset"));
    return Number.isFinite(reset) && reset > 0 ? reset * 1000 : now + 60_000;
  }
  return null;
}

/** The API's GitHub: every call is given `fetch` and the clock. */
export function gitHub(fetch, { now = () => Date.now() } = {}) {
  async function send(url, init) {
    try {
      return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new Trouble("away", "GitHub did not answer.");
    }
  }

  /** `strict` (a write): any error GitHub gives refuses the whole, in its words. */
  async function ask(token, query, variables = {}, { strict = false } = {}) {
    const res = await send(GRAPHQL, {
      method: "POST",
      headers: {
        authorization: `bearer ${token}`,
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": "Spot",
      },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 401) {
      throw new Trouble("refused", (await reasonOf(res)) ?? "GitHub did not take the token.");
    }
    if (res.status === 403 || res.status === 429) {
      const until = limitOf(res, now());
      if (until !== null) throw new Trouble("limit", "GitHub's limit is reached.", until);
    }
    if (res.status >= 500) throw new Trouble("away", "GitHub did not answer.");
    if (!res.ok) {
      throw new Trouble("said", (await reasonOf(res)) ?? `GitHub answered ${res.status}.`);
    }
    let body;
    try {
      body = await res.json();
    } catch {
      throw new Trouble("away", "GitHub did not answer.");
    }
    const errors = Array.isArray(body?.errors) ? body.errors : [];
    if (errors.some((error) => error?.type === "RATE_LIMITED")) {
      throw new Trouble(
        "limit",
        "GitHub's limit is reached.",
        limitOf(res, now()) ?? now() + 60_000,
      );
    }
    if (strict && errors.length > 0) {
      throw new Trouble("said", errors[0]?.message ?? "GitHub did not take it.");
    }
    // A partial answer (a pull request gone since it was found) is used for what it holds.
    if (!body?.data) {
      throw new Trouble("said", errors[0]?.message ?? "GitHub did not say what was asked.");
    }
    return body.data;
  }

  /** A form for the sign-in's two addresses; GitHub answers JSON when asked to. */
  async function form(url, fields) {
    const res = await send(url, {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/x-www-form-urlencoded",
        "user-agent": "Spot",
      },
      body: new URLSearchParams(fields).toString(),
    });
    if (res.status >= 500) throw new Trouble("away", "GitHub did not answer.");
    let body = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok && !body?.error) {
      throw new Trouble("said", body?.message ?? `GitHub answered ${res.status}.`);
    }
    return body ?? {};
  }

  return {
    async viewer(token) {
      const data = await ask(token, QUESTIONS.Viewer);
      return { login: data.viewer.login, avatarUrl: data.viewer.avatarUrl ?? null };
    },

    async repositories(token) {
      const found = [];
      let after = null;
      for (let page = 0; page < 3; page++) {
        const data = await ask(token, QUESTIONS.Repos, { after });
        const repos = data.viewer.repositories;
        for (const one of repos.nodes ?? []) {
          if (one) found.push({ name: one.nameWithOwner, pushedAt: one.pushedAt ?? null });
        }
        if (!repos.pageInfo?.hasNextPage) break;
        after = repos.pageInfo.endCursor;
      }
      return found;
    },

    /** The heads a search finds, its pages followed up to `max`. */
    async search(token, query, max = 100) {
      const found = [];
      let after = null;
      while (found.length < max) {
        const data = await ask(token, QUESTIONS.Heads, { q: query, after });
        for (const node of data.search.nodes ?? []) {
          if (node?.id && found.length < max) found.push(node);
        }
        if (!data.search.pageInfo?.hasNextPage) break;
        after = data.search.pageInfo.endCursor;
      }
      return found;
    },

    /** Each one's comments, reviews and threads, ten at a time. */
    async details(token, ids) {
      const found = [];
      for (let at = 0; at < ids.length; at += 10) {
        const data = await ask(token, QUESTIONS.Details, { ids: ids.slice(at, at + 10) });
        for (const node of data.nodes ?? []) if (node?.id) found.push(node);
      }
      return found;
    },

    /** A reply in a review thread: the comment as GitHub made it. */
    async reply(token, threadId, body) {
      const data = await ask(token, QUESTIONS.Reply, { thread: threadId, body }, { strict: true });
      const made = data?.addPullRequestReviewThreadReply?.comment;
      if (!made?.id) throw new Trouble("said", "GitHub did not say it made the reply.");
      return made;
    },

    /** A new comment on a pull request or an issue: the comment as GitHub made it. */
    async comment(token, subjectId, body) {
      const data = await ask(
        token,
        QUESTIONS.Comment,
        { subject: subjectId, body },
        { strict: true },
      );
      const made = data?.addComment?.commentEdge?.node;
      if (!made?.id) throw new Trouble("said", "GitHub did not say it made the comment.");
      return made;
    },

    /** Resolves a review thread: `{ id, isResolved }` as GitHub now has it. */
    async resolve(token, threadId) {
      const data = await ask(token, QUESTIONS.Resolve, { thread: threadId }, { strict: true });
      const thread = data?.resolveReviewThread?.thread;
      if (!thread?.id) throw new Trouble("said", "GitHub did not say it resolved the thread.");
      return { id: thread.id, isResolved: Boolean(thread.isResolved) };
    },

    /** The people who can be named in `owner/name`, narrowed by `query`: 8 at most. */
    async mentionable(token, repo, query) {
      const [owner, name] = String(repo).split("/");
      if (!owner || !name) return [];
      const data = await ask(token, QUESTIONS.Mentionable, { owner, name, q: String(query) });
      return (data?.repository?.mentionableUsers?.nodes ?? [])
        .filter((one) => one?.login)
        .slice(0, 8)
        .map((one) => ({
          login: one.login,
          name: one.name ?? null,
          avatarUrl: one.avatarUrl ?? null,
        }));
    },

    async deviceCode(clientId) {
      const body = await form(DEVICE_CODE, { client_id: clientId, scope: SCOPES });
      if (body.error || !body.device_code) {
        throw new Trouble(
          "said",
          body.error_description ?? body.error ?? "GitHub did not give a code.",
        );
      }
      return {
        deviceCode: body.device_code,
        userCode: body.user_code,
        verificationUri: body.verification_uri ?? DEVICE_PAGE,
        expiresIn: Number(body.expires_in) || 900,
        interval: Number(body.interval) || 5,
      };
    },

    /**
     * Whether the person has agreed: `{ token }`; `{ wait: "pending" }` (not yet); `{ wait: "slower",
     * interval }` (ask 5 s less often). It ends with a Trouble "ended" whose words say why.
     */
    async deviceToken(clientId, deviceCode) {
      const body = await form(ACCESS_TOKEN, {
        client_id: clientId,
        device_code: deviceCode,
        grant_type: "urn:ietf:params:oauth:grant-type:device_code",
      });
      if (typeof body.access_token === "string" && body.access_token !== "") {
        return { token: body.access_token };
      }
      if (body.error === "authorization_pending") return { wait: "pending" };
      if (body.error === "slow_down") {
        return { wait: "slower", interval: Number(body.interval) || null };
      }
      if (body.error === "expired_token") {
        throw new Trouble("ended", "The code ran out before it was used. Start again.");
      }
      if (body.error === "access_denied") {
        throw new Trouble("ended", "The sign-in was turned down on GitHub.");
      }
      throw new Trouble(
        "ended",
        body.error_description ?? body.error ?? "GitHub ended the sign-in.",
      );
    },

    /** A picture GitHub draws, for the page: only from GitHub's hosts, an image, 5 MB at most. */
    async picture(url) {
      let address;
      try {
        address = new URL(url);
      } catch {
        throw new Trouble("said", "That is not a picture of GitHub's.");
      }
      if (address.protocol !== "https:" || !PICTURE_HOST.test(address.hostname)) {
        throw new Trouble("said", "That is not a picture of GitHub's.");
      }
      const res = await send(address.href, { headers: { "user-agent": "Spot" } });
      if (!res.ok) throw new Trouble("away", "GitHub did not give the picture.");
      const type = String(header(res, "content-type") ?? "")
        .split(";")[0]
        .trim();
      if (!PICTURE_TYPES.has(type)) throw new Trouble("said", "That is not a picture.");
      const bytes = Buffer.from(await res.arrayBuffer());
      if (bytes.length > PICTURE_BYTES) throw new Trouble("said", "The picture is too large.");
      return { type, bytes };
    },
  };
}
