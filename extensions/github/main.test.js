import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it, onTestFinished } from "vitest";
import {
  activate,
  askGh,
  deactivate,
  mergedCheck,
  openCheck,
  PULL_REQUEST,
  pullRequestKinds,
  readState,
  routes,
  stateOf,
} from "./main.js";

/*
 * The GitHub extension's own tests: its two kinds, and the check moved here from the desk (unit
 * S27). `gh` is a script of the test's own; nothing reaches GitHub.
 */

const folder = mkdtempSync(join(tmpdir(), "spot-github-test-"));
afterAll(() => rmSync(folder, { recursive: true, force: true }));

/** A `gh` that prints `out` and exits with `code`, and notes what it was asked. */
function fakeGh(name, out, code = 0) {
  const path = join(folder, name);
  writeFileSync(
    path,
    `#!/bin/sh\necho "$@" > "${path}.asked"\nprintf '%s' '${out}'\nexit ${code}\n`,
  );
  chmodSync(path, 0o755);
  return path;
}

const address = "https://github.com/acme/shop/pull/12";

describe("the state of a pull request", () => {
  it("reads OPEN, MERGED and CLOSED, whatever their case and spaces; anything else is UNKNOWN", () => {
    expect([" merged\n", "OPEN", "Closed", "draft", ""].map(stateOf)).toEqual([
      "MERGED",
      "OPEN",
      "CLOSED",
      "UNKNOWN",
      "UNKNOWN",
    ]);
  });

  it("is asked of gh: gh pr view <address> --json state", async () => {
    const gh = fakeGh("gh-merged", '{"state":"MERGED"}');
    expect(await askGh(address, gh)).toBe("MERGED");
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(`${gh}.asked`, "utf8").trim()).toBe(`pr view ${address} --json state`);
  });

  it("is UNKNOWN when gh fails, says what is not JSON, or is not there; another host is never asked", async () => {
    expect(await askGh(address, fakeGh("gh-fails", "", 1))).toBe("UNKNOWN");
    expect(await askGh(address, fakeGh("gh-words", "no"))).toBe("UNKNOWN");
    expect(await askGh(address, join(folder, "no-gh-here"))).toBe("UNKNOWN");
    const never = fakeGh("gh-never", '{"state":"OPEN"}');
    expect(await askGh("https://git.example.com/shop/billing/pull/7", never)).toBe("UNKNOWN");
    const { existsSync } = await import("node:fs");
    expect(existsSync(`${never}.asked`)).toBe(false);
  });

  it("is a pull request's address on github.com", () => {
    expect(PULL_REQUEST.test(address)).toBe(true);
    expect(PULL_REQUEST.test(`${address}/`)).toBe(true);
    for (const other of [
      "https://github.com/acme/shop",
      "https://github.com/acme/shop/issues/12",
      "http://github.com/acme/shop/pull/12",
      "https://gitlab.com/acme/shop/pull/12",
    ]) {
      expect(PULL_REQUEST.test(other)).toBe(false);
    }
  });

  it("with SPOT_FAKE_AGENT=1 is read from a file: OPEN when there is none", async () => {
    const path = join(folder, "fake-pr-state");
    expect(await readState(path)).toBe("OPEN");
    writeFileSync(path, " MERGED\n");
    expect(await readState(path)).toBe("MERGED");
  });
});

describe("what a state says", () => {
  it("of an open pull request: open or merged holds; closed does not; one gh cannot tell about holds, said so", () => {
    expect(openCheck("OPEN")).toEqual({ holds: true });
    expect(openCheck("MERGED")).toEqual({ holds: true, note: "It is merged already." });
    expect(openCheck("CLOSED")).toEqual({ holds: false, note: "It is closed." });
    expect(openCheck("UNKNOWN")).toEqual({
      holds: true,
      note: "GitHub could not be asked: taken as open.",
    });
  });

  it("of a merged one: merged alone holds", () => {
    expect(mergedCheck("MERGED")).toEqual({ holds: true });
    expect(mergedCheck("OPEN")).toEqual({ holds: false, note: "It is open, not merged yet." });
    expect(mergedCheck("CLOSED")).toEqual({ holds: false, note: "It is closed, not merged." });
    expect(mergedCheck("UNKNOWN")).toEqual({
      holds: false,
      note: "GitHub could not say whether it is merged.",
    });
  });
});

