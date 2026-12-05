import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { GRAPHQL, gitHub } from "./github.js";
import { MADE_UP_TOKEN } from "./made-up.js";
import { activate, deactivate } from "./main.js";

/*
 * The real GitHub is never reached from any test (unit S29). Every test file of the desk and of
 * the extensions runs behind tooling/no-network.js, which lets the global fetch answer only for
 * this machine and fails the file if anything else was asked; here, that the guard is there, and
 * that the extension the tests' desks run (SPOT_FAKE_AGENT=1) never hands the global fetch to
 * anything: reading, replying, commenting, resolving and mentioning all go to the made-up GitHub.
 */

const base = mkdtempSync(join(tmpdir(), "spot-github-no-network-"));
afterAll(() => rmSync(base, { recursive: true, force: true }));

describe("no test reaches GitHub", () => {
  afterEach(() => {
    deactivate();
    delete process.env.SPOT_FAKE_AGENT;
  });

  it("the global fetch answers only for this machine, and notes what else was asked", async () => {
    const reached = globalThis.spotReached;
    expect(Array.isArray(reached)).toBe(true);
    const before = reached.length;
    const outcome = await gitHub(globalThis.fetch)
      .viewer("t0k3n")
      .catch((error) => error);
    expect(outcome.kind).toBe("away");
    expect(reached.slice(before)).toEqual([GRAPHQL]);
    // This test's own question is taken back, so the file does not fail for it.
    reached.splice(before);
  });

  it("the tests' desks (SPOT_FAKE_AGENT=1) write and read through the made-up GitHub alone", async () => {
    process.env.SPOT_FAKE_AGENT = "1";
    const reached = globalThis.spotReached;
    const before = reached.length;
    const handlers = new Map();
    activate({
      home: join(base, "desk"),
      artifacts: { register: () => () => {} },
      route: (method, path, fn) => handlers.set(`${method} ${path}`, fn),
      emit: () => {},
      badge: () => {},
      log: () => {},
    });
    const call = (key, body = {}, query = {}) =>
      handlers.get(key)({ body, query, params: {} }, { header: () => ({}) });
    expect(await call("GET ways")).toEqual({ cli: { login: "ash" }, device: false });
    await call("POST connect/cli");
    await call("POST refresh");
    // The feed fills from the made-up GitHub.
    let feed = await call("GET feed");
    for (let i = 0; i < 50 && !feed.lookedAt; i++) {
      await new Promise((done) => setTimeout(done, 10));
      feed = await call("GET feed");
    }
    expect(feed.count).toBeGreaterThan(0);
    await call("POST reply", { id: "PR_shopweb_41_thread_1", body: "Yes." });
    await call("POST reply", { id: "talk:I_feed_7", body: "On it." });
    await call("POST resolve", { id: "PR_shopweb_39_thread_1" });
    expect((await call("GET mentionable", {}, { id: "talk:I_feed_7", q: "pr" }))[0].login).toBe(
      "priya",
    );
    expect(reached.slice(before)).toEqual([]);
    expect(MADE_UP_TOKEN).toBe("made-up-token");
  });
});
