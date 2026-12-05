import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { ACCESS_TOKEN, DEVICE_CODE, DEVICE_PAGE, GRAPHQL } from "./github.js";

/*
 * The made-up GitHub (unit S28): a second source that answers the same questions as the real one,
 * from made-up/made-up.json, in GitHub's own shapes. It is a `fetch`, given to github.js in the
 * real one's place, so everything above it (the questions, the rules, the page) is the same code.
 * The demo reads it, and so does every test: nothing reaches GitHub.
 *
 * Its people are the demo's (Bob, Priya, Mo and the demo's own person, Ash, who is "me") and a bot;
 * since unit S40 "me" may be Bob instead, on Bob's desk (`madeUpMe`: `made-up-me` in the data folder);
 * its repositories shop-web, billing and feed-service, and two more to tick. Its pictures are files
 * of the extension (made-up/*.svg), its addresses on a made-up host, never fetched. Its times are
 * from the moment it was first used on a desk (kept in the data folder as `made-up-since`), so the
 * same comment keeps the same time while the desk lives.
 *
 * It takes one token, MADE_UP_TOKEN (its stand-in for the GitHub CLI hands it out), and refuses
 * any other as GitHub does: 401, "Bad credentials". Its device sign-in gives a code, says
 * "authorization_pending" once, then a token.
 *
 * It takes the three writes (unit S29) as GitHub does and changes its content to match: a reply in
 * a review thread and a comment on a pull request or an issue are there on the next look, written
 * by "me" in GitHub's markup turned into HTML (paragraphs, `code`, an @mention of one of its
 * people); a resolved thread is resolved. It refuses what GitHub would: a comment on the locked
 * conversation (made-up.json's "locked"), a reply where `viewerCanReply` is false, a resolve where
 * `viewerCanResolve` is, an empty body. It keeps a list of everything it was sent (`sent`: the
 * question's name, its variables, when, and what it answered), which the tests read; given a file
 * (`keep`), the list is kept there and played again when it starts, so a desk started again finds
 * its replies. It offers the people with a name to mention, narrowed as GitHub narrows them. While
 * `away()` says so (the demo's `made-up-away` file in the data folder), it does not answer at all.
 *
 * Someone else can write too (unit S37): `incoming()` gives a list of comments by its people,
 * `{ by, on, html }` (`on`: a pull request's or an issue's id for a comment, a review thread's id
 * for a reply in it), and each new one in the list is written there, as by them, the next time it
 * is asked anything (the demo's and the tests' `made-up-incoming.json` in the data folder). So a
 * conversation put away with Done can be seen to come back when someone writes in it again.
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

/**
 * Who "me" is on the made-up GitHub (unit S40: "Bob has a made-up GitHub account as Ash has"): the
 * login written in `made-up-me` in the data folder when it is one of its people with a picture
 * (the demo writes "bob" on Bob's desk), else its own, Ash. With their picture's address.
 */
export function madeUpMe(home) {
  let login = "";
  try {
    login = readFileSync(join(home, "made-up-me"), "utf8").trim().toLowerCase();
  } catch {
    // Ash, then.
  }
  const person = content.people[login];
  const me = person?.picture && !person.bot ? login : content.me;
  return { login: me, avatarUrl: `${FACES}${content.people[me]?.picture ?? `${me}.svg`}` };
}

