import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EVERY_MS, feedService } from "./feed-service.js";
import { ACCESS_TOKEN, DEVICE_CODE, GRAPHQL, gitHub } from "./github.js";
import { MADE_UP_TOKEN, madeUpFetch } from "./made-up.js";
import { routes } from "./main.js";

/*
 * The feed in the desk (feed-service.js): connecting each way, what is kept and where, what the page
 * is told, the limit's wait. GitHub is the made-up one throughout, behind a fetch of the test's own
 * that can refuse, fail, wait or count; the clock and timers are the test's.
 */

const base = mkdtempSync(join(tmpdir(), "spot-github-feed-test-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));
let homes = 0;
const newHome = () => join(base, `home-${++homes}`);

const NOW = Date.parse("2026-12-05T12:00:00Z");
const json = (status, body, headers = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });

/** The test's clock: `advance` runs the timers that fall due. */
function clock() {
  let at = NOW;
  let serial = 0;
  const due = new Map();
  const intervals = [];
  return {
    intervals,
    now: () => at,
    setTimeout: (fn, ms) => {
      due.set(++serial, { fn, at: at + ms });
      return serial;
    },
    clearTimeout: (id) => due.delete(id),
    setInterval: (fn, ms) => {
      intervals.push({ fn, ms });
      return intervals.length;
    },
    clearInterval: () => {},
    async advance(ms) {
      at += ms;
      for (const [id, one] of [...due]) {
        if (one.at <= at) {
          due.delete(id);
          await one.fn();
        }
      }
    },
  };
}

/**
 * GitHub for a test: the made-up one, unless `mode` says otherwise ("refuse": 401 to every
 * question; "limit": 403 with its reset; "away": no answer; "hang": an answer that never comes).
 * `device` answers the sign-in's token address in turn.
 */
function gitHubWorld(madeUpAnchor = NOW - 60_000) {
  const incoming = [];
  const inner = madeUpFetch(madeUpAnchor, { now: () => NOW, incoming: () => incoming });
  const world = {
    /** The made-up GitHub behind it: what it was sent to write is `made.sent` (S29). */
    made: inner,
    /** Comments by others, written in when GitHub is next asked (S37). */
    incoming,
    /** While set, a Details question waits for it (S29: a look that began before a write). */
    hold: null,
    mode: "ok",
    asked: [],
    device: [],
    reset: null,
    gh: 0,
    ghToken: MADE_UP_TOKEN,
    async fetch(url, init) {
      const address = String(url);
      world.asked.push({ url: address, body: init?.body ? String(init.body) : "" });
      if (address === ACCESS_TOKEN && world.device.length > 0)
        return json(200, world.device.shift());
      if (address === DEVICE_CODE) {
        return json(200, {
          device_code: "dev-1",
          user_code: "ABCD-1234",
          verification_uri: "https://github.com/login/device",
          expires_in: 900,
          interval: 5,
        });
      }
      if (address === GRAPHQL) {
        if (world.mode === "refuse") return json(401, { message: "Bad credentials" });
        if (world.mode === "limit") {
          return json(
            403,
            { message: "API rate limit exceeded" },
            {
              "x-ratelimit-remaining": "0",
              "x-ratelimit-reset": String(world.reset / 1000),
            },
          );
        }
        if (world.mode === "away") throw new TypeError("fetch failed");
        if (world.mode === "hang") return new Promise(() => {});
        if (world.hold && String(init?.body ?? "").includes("query Details")) {
          world.reached?.();
          await world.hold;
        }
      }
      return inner(url, init);
    },
    /** `gh auth token`: the made-up token, or no sign-in. */
    async ghAsk() {
      world.gh += 1;
      if (world.ghToken === null) throw new Error("no sign-in");
      return world.ghToken;
    },
  };
  return world;
}

function setUp({
  home = newHome(),
  world = gitHubWorld(),
  madeUp = null,
  demo = false,
  clientId = "",
} = {}) {
  const timers = clock();
  const told = { events: [], badges: [], logs: [] };
  const service = feedService({
    home,
    world: { fetch: (url, init) => world.fetch(url, init), gh: () => world.ghAsk() },
    madeUp,
    demo,
    clientId,
    emit: (name, data) => told.events.push([name, data]),
    badge: (count) => told.badges.push(count),
    log: (text) => told.logs.push(text),
    timers,
  });
  return { service, world, timers, told, home };
}

const refusalOf = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("It did not refuse.");
};
const items = (view) => view.groups.flatMap((group) => group.items);
const counts = (view) => view.groups.map((group) => group.items.length);

