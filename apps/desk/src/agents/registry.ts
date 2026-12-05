import { join } from "node:path";
import type { AgentInfo } from "@spot/core";
import { HttpError } from "../errors.ts";
import { claudeCode } from "./claude-code.ts";
import { codex } from "./codex.ts";
import { fakeAgent } from "./fake.ts";
import type { AgentAdapter } from "./types.ts";

/*
 * The agents a desk knows: Claude Code and Codex always (whether they are installed or not), the
 * scripted agent (shown as "Demo agent") when SPOT_SCRIPTED_AGENT=1 or SPOT_FAKE_AGENT=1, and those
 * given to `buildDesk` or registered by extensions. One registered with the id of another takes its
 * place. The scripted agent is listed last.
 *
 * SPOT_SCRIPTED_AGENT=1 only adds the scripted agent (the demo's examples run with it while real
 * agents do the rest); SPOT_FAKE_AGENT=1 also tells an extension whose check asks something
 * outside to read a file instead (docs/extensions.md).
 * SPOT_SCRIPTED_ACTING=1 gives it its acted way (unit S18: the demo sets it; no test does).
 */

/** True when the scripted agent is one of the desk's own agents. */
const scriptedAgentWanted = (env: NodeJS.ProcessEnv = process.env): boolean =>
  env.SPOT_SCRIPTED_AGENT === "1" || env.SPOT_FAKE_AGENT === "1";

/**
 * `home`: the desk's home, where the scripted agent keeps what it remembers of its sessions (unit
 * S25: a desk started again carries them on).
 */
export function builtInAgents(
  env: NodeJS.ProcessEnv = process.env,
  home: string | null = null,
): AgentAdapter[] {
  const scripted = () =>
    fakeAgent({
      acted: env.SPOT_SCRIPTED_ACTING === "1",
      ...(home ? { keep: join(home, "scripted-sessions.json") } : {}),
    });
  return [claudeCode(), codex(), ...(scriptedAgentWanted(env) ? [scripted()] : [])];
}

export class AgentRegistry {
  /** For each id, the adapters registered with it; the last one is in use. */
  private readonly adapters = new Map<string, AgentAdapter[]>();

  constructor(adapters: AgentAdapter[] = []) {
    for (const adapter of adapters) this.register(adapter);
  }

  /**
   * Adds an agent; one with the id of another takes its place. Returns a function that takes it
   * away again (an extension switched off), so the one it replaced is back.
   */
  register(adapter: AgentAdapter): () => void {
    this.adapters.set(adapter.id, [...(this.adapters.get(adapter.id) ?? []), adapter]);
    return () => {
      const left = (this.adapters.get(adapter.id) ?? []).filter((one) => one !== adapter);
      if (left.length > 0) this.adapters.set(adapter.id, left);
      else this.adapters.delete(adapter.id);
    };
  }

  /** The agents in use, in the order registered; the scripted agent ("fake") last (unit S21). */
  list(): AgentAdapter[] {
    const all = [...this.adapters.values()].flatMap((stack) => stack.slice(-1));
    return [...all.filter((one) => one.id !== "fake"), ...all.filter((one) => one.id === "fake")];
  }

  get(id: string): AgentAdapter | null {
    return this.adapters.get(id)?.at(-1) ?? null;
  }

  /** Each agent, whether it can be used, and its models (`GET /api/agents`). */
  info(): Promise<AgentInfo[]> {
    return Promise.all(this.list().map((adapter) => describe(adapter)));
  }

  /** The agent, when it is known and installed; a 400 that says why otherwise. */
  async ready(id: string): Promise<AgentAdapter> {
    const adapter = this.get(id);
    if (!adapter) throw new HttpError(400, `There is no agent called ${id}.`);
    const info = await describe(adapter);
    if (!info.ok) {
      throw new HttpError(400, `${adapter.name} is not installed: ${info.reason ?? "unknown"}`);
    }
    return adapter;
  }
}

async function describe(adapter: AgentAdapter): Promise<AgentInfo> {
  try {
    const check = await adapter.check();
    return { id: adapter.id, name: adapter.name, ...check, models: adapter.models() };
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    return { id: adapter.id, name: adapter.name, ok: false, version: null, reason, models: [] };
  }
}
