#!/usr/bin/env node
/*
 * pnpm demo [--fake] [--ports <hub>,<desk>,<desk>] [--home <folder>]
 *
 * Builds the web app, then starts one hub and two desks, Ash and Bob, joined to it (design section
 * 10). Their homes are <home>/hub, <home>/ash and <home>/bob (default .spot-dev/, kept between
 * runs); the ports default to 4500, 4510 and 4511. --fake gives both desks the scripted agent.
 * It prints the two addresses, and Ctrl-C stops everything it started.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values } = parseArgs({
  options: {
    fake: { type: "boolean", default: false },
    ports: { type: "string", default: "4500,4510,4511" },
    home: { type: "string", default: ".spot-dev" },
  },
});

const ports = values.ports.split(",").map(Number);
if (ports.length !== 3 || !ports.every((port) => Number.isInteger(port) && port > 0)) {
  console.error("--ports is three ports: the hub's, then the two desks'.");
  process.exit(1);
}
const [hubPort, ...deskPorts] = ports;
const home = resolve(root, values.home);
const hubUrl = `http://127.0.0.1:${hubPort}`;
const people = ["Ash", "Bob"].map((name, i) => ({
  name,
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
  const build = spawnSync("pnpm", ["--filter", "@spot/web", "build"], {
    cwd: root,
    stdio: "inherit",
  });
  if (build.status !== 0) throw new Error("The web app did not build.");

  mkdirSync(home, { recursive: true });
  const [, invite] = await start(
    "hub",
    "apps/hub/src/main.ts",
    {
      SPOT_HUB_HOME: resolve(home, "hub"),
      SPOT_HUB_PORT: String(hubPort),
      SPOT_HUB_HOST: "127.0.0.1",
    },
    /^Invite code: (\S+)/,
  );

  for (const person of people) {
    await start(
      person.name.toLowerCase(),
      "apps/desk/src/main.ts",
      {
        SPOT_HOME: person.home,
        SPOT_PORT: String(person.port),
        ...(values.fake ? { SPOT_FAKE_AGENT: "1" } : {}),
      },
      /^Spot desk on /,
    );
    const state = await desk(person, "/api/state");
    if (!state.me) {
      await desk(person, "/api/join", {
        method: "POST",
        body: JSON.stringify({ hubUrl, invite, name: person.name }),
      });
    }
    // The scripted agent only with --fake; a desk left on it by an earlier --fake goes back.
    const settings = await desk(person, "/api/settings");
    const agent = values.fake ? "fake" : settings.agent === "fake" ? "claude-code" : null;
    if (agent && settings.agent !== agent) {
      await desk(person, "/api/settings", { method: "PATCH", body: JSON.stringify({ agent }) });
    }
  }

  console.log("");
  for (const person of people) console.log(`${person.name}: ${person.url}`);
  console.log(`Hub: ${hubUrl}  Homes: ${home}${values.fake ? "  Agent: scripted" : ""}`);
  console.log("Ctrl-C stops the hub and both desks.");
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  await stopAll(1);
}
