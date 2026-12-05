#!/usr/bin/env node
/*
 * pnpm demo [--fake] [--keep | --empty] [--ports <hub>,<desk>,<desk>] [--home <folder>]
 *           [--no-build]
 *
 * Builds the web app, then starts one hub and two desks, Ash and Bob, joined to it (design section
 * 10). Their homes are <home>/hub, <home>/ash and <home>/bob (default .spot-dev/); the ports default
 * to 4500, 4510 and 4511.
 * --no-build starts them on the web app already in apps/web/dist, without building it (the Docker
 * image builds it once; unit S41).
 *
 * Fresh homes with examples each start: it deletes those three folders (and nothing else in
 * <home>), starts everything, and fills it with examples (tools/examples.mjs): tasks waiting, runs
 * in every state, tasks sent in every status, run by the scripted agent in the small projects of
 * <home>/work. --keep keeps the last homes as they are and adds nothing; --empty starts from fresh
 * homes with no examples. Both desks always have the scripted agent (SPOT_SCRIPTED_AGENT=1), in its
 * acted way (SPOT_SCRIPTED_ACTING=1: a run's log, chat and receipt worth reading; unit S18), but
 * their own agent stays Claude Code: a task you run uses the real agent. --fake makes the scripted
 * agent each desk's agent (SPOT_FAKE_AGENT=1: the GitHub extension reads a pull request's state from
 * <home>/<desk>/extension-data/github/fake-pr-state). Both desks start as every new desk does (unit
 * S40): with the GitHub extension installed and on, and nothing else; Tally is installed by choice,
 * in Settings. GitHub runs on the made-up GitHub (SPOT_SEED=1): Ash's desk as Ash, Bob's as Bob
 * (`made-up-me` in Bob's GitHub data folder, written before his desk first starts).
 * It prints the two addresses, and Ctrl-C stops everything it started.
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { seedExamples } from "./examples.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values } = parseArgs({
  options: {
    fake: { type: "boolean", default: false },
    keep: { type: "boolean", default: false },
    empty: { type: "boolean", default: false },
    ports: { type: "string", default: "4500,4510,4511" },
    home: { type: "string", default: ".spot-dev" },
    "no-build": { type: "boolean", default: false },
  },
});

if (values.keep && values.empty) {
  console.error(
    "--keep and --empty cannot be used together: --keep keeps the last homes, --empty starts fresh ones with nothing in them.",
  );
  process.exit(1);
}
const ports = values.ports.split(",").map(Number);
if (ports.length !== 3 || !ports.every((port) => Number.isInteger(port) && port > 0)) {
  console.error("--ports is three ports: the hub's, then the two desks'.");
  process.exit(1);
}
const [hubPort, ...deskPorts] = ports;
const home = resolve(root, values.home);
const hubUrl = `http://127.0.0.1:${hubPort}`;
// Ash keeps the colour drawn from the name (yellow) and is a robot ninja (unit S38, the owner's
// choice: no colour of skin shown); Bob's is lilac, so the two faces differ, and Bob is a person.
const people = [
  ["Ash", "yellow", "robot"],
  ["Bob", "lilac", null],
].map(([name, colour, kind], i) => ({
  name,
  avatar: { seed: name, colour, ...(kind ? { kind } : {}) },
  port: deskPorts[i],
  home: resolve(home, name.toLowerCase()),
  url: `http://127.0.0.1:${deskPorts[i]}`,
}));

/** Every process started here, stopped in the reverse order. */
const started = [];
let stopping = false;

async function stopAll(code) {
  if (stopping) return;
  stopping = true;
  for (const child of [...started].reverse()) {
    if (child.exitCode !== null || child.signalCode !== null) continue;
    const gone = new Promise((done) => child.once("exit", done));
    child.kill("SIGTERM");
    const late = setTimeout(() => child.kill("SIGKILL"), 5000);
    await gone;
    clearTimeout(late);
  }
  process.exit(code);
}

process.on("SIGINT", () => void stopAll(0));
process.on("SIGTERM", () => void stopAll(0));

/** Starts `script` with tsx; resolves with the first line of its output that `ready` matches. */
function start(label, script, env, ready) {
  const child = spawn(process.execPath, ["--import", "tsx", script], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  started.push(child);
  return new Promise((resolveLine, reject) => {
    let found = false;
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on("line", (line) => {
        console.log(`[${label}] ${line}`);
        const match = ready.exec(line);
        if (match && !found) {
          found = true;
          resolveLine(match);
        }
      });
    }
    child.once("exit", (code, signal) => {
      if (!found) reject(new Error(`${label} stopped before it was ready (${signal ?? code}).`));
      else if (!stopping) {
        console.error(`[${label}] stopped (${signal ?? code}); stopping the rest.`);
        void stopAll(1);
      }
    });
  });
}

