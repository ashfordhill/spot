/*
 * An adapter drives one command-line agent (design section 7). Spot is not an agent itself: it
 * starts the one the person already has, reads what it does, and starts it again (resuming its
 * session) for each later turn.
 */

/** "read" is for asking, never for runs. */
export type AgentPermission = "read" | "ask" | "edits" | "full";

export type StartOptions = {
  /** The folder the agent works in. */
  cwd: string;
  /** The message for this turn: the whole task on the first turn, a short one when resuming. */
  prompt: string;
  /** More folders it may use: the task's `in/` and `out/`. */
  extraDirs: string[];
  permission: AgentPermission;
  /** null: the agent's own default. */
  model: string | null;
  /** The session to carry on, or null for a new one. */
  resume: string | null;
  /** Tools granted after a refusal. */
  allow: string[];
};

export type Refusal = { tool: string; input: string };

export type AgentEvent =
  | { type: "session"; id: string; model: string | null }
  /** The agent's own words. */
  | { type: "text"; text: string }
  /** One line: the tool and what it was given. */
  | { type: "tool"; text: string }
  /** What the tool just used gave back, a line or a few (unit S18; the scripted agent's acted way). */
  | { type: "out"; text: string }
  /**
   * `costUsd`, `tokensIn` and `tokensOut` are totals for the session so far, not for the turn;
   * null when the agent reports none.
   */
  | {
      type: "turn-end";
      finalText: string;
      denied: Refusal[];
      costUsd: number | null;
      tokensIn: number | null;
      tokensOut: number | null;
      error: string | null;
    };

export interface AgentSession {
  /** Ends when the process has gone. */
  events: AsyncIterable<AgentEvent>;
  /**
   * Adds a prompt while it works. An agent that cannot take one in during a turn holds it and
   * delivers it by resuming when the turn ends, before it gives its `turn-end`.
   */
  send(text: string): void;
  /** Ends it at once: no `turn-end` follows. */
  stop(): void;
}

export type AgentCheck = { ok: boolean; version: string | null; reason: string | null };

export interface AgentAdapter {
  id: string;
  name: string;
  check(): Promise<AgentCheck>;
  models(): string[];
  start(options: StartOptions): AgentSession;
}
