import { describe, expect, it } from "vitest";
import { AgentRegistry, builtInAgents } from "./registry.ts";
import type { AgentAdapter } from "./types.ts";

/*
 * Which agents a desk has of its own. SPOT_SCRIPTED_AGENT=1 adds the scripted agent and nothing
 * else (the demo's examples); SPOT_FAKE_AGENT=1 adds it too (and has an extension whose check asks
 * something outside read a file instead: extensions/github's own tests).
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
