import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { ExtensionInfo } from "@spot/core";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildDesk } from "../app.ts";

/*
 * The handbook, docs/extensions.md, cannot drift from the code (unit S27). Each example on it is
 * marked on the line above its block: `<!-- from <path> -->` is quoted from that file of the
 * repository, and must be found in it as it is written; `<!-- runs as an extension's main.js -->`
 * is run here, as an extension of its own on a new desk, and must load, adding what it says.
 */

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const page = readFileSync(join(root, "docs", "extensions.md"), "utf8");

type Example = { mark: string; code: string };

/** Each marked block: the mark, and the code between the fences. */
function examples(): Example[] {
  const found: Example[] = [];
  const marked = /<!-- (.+?) -->\n```[a-z]*\n([\s\S]*?)\n```/g;
  for (const match of page.matchAll(marked)) {
    found.push({ mark: match[1] ?? "", code: `${match[2] ?? ""}\n` });
  }
  return found;
}

const quoted = examples().filter((one) => one.mark.startsWith("from "));
const running = examples().filter((one) => one.mark === "runs as an extension's main.js");

describe("the handbook's examples", () => {
  it("are marked, each one", () => {
    // A page and its item, the count, a kind with and without a check, a route, its own event,
    // its data folder; and an agent that runs.
    expect(quoted.length).toBeGreaterThanOrEqual(9);
    expect(running).toHaveLength(1);
    const files = new Set(quoted.map((one) => one.mark.slice("from ".length)));
    expect([...files].sort()).toEqual([
      "apps/desk/src/spot-artifacts/main.ts",
      "extensions/github/main.js",
      "extensions/tally/main.js",
      "extensions/tally/spot-extension.json",
      "extensions/tally/view/index.html",
      "extensions/tally/view/tally.js",
    ]);
  });

  for (const example of quoted) {
    const path = example.mark.slice("from ".length);
    const first = example.code.split("\n").find((line) => line.trim() !== "") ?? "";
    it(`are in ${path} as quoted: ${first.trim()}`, () => {
      expect(existsSync(join(root, path)), path).toBe(true);
      expect(readFileSync(join(root, path), "utf8")).toContain(example.code);
    });
  }
});

describe("the handbook's agent", () => {
  let base: string;
  let desk: FastifyInstance;

  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), "spot-handbook-test-"));
    const folder = join(base, "echo");
    mkdirSync(folder);
    writeFileSync(
      join(folder, "spot-extension.json"),
      JSON.stringify({ id: "echo", name: "Echo", version: "1.0.0", main: "main.js" }),
    );
    writeFileSync(join(folder, "main.js"), running[0]?.code ?? "");
    desk = await buildDesk({
      home: join(base, "desk"),
      webDist: join(base, "no-screens"),
      hubRetryMs: 100,
      shipped: join(base, "shipped"),
    });
    const added = await desk.inject({
      method: "POST",
      url: "/api/extensions",
      payload: { path: folder },
    });
    expect(added.statusCode, added.body).toBe(200);
  });

  afterAll(async () => {
    await desk.close();
    rmSync(base, { recursive: true, force: true });
  });

  it("loads as an extension's main, and its agent is one of the desk's", async () => {
    const [echo] = (await desk.inject({ method: "GET", url: "/api/extensions" })).json<
      ExtensionInfo[]
    >();
    expect(echo).toMatchObject({ id: "echo", installed: true, error: null });
    expect(echo?.adds.agents).toBe(1);
    type Agent = { id: string; name: string; ok: boolean; models: string[] };
    const agents = (await desk.inject({ method: "GET", url: "/api/agents" })).json<Agent[]>();
    expect(agents.find((agent) => agent.id === "echo")).toMatchObject({
      name: "Echo",
      ok: true,
      models: ["echo-1"],
    });
  });
});