describe("connecting", () => {
  it("is not connected at first, and asks GitHub nothing", async () => {
    const { service, world, told } = setUp();
    service.start();
    await service.settled();
    expect(service.stateView()).toMatchObject({ connected: false, login: null, how: null });
    expect(world.asked).toEqual([]);
    expect(told.badges).toEqual([0]);
    service.stop();
  });

  it("with a pasted token: refused in GitHub's words; else kept in a file only the person can read", async () => {
    const { service, home } = setUp();
    const wrong = await refusalOf(service.connect("token", "ghp_not-a-token"));
    expect([wrong.statusCode, wrong.message]).toEqual([
      400,
      "GitHub did not take it: Bad credentials",
    ]);
    expect(service.stateView().connected).toBe(false);

    const state = await service.connect("token", MADE_UP_TOKEN);
    expect(state).toMatchObject({ connected: true, login: "ash", how: "token" });
    expect(statSync(join(home, "token")).mode & 0o777).toBe(0o600);
    expect(readFileSync(join(home, "token"), "utf8")).toBe(MADE_UP_TOKEN);
    expect(readFileSync(join(home, "github.json"), "utf8")).not.toContain(MADE_UP_TOKEN);
    await service.settled();
    expect(counts(service.feed())).toEqual([6, 3]);
    service.stop();
  });

  it("by the GitHub CLI's sign-in: offered with the account's name; one press; gh asked each time, nothing kept", async () => {
    const { service, world, home } = setUp();
    expect(await service.ways()).toEqual({ cli: { login: "ash" }, device: false });
    const state = await service.connectCli();
    expect(state).toMatchObject({ connected: true, login: "ash", how: "cli" });
    await service.settled();
    const before = world.gh;
    await service.look();
    expect(world.gh).toBeGreaterThan(before);
    for (const name of readdirSync(home)) {
      expect(readFileSync(join(home, name), "utf8"), name).not.toContain(MADE_UP_TOKEN);
    }
    service.stop();
  });

  it("does not offer the CLI's sign-in when gh has none", async () => {
    const world = gitHubWorld();
    world.ghToken = null;
    const { service } = setUp({ world });
    expect(await service.ways()).toEqual({ cli: null, device: false });
    const error = await refusalOf(service.connectCli());
    expect([error.statusCode, error.message]).toEqual([
      409,
      "The GitHub CLI is not signed in on this machine.",
    ]);
  });

  it("by GitHub's device sign-in: offered with a client ID; a code; it waits, slows down when told, and connects by itself", async () => {
    const without = setUp();
    expect((await refusalOf(without.service.startDevice())).statusCode).toBe(409);

    const { service, world, timers, told } = setUp({ clientId: "Iv1.desk" });
    expect(await service.ways()).toMatchObject({ device: true });
    expect(service.stateView().settings).toMatchObject({
      clientId: "Iv1.desk",
      clientIdFrom: "desk",
    });
    world.device.push(
      { error: "authorization_pending" },
      { error: "slow_down" },
      { access_token: MADE_UP_TOKEN, token_type: "bearer" },
    );
    const state = await service.startDevice();
    expect(state.device).toMatchObject({
      code: "ABCD-1234",
      page: "https://github.com/login/device",
      ended: null,
    });
    const codeAsked = world.asked.find((one) => one.url === DEVICE_CODE);
    expect(Object.fromEntries(new URLSearchParams(codeAsked.body))).toEqual({
      client_id: "Iv1.desk",
      scope: "repo read:org",
    });
    const polls = () => world.asked.filter((one) => one.url === ACCESS_TOKEN).length;
    await timers.advance(5_000); // pending
    await timers.advance(5_000); // slow down: 10 s from now on
    expect(polls()).toBe(2);
    await timers.advance(5_000);
    expect(polls()).toBe(2);
    await timers.advance(5_000); // the token
    expect(polls()).toBe(3);
    await service.settled();
    expect(service.stateView()).toMatchObject({ connected: true, how: "device", device: null });
    expect(told.events.some(([name, data]) => name === "state" && data.connected)).toBe(true);
    service.stop();
  });

  it("ends the device sign-in with words when the code runs out or is turned down", async () => {
    for (const [answer, words] of [
      [{ error: "expired_token" }, "The code ran out before it was used. Start again."],
      [{ error: "access_denied" }, "The sign-in was turned down on GitHub."],
    ]) {
      const { service, world, timers } = setUp({ clientId: "Iv1.desk" });
      world.device.push(answer);
      await service.startDevice();
      await timers.advance(5_000);
      expect(service.stateView()).toMatchObject({ connected: false, device: { ended: words } });
      service.stop();
    }
    // Its time over without an answer.
    const { service, world, timers } = setUp({ clientId: "Iv1.desk" });
    world.device.push(...Array.from({ length: 200 }, () => ({ error: "authorization_pending" })));
    await service.startDevice();
    for (let s = 0; s < 905; s += 5) await timers.advance(5_000);
    expect(service.stateView().device.ended).toBe(
      "The code ran out before it was used. Start again.",
    );
    service.stop();
  });

  it("takes a client ID from the page when the desk has none", async () => {
    const { service } = setUp();
    service.saveSettings({ clientId: " Iv1.page " });
    expect(service.stateView().settings).toMatchObject({
      clientId: "Iv1.page",
      clientIdFrom: "page",
    });
    expect(await service.ways()).toMatchObject({ device: true });
  });

  it("Disconnect forgets the token, the feed and what was done with it", async () => {
    const { service, home } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    service.forget();
    expect(service.stateView()).toMatchObject({ connected: false, reason: null });
    expect(readdirSync(home).sort()).toEqual(["github.json"]);
    expect(items(service.feed())).toEqual([]);
  });

  it("goes back to Connect GitHub, with the reason, when GitHub no longer takes the token", async () => {
    const { service, world, home } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    world.mode = "refuse";
    await service.look();
    expect(service.stateView()).toMatchObject({
      connected: false,
      reason: "GitHub no longer takes the token: Bad credentials",
    });
    expect(readdirSync(home)).not.toContain("token");
  });
});

