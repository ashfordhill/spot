import { homedir } from "node:os";
import { join } from "node:path";
import { buildHub, readInvite } from "./app.ts";

/*
 * Starts the hub. SPOT_HUB_HOME (default ~/.spot-hub), SPOT_HUB_PORT (4500), SPOT_HUB_HOST
 * (127.0.0.1) and SPOT_INVITE (default: made on first start and kept in hub.json). SPOT_SEED=1
 * turns seed mode on (unit S23): the demo sets it, for its examples' times, and the e2e tests' hub,
 * so that a spec can date a move weeks back (unit S35).
 */

const home = process.env.SPOT_HUB_HOME || join(homedir(), ".spot-hub");
const port = Number(process.env.SPOT_HUB_PORT || 4500);
const host = process.env.SPOT_HUB_HOST || "127.0.0.1";
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`SPOT_HUB_PORT is not a port: ${process.env.SPOT_HUB_PORT}`);
  process.exit(1);
}

const invite = readInvite(home, process.env.SPOT_INVITE || undefined);
const seed = process.env.SPOT_SEED === "1";
const hub = await buildHub({ home, invite, seed });
// The port it listens on: SPOT_HUB_PORT=0 takes a free one (a test's hub of its own, unit S40).
const bound = new URL(await hub.listen({ host, port })).port;

console.log(`Spot hub on http://${host}:${bound}`);
console.log(`Invite code: ${invite}`);
console.log(`Home: ${home}`);
if (seed) console.log("Seed mode: x-spot-at gives a request's time (the demo's examples).");

const stop = async () => {
  await hub.close();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
