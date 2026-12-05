import { execFile } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { feedService } from "./feed-service.js";
import { anchorOf, MADE_UP_TOKEN, madeUpFetch, madeUpGh, madeUpMe } from "./made-up.js";

/*
 * GitHub, an extension Spot ships.
 *
 * Its two kinds of artifact (unit S27), an open pull request and a merged one (github:pr-open,
 * github:pr-merged). An agent hands either back on a line of its report, `PR: <address>`; a person
 * gives the address by hand. The desk then runs the kind's check, here: it asks the GitHub CLI,
 * `gh pr view <address> --json state`.
 *
 *   open    holds when the pull request is open or merged; also when gh cannot say (no gh, not
 *           signed in, another host), with a note saying so.
 *   merged  holds when it is merged, and only then.
 *
 * Neither holds for an address that is no pull request's (`<host>/<owner>/<repo>/pull/<number>`):
 * nobody is asked about it.
 *
 * Its page (unit S28): connecting an account, choosing repositories, and the feed of comments that
 * concern me, read inside Spot (feed-service.js; every call to GitHub is in github.js). Its routes
 * are under /extensions/github/api/, its events `github:state` and `github:feed`, its count the new
 * items of the feed. Unit S29: a reply, a comment and a resolve, written to GitHub when the person
 * presses Send or Resolve on the page, and the people who can be named with @. See README.md
 * beside this file.
 *
 * With SPOT_FAKE_AGENT=1 (the tests) it asks nobody: a pull request's state is the text of
 * `fake-pr-state` in its data folder (OPEN, MERGED or CLOSED), OPEN when there is none, and the
 * GitHub it reads and connects to is the made-up one (made-up.js). With SPOT_SEED=1 (the demo) it
 * is connected to the made-up GitHub until a real account is connected. The made-up GitHub keeps
 * what it was sent to write in `made-up-sent.json` in the data folder, and does not answer while a
 * file `made-up-away` is there; comments by its other people listed in `made-up-incoming.json`
 * there are written in as they are added (S37).
 */

/** A pull request's address on github.com. */
export const PULL_REQUEST = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+\/?$/;

/** An address shaped as a pull request's, on github.com or another host. */
export const PULL_REQUEST_SHAPE = /^https?:\/\/[^/\s]+\/[^/\s]+\/[^/\s]+\/pull\/\d+\/?$/;

/** What is said of an address that is no pull request's. */
const NOT_ONE = { holds: false, note: "It is not a pull request's address." };

const STATES = ["OPEN", "MERGED", "CLOSED"];

/** OPEN, MERGED or CLOSED; UNKNOWN for anything else. */
export const stateOf = (text) => {
  const word = String(text).trim().toUpperCase();
  return STATES.includes(word) ? word : "UNKNOWN";
};

/** Asks gh about a pull request; UNKNOWN when it cannot say, or for another host. */
export function askGh(address, command = "gh") {
  if (!PULL_REQUEST.test(address)) return Promise.resolve("UNKNOWN");
  return new Promise((done) => {
    // Under the desk's 10 s for a check, so a slow gh says UNKNOWN rather than nothing.
    execFile(
      command,
      ["pr", "view", address, "--json", "state"],
      { timeout: 9000 },
      (error, out) => {
        if (error) return done("UNKNOWN");
        try {
          done(stateOf(JSON.parse(String(out)).state ?? ""));
        } catch {
          done("UNKNOWN");
        }
      },
    );
  });
}

/** For the tests and the demo: the state written in a file, OPEN when there is none. */
export async function readState(path) {
  try {
    return stateOf(await readFile(path, "utf8"));
  } catch {
    return "OPEN";
  }
}

/** What a state says of an open pull request; NONE for an address that is not one. */
export function openCheck(state) {
  if (state === "NONE") return NOT_ONE;
  if (state === "OPEN") return { holds: true };
  if (state === "MERGED") return { holds: true, note: "It is merged already." };
  if (state === "CLOSED") return { holds: false, note: "It is closed." };
  return { holds: true, note: "GitHub could not be asked: taken as open." };
}

/** What a state says of a merged pull request; NONE for an address that is not one. */
export function mergedCheck(state) {
  if (state === "NONE") return NOT_ONE;
  if (state === "MERGED") return { holds: true };
  if (state === "OPEN") return { holds: false, note: "It is open, not merged yet." };
  if (state === "CLOSED") return { holds: false, note: "It is closed, not merged." };
  return { holds: false, note: "GitHub could not say whether it is merged." };
}

/** The two kinds, asking `state(address)` for a pull request's state. */
export function pullRequestKinds(stateOfOne) {
  // An address that is no pull request's is asked of nobody.
  const state = async (address) =>
    PULL_REQUEST_SHAPE.test(address) ? stateOfOne(address) : "NONE";
  return [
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
      check: async ({ value }) => openCheck(await state(value)),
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
      check: async ({ value }) => mergedCheck(await state(value)),
    },
  ];
}