describe("the token", () => {
  it("is in no route's answer, no event and no log line", async () => {
    const world = gitHubWorld();
    const { service, told } = setUp({ world, clientId: "Iv1.desk" });
    const handlers = new Map();
    const reply = { header: () => reply };
    routes({ route: (method, path, fn) => handlers.set(`${method} ${path}`, fn) }, service);
    const call = async (key, body = {}, query = {}) => {
      try {
        return await handlers.get(key)({ body, query, params: {} }, reply);
      } catch (error) {
        return { error: error.message };
      }
    };
    const answers = [];
    answers.push(await call("POST connect/token", { token: MADE_UP_TOKEN }));
    await service.settled();
    for (const key of ["GET state", "GET feed", "GET ways", "GET repositories", "POST refresh"]) {
      answers.push(await call(key));
    }
    await service.settled();
    const first = items(service.feed())[0];
    answers.push(
      await call("POST seen", { id: first.id }),
      await call("POST done", { id: first.id }),
    );
    answers.push(
      await call("GET mentionable", {}, { id: first.id, q: "pr" }),
      await call("POST reply", { id: first.id, body: "Seen, thanks." }),
      await call("POST resolve", { id: "PR_shopweb_39_thread_1" }),
    );
    answers.push(await call("PATCH settings", { bots: true }), await call("POST connect/device"));
    answers.push(await call("POST connect/cli"));
    // It goes wrong: GitHub refuses, then is away.
    world.mode = "away";
    answers.push(await call("POST refresh"));
    await service.settled();
    world.mode = "refuse";
    answers.push(await call("POST refresh"));
    await service.settled();
    answers.push(await call("GET state"), await call("POST disconnect"));

    expect(handlers.size).toBe(17);
    const said = JSON.stringify({ answers, told });
    expect(said).toContain("ash");
    expect(said).not.toContain(MADE_UP_TOKEN);
    expect(told.logs.length).toBeGreaterThan(0);
  });
});

