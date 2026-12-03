import { Channel } from "./channel.ts";
import { commandOutput, cut, oneLine, startProcess } from "./process.ts";
import type {
  AgentAdapter,
  AgentEvent,
  AgentPermission,
  AgentSession,
  Refusal,
  StartOptions,
} from "./types.ts";

/*
 * Claude Code (`claude-code`), driven through `claude -p` with JSON lines both ways:
 *
 *   claude -p --output-format stream-json --verbose --input-format stream-json
 *     --permission-mode <mode> --permission-prompts none [--model m] [--resume id]
 *     [--add-dir d]… [--allowedTools a,b]
 *
 * The message goes to its input as one JSON line; `send` during a turn writes another. Its output
 * is one JSON object a line: `system` (init: the session and model), `assistant` (text and tool
 * use), `result` (the end of a turn: final text, cost, refusals). After the last `result` its
 * input is closed and it ends.
 *
 * `--permission-prompts none` makes anything that would ask be refused at once and listed in the
 * result's `permission_denials`, so permissions are settled between turns (design section 11.6).
 *
 * Tokens (unit S12, seen with 2.1.332 and haiku): a `result`'s `usage` is that turn's alone, while
 * its `modelUsage` (one entry a model) and `total_cost_usd` are the session's totals, carried over a
 * `--resume`. The turn's end gives the session's totals: from `modelUsage`, or, from a Claude Code
 * that has none, the `usage` of each result added up (in this process only).
 */

/** How long a message sent during a turn may take to show up before the turn counts as ended. */
const TAKE_IN_MS = 30_000;

const modes: Record<AgentPermission, string> = {
  read: "plan",
  ask: "manual",
  edits: "acceptEdits",
  full: "bypassPermissions",
};

/** The command line for a turn. */
export function claudeArgs(options: StartOptions): string[] {
  const args = [
    "-p",
    "--output-format",
    "stream-json",
    "--verbose",
    "--input-format",
    "stream-json",
    "--replay-user-messages",
    "--permission-mode",
    modes[options.permission],
    "--permission-prompts",
    "none",
  ];
  if (options.model) args.push("--model", options.model);
  if (options.resume) args.push("--resume", options.resume);
  for (const dir of options.extraDirs) args.push("--add-dir", dir);
  if (options.allow.length > 0) args.push("--allowedTools", options.allow.join(","));
  return args;
}

/**
 * The desk's environment without any variable whose name begins with CLAUDE: a desk started from
 * inside a Claude Code session then starts Claude Code as a person's own desk would.
 */
export function claudeEnv(env: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  return Object.fromEntries(Object.entries(env).filter(([name]) => !name.startsWith("CLAUDE")));
}

