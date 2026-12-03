import { homedir } from "node:os";
import { join } from "node:path";
import { buildHub, readInvite } from "./app.ts";

/*
 * Starts the hub. SPOT_HUB_HOME (default ~/.spot-hub), SPOT_HUB_PORT (4500), SPOT_HUB_HOST
 * (127.0.0.1) and SPOT_INVITE (default: made on first start and kept in hub.json).
 */

const home = process.env.SPOT_HUB_HOME || join(homedir(), ".spot-hub");
const port = Number(process.env.SPOT_HUB_PORT || 4500);
const host = process.env.SPOT_HUB_HOST || "127.0.0.1";
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`SPOT_HUB_PORT is not a port: ${process.env.SPOT_HUB_PORT}`);
  process.exit(1);
}

const invite = readInvite(home, process.env.SPOT_INVITE || undefined);
const hub = await buildHub({ home, invite });
await hub.listen({ host, port });

console.log(`Spot hub on http://${host}:${port}`);
console.log(`Invite code: ${invite}`);
console.log(`Home: ${home}`);

const stop = async () => {
  await hub.close();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