describe("looking", () => {
  it("looks at once and then every minute while on", async () => {
    const { service, timers, world } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    service.start();
    await service.settled();
    expect(timers.intervals.map((one) => one.ms)).toEqual([EVERY_MS]);
    const before = world.asked.length;
    timers.intervals[0].fn();
    await service.settled();
    expect(world.asked.length).toBeGreaterThan(before);
    service.stop();
  });

  it("asks from two weeks back at first, then from the last look", async () => {
    const { service, world } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    const searches = () =>
      world.asked
        .filter((one) => one.url === GRAPHQL && one.body.includes("query Heads"))
        .map((one) => JSON.parse(one.body).variables.q);
    expect(searches()).toEqual([
      "author:@me updated:>=2026-11-21T12:00:00Z",
      "commenter:@me updated:>=2026-11-21T12:00:00Z",
      "mentions:@me updated:>=2026-11-21T12:00:00Z",
      "is:open is:pr review-requested:@me",
    ]);
    world.asked.length = 0;
    await service.look();
    expect(searches()[0]).toBe("author:@me updated:>=2026-12-05T11:50:00Z");
  });

  it("waits for GitHub's limit: until the time GitHub gives, and says so", async () => {
    const { service, world, timers } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    world.mode = "limit";
    world.reset = NOW + 5 * 60_000;
    await service.look();
    expect(service.feed().trouble).toEqual({ kind: "limit", until: NOW + 5 * 60_000 });
    world.mode = "ok";
    const before = world.asked.length;
    await timers.advance(2 * 60_000);
    await service.look();
    expect(world.asked.length).toBe(before);
    await timers.advance(4 * 60_000);
    await service.look();
    expect(world.asked.length).toBeGreaterThan(before);
    expect(service.feed().trouble).toBeNull();
  });

  it("says GitHub did not answer, keeps what it had, and tries again", async () => {
    const { service, world } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    world.mode = "away";
    await service.look();
    const feed = service.feed();
    expect(feed.trouble.kind).toBe("away");
    expect(counts(feed)).toEqual([6, 3]);
    world.mode = "ok";
    await service.look();
    expect(service.feed().trouble).toBeNull();
  });

  it("fills the page at once from what it kept, while GitHub has not answered yet", async () => {
    const first = setUp();
    await first.service.connect("token", MADE_UP_TOKEN);
    await first.service.settled();
    first.service.stop();

    const world = gitHubWorld();
    world.mode = "hang";
    const again = setUp({ home: first.home, world });
    again.service.start();
    const feed = again.service.feed();
    expect(counts(feed)).toEqual([6, 3]);
    expect(feed.requests).toHaveLength(2);
    expect(feed.lookedAt).not.toBeNull();
    expect(again.told.badges).toEqual([9]);
    again.service.stop();
  });

  it("holds the chosen repositories only, asked by name; and bots when they are shown", async () => {
    const { service, world } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    world.asked.length = 0;
    service.saveSettings({ repos: ["shop/billing"] });
    await service.settled();
    const feed = service.feed();
    expect(new Set(items(feed).map((item) => item.repo))).toEqual(new Set(["billing"]));
    expect(feed.requests.map((one) => one.repo)).toEqual(["billing"]);
    const asked = world.asked.filter((one) => one.body.includes("query Heads"));
    expect(
      asked.every((one) => JSON.parse(one.body).variables.q.endsWith("repo:shop/billing")),
    ).toBe(true);

    service.saveSettings({ repos: "all" });
    await service.settled();
    expect(counts(service.feed())).toEqual([6, 3]);
    service.saveSettings({ bots: true });
    // The made-up bot names the pull request's author: a mention, once bots are shown.
    expect(counts(service.feed())).toEqual([6, 4]);

    for (const bad of [{ repos: "some" }, { repos: [1] }, { bots: "yes" }]) {
      expect(
        (await refusalOf(Promise.resolve().then(() => service.saveSettings(bad)))).statusCode,
      ).toBe(400);
    }
  });

  it("marks an item seen when opened and puts it away with Done: the count follows", async () => {
    const { service, told } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    expect(service.feed().count).toBe(9);
    expect(service.feed().bin).toEqual([]);
    const [one, two] = items(service.feed());
    service.mark(one.id, "seen");
    expect(service.feed().count).toBe(8);
    expect(items(service.feed()).find((item) => item.id === one.id).new).toBe(false);
    service.mark(two.id, "done");
    expect(items(service.feed()).map((item) => item.id)).not.toContain(two.id);
    expect(service.feed().count).toBe(7);
    expect(told.badges.at(-1)).toBe(7);
    expect(told.events.at(-1)[0]).toBe("feed");
    // S37: it is in the bin, with when Done was pressed; the feed's route and event carry it.
    expect(service.feed().bin.map((line) => [line.id, line.title, line.doneAt])).toEqual([
      [two.id, two.title, new Date(NOW).toISOString()],
    ]);
    expect(told.events.at(-1)[1].bin.map((line) => line.id)).toEqual([two.id]);
    expect(
      (await refusalOf(Promise.resolve().then(() => service.mark("nothing", "done")))).statusCode,
    ).toBe(404);
  });
});