/** `gh auth token`: the GitHub CLI's token for github.com, never kept. */
export function ghToken(command = "gh") {
  return new Promise((done, fail) => {
    execFile(
      command,
      ["auth", "token", "--hostname", "github.com"],
      { timeout: 9000 },
      (error, out) => {
        const token = String(out ?? "").trim();
        if (error || token === "") fail(new Error("The GitHub CLI has no sign-in."));
        else done(token);
      },
    );
  });
}

/** The made-up GitHub, as the feed uses it: its fetch, its token, its person. */
export function madeUpOf(home) {
  const me = madeUpMe(home);
  return {
    fetch: madeUpFetch(anchorOf(home), {
      me: me.login,
      keep: join(home, "made-up-sent.json"),
      away: () => existsSync(join(home, "made-up-away")),
      incoming: () => {
        const file = join(home, "made-up-incoming.json");
        return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
      },
    }),
    gh: madeUpGh,
    token: MADE_UP_TOKEN,
    login: me.login,
    avatarUrl: me.avatarUrl,
  };
}

let service = null;

/** The routes its page uses, at /extensions/github/api/<path>. */
export function routes(spot, feed) {
  const body = (request) => (request.body && typeof request.body === "object" ? request.body : {});
  spot.route("GET", "state", () => feed.stateView());
  spot.route("GET", "feed", () => feed.feed());
  spot.route("GET", "ways", () => feed.ways());
  spot.route("POST", "refresh", () => {
    void feed.look();
  });
  spot.route("POST", "connect/cli", () => feed.connectCli());
  spot.route("POST", "connect/token", (request) => {
    const token = body(request).token;
    if (typeof token !== "string" || token.trim() === "" || token.length > 400) {
      throw Object.assign(new Error("Paste a token first."), { statusCode: 400 });
    }
    return feed.connect("token", token.trim());
  });
  spot.route("POST", "connect/device", () => feed.startDevice());
  spot.route("DELETE", "connect/device", () => {
    feed.stopDevice();
  });
  spot.route("POST", "disconnect", () => {
    feed.forget();
  });
  spot.route("PATCH", "settings", (request) => feed.saveSettings(body(request)));
  spot.route("GET", "repositories", () => feed.repositories());
  spot.route("POST", "seen", (request) => feed.mark(String(body(request).id ?? ""), "seen"));
  spot.route("POST", "done", (request) => feed.mark(String(body(request).id ?? ""), "done"));
  // S29: the writes, each made only when the person presses Send or Resolve on the page.
  spot.route("POST", "reply", (request) =>
    feed.reply(String(body(request).id ?? ""), body(request).body),
  );
  spot.route("POST", "resolve", (request) => feed.resolve(String(body(request).id ?? "")));
  spot.route("GET", "mentionable", (request) =>
    feed.mentionable(String(request.query?.id ?? ""), String(request.query?.q ?? "")),
  );
  spot.route("GET", "picture", async (request, reply) => {
    const src = String(request.query?.src ?? "");
    let got;
    try {
      got = await feed.picture(src);
    } catch {
      throw Object.assign(new Error("No such picture."), { statusCode: 404 });
    }
    // A picture alone: nothing in it may run, here or opened on its own.
    reply
      .header("content-type", got.type)
      .header("cache-control", "private, max-age=3600")
      .header("x-content-type-options", "nosniff")
      .header("content-security-policy", "default-src 'none'; sandbox");
    return got.bytes;
  });
}

export function activate(spot) {
  const state = (address) =>
    process.env.SPOT_FAKE_AGENT === "1"
      ? readState(join(spot.home, "fake-pr-state"))
      : askGh(address);
  for (const kind of pullRequestKinds(state)) spot.artifacts.register(kind);
  startFeed(spot);
}

/**
 * The page's feed: with SPOT_FAKE_AGENT=1 the made-up GitHub is the only one (its ways too); with
 * SPOT_SEED=1 (the demo) it is connected to the made-up one until a real account is.
 */
function startFeed(spot) {
  const asksNobody = process.env.SPOT_FAKE_AGENT === "1";
  const demo = process.env.SPOT_SEED === "1";
  const madeUp = asksNobody || demo ? madeUpOf(spot.home) : null;
  service = feedService({
    home: spot.home,
    world: asksNobody ? madeUp : { fetch: globalThis.fetch, gh: () => ghToken() },
    madeUp,
    demo,
    clientId: (process.env.SPOT_GITHUB_CLIENT_ID ?? "").trim(),
    emit: (name, data) => spot.emit(name, data),
    badge: (count) => spot.badge(count),
    log: (text) => spot.log(text),
  });
  routes(spot, service);
  service.start();
}

export function deactivate() {
  service?.stop();
  service = null;
}