/** The made-up world, its times from `anchor`: GitHub's shapes, built once; `me` its viewer. */
export function madeUpWorld(anchor, viewer = content.me) {
  const at = (offset) => timeAt(offset, anchor);
  const me = content.people[viewer] ? viewer : content.me;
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
  /** What GitHub refuses, by the conversation's id. */
  const lockOf = (one) => (one.locked ? String(one.locked) : null);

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
        viewerCanReply: lockOf(one) === null,
        viewerCanResolve: !t.resolved && (one.author === me || t.comments.some((c) => c.by === me)),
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
      locked: lockOf(one) !== null,
      activeLockReason: lockOf(one),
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
    return { node, search, url };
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

  // ── the writes (unit S29) ───────────────────────────────────────────────────

  /** GitHub's markup, as GitHub draws it: enough of it for the made-up world. */
  function render(body) {
    const escaped = (text) =>
      text.replace(
        /[&<>"']/g,
        (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
      );
    const inline = (text) =>
      escaped(text)
        .replace(/`([^`\n]+)`/g, '<code class="notranslate">$1</code>')
        .replace(/(^|[^\w/@])@([A-Za-z0-9-]+)/g, (whole, before, login) =>
          content.people[login.toLowerCase()]
            ? `${before}<a class="user-mention notranslate" data-hovercard-type="user" href="${content.host}/${login.toLowerCase()}">@${login}</a>`
            : whole,
        );
    return String(body)
      .trim()
      .split(/\n{2,}/)
      .map((part) => `<p dir="auto">${inline(part).replace(/\n/g, "<br>\n")}</p>`)
      .join("\n");
  }

  const refuse = (type, message) => {
    const error = new Error(message);
    error.type = type;
    return error;
  };

  const blank = (body) => {
    if (String(body ?? "").trim() === "") throw refuse("UNPROCESSABLE", "Body can't be blank");
  };

  /** A new comment by me on a pull request or an issue. */
  function addComment(subjectId, body, at, n) {
    const one = nodes.find((x) => x.node.id === subjectId);
    if (!one)
      throw refuse(
        "NOT_FOUND",
        `Could not resolve to a node with the global id of '${subjectId}'.`,
      );
    blank(body);
    if (one.node.locked) {
      throw refuse("UNPROCESSABLE", "Unable to create comment because issue is locked.");
    }
    const made = {
      id: `${one.node.id}_sent_${n}`,
      author: who(me),
      bodyHTML: render(body),
      createdAt: at,
      url: `${one.url}#issuecomment-${one.node.number}0${n}`,
    };
    one.node.comments.nodes.push(made);
    one.node.updatedAt = at;
    one.search.wrote = true;
    return made;
  }

  function threadOf(threadId) {
    for (const one of nodes) {
      const thread = one.node.reviewThreads?.nodes.find((t) => t.id === threadId);
      if (thread) return { one, thread };
    }
    throw refuse("NOT_FOUND", `Could not resolve to a node with the global id of '${threadId}'.`);
  }

  /** A reply by me in a review thread. */
  function reply(threadId, body, at, n) {
    const { one, thread } = threadOf(threadId);
    blank(body);
    if (!thread.viewerCanReply) {
      throw refuse("FORBIDDEN", `${me} does not have permission to reply to this thread.`);
    }
    const first = thread.comments.nodes[0] ?? null;
    const made = {
      id: `${thread.id}_sent_${n}`,
      author: who(me),
      bodyHTML: render(body),
      createdAt: at,
      url: `${one.url}#discussion_r${one.node.number}0${n}`,
      diffHunk: first?.diffHunk ?? "",
      replyTo: first ? { id: first.id } : null,
    };
    thread.comments.nodes.push(made);
    one.node.updatedAt = at;
    one.search.wrote = true;
    return made;
  }

  /** A comment by someone else (S37): in a review thread, or on a pull request or an issue. */
  function arrive({ by, on, html }, at, n) {
    if (!content.people[by]) throw refuse("NOT_FOUND", `There is no one called ${by} here.`);
    const made = { author: who(by), bodyHTML: String(html ?? ""), createdAt: at };
    const subject = nodes.find((x) => x.node.id === on);
    if (subject) {
      subject.node.comments.nodes.push({
        ...made,
        id: `${on}_in_${n}`,
        url: `${subject.url}#issuecomment-${subject.node.number}9${n}`,
      });
      subject.node.updatedAt = at;
      if (mention(made.bodyHTML)) subject.search.named = true;
      return;
    }
    const { one, thread } = threadOf(on);
    const first = thread.comments.nodes[0] ?? null;
    thread.comments.nodes.push({
      ...made,
      id: `${thread.id}_in_${n}`,
      url: `${one.url}#discussion_r${one.node.number}9${n}`,
      diffHunk: first?.diffHunk ?? "",
      replyTo: first ? { id: first.id } : null,
    });
    one.node.updatedAt = at;
    if (mention(made.bodyHTML)) one.search.named = true;
  }

  /** A review thread resolved. */
  function resolve(threadId, at) {
    const { one, thread } = threadOf(threadId);
    if (!thread.viewerCanResolve) {
      throw refuse("FORBIDDEN", `${me} does not have permission to resolve this thread.`);
    }
    thread.isResolved = true;
    thread.viewerCanResolve = false;
    one.node.updatedAt = at;
    return { id: thread.id, isResolved: true };
  }

  /** The people who can be named in a repository: those with a name, narrowed as GitHub does. */
  function mentionable(owner, name, query) {
    const repo = `${owner}/${name}`.toLowerCase();
    if (!repositories.some((one) => one.nameWithOwner.toLowerCase() === repo)) {
      throw refuse(
        "NOT_FOUND",
        `Could not resolve to a Repository with the name '${owner}/${name}'.`,
      );
    }
    const q = String(query ?? "").toLowerCase();
    return Object.entries(content.people)
      .filter(([, person]) => person.name)
      .filter(
        ([login, person]) =>
          q === "" ||
          login.startsWith(q) ||
          person.name
            .toLowerCase()
            .split(/\s+/)
            .some((word) => word.startsWith(q)),
      )
      .slice(0, 8)
      .map(([login, person]) => ({
        login,
        name: person.name,
        avatarUrl: person.picture ? `${FACES}${person.picture}` : null,
      }));
  }

  return { me, nodes, head, search, repositories, addComment, reply, resolve, mentionable, arrive };
}

