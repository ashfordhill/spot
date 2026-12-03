import { homedir } from "node:os";
import { join } from "node:path";
import { buildDesk, defaultWebDist } from "./app.ts";
import { readConfig } from "./config.ts";
import { hasScreens } from "./static.ts";

/*
 * Starts a desk on 127.0.0.1, and nowhere else. SPOT_HOME (default ~/.spot) and SPOT_PORT (4510).
 */

const home = process.env.SPOT_HOME || join(homedir(), ".spot");
const port = Number(process.env.SPOT_PORT || 4510);
const host = "127.0.0.1";
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  console.error(`SPOT_PORT is not a port: ${process.env.SPOT_PORT}`);
  process.exit(1);
}

const desk = await buildDesk({ home, log: (line) => console.log(line) });
await desk.listen({ host, port });

const config = readConfig(home);
console.log(`Spot desk on http://${host}:${port}`);
console.log(`Home: ${home}`);
console.log(
  config
    ? `Joined ${config.hubUrl} as ${config.me.name}.`
    : "Not joined to a hub yet: POST /api/join, or join from the screens.",
);
if (!hasScreens(defaultWebDist)) {
  console.log("The screens are not built: pnpm --filter @spot/web build");
}

const stop = async () => {
  await desk.close();
  process.exit(0);
};
process.once("SIGINT", stop);
process.once("SIGTERM", stop);
