import { chmodSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/*
 * What the GitHub extension keeps in its data folder (`spot.home`, unit S28):
 *
 *   token         a token pasted or given by the device sign-in: only the person can read it (0600)
 *   github.json   the account it is connected to ({ how, login, avatarUrl }; never the token), the
 *                 settings (which repositories, bots, a client ID) and what went wrong last
 *   feed.json     what GitHub last said (the pull requests and issues, the review requests) and
 *                 when it last looked, so the page fills at once
 *   marks.json    what the person did with each item: seen, done (and since S37 when Done was
 *                 pressed, `doneAt`); a thread found resolved
 *
 * A token from the GitHub CLI is never written: it is asked of `gh` each time.
 */

export const DEFAULT_SETTINGS = { repos: "all", bots: false, clientId: "" };

function readJson(path, fallback) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return fallback;
  }
}

/** Written whole or not at all. */
function writeJson(path, value, mode = 0o644) {
  const part = `${path}.part`;
  writeFileSync(part, JSON.stringify(value), { mode });
  renameSync(part, path);
}

export function store(home) {
  mkdirSync(home, { recursive: true });
  const at = (name) => join(home, name);

  const own = () => {
    const kept = readJson(at("github.json"), {});
    return {
      connection: kept.connection ?? null,
      settings: { ...DEFAULT_SETTINGS, ...(kept.settings ?? {}) },
      reason: kept.reason ?? null,
    };
  };
  const saveOwn = (next) => writeJson(at("github.json"), next);

  return {
    home,

    /** The token pasted or given by the device sign-in, or null. */
    token() {
      try {
        const token = readFileSync(at("token"), "utf8").trim();
        return token === "" ? null : token;
      } catch {
        return null;
      }
    },
    saveToken(token) {
      // Made beside it, readable by the person alone from the start, then put in its place.
      const part = at("token.part");
      rmSync(part, { force: true });
      writeFileSync(part, token, { mode: 0o600 });
      chmodSync(part, 0o600);
      renameSync(part, at("token"));
    },
    forgetToken() {
      rmSync(at("token"), { force: true });
    },

    connection: () => own().connection,
    saveConnection(connection) {
      saveOwn({ ...own(), connection });
    },

    /** Why the extension is not connected any more (a token GitHub no longer takes), or null. */
    reason: () => own().reason,
    saveReason(reason) {
      saveOwn({ ...own(), reason });
    },

    settings: () => own().settings,
    saveSettings(patch) {
      const kept = own();
      const settings = { ...kept.settings, ...patch };
      saveOwn({ ...kept, settings });
      return settings;
    },

    feed: () => readJson(at("feed.json"), { nodes: {}, requests: [], lookedAt: null, me: null }),
    saveFeed(feed) {
      writeJson(at("feed.json"), feed);
    },

    marks: () => readJson(at("marks.json"), {}),
    saveMarks(marks) {
      writeJson(at("marks.json"), marks);
    },

    /** Forgets the feed and what was done with it. */
    forgetFeed() {
      rmSync(at("feed.json"), { force: true });
      rmSync(at("marks.json"), { force: true });
    },
  };
}