/** One message to its input. */
export function userLine(text: string): string {
  return `${JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text }] } })}\n`;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** A tool and what it was given, as one line: Bash's command, a file's path, or the input. */
export function describeTool(name: string, input: unknown, max = 120): string {
  const given = isObject(input) ? input : {};
  if (name === "Bash" && typeof given.command === "string") {
    return `${name} ${cut(oneLine(given.command), 300)}`;
  }
  if (
    (name === "Read" || name === "Edit" || name === "Write") &&
    typeof given.file_path === "string"
  ) {
    return `${name} ${given.file_path}`;
  }
  return `${name} ${cut(JSON.stringify(input ?? {}), max)}`;
}

/** What a refusal was asked for: as a tool line, cut to 200 characters. */
function refusal(denial: unknown): Refusal | null {
  if (!isObject(denial)) return null;
  const tool = text(denial.tool_name);
  if (!tool) return null;
  const input = isObject(denial.tool_input) ? denial.tool_input : {};
  let shown: string;
  if (tool === "Bash" && typeof input.command === "string") shown = oneLine(input.command);
  else if (typeof input.file_path === "string") shown = input.file_path;
  else shown = JSON.stringify(input);
  return { tool, input: cut(shown, 200) };
}

/**
 * One line of Claude Code's output as the events it gives (a pure function). A line that is not
 * JSON, or is of no interest, gives none.
 */
export function parseClaudeLine(line: string): AgentEvent[] {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return [];
  }
  if (!isObject(message)) return [];

  if (message.type === "system") {
    if (message.subtype !== "init" || typeof message.session_id !== "string") return [];
    const model = typeof message.model === "string" ? message.model : null;
    return [{ type: "session", id: message.session_id, model }];
  }

  if (message.type === "assistant") {
    // A helper agent's own steps (`parent_tool_use_id` set) are its business; its result is not.
    if (typeof message.parent_tool_use_id === "string") return [];
    const content = isObject(message.message) ? message.message.content : null;
    if (!Array.isArray(content)) return [];
    const events: AgentEvent[] = [];
    for (const block of content) {
      if (!isObject(block)) continue;
      if (block.type === "text" && text(block.text).trim() !== "") {
        events.push({ type: "text", text: text(block.text).trim() });
      } else if (block.type === "tool_use" && typeof block.name === "string") {
        events.push({ type: "tool", text: describeTool(block.name, block.input) });
      }
    }
    return events;
  }

  if (message.type === "result") {
    const denials = Array.isArray(message.permission_denials) ? message.permission_denials : [];
    const isError = message.is_error === true;
    const finalText = text(message.result);
    // The session's totals; without them, this turn's (the adapter adds those up).
    const tokens = sessionTokens(message) ?? turnTokens(message);
    return [
      {
        type: "turn-end",
        finalText: isError ? "" : finalText,
        denied: denials.map(refusal).filter((one): one is Refusal => one !== null),
        costUsd: typeof message.total_cost_usd === "number" ? message.total_cost_usd : null,
        tokensIn: tokens?.tokensIn ?? null,
        tokensOut: tokens?.tokensOut ?? null,
        error: isError ? finalText || text(message.subtype) || "Claude Code gave an error." : null,
      },
    ];
  }
  return [];
}

type Tokens = { tokensIn: number; tokensOut: number };
const num = (value: unknown): number => (typeof value === "number" && value > 0 ? value : 0);

/**
 * The session's tokens so far from a `result`'s `modelUsage`: in is input + cache written + cache
 * read, out is output, over every model. Null when it has no `modelUsage`.
 */
export function sessionTokens(result: Json): Tokens | null {
  const models = result.modelUsage;
  if (!isObject(models)) return null;
  let tokensIn = 0;
  let tokensOut = 0;
  for (const used of Object.values(models)) {
    if (!isObject(used)) continue;
    tokensIn +=
      num(used.inputTokens) + num(used.cacheCreationInputTokens) + num(used.cacheReadInputTokens);
    tokensOut += num(used.outputTokens);
  }
  return { tokensIn, tokensOut };
}

/** One turn's tokens from a `result`'s `usage`; null when it has none. */
export function turnTokens(result: Json): Tokens | null {
  const usage = result.usage;
  if (!isObject(usage)) return null;
  return {
    tokensIn:
      num(usage.input_tokens) +
      num(usage.cache_creation_input_tokens) +
      num(usage.cache_read_input_tokens),
    tokensOut: num(usage.output_tokens),
  };
}

/** Does this `result` line carry the session's totals (`modelUsage`)? */
export function hasSessionTokens(line: string): boolean {
  try {
    const message: unknown = JSON.parse(line);
    return isObject(message) && isObject(message.modelUsage);
  } catch {
    return false;
  }
}

/** How many turns are still queued after a `result` line (0 when it does not say). */
export function queuedTurns(line: string): number {
  try {
    const message: unknown = JSON.parse(line);
    if (isObject(message) && typeof message.queued_turn_count === "number") {
      return message.queued_turn_count;
    }
  } catch {
    // Not JSON: nothing queued that it said.
  }
  return 0;
}

