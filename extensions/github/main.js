import { execFile } from "node:child_process";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/*
 * GitHub, an extension Spot ships. It adds two kinds of artifact, an open pull request and a merged
 * one (github:pr-open, github:pr-merged). An agent hands either back on a line of its report,
 * `PR: <address>`; a person gives the address by hand. The desk then runs the kind's check, here:
 * it asks the GitHub CLI, `gh pr view <address> --json state`.
 *
 *   open    holds when the pull request is open or merged; also when gh cannot say (no gh, not
 *           signed in, another host), with a note saying so.
 *   merged  holds when it is merged, and only then.
 *
 * Neither holds for an address that is no pull request's (`<host>/<owner>/<repo>/pull/<number>`):
 * nobody is asked about it.
 *
 * With SPOT_FAKE_AGENT=1 (the tests and the demo) it asks nobody: the state is the text of
 * `fake-pr-state` in its data folder (OPEN, MERGED or CLOSED), OPEN when there is none.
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
      ask: "link",
      hint: "The pull request's address",
      report:
        "This Spot asks for a merged pull request: once it is merged, give its address on a line PR: <the pull request's address>.",
      line: "PR",
      check: async ({ value }) => mergedCheck(await state(value)),
    },
  ];
}

export function activate(spot) {
  const state = (address) =>
    process.env.SPOT_FAKE_AGENT === "1"
      ? readState(join(spot.home, "fake-pr-state"))
      : askGh(address);
  for (const kind of pullRequestKinds(state)) spot.artifacts.register(kind);
}
