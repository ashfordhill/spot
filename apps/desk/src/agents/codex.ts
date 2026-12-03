import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { Channel } from "./channel.ts";
import { commandOutput, cut, oneLine, startProcess } from "./process.ts";
import type {
  AgentAdapter,
  AgentEvent,
  AgentPermission,
  AgentSession,
  StartOptions,
} from "./types.ts";

/*
 * Codex (`codex`), driven through `codex exec --json` in the folder; a later turn is
 * `codex exec resume --json <thread id>`. The message goes to its input, which is then closed.
 * Its output is one JSON event a line: `thread.started` (the session), `item.*` (its words,
 * commands and file changes), `turn.completed` or `turn.failed`. Codex gives no cost in dollars.
 * `turn.completed` has a `usage` (unit S12, seen with 0.173.0): `input_tokens` (the cached ones are
 * part of it) and `output_tokens`, the thread's totals so far, carried over a resume.
 *
 * It cannot take a message in during a turn: `send` holds it, and when the turn has ended the
 * session is resumed with what was held, before the `turn-end` is given.
 */

const sandboxes: Record<AgentPermission, string> = {
  read: "read-only",
  ask: "read-only",
  edits: "workspace-write",
  full: "danger-full-access",
};

/** The command line for a turn. The message is read from its input (`-`). */
export function codexArgs(options: StartOptions): string[] {
  const sandbox = sandboxes[options.permission];
  const writable = sandbox === "workspace-write" ? options.extraDirs : [];
  const model = options.model ? ["--model", options.model] : [];
  if (options.resume) {
    // `exec resume` has no --sandbox or --add-dir: they are given as settings.
    const roots =
      writable.length > 0
        ? ["-c", `sandbox_workspace_write.writable_roots=${JSON.stringify(writable)}`]
        : [];
    return [
      "exec",
      "resume",
      "--json",
      "--skip-git-repo-check",
      ...model,
      "-c",
      `sandbox_mode="${sandbox}"`,
      ...roots,
      options.resume,
      "-",
    ];
  }
  return [
    "exec",
    "--json",
    "--skip-git-repo-check",
    ...model,
    "--sandbox",
    sandbox,
    ...writable.flatMap((dir) => ["--add-dir", dir]),
    "-",
  ];
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const str = (value: unknown): string => (typeof value === "string" ? value : "");

/** What the parser remembers between lines. */
export type CodexState = {
  /** The last thing the agent said: the turn's final text. */
  lastText: string;
  /** An error it reported before the turn ended. */
  error: string | null;
  /** Items whose tool line was given when they started. */
  shown: string[];
};

export const codexStart = (): CodexState => ({ lastText: "", error: null, shown: [] });

/** A command, a file change or another tool, as one line; null for anything else. */
function toolLine(item: Json): string | null {
  switch (item.type) {
    case "command_execution":
      return `Bash ${cut(oneLine(unwrap(str(item.command))), 300)}`;
    case "file_change": {
      const changes = Array.isArray(item.changes) ? item.changes : [];
      const paths = changes.filter(isObject).map((change) => str(change.path));
      return `Edit ${cut(paths.join(", "), 300)}`;
    }
    case "mcp_tool_call":
      return `${str(item.server)}.${str(item.tool)} ${cut(JSON.stringify(item.arguments ?? {}), 120)}`;
    case "web_search":
      return `WebSearch ${cut(str(item.query), 120)}`;
    default:
      return null;
  }
}

/** `/bin/bash -lc 'git status'` is shown as `git status`, its quoting undone. */
export function unwrap(command: string): string {
  const match = /^(?:\/[\w/]+\/)?(?:ba|z)?sh -l?c (['"])([\s\S]*)\1$/.exec(command.trim());
  if (!match) return command;
  const [, quote, inner = ""] = match;
  return quote === '"' ? inner.replace(/\\([\\"$`])/g, "$1") : inner.replace(/'\\''/g, "'");
}

/** One line of Codex's output: the events it gives and what to remember (a pure function). */
export function codexStep(
  state: CodexState,
  line: string,
): { state: CodexState; events: AgentEvent[] } {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return { state, events: [] };
  }
  if (!isObject(message)) return { state, events: [] };

  switch (message.type) {
    case "thread.started": {
      const id = str(message.thread_id);
      return { state, events: id ? [{ type: "session", id, model: null }] : [] };
    }
    case "item.started":
    case "item.completed": {
      const item = isObject(message.item) ? message.item : null;
      if (!item) return { state, events: [] };
      const id = str(item.id);
      if (item.type === "agent_message") {
        if (message.type !== "item.completed" || str(item.text).trim() === "") {
          return { state, events: [] };
        }
        const text = str(item.text).trim();
        return { state: { ...state, lastText: text }, events: [{ type: "text", text }] };
      }
      if (item.type === "error") {
        return {
          state: { ...state, error: str(item.message) || "Codex gave an error." },
          events: [],
        };
      }
      const tool = toolLine(item);
      if (!tool || (id && state.shown.includes(id))) return { state, events: [] };
      // A file change is shown when it is done (its paths are known then); the rest as they start.
      if (item.type === "file_change" && message.type === "item.started")
        return { state, events: [] };
      return {
        state: { ...state, shown: id ? [...state.shown, id] : state.shown },
        events: [{ type: "tool", text: tool }],
      };
    }
    case "turn.completed": {
      const usage = isObject(message.usage) ? message.usage : {};
      const tokens = (value: unknown) =>
        typeof value === "number" && value >= 0 ? Math.round(value) : null;
      return {
        state: { ...state, shown: [] },
        events: [
          {
            type: "turn-end",
            finalText: state.lastText,
            denied: [],
            costUsd: null,
            tokensIn: tokens(usage.input_tokens),
            tokensOut: tokens(usage.output_tokens),
            error: null,
          },
        ],
      };
    }
    case "turn.failed": {
      const error = isObject(message.error) ? str(message.error.message) : "";
      return {
        state: { ...state, shown: [] },
        events: [
          {
            type: "turn-end",
            finalText: "",
            denied: [],
            costUsd: null,
            tokensIn: null,
            tokensOut: null,
            error: error || state.error || "Codex could not finish the turn.",
          },
        ],
      };
    }
    case "error":
      return {
        state: { ...state, error: str(message.message) || "Codex gave an error." },
        events: [],
      };
    default:
      return { state, events: [] };
  }
}

/** Every event the lines give, in order (a pure function). */
export function parseCodexLines(lines: string[]): AgentEvent[] {
  let state = codexStart();
  const events: AgentEvent[] = [];
  for (const line of lines) {
    const step = codexStep(state, line);
    state = step.state;
    events.push(...step.events);
  }
  return events;
}

/**
 * The models Codex lists for people, best first, from the catalogue it keeps in
 * `$CODEX_HOME/models_cache.json` (read as a file: asking Codex for it may go to the network).
 */
export function cachedModels(env: NodeJS.ProcessEnv): string[] {
  const home = env.CODEX_HOME || join(homedir(), ".codex");
  try {
    const models: unknown = JSON.parse(
      readFileSync(join(home, "models_cache.json"), "utf8"),
    ).models;
    if (!Array.isArray(models)) return [];
    return models
      .filter((m) => isObject(m) && m.visibility === "list" && typeof m.slug === "string")
      .sort((a, b) => Number(a.priority ?? 0) - Number(b.priority ?? 0))
      .map((m) => String(m.slug));
  } catch {
    return [];
  }
}

export function codex(command = "codex"): AgentAdapter {
  let known: string[] = [];

  return {
    id: "codex",
    name: "Codex",
    models: () => known,

    async check() {
      const out = await commandOutput(command, ["--version"]);
      if (!out.ok) return { ok: false, version: null, reason: out.reason };
      const version = /(\d+\.\d+\.\d+\S*)/.exec(out.text)?.[1] ?? (out.text.trim() || null);
      known = cachedModels(process.env);
      return { ok: true, version, reason: null };
    },

    start(options: StartOptions): AgentSession {
      const events = new Channel<AgentEvent>();
      const held: string[] = [];
      let stopped = false;
      let stopCurrent = () => {};

      /** One process: one turn. Gives the turn's end, or null when it was stopped. */
      const turn = async (
        prompt: string,
        resume: string | null,
        onSession: (id: string) => void,
      ): Promise<AgentEvent & { type: "turn-end" }> => {
        const proc = startProcess(command, codexArgs({ ...options, prompt, resume }), {
          cwd: options.cwd,
          env: process.env,
        });
        stopCurrent = () => proc.kill();
        let state = codexStart();
        let end: (AgentEvent & { type: "turn-end" }) | null = null;
        proc.onLine((line) => {
          if (stopped) return;
          const step = codexStep(state, line);
          state = step.state;
          for (const event of step.events) {
            if (event.type === "session") onSession(event.id);
            else if (event.type === "turn-end") end = event;
            else events.push(event);
          }
        });
        proc.write(prompt);
        proc.closeInput();
        const exit = await proc.exited;
        if (end) return end;
        const why = exit.error
          ? `Codex could not be started: ${exit.error.message}`
          : (state.error ??
            `Codex ended without finishing (${exit.signal ?? `exit ${exit.code}`}). ${oneLine(proc.stderr()).slice(-500)}`.trim());
        return {
          type: "turn-end",
          finalText: "",
          denied: [],
          costUsd: null,
          tokensIn: null,
          tokensOut: null,
          error: why,
        };
      };

      void (async () => {
        let session = options.resume;
        let prompt = options.prompt;
        for (;;) {
          const end = await turn(prompt, session, (id) => {
            if (id !== session) events.push({ type: "session", id, model: options.model });
            session = id;
          });
          if (stopped) break;
          // What was said while it worked is delivered by resuming, before the turn counts as ended.
          if (held.length > 0 && !end.error && session) {
            prompt = held.splice(0).join("\n\n");
            continue;
          }
          events.push(end);
          break;
        }
        events.end();
      })();

      return {
        events,
        send(message) {
          if (!stopped) held.push(message);
        },
        stop() {
          stopped = true;
          stopCurrent();
        },
      };
    },
  };
}