/** The texts of a message it was given, as it repeats them back (`--replay-user-messages`). */
export function replayedTexts(line: string): string[] {
  let message: unknown;
  try {
    message = JSON.parse(line);
  } catch {
    return [];
  }
  if (!isObject(message) || message.type !== "user" || !isObject(message.message)) return [];
  const content = message.message.content;
  if (typeof content === "string") return [content];
  if (!Array.isArray(content)) return [];
  return content
    .filter((block) => isObject(block) && block.type === "text")
    .map((b) => text(b.text));
}

export function claudeCode(command = "claude"): AgentAdapter {
  return {
    id: "claude-code",
    name: "Claude Code",
    models: () => ["opus", "sonnet", "haiku", "fable"],

    async check() {
      const out = await commandOutput(command, ["--version"], claudeEnv(process.env));
      if (!out.ok) return { ok: false, version: null, reason: out.reason };
      return { ok: true, version: out.text.trim().split(/\s+/)[0] ?? null, reason: null };
    },

    start(options: StartOptions): AgentSession {
      const events = new Channel<AgentEvent>();
      const proc = startProcess(command, claudeArgs(options), {
        cwd: options.cwd,
        env: claudeEnv(process.env),
      });

      // A message sent during a turn is either taken into that turn or run as a turn of its own
      // after it. Claude Code repeats each message back as it takes it in, and each `result` says
      // how many turns are still queued: the turn has ended at a `result` when no turn is queued
      // and every message sent has been taken in.
      let written = 0;
      let results = 0;
      const waiting: string[] = [];
      let ended = false;
      let stopped = false;
      let last: (AgentEvent & { type: "turn-end" }) | null = null;
      let fallback: NodeJS.Timeout | null = null;
      const denied: Refusal[] = [];
      /** Each turn's tokens added up, for a Claude Code whose results give no session totals. */
      const added = { tokensIn: 0, tokensOut: 0 };

      const finish = () => {
        if (ended || !last) return;
        ended = true;
        if (fallback) clearTimeout(fallback);
        proc.closeInput();
        events.push(last);
      };

      const write = (message: string, first = false) => {
        if (!proc.write(userLine(message))) return;
        written += 1;
        if (!first) waiting.push(message);
      };

      proc.onLine((line) => {
        if (stopped || ended) return;
        if (fallback) clearTimeout(fallback);
        fallback = null;
        for (const replayed of replayedTexts(line)) {
          const at = waiting.indexOf(replayed);
          if (at >= 0) waiting.splice(at, 1);
        }
        for (const event of parseClaudeLine(line)) {
          if (event.type !== "turn-end") {
            events.push(event);
            continue;
          }
          results += 1;
          for (const one of event.denied) {
            if (!denied.some((d) => d.tool === one.tool && d.input === one.input)) denied.push(one);
          }
          let tokens = { tokensIn: event.tokensIn, tokensOut: event.tokensOut };
          if (!hasSessionTokens(line) && event.tokensIn !== null && event.tokensOut !== null) {
            added.tokensIn += event.tokensIn;
            added.tokensOut += event.tokensOut;
            tokens = { ...added };
          }
          last = { ...event, ...tokens, denied: [...denied] };
          if ((waiting.length === 0 && queuedTurns(line) === 0) || results >= written) finish();
          // A message that never shows up must not hold the turn open for ever.
          else fallback = setTimeout(finish, TAKE_IN_MS);
        }
      });

      void proc.exited.then((exit) => {
        if (fallback) clearTimeout(fallback);
        if (!stopped && !ended) {
          const why = exit.error
            ? `Claude Code could not be started: ${exit.error.message}`
            : `Claude Code ended without finishing (${exit.signal ?? `exit ${exit.code}`}). ${oneLine(proc.stderr()).slice(-500)}`.trim();
          events.push(
            last ?? {
              type: "turn-end",
              finalText: "",
              denied,
              costUsd: null,
              tokensIn: null,
              tokensOut: null,
              error: why,
            },
          );
        }
        events.end();
      });

      write(options.prompt, true);
      return {
        events,
        send(message) {
          if (!ended && !stopped) write(message);
        },
        stop() {
          stopped = true;
          if (fallback) clearTimeout(fallback);
          proc.kill();
        },
      };
    },
  };
}
