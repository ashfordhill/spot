import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { ASH, BOB, HUB_PORT } from "./desks.ts";

/*
 * Builds the web app and starts one hub and two desks through tools/demo.mjs, with the scripted
 * agent and homes in a new temporary folder. HOME is a temporary folder too, holding
 * projects/feed-service, so the folder picker browses the same folders on every machine and
 * nothing of the person's own is read or written.
 */

const demoScript = fileURLToPath(new URL("../../../tools/demo.mjs", import.meta.url));
const port = (url: string) => new URL(url).port;

export default async function globalSetup(): Promise<void> {
  const base = mkdtempSync(join(tmpdir(), "spot-e2e-"));
  const home = join(base, "home");
  mkdirSync(join(home, "projects", "feed-service"), { recursive: true });
  writeFileSync(join(base, "limits.txt"), "Sixty calls a minute for one key.\n");

  const demo = spawn(
    process.execPath,
    [
      demoScript,
      "--fake",
      "--ports",
      [HUB_PORT, port(ASH), port(BOB)].join(","),
      "--home",
      join(base, "spot"),
    ],
    { env: { ...process.env, HOME: home }, stdio: ["ignore", "pipe", "pipe"] },
  );
  process.env.SPOT_E2E_BASE = base;
  process.env.SPOT_E2E_DEMO = String(demo.pid);

  const said: string[] = [];
  await new Promise<void>((ready, fail) => {
    const timer = setTimeout(
      () => fail(new Error(`The demo was not ready in 120 s:\n${said.join("\n")}`)),
      120_000,
    );
    for (const stream of [demo.stdout, demo.stderr]) {
      createInterface({ input: stream }).on("line", (line) => {
        said.push(line);
        if (line.startsWith("Ctrl-C stops")) {
          clearTimeout(timer);
          ready();
        }
      });
    }
    demo.once("exit", (code) => {
      clearTimeout(timer);
      fail(new Error(`The demo stopped (${code}):\n${said.join("\n")}`));
    });
  });
}