describe("its two kinds", () => {
  const before = process.env.SPOT_FAKE_AGENT;
  afterEach(() => {
    if (before === undefined) delete process.env.SPOT_FAKE_AGENT;
    else process.env.SPOT_FAKE_AGENT = before;
  });

  it("are registered with their labels, its mark, their hues, a link to give, and the PR line", async () => {
    const kinds = pullRequestKinds(async () => "MERGED");
    expect(kinds.map(({ check: _check, ...kind }) => kind)).toEqual([
      {
        id: "pr-open",
        label: "Pull request · open",
        icon: "github.svg",
        hue: 150,
        ask: "link",
        hint: "The pull request's address",
        report:
          "This Spot asks for an open pull request: once it is open, give its address on a line PR: <the pull request's address>.",
        line: "PR",
      },
      {
        id: "pr-merged",
        label: "Pull request · merged",
        icon: "github.svg",
        hue: 310,
        ask: "link",
        hint: "The pull request's address",
        report:
          "This Spot asks for a merged pull request: once it is merged, give its address on a line PR: <the pull request's address>.",
        line: "PR",
      },
    ]);
    expect(await kinds[1].check({ value: address })).toEqual({ holds: true });
  });

  it("do not hold for an address that is no pull request's, and nobody is asked about it", async () => {
    const asked = [];
    const kinds = pullRequestKinds(async (one) => {
      asked.push(one);
      return "OPEN";
    });
    for (const kind of kinds) {
      expect(await kind.check({ value: "https://preview.example.test/cart" })).toEqual({
        holds: false,
        note: "It is not a pull request's address.",
      });
    }
    expect(asked).toEqual([]);
    // Another host's pull request is one: it is asked about.
    expect(await kinds[0].check({ value: "https://git.example.com/shop/billing/pull/7" })).toEqual({
      holds: true,
    });
    expect(asked).toEqual(["https://git.example.com/shop/billing/pull/7"]);
  });

  it("activate registers both; with SPOT_FAKE_AGENT=1 their check reads fake-pr-state in its data folder", async () => {
    const home = mkdtempSync(join(folder, "home-"));
    const registered = [];
    activate({
      home,
      artifacts: { register: (kind) => registered.push(kind) },
      route: () => {},
      emit: () => {},
      badge: () => {},
      log: () => {},
    });
    onTestFinished(() => deactivate());
    expect(registered.map((kind) => kind.id)).toEqual(["pr-open", "pr-merged"]);
    const [open, merged] = registered;

    process.env.SPOT_FAKE_AGENT = "1";
    expect(await merged.check({ value: address })).toEqual({
      holds: false,
      note: "It is open, not merged yet.",
    });
    writeFileSync(join(home, "fake-pr-state"), "MERGED");
    expect(await merged.check({ value: address })).toEqual({ holds: true });
    expect(await open.check({ value: address })).toEqual({
      holds: true,
      note: "It is merged already.",
    });

    // Without it, gh is asked; an address on another host it cannot tell about.
    delete process.env.SPOT_FAKE_AGENT;
    const elsewhere = "https://git.example.com/shop/billing/pull/7";
    expect(await merged.check({ value: elsewhere })).toEqual({
      holds: false,
      note: "GitHub could not say whether it is merged.",
    });
  });
});

describe("its page's routes", () => {
  /** The routes registered over `feed`, by method and path. */
  function routesOver(feed) {
    const found = new Map();
    routes({ route: (method, path, handler) => found.set(`${method} ${path}`, handler) }, feed);
    return found;
  }
  /** A reply that keeps the headers set on it. */
  function replyOf() {
    const headers = {};
    const reply = {
      headers,
      header(name, value) {
        headers[name] = value;
        return reply;
      },
    };
    return reply;
  }

  it("give a picture GitHub draws as its bytes, as a picture alone: nothing in it can run", async () => {
    const asked = [];
    const bytes = Buffer.from([137, 80, 78, 71]);
    const picture = routesOver({
      picture: async (src) => {
        asked.push(src);
        return { type: "image/png", bytes };
      },
    }).get("GET picture");
    const reply = replyOf();
    const src = "https://avatars.githubusercontent.com/u/1?v=4";
    expect(await picture({ query: { src } }, reply)).toBe(bytes);
    expect(asked).toEqual([src]);
    expect(reply.headers).toEqual({
      "content-type": "image/png",
      "cache-control": "private, max-age=3600",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    });
  });

  it("answer 404 for a picture that is not GitHub's, whatever the reason, and say no more", async () => {
    const picture = routesOver({
      picture: async () => {
        throw new Error("That is not a picture of GitHub's.");
      },
    }).get("GET picture");
    for (const query of [{ src: "https://example.com/a.png" }, {}, undefined]) {
      const refused = await picture({ query }, replyOf()).catch((error) => error);
      expect([refused.statusCode, refused.message]).toEqual([404, "No such picture."]);
    }
  });

  it("take a pasted token only as words, trimmed, and refuse nothing or too much before GitHub is asked", async () => {
    const given = [];
    const paste = routesOver({
      connect: async (how, token) => {
        given.push([how, token]);
        return { connected: true };
      },
    }).get("POST connect/token");
    expect(await paste({ body: { token: "  ghp_made-up  " } })).toEqual({ connected: true });
    expect(given).toEqual([["token", "ghp_made-up"]]);
    for (const body of [
      {},
      { token: "" },
      { token: "   " },
      { token: 12 },
      { token: "x".repeat(401) },
      null,
    ]) {
      expect(() => paste({ body })).toThrow("Paste a token first.");
    }
    expect(given).toHaveLength(1);
  });
});
