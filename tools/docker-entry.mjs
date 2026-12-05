#!/usr/bin/env node
/*
 * The Docker image's entry (the Dockerfile; unit S41; docs/guide.md, "The demo, with Docker").
 *
 * It runs the demo as `pnpm demo --fake` runs it: tools/demo.mjs, with the web app the image built
 * (--no-build) and the homes in the user's own folder (~/demo). While it starts it says what it is
 * doing, one line a step; the demo's own output goes to ~/demo.log, and its last lines to the
 * terminal if it stops by itself. Once the examples are in it forwards the two desks' ports from
 * the container's own address (tools/docker-forward.mjs) and prints the two addresses. SIGINT
 * (Ctrl-C) and SIGTERM (docker stop) stop it all: the forwarder, then the demo, which stops the
 * desks and the hub. The hub's port is never forwarded.
 *
 * tools/show.sh stops every process whose command line ends in tools/demo.mjs: the demo is started
 * here with its flags after that name, so the owner's show never stops a container's demo.
 */
import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { forward } from "./docker-forward.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const home = join(homedir(), "demo");
const HUB_PORT = 4500;
const DESKS = [
  { name: "Ash", port: 4510 },
  { name: "Bob", port: 4511 },
];

/** What the demo says when it reaches a step, and the line said for it here. */
const STEPS = [
  [/^\[hub\] Spot hub on /, "The hub is up."],
  [/^\[ash\] Spot desk on /, "Ash's desk is up."],
  [/^\[bob\] Spot desk on /, "Bob's desk is up."],
  [/^Filling the demo with examples/, "Making the examples (about a minute)…"],
];
/** The demo's last line before it waits: its addresses are printed (tools/show.sh waits for it). */
const READY = /^Bob: /;

console.log(
  "Spot's demo: a hub and two desks, Ash's and Bob's, with made-up people and work, the Demo agent and a made-up GitHub. Nothing leaves this container.",
);
console.log("Starting the hub and the two desks…");

const log = createWriteStream(join(homedir(), "demo.log"));
/** The demo's last lines, said if it stops by itself. */
const last = [];

const demo = spawn(
  process.execPath,
  [
    join(root, "tools/demo.mjs"),
    "--fake",
    "--no-build",
    "--ports",
    [HUB_PORT, ...DESKS.map((desk) => desk.port)].join(","),
    "--home",
    home,
  ],
  { cwd: root, stdio: ["ignore", "pipe", "pipe"] },
);

let stopping = false;
/** The forwarder, once it is being started. */
let forwarding = null;

const closeForwarder = async () => {
  const forwarder = await forwarding?.catch(() => null);
  await forwarder?.close();
};

async function stop() {
  if (stopping) return;
  stopping = true;
  console.log("Stopping the hub and both desks…");
  await closeForwarder();
  if (demo.exitCode === null && demo.signalCode === null) demo.kill("SIGTERM");
}

process.on("SIGINT", () => void stop());
process.on("SIGTERM", () => void stop());

async function ready() {
  if (stopping || forwarding) return;
  console.log("Opening the two desks' ports…");
  forwarding = forward({ ports: DESKS.map((desk) => desk.port) });
  try {
    await forwarding;
  } catch (error) {
    console.error(
      `The desks' ports could not be opened: ${error instanceof Error ? error.message : error}`,
    );
    await stop();
    process.exitCode = 1;
    return;
  }
  if (stopping) return;
  console.log("");
  console.log("Spot's demo is ready. Open each desk in a window of its own:");
  for (const desk of DESKS) console.log(`  ${desk.name}  http://localhost:${desk.port}`);
  console.log(
    "Those are the container's ports. Published on another (-p 127.0.0.1:8080:4510), use that one: Ash at http://localhost:8080.",
  );
  console.log("Ctrl-C here, or docker stop, ends it. Each start is a fresh demo.");
}

for (const stream of [demo.stdout, demo.stderr]) {
  createInterface({ input: stream }).on("line", (line) => {
    log.write(`${line}\n`);
    last.push(line);
    if (last.length > 40) last.shift();
    if (forwarding) return;
    for (const [pattern, said] of STEPS) if (pattern.test(line)) console.log(said);
    if (READY.test(line)) void ready();
  });
}

demo.once("exit", async (code, signal) => {
  await closeForwarder();
  log.end();
  if (stopping) {
    console.log("Stopped.");
    process.exit(process.exitCode ?? 0);
  }
  console.error(`The demo stopped by itself (${signal ?? code}). Its last lines:`);
  for (const line of last) console.error(`  ${line}`);
  process.exit(1);
});
