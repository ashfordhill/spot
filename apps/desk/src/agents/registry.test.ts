import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { deskChecker } from "../proofs.ts";
import { AgentRegistry, builtInAgents } from "./registry.ts";
import type { AgentAdapter } from "./types.ts";

/*
 * Which agents a desk has of its own, and how it reads pull requests. SPOT_SCRIPTED_AGENT=1 adds
 * the scripted agent and nothing else (the demo's examples); SPOT_FAKE_AGENT=1 adds it too and reads
 * pull requests from a file.
 */

const ids = (env: NodeJS.ProcessEnv) => builtInAgents(env).map((agent) => agent.id);

describe("the built-in agents", () => {
  it("are Claude Code and Codex with neither variable", () => {
    expect(ids({})).toEqual(["claude-code", "codex"]);
    expect(ids({ SPOT_SCRIPTED_AGENT: "0", SPOT_FAKE_AGENT: "" })).toEqual([
      "claude-code",
      "codex",
    ]);
  });

  it("add the scripted agent with SPOT_SCRIPTED_AGENT=1 alone", () => {
    expect(ids({ SPOT_SCRIPTED_AGENT: "1" })).toEqual(["claude-code", "codex", "fake"]);
  });

  it("add the scripted agent with SPOT_FAKE_AGENT=1 alone", () => {
    expect(ids({ SPOT_FAKE_AGENT: "1" })).toEqual(["claude-code", "codex", "fake"]);
  });

  it("add it once with both", () => {
    expect(ids({ SPOT_SCRIPTED_AGENT: "1", SPOT_FAKE_AGENT: "1" })).toEqual([
      "claude-code",
      "codex",
      "fake",
    ]);
  });
});

describe("the list of agents (unit S21)", () => {
  const plugin: AgentAdapter = {
    id: "plugin-agent",
    name: "A plugin's agent",
    check: async () => ({ ok: true, version: "1", reason: null }),
    models: () => [],
    start: () => {
      throw new Error("not started here");
    },
  };

  it("names the scripted agent Demo agent, and lists it last, after an agent a plugin adds", async () => {
    const registry = new AgentRegistry(builtInAgents({ SPOT_SCRIPTED_AGENT: "1" }));
    registry.register(plugin);
    expect(registry.list().map((agent) => agent.id)).toEqual([
      "claude-code",
      "codex",
      "plugin-agent",
      "fake",
    ]);
    const info = await registry.info();
    expect(info.at(-1)).toMatchObject({ id: "fake", name: "Demo agent" });
  });
});

describe("pull requests", () => {
  // A merged pull request written in the file, and an address `gh` is never asked about (not
  // GitHub's), so no command runs: the file checker says MERGED, `gh`'s says it cannot tell.
  const home = mkdtempSync(join(tmpdir(), "spot-checker-"));
  writeFileSync(join(home, "fake-pr-state"), "MERGED\n");
  const address = "https://git.example.com/shop/billing/pull/7";
  const read = (env: NodeJS.ProcessEnv) => deskChecker(home, env).checkPullRequest(address);
  afterAll(() => rmSync(home, { recursive: true, force: true }));

  it("are read from the file with SPOT_FAKE_AGENT=1, alone or with the other", async () => {
    expect(await read({ SPOT_FAKE_AGENT: "1" })).toBe("MERGED");
    expect(await read({ SPOT_FAKE_AGENT: "1", SPOT_SCRIPTED_AGENT: "1" })).toBe("MERGED");
  });

  it("are asked of gh with SPOT_SCRIPTED_AGENT=1 alone, and with neither", async () => {
    expect(await read({ SPOT_SCRIPTED_AGENT: "1" })).toBe("UNKNOWN");
    expect(await read({})).toBe("UNKNOWN");
  });
});