describe("the bin (S37)", () => {
  it("gives a done conversation back to the feed, new, when someone writes in it again; nothing else does", async () => {
    const { service, world } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    const thread = items(service.feed()).find((item) => item.id === "PR_shopweb_41_thread_1");
    service.mark(thread.id, "seen");
    service.mark(thread.id, "done");
    expect(service.feed().bin.map((line) => line.id)).toEqual([thread.id]);
    // Looking again, with nothing new, changes nothing.
    await service.look();
    expect(service.feed().bin.map((line) => line.id)).toEqual([thread.id]);
    // Priya writes in it.
    world.incoming.push({ by: "priya", on: thread.id, html: "<p>One more thing.</p>" });
    await service.look();
    const feed = service.feed();
    expect(feed.bin).toEqual([]);
    const back = items(feed).find((item) => item.id === thread.id);
    expect(back).toMatchObject({ new: true, group: "replies" });
    expect(back.comments.at(-1).author.login).toBe("priya");
    // Nothing was written to GitHub for any of it.
    expect(world.made.sent).toEqual([]);
  });

  it("does not hold a thread resolved on GitHub, by Resolve or by someone else", async () => {
    const { service } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    await service.resolve("PR_shopweb_39_thread_1");
    await service.settled();
    const feed = service.feed();
    expect(items(feed).map((item) => item.id)).not.toContain("PR_shopweb_39_thread_1");
    expect(feed.bin).toEqual([]);
  });
});

describe("what I opened (S37)", () => {
  it("is asked for and kept, but a conversation whose only claim is that I opened it is shown nowhere", async () => {
    const { service, world, home } = setUp();
    await service.connect("token", MADE_UP_TOKEN);
    await service.settled();
    // The search by author stays: a reply in a review thread on my own pull request needs it.
    const asked = world.asked
      .filter((one) => one.body.includes("query Heads"))
      .map((one) => JSON.parse(one.body).variables.q);
    expect(asked.some((q) => q.startsWith("author:@me "))).toBe(true);
    // Bob's comment on Ash's shop-web#41 answers nothing of Ash's and names nobody.
    const kept = JSON.parse(readFileSync(join(home, "feed.json"), "utf8"));
    expect(Object.keys(kept.nodes)).toContain("PR_shopweb_41");
    const feed = service.feed();
    expect(items(feed).map((item) => item.id)).not.toContain("talk:PR_shopweb_41");
    expect(feed.bin.map((line) => line.id)).not.toContain("talk:PR_shopweb_41");
    expect(feed.count).toBe(items(feed).filter((item) => item.new).length);
    // Its review thread, where Ash asked first, is a reply.
    expect(feed.groups[0].items.map((item) => item.id)).toContain("PR_shopweb_41_thread_1");
    const done = await refusalOf(
      Promise.resolve().then(() => service.mark("talk:PR_shopweb_41", "done")),
    );
    expect(done.statusCode).toBe(404);
  });
});