async function desk(person, path, init) {
  const res = await fetch(`${person.url}${path}`, {
    ...init,
    headers: init?.body ? { "content-type": "application/json" } : undefined,
  });
  if (!res.ok)
    throw new Error(`${person.name}'s desk: ${path} answered ${res.status}: ${await res.text()}`);
  return res.json();
}

try {
  if (!values["no-build"]) {
    const build = spawnSync("pnpm", ["--filter", "@spot/web", "build"], {
      cwd: root,
      stdio: "inherit",
    });
    if (build.status !== 0) throw new Error("The web app did not build.");
  } else if (!existsSync(join(root, "apps/web/dist/index.html"))) {
    throw new Error("--no-build needs the web app built first: pnpm --filter @spot/web build");
  }

  // Fresh homes: the hub's and the two desks' folders only, never <home> itself or anything else.
  if (!values.keep) {
    for (const name of ["hub", "ash", "bob"])
      rmSync(join(home, name), { recursive: true, force: true });
  }
  mkdirSync(home, { recursive: true });
  const [, invite] = await start(
    "hub",
    "apps/hub/src/main.ts",
    {
      SPOT_HUB_HOME: resolve(home, "hub"),
      SPOT_HUB_PORT: String(hubPort),
      SPOT_HUB_HOST: "127.0.0.1",
      // Seed mode (unit S23): the examples give their own times and figures. Only the demo sets it.
      SPOT_SEED: "1",
    },
    /^Invite code: (\S+)/,
  );

  for (const person of people) {
    // Bob's made-up GitHub account is his own (unit S40); Ash's is the made-up GitHub's own.
    if (person.name !== "Ash") {
      const data = join(person.home, "extension-data", "github");
      mkdirSync(data, { recursive: true });
      writeFileSync(join(data, "made-up-me"), `${person.name.toLowerCase()}\n`);
    }
    await start(
      person.name.toLowerCase(),
      "apps/desk/src/main.ts",
      {
        SPOT_HOME: person.home,
        SPOT_PORT: String(person.port),
        SPOT_SCRIPTED_AGENT: "1",
        // The scripted agent acts like an agent at work (unit S18), with or without --fake.
        SPOT_SCRIPTED_ACTING: "1",
        // Seed mode (unit S23): the examples' history is made with given times and figures.
        SPOT_SEED: "1",
        ...(values.fake ? { SPOT_FAKE_AGENT: "1" } : {}),
      },
      /^Spot desk on /,
    );
    const state = await desk(person, "/api/state");
    if (!state.me) {
      await desk(person, "/api/join", {
        method: "POST",
        body: JSON.stringify({ hubUrl, invite, name: person.name, avatar: person.avatar }),
      });
    } else if (person.avatar.kind && !state.me.avatar.kind) {
      // A kept desk from before faces had a kind (unit S38): Ash becomes the robot ninja, with the
      // face's own seed and colour. A kind chosen since in Settings stays.
      await desk(person, "/api/me", {
        method: "PATCH",
        body: JSON.stringify({ avatar: { ...state.me.avatar, kind: person.avatar.kind } }),
      });
    }
    // The scripted agent only with --fake; a desk left on it by an earlier --fake goes back.
    const settings = await desk(person, "/api/settings");
    const agent = values.fake ? "fake" : settings.agent === "fake" ? "claude-code" : null;
    if (agent && settings.agent !== agent) {
      await desk(person, "/api/settings", { method: "PATCH", body: JSON.stringify({ agent }) });
    }
  }

  if (!values.keep && !values.empty) {
    const work = join(home, "work");
    for (const project of ["shop-web", "billing", "feed-service"]) {
      mkdirSync(join(work, project), { recursive: true });
      const readme = join(work, project, "README.md");
      if (!existsSync(readme)) {
        writeFileSync(
          readme,
          `# ${project}\n\nA small project for the demo's examples to run in.\n`,
        );
      }
    }
    console.log("Filling the demo with examples…");
    try {
      await seedExamples({
        hubUrl,
        invite,
        ash: people[0].url,
        bob: people[1].url,
        work,
      });
    } catch (error) {
      throw new Error(
        `The examples could not be made: ${error instanceof Error ? error.message : error}`,
      );
    }
  }

  console.log("");
  for (const person of people) console.log(`${person.name}: ${person.url}`);
  console.log(`Hub: ${hubUrl}  Homes: ${home}${values.fake ? "  Agent: scripted" : ""}`);
  console.log(
    "Fresh homes with examples each start; --keep keeps the last ones, --empty starts with none.",
  );
  console.log("Ctrl-C stops the hub and both desks.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  await stopAll(1);
}
