import { type ChildProcess, spawn, spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { ASH, BOB, HUB_PORT } from "./desks.ts";

/*
 * Builds the web app and starts one hub and two desks of their own (not `pnpm demo`, which fills
 * itself with examples): the scripted agent, homes in a new temporary folder, nothing in them but
 * what the specs make. HOME is a temporary folder too, holding projects/feed-service, so the folder
 * picker browses the same folders on every machine and nothing of the person's own is read or
 * written. A third person, Cleo, joins the hub directly (no desk), so a task can be passed on
 * between two desks that neither of them sent. The hub is in seed mode (unit S35), the desks not.
 */

const root = fileURLToPath(new URL("../../../", import.meta.url));
const INVITE = "spot-e2e-invite";
const port = (url: string) => new URL(url).port;

/** Starts `script` with tsx; resolves once a line of its output matches `ready`. */
async function start(
  script: string,
  env: Record<string, string>,
  ready: RegExp,
): Promise<ChildProcess> {
  return (await started(script, env, ready)).child;
}

/**
 * Starts `script` with tsx; resolves once a line of its output matches `ready`, with that line
 * (fresh.spec.ts reads the port a hub or desk started on port 0 took from it).
 */
export function started(
  script: string,
  env: Record<string, string>,
  ready: RegExp,
): Promise<{ child: ChildProcess; line: string }> {
  const child = spawn(process.execPath, ["--import", "tsx", script], {
    cwd: root,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const said: string[] = [];
  return new Promise((done, fail) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      fail(new Error(`${script} was not ready in 60 s:\n${said.join("\n")}`));
    }, 60_000);
    for (const stream of [child.stdout, child.stderr]) {
      createInterface({ input: stream }).on("line", (line) => {
        said.push(line);
        if (ready.test(line)) {
          clearTimeout(timer);
          done({ child, line });
        }
      });
    }
    child.once("exit", (code) => {
      clearTimeout(timer);
      fail(new Error(`${script} stopped (${code}):\n${said.join("\n")}`));
    });
  });
}

async function desk(url: string, path: string, body?: unknown): Promise<void> {
  const res = await fetch(`${url}${path}`, {
    method: path === "/api/join" ? "POST" : "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${url}${path}: ${res.status} ${await res.text()}`);
}

export default async function globalSetup(): Promise<void> {
  const base = mkdtempSync(join(tmpdir(), "spot-e2e-"));
  const home = join(base, "home");
  mkdirSync(join(home, "projects", "feed-service"), { recursive: true });
  writeFileSync(join(base, "limits.txt"), "Sixty calls a minute for one key.\n");
  process.env.SPOT_E2E_BASE = base;

  const build = spawnSync("pnpm", ["--filter", "@spot/web", "build"], { cwd: root });
  if (build.status !== 0) throw new Error(`The web app did not build:\n${build.stderr}`);

  const children: ChildProcess[] = [];
  const keep = (child: ChildProcess) => {
    children.push(child);
    process.env.SPOT_E2E_PIDS = children.map((c) => c.pid).join(",");
  };
  const hubUrl = `http://127.0.0.1:${HUB_PORT}`;
  try {
    await startAll(home, base, hubUrl, keep);
  } catch (error) {
    for (const child of children) child.kill("SIGKILL");
    throw error;
  }
}

async function startAll(
  home: string,
  base: string,
  hubUrl: string,
  keep: (child: ChildProcess) => void,
): Promise<void> {
  keep(
    await start(
      "apps/hub/src/main.ts",
      {
        HOME: home,
        SPOT_HUB_HOME: join(base, "spot", "hub"),
        SPOT_HUB_PORT: String(HUB_PORT),
        SPOT_HUB_HOST: "127.0.0.1",
        SPOT_INVITE: INVITE,
        // Seed mode (unit S35): a request may give its own time (x-spot-at), so that
        // metrics.spec.ts can date two moves weeks back and see the period change what is counted.
        // The desks are not in it; no other spec gives a time.
        SPOT_SEED: "1",
      },
      /^Invite code: /,
    ),
  );
  for (const [name, url] of [
    ["Ash", ASH],
    ["Bob", BOB],
  ] as const) {
    keep(
      await start(
        "apps/desk/src/main.ts",
        {
          HOME: home,
          SPOT_HOME: join(base, "spot", name.toLowerCase()),
          SPOT_PORT: port(url),
          SPOT_FAKE_AGENT: "1",
        },
        /^Spot desk on /,
      ),
    );
    await desk(url, "/api/join", { hubUrl, invite: INVITE, name });
    await desk(url, "/api/settings", { agent: "fake" });
  }
  const res = await fetch(`${hubUrl}/join`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      invite: INVITE,
      name: "Cleo",
      avatar: { seed: "Cleo", colour: "peach" },
    }),
  });
  if (!res.ok) throw new Error(`Cleo could not join the hub: ${res.status} ${await res.text()}`);
  const { token, person } = (await res.json()) as { token: string; person: { id: string } };
  process.env.SPOT_E2E_CLEO = JSON.stringify({ token, id: person.id });
}