describe("the demo", () => {
  const madeUpOf = () => ({
    fetch: madeUpFetch(NOW - 60_000),
    gh: async () => MADE_UP_TOKEN,
    token: MADE_UP_TOKEN,
    login: "ash",
    avatarUrl: "/extensions/github/made-up/ash.svg",
  });

  it("is connected to the made-up GitHub; a real account takes its place; Disconnect goes back", async () => {
    const world = gitHubWorld();
    const { service } = setUp({ world, madeUp: madeUpOf(), demo: true });
    service.start();
    await service.settled();
    expect(service.stateView()).toMatchObject({ connected: true, how: "made-up", demo: true });
    expect(counts(service.feed())).toEqual([6, 3]);
    // The made-up GitHub is not the world the ways use.
    expect(world.asked).toEqual([]);

    service.saveSettings({ repos: ["shop/billing"] });
    await service.connect("token", MADE_UP_TOKEN);
    expect(service.stateView()).toMatchObject({ how: "token", settings: { repos: "all" } });
    await service.settled();
    expect(world.asked.length).toBeGreaterThan(0);

    service.forget();
    await service.settled();
    expect(service.stateView()).toMatchObject({ connected: true, how: "made-up" });
    service.stop();
  });

  it("is never refused into Connect GitHub by the made-up GitHub", async () => {
    const madeUp = madeUpOf();
    const inner = madeUp.fetch;
    let refuse = false;
    madeUp.fetch = (url, init) =>
      refuse ? Promise.resolve(json(401, { message: "Bad credentials" })) : inner(url, init);
    const { service } = setUp({ madeUp, demo: true });
    refuse = true;
    await service.look();
    expect(service.stateView()).toMatchObject({ connected: true, how: "made-up" });
    expect(service.feed().trouble.kind).toBe("away");
  });
});

// ── writing (unit S29) ─────────────────────────────────────────────────────────