/** A search's time, a day or a moment, as an ISO time to compare. */
const stamp = (text) => {
  const ms = Date.parse(text);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : text;
};

/** The three writes, by their question's name, as GitHub names what each answers. */
const WRITES = {
  Reply: "addPullRequestReviewThreadReply",
  Comment: "addComment",
  Resolve: "resolveReviewThread",
};

/**
 * The made-up GitHub as a `fetch`: the GraphQL API, the device sign-in. `anchor` is the moment its
 * times are counted from. `keep`: a file to keep what it was sent in, played again at the start.
 * `away()`: true while it does not answer. `incoming()`: comments by others to write (S37), each
 * once, as the list grows. `now()`: its clock, for the time of what is written. The fetch carries
 * `sent`, the list of what it was sent.
 */
export function madeUpFetch(
  anchor,
  {
    keep = null,
    away = () => false,
    incoming = () => [],
    now = () => Date.now(),
    me = content.me,
  } = {},
) {
  const world = madeUpWorld(anchor, me);
  let polls = 0;
  /** How many of `incoming()` are written already. */
  let arrived = 0;

  /** Someone else's comments that have come since it was last asked (S37). */
  function others() {
    let list = [];
    try {
      list = incoming() ?? [];
    } catch {
      list = [];
    }
    if (!Array.isArray(list)) return;
    for (; arrived < list.length; arrived += 1) {
      try {
        world.arrive(list[arrived] ?? {}, new Date(now()).toISOString(), arrived + 1);
      } catch {
        // Not a comment it can place: left out.
      }
    }
  }
  /** Everything it was sent to write, in order: `{ name, variables, at, answer }`. */
  const sent = [];

  /** One write: GitHub's answer, `{ data, errors? }`. */
  function write(name, variables, at) {
    const n = sent.length + 1;
    let data;
    try {
      if (name === "Reply") {
        data = { comment: world.reply(variables.thread, variables.body, at, n) };
      } else if (name === "Comment") {
        data = {
          commentEdge: { node: world.addComment(variables.subject, variables.body, at, n) },
        };
      } else {
        data = { thread: world.resolve(variables.thread, at) };
      }
    } catch (error) {
      return {
        data: { [WRITES[name]]: null },
        errors: [
          { type: error.type ?? "UNPROCESSABLE", path: [WRITES[name]], message: error.message },
        ],
      };
    }
    return { data: { [WRITES[name]]: data } };
  }

  /** Writes and keeps: in the list, and in the file when there is one. */
  function record(name, variables, at) {
    const answer = write(name, variables, at);
    sent.push({ name, variables, at, refused: answer.errors?.[0]?.message ?? null });
    if (keep) writeFileSync(keep, JSON.stringify(sent, null, 2));
    return answer;
  }

  // What it was sent before this desk started: played again, in order, as it was.
  if (keep && existsSync(keep)) {
    let before = [];
    try {
      before = JSON.parse(readFileSync(keep, "utf8"));
    } catch {
      before = [];
    }
    for (const one of Array.isArray(before) ? before : []) {
      if (one && WRITES[one.name]) {
        const answer = write(one.name, one.variables ?? {}, one.at);
        sent.push({ ...one, refused: answer.errors?.[0]?.message ?? null });
      }
    }
  }

  async function graphql(init) {
    const auth = String(new Headers(init?.headers).get("authorization") ?? "");
    if (auth.replace(/^bearer\s+/i, "") !== MADE_UP_TOKEN) {
      return json(401, { message: "Bad credentials" });
    }
    others();
    const { query, variables = {} } = JSON.parse(String(init?.body ?? "{}"));
    const name = /^\s*(?:query|mutation)\s+(\w+)/.exec(String(query))?.[1];
    if (WRITES[name]) return json(200, record(name, variables, new Date(now()).toISOString()));
    if (name === "Mentionable") {
      try {
        const users = world.mentionable(variables.owner, variables.name, variables.q);
        return json(200, { data: { repository: { mentionableUsers: { nodes: users } } } });
      } catch (error) {
        return json(200, {
          data: { repository: null },
          errors: [{ type: error.type, path: ["repository"], message: error.message }],
        });
      }
    }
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

  async function fetch(url, init) {
    const address = String(url);
    if (away()) throw new TypeError("fetch failed");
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
  }
  fetch.sent = sent;
  return fetch;
}

/** The made-up GitHub's stand-in for `gh auth token`. */
export const madeUpGh = async () => MADE_UP_TOKEN;
