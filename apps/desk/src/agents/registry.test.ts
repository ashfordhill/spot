import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { deskChecker } from "../proofs.ts";
import { builtInAgents } from "./registry.ts";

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