describe("writing to GitHub (unit S29)", () => {
  const item = (service, id) => items(service.feed()).find((one) => one.id === id);
  const writes = (world) => world.made.sent.map((one) => [one.name, one.variables]);
  const connected = async () => {
    const set = setUp();
    await set.service.connect("token", MADE_UP_TOKEN);
    await set.service.settled();
    return set;
  };

  it("replies in a review thread: sent as typed; the comment GitHub made shows at once; the item is seen", async () => {
    const { service, world, told } = await connected();
    const id = "PR_shopweb_41_thread_1";
    expect(item(service, id)).toMatchObject({
      new: true,
      reply: { to: "thread", can: true, why: null },
      canResolve: true,
    });
    const before = service.feed().count;
    const body = "Yes: a price change clears it.\n\n@priya, see `cache.ts`.";
    const view = await service.reply(id, body);
    expect(writes(world)).toEqual([["Reply", { thread: id, body }]]);
    const shown = view.groups.flatMap((group) => group.items).find((one) => one.id === id);
    expect(shown.new).toBe(false);
    expect(view.count).toBe(before - 1);
    expect(shown.comments.at(-1)).toMatchObject({
      author: { login: "ash" },
      mine: true,
      earlier: false,
      at: new Date(NOW).toISOString(),
    });
    expect(shown.comments.at(-1).html).toContain(
      'href="https://github.example.test/priya">@priya</a>',
    );
    expect(told.badges.at(-1)).toBe(before - 1);
    expect(told.events.at(-1)).toEqual(["feed", view]);
    // On the next look GitHub has it too: once, not twice.
    await service.settled();
    await service.look();
    const again = item(service, id);
    expect(
      again.comments.filter((c) => c.mine && c.at === new Date(NOW).toISOString()),
    ).toHaveLength(1);
    expect(again.new).toBe(false);
  });

  it("comments on an issue and on a pull request: their own comments have no threads, so it is a new comment", async () => {
    const { service, world } = await connected();
    expect(item(service, "talk:I_feed_7").reply).toEqual({ to: "issue", can: true, why: null });
    expect(item(service, "talk:PR_billing_18").reply).toEqual({ to: "pr", can: true, why: null });
    expect(item(service, "talk:I_feed_7").canResolve).toBe(false);
    await service.reply("talk:I_feed_7", "Every blank: I will fix the importer.");
    await service.reply("talk:PR_billing_18", "Yes, a follow-up.");
    expect(writes(world)).toEqual([
      ["Comment", { subject: "I_feed_7", body: "Every blank: I will fix the importer." }],
      ["Comment", { subject: "PR_billing_18", body: "Yes, a follow-up." }],
    ]);
    expect(item(service, "talk:I_feed_7").comments.at(-1).html).toBe(
      '<p dir="auto">Every blank: I will fix the importer.</p>',
    );
  });

  it("keeps a write in place while a look that began before it finishes", async () => {
    const { service, world } = await connected();
    let release;
    world.hold = new Promise((done) => {
      release = done;
    });
    const reached = new Promise((done) => {
      world.reached = done;
    });
    // Something changed on GitHub, so the look asks for details, and waits there.
    await gitHub(world.made).comment(MADE_UP_TOKEN, "I_feed_9", "Seen from elsewhere.");
    const looking = service.look();
    await reached;
    world.reached = null;
    await service.reply("talk:I_feed_7", "On it.");
    world.hold = null;
    release();
    await looking;
    // The look that began before it has saved what it learnt: the reply is still there.
    expect(item(service, "talk:I_feed_7").comments.at(-1).html).toBe('<p dir="auto">On it.</p>');
    expect(item(service, "talk:I_feed_9").comments.at(-1).html).toContain("Seen from elsewhere.");
    await service.settled();
    expect(item(service, "talk:I_feed_7").comments.at(-1).html).toBe('<p dir="auto">On it.</p>');
  });

  it("refuses in GitHub's words, keeps nothing and changes nothing; a word is needed first", async () => {
    const { service, world } = await connected();
    const before = JSON.stringify(service.feed());
    world.mode = "away";
    const away = await refusalOf(service.reply("talk:I_feed_7", "On it."));
    expect([away.statusCode, away.message]).toEqual([
      502,
      "GitHub did not answer. Try again in a minute.",
    ]);
    world.mode = "ok";
    const empty = await refusalOf(service.reply("talk:I_feed_7", "  \n "));
    expect([empty.statusCode, empty.message]).toEqual([400, "Write something first."]);
    const long = await refusalOf(service.reply("talk:I_feed_7", "x".repeat(65_537)));
    expect(long.statusCode).toBe(400);
    expect((await refusalOf(service.reply("talk:nothing", "Hello."))).statusCode).toBe(404);
    expect(JSON.stringify(service.feed())).toBe(before);
    expect(world.made.sent).toEqual([]);
  });

  it("at GitHub's limit, says when to try again on the 24-hour clock (unit S38)", async () => {
    const { service, world } = await connected();
    world.mode = "limit";
    // 16:10 where the test runs: the time is said in the viewer's own time zone.
    world.reset = new Date(2026, 11, 5, 16, 10).getTime();
    const limit = await refusalOf(service.reply("talk:I_feed_7", "On it."));
    expect([limit.statusCode, limit.message]).toEqual([
      429,
      "GitHub's limit is reached. Try again at 16:10.",
    ]);
    expect(world.made.sent).toEqual([]);
  });

  it("says why nothing can be written in the locked conversation, and sends nothing there", async () => {
    const { service, world } = await connected();
    const locked = item(service, "talk:I_billing_22");
    expect(locked.reply).toEqual({
      to: "issue",
      can: false,
      why: "Locked on GitHub as resolved: it takes no new comments.",
    });
    const refused = await refusalOf(service.reply("talk:I_billing_22", "Fixed?"));
    expect([refused.statusCode, refused.message]).toEqual([
      409,
      "Locked on GitHub as resolved: it takes no new comments.",
    ]);
    expect(world.made.sent).toEqual([]);
  });

  it("says GitHub's reason when it refuses a write it was sent", async () => {
    const { service, world } = await connected();
    // The made-up GitHub locks the issue after the page last looked.
    const inner = world.made;
    const fetch = world.fetch;
    world.fetch = async (url, init) => {
      if (String(init?.body ?? "").includes("mutation Comment")) {
        return json(200, {
          data: { addComment: null },
          errors: [
            { type: "FORBIDDEN", message: "Resource not accessible by personal access token" },
          ],
        });
      }
      return fetch(url, init);
    };
    const refused = await refusalOf(service.reply("talk:I_feed_7", "On it."));
    expect([refused.statusCode, refused.message]).toEqual([
      422,
      "GitHub did not take it: Resource not accessible by personal access token",
    ]);
    expect(item(service, "talk:I_feed_7").comments.some((c) => c.html.includes("On it."))).toBe(
      false,
    );
    expect(inner.sent).toEqual([]);
  });

  it("resolves only where GitHub lets me: the thread leaves the feed and the count falls; Done never writes", async () => {
    const { service, world, told } = await connected();
    const all = items(service.feed());
    // Resolve is offered on review threads I may resolve, and nowhere else.
    expect(
      all
        .filter((one) => one.canResolve)
        .map((one) => one.id)
        .sort(),
    ).toEqual(["PR_shopweb_39_thread_1", "PR_shopweb_41_thread_1"]);
    for (const one of all.filter((x) => x.kind === "talk")) expect(one.canResolve).toBe(false);
    expect(item(service, "PR_feed_12_thread_1").canResolve).toBe(false);

    // Done puts away here alone: nothing is written.
    service.mark("talk:PR_billing_18", "done");
    expect(world.made.sent).toEqual([]);
    expect(world.asked.filter((one) => one.body.includes("mutation"))).toEqual([]);

    const before = service.feed().count;
    const view = await service.resolve("PR_shopweb_41_thread_1");
    expect(writes(world)).toEqual([["Resolve", { thread: "PR_shopweb_41_thread_1" }]]);
    expect(view.groups.flatMap((g) => g.items).map((one) => one.id)).not.toContain(
      "PR_shopweb_41_thread_1",
    );
    expect(view.count).toBe(before - 1);
    expect(told.badges.at(-1)).toBe(before - 1);
    // Gone for good: the next look finds it resolved on GitHub.
    await service.settled();
    await service.look();
    expect(item(service, "PR_shopweb_41_thread_1")).toBeUndefined();

    for (const id of ["talk:I_feed_7", "PR_feed_12_thread_1"]) {
      expect((await refusalOf(service.resolve(id))).statusCode, id).toBe(409);
    }
    expect(world.made.sent).toHaveLength(1);
  });

  it("offers the people who can be named in the item's repository, narrowed; me left out; nothing on trouble", async () => {
    const { service, world } = await connected();
    const people = await service.mentionable("talk:I_billing_22", "");
    expect(people.map((one) => one.login)).toEqual([
      "bob",
      "priya",
      "mo",
      "cleo",
      "femi",
      "jun",
      "rosa",
    ]);
    expect(people[1]).toEqual({
      login: "priya",
      name: "Priya",
      picture: "/extensions/github/made-up/priya.svg",
    });
    expect((await service.mentionable("talk:I_feed_7", "pr")).map((one) => one.login)).toEqual([
      "priya",
    ]);
    const asked = world.asked.filter((one) => one.body.includes("query Mentionable")).at(-1);
    expect(JSON.parse(asked.body).variables).toEqual({
      owner: "shop",
      name: "feed-service",
      q: "pr",
    });
    world.mode = "away";
    expect(await service.mentionable("talk:I_feed_7", "pr")).toEqual([]);
    world.mode = "refuse";
    expect(await service.mentionable("talk:I_feed_7", "pr")).toEqual([]);
    world.mode = "ok";
    expect(await service.mentionable("talk:nothing", "")).toEqual([]);
  });
});
