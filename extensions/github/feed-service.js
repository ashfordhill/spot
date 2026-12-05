import { buildFeed, prune, REQUESTED, SEARCHES, sinceOf, withRepos } from "./feed.js";
import { BODY_MAX, gitHub, Trouble } from "./github.js";
import { store as openStore } from "./store.js";

/*
 * The feed (unit S28), in the desk: connecting an account, looking every minute, keeping what
 * GitHub said, and what the page is told. main.js gives it its world and its routes.
 *
 * Two worlds: `real` (the fetch and the `gh` that reach GitHub) and `madeUp` (made-up.js). A
 * connection made by a way the page offers uses `real`; the demo's own connection, "made-up", uses
 * `madeUp`. The tests give both as stand-ins.
 *
 * The page learns `{ connected, login, how, picture, … }`, never a token. A token is in no route's
 * answer, no event and no log line.
 *
 * It writes to GitHub (unit S29) only when the page asks, which is when a person presses a button:
 * a reply in a review thread, a comment on a pull request or an issue, a thread resolved. What
 * GitHub answers is put in the kept feed at once (the comment as GitHub made it, the thread
 * resolved), and stays there while a look that began before it finishes.
 */

/** How often it looks while it is on. */
export const EVERY_MS = 60_000;
/** The ways the page offers are asked again after this. */
const WAYS_MS = 30_000;
/** Pictures kept in memory. */
const PICTURES = 300;

const words = (error) => (error instanceof Error ? error.message : String(error));

/** An error a route answers with: `{ error }` and its status. */
const refusal = (status, message) => Object.assign(new Error(message), { statusCode: status });

/**
 * `world`: `{ fetch, gh }`, where `gh()` gives the GitHub CLI's token (or throws). `madeUp`: the
 * demo's world, used for the connection "made-up". `demo`: the desk runs the demo (connected to
 * the made-up GitHub until a real account is connected). `clientId`: the desk's own client ID for
 * the device sign-in (SPOT_GITHUB_CLIENT_ID), else the page's. `timers`: the clock and timers.
 */
