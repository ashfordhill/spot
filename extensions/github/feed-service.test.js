import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { EVERY_MS, feedService } from "./feed-service.js";
import { ACCESS_TOKEN, DEVICE_CODE, GRAPHQL } from "./github.js";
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
  const inner = madeUpFetch(madeUpAnchor);
  const world = {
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
    expect(counts(service.feed())).toEqual([4, 3, 3]);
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

    expect(handlers.size).toBe(14);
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
    expect(counts(feed)).toEqual([4, 3, 3]);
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
    expect(counts(feed)).toEqual([4, 3, 3]);
    expect(feed.requests).toHaveLength(2);
    expect(feed.lookedAt).not.toBeNull();
    expect(again.told.badges).toEqual([10]);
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
    expect(counts(service.feed())).toEqual([4, 3, 3]);
    service.saveSettings({ bots: true });
    expect(counts(service.feed())).toEqual([5, 3, 3]);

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
    expect(service.feed().count).toBe(10);
    const [one, two] = items(service.feed());
    service.mark(one.id, "seen");
    expect(service.feed().count).toBe(9);
    expect(items(service.feed()).find((item) => item.id === one.id).new).toBe(false);
    service.mark(two.id, "done");
    expect(items(service.feed()).map((item) => item.id)).not.toContain(two.id);
    expect(service.feed().count).toBe(8);
    expect(told.badges.at(-1)).toBe(8);
    expect(told.events.at(-1)[0]).toBe("feed");
    expect(
      (await refusalOf(Promise.resolve().then(() => service.mark("nothing", "done")))).statusCode,
    ).toBe(404);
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
    expect(counts(service.feed())).toEqual([4, 3, 3]);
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