export function feedService({
  home,
  world,
  madeUp,
  demo = false,
  clientId: deskClientId = "",
  emit = () => {},
  badge = () => {},
  log = () => {},
  timers = { now: () => Date.now(), setTimeout, clearTimeout, setInterval, clearInterval },
}) {
  const kept = openStore(home);
  const now = () => timers.now();
  const realHub = gitHub(world.fetch, { now });
  const madeUpHub = madeUp ? gitHub(madeUp.fetch, { now }) : null;
  const MADE_UP = madeUp
    ? { how: "made-up", login: madeUp.login, avatarUrl: madeUp.avatarUrl }
    : null;

  let looking = null;
  let again = false;
  let trouble = null;
  let device = null;
  let waysCache = null;
  let timer = null;
  let stopped = false;
  const pictures = new Map();
  /** What was written here and is not yet in what GitHub was last asked (S29). */
  let written = [];

  /** The connection: the one kept, else the demo's made-up one. */
  const connection = () => kept.connection() ?? (demo ? MADE_UP : null);
  const hubOf = (one) => (one?.how === "made-up" ? madeUpHub : realHub);

  async function tokenOf(one) {
    if (one.how === "made-up") return madeUp.token;
    if (one.how === "cli") {
      try {
        return await world.gh();
      } catch {
        throw new Trouble("refused", "The GitHub CLI is not signed in now.");
      }
    }
    const token = kept.token();
    if (!token) throw new Trouble("refused", "The token is not kept here any more.");
    return token;
  }

  /** A picture's address for the page: one of the extension's own, else through its own route. */
  const picture = (url) => {
    if (typeof url !== "string" || url === "") return null;
    if (url.startsWith("/extensions/github/")) return url;
    if (url.startsWith("https://"))
      return `/extensions/github/api/picture?src=${encodeURIComponent(url)}`;
    return null;
  };

  // ── what the page is told ───────────────────────────────────────────────────

  function stateView() {
    const one = connection();
    const settings = kept.settings();
    return {
      connected: one !== null,
      login: one?.login ?? null,
      how: one?.how ?? null,
      picture: picture(one?.avatarUrl ?? null),
      reason: one ? null : kept.reason(),
      demo,
      device: device
        ? {
            code: device.userCode,
            page: device.verificationUri,
            until: new Date(device.expiresAt).toISOString(),
            ended: device.ended,
          }
        : null,
      settings: {
        repos: settings.repos,
        bots: settings.bots,
        clientId: deskClientId || settings.clientId,
        clientIdFrom: deskClientId ? "desk" : settings.clientId ? "page" : null,
      },
    };
  }

  function feedView() {
    const one = connection();
    const feed = kept.feed();
    const mine = one && feed.me && feed.me.toLowerCase() === one.login.toLowerCase();
    const { view, marks } = buildFeed({
      kept: mine ? feed : { nodes: {}, requests: [] },
      me: one?.login ?? "",
      settings: kept.settings(),
      marks: kept.marks(),
      now: now(),
      picture,
    });
    return {
      view: {
        ...view,
        connected: one !== null,
        lookedAt: mine ? feed.lookedAt : null,
        trouble: trouble ? { kind: trouble.kind, until: trouble.until } : null,
      },
      marks,
    };
  }

  /** Tells the page, and sets the count: the new items. */
  function tell({ state = false } = {}) {
    const { view, marks } = feedView();
    // Written only when this look learnt something (a thread found resolved, a mark forgotten).
    if (JSON.stringify(marks) !== JSON.stringify(kept.marks())) kept.saveMarks(marks);
    badge(view.count);
    emit("feed", view);
    if (state) emit("state", stateView());
    return view;
  }

  // ── looking ─────────────────────────────────────────────────────────────────

  async function lookNow() {
    const one = connection();
    if (!one) return;
    if (trouble?.kind === "limit" && now() < trouble.until) return;
    const hub = hubOf(one);
    const started = now();
    try {
      const token = await tokenOf(one);
      let feed = kept.feed();
      if (!feed.me || feed.me.toLowerCase() !== one.login.toLowerCase()) {
        feed = { nodes: {}, requests: [], lookedAt: null, me: one.login };
      }
      const { repos } = kept.settings();
      const named = Array.isArray(repos) ? repos : null;
      if (named && named.length === 0) {
        // "Only these" with none ticked: nothing to ask for.
        feed = { ...feed, requests: [], lookedAt: new Date(started).toISOString() };
      } else {
        const since = sinceOf(feed.lookedAt, started);
        const found = new Map();
        for (const base of Object.values(SEARCHES)) {
          for (const head of await hub.search(
            token,
            withRepos(`${base} updated:>=${since}`, named),
          )) {
            found.set(head.id, head);
          }
        }
        const requests = await hub.search(token, withRepos(REQUESTED, named), 50);
        const stale = [...found.values()]
          .filter((head) => feed.nodes[head.id]?.updatedAt !== head.updatedAt)
          .map((head) => head.id);
        const nodes = { ...feed.nodes };
        for (const node of await hub.details(token, stale)) nodes[node.id] = node;
        feed = prune(
          { ...feed, nodes, requests, lookedAt: new Date(started).toISOString(), me: one.login },
          started,
        );
      }
      const still = connection();
      if (stopped || still?.how !== one.how || still?.login !== one.login) return;
      kept.saveFeed(withWritten(feed));
      trouble = null;
      tell();
    } catch (error) {
      if (stopped) return;
      if (error instanceof Trouble && error.kind === "refused" && one.how !== "made-up") {
        // A token GitHub no longer takes: back to "Connect GitHub", with the reason.
        forget(
          one.how === "cli"
            ? `GitHub no longer takes the GitHub CLI's sign-in: ${error.message}`
            : `GitHub no longer takes the token: ${error.message}`,
        );
        return;
      }
      trouble =
        error instanceof Trouble && error.kind === "limit"
          ? { kind: "limit", until: error.until }
          : { kind: "away", until: started + EVERY_MS };
      log(`GitHub: ${words(error)}`);
      tell();
    }
  }

  /** One look at a time; asked for while one runs, another follows it. */
  function look() {
    if (looking) {
      again = true;
      return looking;
    }
    looking = lookNow().finally(() => {
      looking = null;
      if (again && !stopped) {
        again = false;
        void look();
      }
    });
    return looking;
  }

  // ── connecting ──────────────────────────────────────────────────────────────

  /** Connects with a token found good: kept unless it is the CLI's. */
  async function connect(how, token) {
    let who;
    try {
      who = await realHub.viewer(token);
    } catch (error) {
      if (error instanceof Trouble && (error.kind === "refused" || error.kind === "said")) {
        throw refusal(400, `GitHub did not take it: ${error.message}`);
      }
      throw refusal(502, "GitHub did not answer. Try again in a minute.");
    }
    const before = connection();
    if (how === "cli") kept.forgetToken();
    else kept.saveToken(token);
    kept.saveConnection({ how, login: who.login, avatarUrl: who.avatarUrl });
    kept.saveReason(null);
    if (
      !before ||
      before.login.toLowerCase() !== who.login.toLowerCase() ||
      before.how === "made-up"
    ) {
      // Another account: its own feed, from all it can see.
      kept.forgetFeed();
      kept.saveSettings({ repos: "all" });
    }
    trouble = null;
    pictures.clear();
    tell({ state: true });
    void look();
    return stateView();
  }

  /** Forgets the token and the feed; `reason` is why, when GitHub refused it. */
  function forget(reason = null) {
    written = [];
    kept.forgetToken();
    kept.saveConnection(null);
    kept.saveReason(reason);
    kept.forgetFeed();
    kept.saveSettings({ repos: "all" });
    trouble = null;
    tell({ state: true });
    if (demo) void look();
  }

  function clientId() {
    return deskClientId || kept.settings().clientId || "";
  }

  function stopDevice() {
    if (device?.timer) timers.clearTimeout(device.timer);
    device = null;
  }

  async function startDevice() {
    const id = clientId();
    if (!id) throw refusal(409, "There is no client ID: set one under Advanced.");
    stopDevice();
    let code;
    try {
      code = await realHub.deviceCode(id);
    } catch (error) {
      if (error instanceof Trouble && error.kind === "said") {
        throw refusal(400, `GitHub did not start the sign-in: ${error.message}`);
      }
      throw refusal(502, "GitHub did not answer. Try again in a minute.");
    }
    const mine = {
      ...code,
      expiresAt: now() + code.expiresIn * 1000,
      interval: code.interval,
      ended: null,
      timer: null,
    };
    device = mine;
    const end = (words) => {
      if (device !== mine) return;
      mine.ended = words;
      mine.timer = null;
      emit("state", stateView());
    };
    const poll = async () => {
      if (device !== mine || stopped) return;
      if (now() >= mine.expiresAt) return end("The code ran out before it was used. Start again.");
      let answer;
      try {
        answer = await realHub.deviceToken(id, mine.deviceCode);
      } catch (error) {
        if (error instanceof Trouble && error.kind === "ended") return end(error.message);
        answer = { wait: "pending" };
      }
      if (device !== mine || stopped) return;
      if (answer.token) {
        device = null;
        try {
          await connect("device", answer.token);
        } catch (error) {
          device = mine;
          end(words(error));
        }
        return;
      }
      // "slow_down": 5 seconds longer each time, or what GitHub says.
      if (answer.wait === "slower")
        mine.interval = Math.max(mine.interval + 5, answer.interval ?? 0);
      mine.timer = timers.setTimeout(poll, mine.interval * 1000);
    };
    mine.timer = timers.setTimeout(poll, mine.interval * 1000);
    emit("state", stateView());
    return stateView();
  }

  /** The ways the page offers: the CLI's sign-in when gh has a token; the device sign-in. */
  async function ways() {
    if (waysCache && now() - waysCache.at < WAYS_MS) return waysCache.ways;
    let cli = null;
    try {
      const token = await world.gh();
      const who = await realHub.viewer(token);
      cli = { login: who.login };
    } catch {
      cli = null;
    }
    const found = { cli, device: clientId() !== "" };
    waysCache = { at: now(), ways: found };
    return found;
  }

  // ── writing (unit S29) ──────────────────────────────────────────────────────

  /** The kept pull request or issue a conversation is part of, and its thread if it is one. */
  function placeIn(feed, change) {
    const node = feed.nodes?.[change.nodeId];
    if (!node) return null;
    const thread = change.threadId
      ? (node.reviewThreads?.nodes ?? []).find((one) => one?.id === change.threadId)
      : null;
    if (change.threadId && !thread) return null;
    return { node, thread };
  }

  /**
   * The feed with what was written here put in: a comment GitHub made and a thread it resolved,
   * until GitHub's own answer to a look holds them.
   */
  function withWritten(feed) {
    const next = structuredClone(feed);
    written = written.filter((change) => {
      const place = placeIn(next, change);
      if (!place) return false;
      if (change.comment) {
        const list = place.thread ? place.thread.comments : place.node.comments;
        if (!list) return false;
        list.nodes = list.nodes ?? [];
        if (list.nodes.some((one) => one?.id === change.comment.id)) return false;
        list.nodes.push(change.comment);
        return true;
      }
      if (place.thread.isResolved) return false;
      place.thread.isResolved = true;
      place.thread.viewerCanResolve = false;
      return true;
    });
    return next;
  }

  /** Writes `change` into the kept feed at once, and keeps it until a look holds it. */
  function keepWritten(change) {
    written.push(change);
    kept.saveFeed(withWritten(kept.feed()));
  }

  /** The item the page names, as the page sees it now: 404 when there is none. */
  function itemOf(id) {
    const { view } = feedView();
    const item = view.groups.flatMap((group) => group.items).find((one) => one.id === id);
    if (!item) throw refusal(404, "There is no such item in the feed.");
    return item;
  }

  /** A write's trouble, in words for the page: GitHub's own reason where it gave one. */
  function writeRefusal(error) {
    if (!(error instanceof Trouble))
      return refusal(502, "GitHub did not answer. Try again in a minute.");
    if (error.kind === "said") return refusal(422, `GitHub did not take it: ${error.message}`);
    if (error.kind === "refused") {
      return refusal(422, `GitHub no longer takes this sign-in: ${error.message}`);
    }
    if (error.kind === "limit") {
      const at = new Date(error.until ?? now()).toLocaleTimeString("en-US", {
        hour: "numeric",
        minute: "2-digit",
      });
      return refusal(429, `GitHub's limit is reached. Try again at ${at}.`);
    }
    return refusal(502, "GitHub did not answer. Try again in a minute.");
  }

  /**
   * A reply in a review thread, or a new comment on a pull request or an issue: sent to GitHub as
   * it is written. The comment GitHub made is in the feed at once, and the item counts as seen.
   */
  async function reply(id, body) {
    if (typeof body !== "string" || body.trim() === "")
      throw refusal(400, "Write something first.");
    if (body.length > BODY_MAX) {
      throw refusal(400, `GitHub takes ${BODY_MAX.toLocaleString("en-US")} characters at most.`);
    }
    const item = itemOf(id);
    if (!item.reply.can) throw refusal(409, item.reply.why);
    const one = connection();
    const hub = hubOf(one);
    const nodeId = item.kind === "thread" ? nodeOfThread(item.id) : item.id.replace(/^talk:/, "");
    let made;
    try {
      const token = await tokenOf(one);
      made =
        item.kind === "thread"
          ? await hub.reply(token, item.id, body)
          : await hub.comment(token, nodeId, body);
    } catch (error) {
      log(`GitHub: ${words(error)}`);
      throw writeRefusal(error);
    }
    keepWritten({ nodeId, threadId: item.kind === "thread" ? item.id : null, comment: made });
    const marks = kept.marks();
    marks[id] = {
      ...(marks[id] ?? {}),
      seen: [marks[id]?.seen ?? "", String(made.createdAt)].sort().at(-1),
    };
    kept.saveMarks(marks);
    void look();
    return tell();
  }

  /** The pull request a kept review thread is part of. */
  function nodeOfThread(threadId) {
    for (const node of Object.values(kept.feed().nodes ?? {})) {
      if ((node.reviewThreads?.nodes ?? []).some((one) => one?.id === threadId)) return node.id;
    }
    throw refusal(404, "There is no such item in the feed.");
  }

  /** Resolves a review thread on GitHub, where GitHub lets me: it leaves the feed. */
  async function resolve(id) {
    const item = itemOf(id);
    if (item.kind !== "thread") throw refusal(409, "Only a review thread can be resolved.");
    if (!item.canResolve) throw refusal(409, "GitHub does not let you resolve this thread.");
    const one = connection();
    let done;
    try {
      done = await hubOf(one).resolve(await tokenOf(one), id);
    } catch (error) {
      log(`GitHub: ${words(error)}`);
      throw writeRefusal(error);
    }
    if (done.isResolved) keepWritten({ nodeId: nodeOfThread(id), threadId: id, resolved: true });
    void look();
    return tell();
  }

  /**
   * The people who can be named with @ where an item is, narrowed by what was typed: nothing at all
   * (never an error) when GitHub does not answer.
   */
  async function mentionable(id, query) {
    let item;
    try {
      item = itemOf(id);
    } catch {
      return [];
    }
    const one = connection();
    try {
      const people = await hubOf(one).mentionable(
        await tokenOf(one),
        item.full,
        String(query ?? "").slice(0, 40),
      );
      return people
        .filter((person) => person.login.toLowerCase() !== one.login.toLowerCase())
        .map((person) => ({
          login: person.login,
          name: person.name,
          picture: picture(person.avatarUrl),
        }));
    } catch {
      return [];
    }
  }

  // ── what the page asks ──────────────────────────────────────────────────────

  async function picturePlease(src) {
    if (pictures.has(src)) return pictures.get(src);
    const one = connection();
    const got = await hubOf(one ?? { how: "real" }).picture(src);
    pictures.set(src, got);
    if (pictures.size > PICTURES) pictures.delete(pictures.keys().next().value);
    return got;
  }

  async function repositories() {
    const one = connection();
    if (!one) throw refusal(409, "GitHub is not connected.");
    try {
      return await hubOf(one).repositories(await tokenOf(one));
    } catch (error) {
      throw refusal(502, error instanceof Trouble ? error.message : "GitHub did not answer.");
    }
  }

  function saveSettings(patch) {
    const next = {};
    if (patch.repos !== undefined) {
      const ok =
        patch.repos === "all" ||
        (Array.isArray(patch.repos) && patch.repos.every((one) => typeof one === "string"));
      if (!ok) throw refusal(400, 'repos is "all" or a list of repositories.');
      next.repos = patch.repos === "all" ? "all" : [...new Set(patch.repos)];
    }
    if (patch.bots !== undefined) {
      if (typeof patch.bots !== "boolean") throw refusal(400, "bots is true or false.");
      next.bots = patch.bots;
    }
    if (patch.clientId !== undefined) {
      if (typeof patch.clientId !== "string" || patch.clientId.length > 100) {
        throw refusal(400, "clientId is a client ID's few letters and digits.");
      }
      next.clientId = patch.clientId.trim();
      waysCache = null;
    }
    const before = kept.settings();
    kept.saveSettings(next);
    if (next.repos !== undefined && JSON.stringify(next.repos) !== JSON.stringify(before.repos)) {
      // Other repositories: look again from two weeks back.
      kept.saveFeed({ ...kept.feed(), lookedAt: null });
      void look();
    }
    tell({ state: true });
    return stateView();
  }

  /**
   * Marks an item seen (`seen`) or done (`done`), as of its newest comment. Done also keeps when it
   * was pressed (`doneAt`, S37), for the bin's line.
   */
  function mark(id, what) {
    const { view } = feedView();
    const item = view.groups.flatMap((group) => group.items).find((one) => one.id === id);
    if (!item) throw refusal(404, "There is no such item in the feed.");
    const marks = kept.marks();
    marks[id] = { ...(marks[id] ?? {}), [what]: item.at };
    if (what === "done") marks[id].doneAt = new Date(now()).toISOString();
    kept.saveMarks(marks);
    return tell();
  }

  return {
    stateView,
    feed: () => feedView().view,
    look,
    connect,
    forget,
    ways,
    startDevice,
    stopDevice: () => {
      stopDevice();
      emit("state", stateView());
    },
    picture: picturePlease,
    repositories,
    saveSettings,
    mark,
    reply,
    resolve,
    mentionable,
    /** The token the CLI gives, for "Use the GitHub CLI's sign-in". */
    async connectCli() {
      let token;
      try {
        token = await world.gh();
      } catch {
        throw refusal(409, "The GitHub CLI is not signed in on this machine.");
      }
      return connect("cli", token);
    },
    /** Starts: the count from the kept feed at once, a look, then one every minute. */
    start() {
      tell();
      void look();
      timer = timers.setInterval(() => void look(), EVERY_MS);
    },
    stop() {
      stopped = true;
      stopDevice();
      if (timer) timers.clearInterval(timer);
      timer = null;
    },
    /** For the tests: the look under way, if any. */
    settled: () => looking ?? Promise.resolve(),
  };
}
