import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runPrompt } from "../test/kinds.ts";
import {
  claudeArgs,
  claudeCode,
  claudeEnv,
  describeTool,
  parseClaudeLine,
  queuedTurns,
  replayedTexts,
  sessionTokens,
  turnTokens,
} from "./claude-code.ts";
import { codex, codexArgs, parseCodexLines, unwrap } from "./codex.ts";
import { fakeAgent, marksOf, summaryOf } from "./fake.ts";
import type { AgentEvent, AgentSession, StartOptions } from "./types.ts";

/*
 * The Claude Code and Codex adapters. Their parsing is tested with lines recorded from the trials
 * of unit S3 (at the end of this file; long fields cut), and their handling of the process with a
 * stand-in command that follows a plan: no real agent is started.
 */

const base: StartOptions = {
  cwd: "/work",
  prompt: "Do it.",
  extraDirs: ["/home/a/.spot/tasks/t/in", "/home/a/.spot/tasks/t/out"],
  permission: "edits",
  model: null,
  resume: null,
  allow: [],
};

describe("Claude Code's command line", () => {
  it("maps the permissions, and adds the model, the session, the folders and the allowed tools", () => {
    const head = [
      "-p",
      "--output-format",
      "stream-json",
      "--verbose",
      "--input-format",
      "stream-json",
      "--replay-user-messages",
    ];
    expect(claudeArgs(base)).toEqual([
      ...head,
      "--permission-mode",
      "acceptEdits",
      "--permission-prompts",
      "none",
      "--add-dir",
      "/home/a/.spot/tasks/t/in",
      "--add-dir",
      "/home/a/.spot/tasks/t/out",
    ]);
    const modes = (["read", "ask", "edits", "full"] as const).map((permission) => {
      const args = claudeArgs({ ...base, permission });
      return args[args.indexOf("--permission-mode") + 1];
    });
    expect(modes).toEqual(["plan", "manual", "acceptEdits", "bypassPermissions"]);
    const more = claudeArgs({
      ...base,
      extraDirs: [],
      model: "haiku",
      resume: "s-1",
      allow: ["Bash", "Write"],
    });
    expect(more.slice(head.length + 4)).toEqual([
      "--model",
      "haiku",
      "--resume",
      "s-1",
      "--allowedTools",
      "Bash,Write",
    ]);
  });

  it("leaves out every variable whose name begins with CLAUDE", () => {
    expect(
      claudeEnv({ PATH: "/bin", CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", HOME: "/h" }),
    ).toEqual({ PATH: "/bin", HOME: "/h" });
  });
});

describe("reading Claude Code", () => {
  it("gives the session, the tools and the end of a turn with its cost", () => {
    const events = recorded.created.flatMap(parseClaudeLine);
    expect(events).toEqual([
      { type: "session", id: "9bee0bc6-2472-47a3-9593-57b9074e9503", model: "claude-haiku-5-5" },
      { type: "tool", text: "Bash printf 'spot' > hello.txt && cat hello.txt && ls -l hello.txt" },
      {
        type: "text",
        text: expect.stringMatching(/^I created `hello.txt`[\s\S]*\nSPOT: done\nSUMMARY: Created/),
      },
      {
        type: "turn-end",
        finalText: expect.stringContaining("SPOT: done"),
        denied: [],
        costUsd: 0.0032854900000000003,
        // These lines were recorded with their usage cut out.
        tokensIn: null,
        tokensOut: null,
        error: null,
      },
    ]);
  });

  it("gives the session's tokens so far: from modelUsage, not the turn's own usage", () => {
    // Three turns of one session (unit S12): the second and third resumed, the third told
    // something during the turn. Each result's usage is that turn's; modelUsage is the total.
    const ends = recorded.tokens.map((line) => parseClaudeLine(line).at(-1));
    expect(
      ends.map((end) => end && end.type === "turn-end" && [end.tokensIn, end.tokensOut]),
    ).toEqual([
      [4 + 13_560 + 34_910, 172],
      [6 + 14_094 + 60_309, 176],
      [10 + 16_592 + 112_227, 381],
    ]);
    // The turn's own usage alone would have given less than the first turn for the second.
    const second = JSON.parse(recorded.tokens[1] ?? "{}");
    expect(turnTokens(second)).toEqual({ tokensIn: 2 + 534 + 25_399, tokensOut: 4 });
    expect(sessionTokens(second)).toEqual({ tokensIn: 74_409, tokensOut: 176 });
    // Every model counts.
    expect(
      sessionTokens({
        modelUsage: {
          "claude-haiku-5-5": { inputTokens: 1, cacheReadInputTokens: 2, outputTokens: 3 },
          "claude-sonnet-5-5": { inputTokens: 10, cacheCreationInputTokens: 20, outputTokens: 30 },
        },
      }),
    ).toEqual({ tokensIn: 33, tokensOut: 33 });
    expect(sessionTokens({})).toBeNull();
    expect(turnTokens({})).toBeNull();
  });

  it("lists what was refused", () => {
    const end = recorded.refused.flatMap(parseClaudeLine).at(-1);
    expect(end).toMatchObject({
      type: "turn-end",
      denied: [{ tool: "Bash", input: "sleep 15 && date > when.txt && cat when.txt" }],
      costUsd: 0.00312623,
      error: null,
    });
    expect((end as { finalText: string }).finalText).toContain("SPOT: ask\nQUESTION:");
  });

  it("knows a message taken in during the turn, and the turns still queued", () => {
    const replayed = recorded.heard.flatMap(replayedTexts);
    expect(replayed).toEqual([
      "You may use it now. Carry on.",
      "Also tell me how many lines README.md has.",
    ]);
    const result = recorded.heard.at(-1) ?? "";
    expect(queuedTurns(result)).toBe(0);
    expect(queuedTurns('{"type":"result","queued_turn_count":2}')).toBe(2);
    expect(queuedTurns("not json")).toBe(0);
    // A tool's result is not a message of the person's.
    expect(recorded.heard.filter((line) => replayedTexts(line).length > 0)).toHaveLength(2);
    // The cost after resuming is the session's, not the process's.
    expect(recorded.heard.flatMap(parseClaudeLine).at(-1)).toMatchObject({ costUsd: 0.0049512 });
  });

  it("shows a tool's input as one line, and reads errors and other lines", () => {
    expect(describeTool("Bash", { command: "git status\n  && ls" })).toBe("Bash git status && ls");
    expect(describeTool("Edit", { file_path: "/a/b.ts", old_string: "x" })).toBe("Edit /a/b.ts");
    const long = describeTool("Grep", { pattern: "x".repeat(300) });
    expect(long.length).toBe("Grep ".length + 120);
    expect(long.endsWith("…")).toBe(true);
    expect(parseClaudeLine("not json")).toEqual([]);
    expect(parseClaudeLine('{"type":"system","subtype":"permission_denied"}')).toEqual([]);
    // A helper agent's own steps are left out.
    expect(
      parseClaudeLine(
        '{"type":"assistant","parent_tool_use_id":"t1","message":{"content":[{"type":"text","text":"inner"}]}}',
      ),
    ).toEqual([]);
    expect(
      parseClaudeLine(
        '{"type":"result","subtype":"error_max_turns","is_error":true,"result":"","total_cost_usd":0.2}',
      ),
    ).toEqual([
      {
        type: "turn-end",
        finalText: "",
        denied: [],
        costUsd: 0.2,
        tokensIn: null,
        tokensOut: null,
        error: "error_max_turns",
      },
    ]);
  });
});

describe("reading Codex", () => {
  it("gives the session, its words, its commands and the end of the turn, with no cost", () => {
    expect(parseCodexLines(recorded.codex)).toEqual([
      { type: "session", id: "01a23a45-fec7-76f1-acdc-e6c98cc0ce13", model: null },
      {
        type: "text",
        text: "I’ll create `hello.txt` in the repository and verify that it contains `spot`.",
      },
      { type: "tool", text: "Bash ls -ld -- . hello.txt" },
      {
        type: "tool",
        text: "Bash printf '%s\\n' 'spot' > hello.txt && cmp hello.txt <(printf 'spot\\n')",
      },
      {
        type: "text",
        text: "SPOT: done\nSUMMARY: Created `hello.txt` and verified it contains the single word `spot`.",
      },
      {
        type: "turn-end",
        finalText:
          "SPOT: done\nSUMMARY: Created `hello.txt` and verified it contains the single word `spot`.",
        denied: [],
        costUsd: null,
        tokensIn: 52_589,
        tokensOut: 183,
        error: null,
      },
    ]);
  });

  it("gives the thread's tokens so far, which a resumed turn carries on (unit S12)", () => {
    const ends = recorded.codexTokens.map((turn) => parseCodexLines(turn).at(-1));
    expect(ends).toEqual([
      expect.objectContaining({ type: "turn-end", tokensIn: 17_067, tokensOut: 5 }),
      expect.objectContaining({ type: "turn-end", tokensIn: 34_151, tokensOut: 10 }),
    ]);
    // A turn with no usage, or with none of the numbers, gives null.
    expect(parseCodexLines(['{"type":"turn.completed"}']).at(-1)).toMatchObject({
      tokensIn: null,
      tokensOut: null,
    });
  });

  it("reads file changes, failures and errors", () => {
    expect(
      parseCodexLines([
        '{"type":"item.started","item":{"id":"i1","type":"file_change","changes":[],"status":"in_progress"}}',
        '{"type":"item.completed","item":{"id":"i1","type":"file_change","changes":[{"path":"/w/a.ts","kind":"update"},{"path":"/w/b.ts","kind":"add"}],"status":"completed"}}',
        '{"type":"error","message":"Reconnecting… 1/5"}',
        '{"type":"turn.failed","error":{"message":"usage limit reached"}}',
      ]),
    ).toEqual([
      { type: "tool", text: "Edit /w/a.ts, /w/b.ts" },
      {
        type: "turn-end",
        finalText: "",
        denied: [],
        costUsd: null,
        tokensIn: null,
        tokensOut: null,
        error: "usage limit reached",
      },
    ]);
    expect(unwrap(`/bin/bash -lc 'echo '\\''hi'\\'''`)).toBe("echo 'hi'");
    expect(unwrap("git status")).toBe("git status");
  });

  it("maps the permissions to sandboxes, and resumes with settings in their place", () => {
    expect(codexArgs(base)).toEqual([
      "exec",
      "--json",
      "--skip-git-repo-check",
      "--sandbox",
      "workspace-write",
      "--add-dir",
      "/home/a/.spot/tasks/t/in",
      "--add-dir",
      "/home/a/.spot/tasks/t/out",
      "-",
    ]);
    const sandbox = (permission: StartOptions["permission"]) => {
      const args = codexArgs({ ...base, permission });
      return args[args.indexOf("--sandbox") + 1];
    };
    expect(["read", "ask", "edits", "full"].map((p) => sandbox(p as never))).toEqual([
      "read-only",
      "read-only",
      "workspace-write",
      "danger-full-access",
    ]);
    expect(codexArgs({ ...base, permission: "ask", model: "gpt-6.2-sol", resume: "th-1" })).toEqual(
      [
        "exec",
        "resume",
        "--json",
        "--skip-git-repo-check",
        "--model",
        "gpt-6.2-sol",
        "-c",
        'sandbox_mode="read-only"',
        "th-1",
        "-",
      ],
    );
    expect(codexArgs({ ...base, resume: "th-1" })).toContain(
      'sandbox_workspace_write.writable_roots=["/home/a/.spot/tasks/t/in","/home/a/.spot/tasks/t/out"]',
    );
  });
});

// ── the processes, with a stand-in command ───────────────────────────────────

/**
 * A command that follows a plan: `out` writes a line, `read` waits for a line of input (and, with
 * `replay`, repeats it back as Claude Code does), `readAll` waits for the input to end, `sleep`
 * waits, `exit` ends with that code. After the plan it waits for its input to end. `resume` is
 * the plan when its arguments hold "resume". It writes what it was given to a log.
 */
const STAND_IN = `
import { appendFileSync, readFileSync } from "node:fs";
import { createInterface } from "node:readline";
const plans = JSON.parse(readFileSync(process.env.STANDIN_PLAN, "utf8"));
const steps = process.argv.includes("resume") && plans.resume ? plans.resume : plans.start;
const log = (entry) => appendFileSync(process.env.STANDIN_LOG, JSON.stringify(entry) + "\\n");
log({ pid: process.pid, argv: process.argv.slice(2) });
const out = (line) => process.stdout.write((typeof line === "string" ? line : JSON.stringify(line)) + "\\n");
const lines = [];
let ended = false;
let wake = () => {};
const rl = createInterface({ input: process.stdin });
rl.on("line", (line) => { lines.push(line); wake(); });
rl.on("close", () => { ended = true; wake(); });
const until = (ok) => new Promise((resolve) => { const check = () => (ok() ? resolve() : (wake = check)); check(); });
for (const step of steps) {
  if (step.out) out(step.out);
  else if (step.read) {
    await until(() => lines.length > 0 || ended);
    const line = lines.shift();
    log({ in: line });
    if (step.replay && line) out({ ...JSON.parse(line), isReplay: true });
  } else if (step.readAll) {
    await until(() => ended);
    log({ in: lines.splice(0).join("\\n") });
  } else if (step.sleep) await new Promise((resolve) => setTimeout(resolve, step.sleep));
  else if (step.exit !== undefined) { process.stderr.write(step.stderr ?? ""); process.exit(step.exit); }
}
await until(() => ended);
log({ ended: true });
`;

let dir: string;
let command: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "spot-adapters-test-"));
  writeFileSync(join(dir, "stand-in.mjs"), STAND_IN);
  command = join(dir, "stand-in");
  writeFileSync(
    command,
    `#!/bin/sh\nexec "${process.execPath}" "${join(dir, "stand-in.mjs")}" "$@"\n`,
  );
  chmodSync(command, 0o755);
  process.env.STANDIN_LOG = join(dir, "log.jsonl");
  process.env.STANDIN_PLAN = join(dir, "plan.json");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  delete process.env.STANDIN_LOG;
  delete process.env.STANDIN_PLAN;
});

type Step =
  | { out: unknown }
  | { read: true; replay?: boolean }
  | { readAll: true }
  | { sleep: number }
  | { exit: number; stderr?: string };

function plan(start: Step[], resume?: Step[]): void {
  writeFileSync(join(dir, "plan.json"), JSON.stringify({ start, resume }));
}

function standInLog(): { pid?: number; argv?: string[]; in?: string; ended?: boolean }[] {
  return readFileSync(join(dir, "log.jsonl"), "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

/** Every event until the session's events end; `during` is called after the first one. */
async function collect(session: AgentSession, during?: () => void): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for await (const event of session.events) {
    events.push(event);
    if (events.length === 1) during?.();
  }
  return events;
}

const init = { type: "system", subtype: "init", session_id: "s-1", model: "claude-haiku-5-5" };
const say = (text: string) => ({
  type: "assistant",
  message: { content: [{ type: "text", text }] },
  parent_tool_use_id: null,
});
const result = (text: string, more: object = {}) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  result: text,
  total_cost_usd: 0.01,
  permission_denials: [],
  queued_turn_count: 0,
  ...more,
});

/** The options, in the test's own folder (a folder that does not exist cannot be started in). */
const here = (): StartOptions => ({ ...base, cwd: dir });

const gone = (pid: number) => {
  try {
    process.kill(pid, 0);
    return false;
  } catch {
    return true;
  }
};

describe("driving Claude Code", () => {
  it("writes the message as a JSON line, ends the turn at the result and closes its input", async () => {
    plan([
      { out: init },
      { read: true, replay: true },
      { out: say("Done.") },
      { out: result("Done.") },
    ]);
    const session = claudeCode(command).start(here());
    const events = await collect(session);
    expect(events.map((e) => e.type)).toEqual(["session", "text", "turn-end"]);
    const log = standInLog();
    expect(JSON.parse(log[1]?.in ?? "")).toEqual({
      type: "user",
      message: { role: "user", content: [{ type: "text", text: "Do it." }] },
    });
    // Its input was closed after the result, so it ended.
    expect(log.at(-1)).toEqual({ ended: true });
  });

  it("ends the turn once when a message is taken in during it", async () => {
    plan([
      { out: init },
      { read: true, replay: true },
      { out: say("Working.") },
      { read: true, replay: true },
      { out: say("Heard you.") },
      { out: result("Heard you.") },
    ]);
    const session = claudeCode(command).start(here());
    const events = await collect(session, () => session.send("Also this."));
    expect(events.filter((e) => e.type === "turn-end")).toHaveLength(1);
    expect(events.at(-1)).toMatchObject({ type: "turn-end", finalText: "Heard you." });
  });

  it("waits for a message run as a turn of its own, and keeps the refusals of both", async () => {
    const denied = { tool_name: "Bash", tool_input: { command: "git push" } };
    plan([
      { out: init },
      { read: true, replay: true },
      { sleep: 150 },
      { out: result("First.", { permission_denials: [denied] }) },
      { read: true, replay: true },
      { out: say("Second.") },
      { out: result("Second.", { total_cost_usd: 0.02 }) },
    ]);
    const session = claudeCode(command).start(here());
    const events = await collect(session, () => session.send("And then?"));
    const ends = events.filter((e) => e.type === "turn-end");
    expect(ends).toEqual([
      {
        type: "turn-end",
        finalText: "Second.",
        denied: [{ tool: "Bash", input: "git push" }],
        costUsd: 0.02,
        tokensIn: null,
        tokensOut: null,
        error: null,
      },
    ]);
  });

  it("adds up each turn's tokens when its results give no session totals", async () => {
    const usage = (input: number, output: number) => ({
      usage: { input_tokens: input, cache_read_input_tokens: 100, output_tokens: output },
    });
    plan([
      { out: init },
      { read: true, replay: true },
      { sleep: 150 },
      { out: result("First.", usage(5, 7)) },
      { read: true, replay: true },
      { out: result("Second.", usage(1, 2)) },
    ]);
    const session = claudeCode(command).start(here());
    const events = await collect(session, () => session.send("And then?"));
    expect(events.at(-1)).toMatchObject({ type: "turn-end", tokensIn: 206, tokensOut: 9 });
  });

  it("stops at once: no end of turn, and the process is gone", async () => {
    plan([{ out: init }, { read: true, replay: true }, { sleep: 30_000 }]);
    const session = claudeCode(command).start(here());
    const events = await collect(session, () => session.stop());
    expect(events.map((e) => e.type)).toEqual(["session"]);
    const pid = standInLog()[0]?.pid ?? 0;
    expect(gone(pid)).toBe(true);
  });

  it("ends the turn with an error when it dies, or cannot be started", async () => {
    plan([{ out: init }, { read: true }, { exit: 3, stderr: "Not signed in.\n" }]);
    const died = await collect(claudeCode(command).start(here()));
    expect(died.at(-1)).toMatchObject({
      type: "turn-end",
      error: expect.stringMatching(/exit 3\).*Not signed in\./),
    });

    const missing = await collect(claudeCode(join(dir, "no-such-command")).start(here()));
    expect(missing).toEqual([
      {
        type: "turn-end",
        finalText: "",
        denied: [],
        costUsd: null,
        tokensIn: null,
        tokensOut: null,
        error: expect.stringContaining("Claude Code could not be started"),
      },
    ]);
    const check = await claudeCode(join(dir, "no-such-command")).check();
    expect(check).toEqual({
      ok: false,
      version: null,
      reason: expect.stringContaining("not found"),
    });
  });
});

describe("driving Codex", () => {
  it("gives the message on its input, and delivers what was said during the turn by resuming", async () => {
    const started = { type: "thread.started", thread_id: "th-1" };
    const message = (id: string, text: string) => ({
      type: "item.completed",
      item: { id, type: "agent_message", text },
    });
    plan(
      [
        { readAll: true },
        { out: started },
        { out: message("i0", "Working.") },
        { sleep: 150 },
        { out: message("i1", "SPOT: done\nSUMMARY: First.") },
        { out: { type: "turn.completed", usage: { input_tokens: 900, output_tokens: 40 } } },
      ],
      [
        { readAll: true },
        { out: started },
        { out: message("i0", "SPOT: done\nSUMMARY: Heard.") },
        { out: { type: "turn.completed", usage: { input_tokens: 1900, output_tokens: 70 } } },
      ],
    );
    const session = codex(command).start({ ...here(), model: "gpt-6.2-sol" });
    const events = await collect(session, () => session.send("Also this."));
    expect(events).toEqual([
      { type: "session", id: "th-1", model: "gpt-6.2-sol" },
      { type: "text", text: "Working." },
      { type: "text", text: "SPOT: done\nSUMMARY: First." },
      { type: "text", text: "SPOT: done\nSUMMARY: Heard." },
      {
        type: "turn-end",
        finalText: "SPOT: done\nSUMMARY: Heard.",
        denied: [],
        costUsd: null,
        // The resumed thread's totals.
        tokensIn: 1900,
        tokensOut: 70,
        error: null,
      },
    ]);
    const log = standInLog();
    expect(log.filter((entry) => entry.in !== undefined).map((entry) => entry.in)).toEqual([
      "Do it.",
      "Also this.",
    ]);
    const second = log.filter((entry) => entry.argv)[1]?.argv ?? [];
    expect(second.slice(0, 2)).toEqual(["exec", "resume"]);
    expect(second.slice(-2)).toEqual(["th-1", "-"]);
  });

  it("stops at once, and reports a turn that failed", async () => {
    plan([
      { readAll: true },
      { out: { type: "thread.started", thread_id: "th-2" } },
      { sleep: 30_000 },
    ]);
    const session = codex(command).start(here());
    expect((await collect(session, () => session.stop())).map((e) => e.type)).toEqual(["session"]);
    expect(gone(standInLog()[0]?.pid ?? 0)).toBe(true);

    rmSync(join(dir, "log.jsonl"));
    plan([{ readAll: true }, { exit: 1, stderr: "Not logged in." }]);
    const failed = await collect(codex(command).start(here()));
    expect(failed).toEqual([
      {
        type: "turn-end",
        finalText: "",
        denied: [],
        costUsd: null,
        tokensIn: null,
        tokensOut: null,
        error: expect.stringContaining("Not logged in."),
      },
    ]);
  });
});

// ── lines recorded from the trials of unit S3 (2026-12-02, Claude Code 2.1.332, codex-cli
// 0.172.0). Long fields are cut and lines of no interest to Spot (rate limits, thinking token
// counts, background task notices) are left out. ──────────────────────────────────────────────
const recorded = {
  /** Trial (a): permission full. */
  created: [
    '{"type":"system","subtype":"init","cwd":"/tmp/spot-s3-trial/repo","session_id":"9bee0bc6-2472-47a3-9593-57b9074e9503","model":"claude-haiku-5-5","permissionMode":"bypassPermissions"}',
    '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"# Task: Say hello\\nFrom Ash, sent through Spot.\\n\\nCreate hello…"}]},"parent_tool_use_id":null,"session_id":"9bee0bc6-2472-47a3-9593-57b9074e9503","isReplay":true}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"tool_use","id":"toolu_01LkUvdauznGHHx3jveWQBts","name":"Bash","input":{"command":"printf \'spot\' > hello.txt && cat hello.txt && ls -l hello.txt","description":"Create hello.txt in the repo containing spot"}}]},"parent_tool_use_id":null,"session_id":"9bee0bc6-2472-47a3-9593-57b9074e9503"}',
    '{"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_01LkUvdauznGHHx3jveWQBts","type":"tool_result","content":"spot-rw-r--r-- 1 ash ash 4 Dec  2 22:57 hello.txt","is_error":false}]},"parent_tool_use_id":null,"session_id":"9bee0bc6-2472-47a3-9593-57b9074e9503"}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"thinking","thinking":"","signature":"…"}]},"parent_tool_use_id":null,"session_id":"9bee0bc6-2472-47a3-9593-57b9074e9503"}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"text","text":"I created `hello.txt` in `/tmp/spot-s3-trial/repo` containing `spot`, and confirmed it exists.\\n\\nSPOT: done\\nSUMMARY: Created /tmp/spot-s3-trial/repo/hello.txt containing the word \\"spot\\" (4 bytes, no trailing newline). I did not commit it."}]},"parent_tool_use_id":null,"session_id":"9bee0bc6-2472-47a3-9593-57b9074e9503"}',
    '{"type":"result","subtype":"success","is_error":false,"result":"I created `hello.txt` in `/tmp/spot-s3-trial/repo` containing `spot`, and confirmed it exists.\\n\\nSPOT: done\\nSUMMARY: Created /tmp/spot-s3-trial/repo/hello.txt containing the word \\"spot\\" (4 bytes, no trailing newline). I did not commit it.","session_id":"9bee0bc6-2472-47a3-9593-57b9074e9503","total_cost_usd":0.0032854900000000003,"permission_denials":[],"num_turns":2,"queued_turn_count":0,"result_index":0}',
  ],
  /** Trial (c): permission ask, the command refused. */
  refused: [
    '{"type":"system","subtype":"init","cwd":"/tmp/spot-s3-trial/repo","session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914","model":"claude-haiku-5-5","permissionMode":"default"}',
    '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"# Task: When\\nFrom Ash, sent through Spot.\\n\\nRun the shell com…"}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914","isReplay":true}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"tool_use","id":"toolu_01LDoz34hfcLgvc6XJNoeT2h","name":"Bash","input":{"command":"sleep 15 && date > when.txt && cat when.txt","description":"Sleep 15 seconds, write date to when.txt, and print it"}}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"system","subtype":"permission_denied","session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"user","message":{"role":"user","content":[{"type":"tool_result","content":"Permission for this tool use was denied. It requires approval, and this session has no approval surface — nobody can ans…","is_error":true,"tool_use_id":"toolu_01LDoz34hfcLgvc6XJNoeT2h"}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"thinking","thinking":"","signature":"…"}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"text","text":"I couldn\'t create `when.txt`, so this task isn\'t done.\\n\\nThe command `sleep 15 && date > when.txt` was denied. Writing to `/tmp/spot-s3-trial/repo/when.txt` needs approval, and this session has no way to ask for it. I didn\'t retry or look for another way to write the file, since that would get around the permission check. Nothing was written, so there\'s nothing to read back.\\n\\nTo finish, either approve the write and I\'ll run the command and report the result, or run `sleep 15 && date > when.txt && cat when.txt` yourself and paste the output here.\\n\\nSPOT: ask\\nQUESTION: Can you approve writing to /tmp/spot-s3-trial/repo/when.txt (or run `sleep 15 && date > when.txt && cat when.txt` yourself and share the output)? The write was denied because this session has no approval surface."}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"result","subtype":"success","is_error":false,"result":"I couldn\'t create `when.txt`, so this task isn\'t done.\\n\\nThe command `sleep 15 && date > when.txt` was denied. Writing to `/tmp/spot-s3-trial/repo/when.txt` needs approval, and this session has no way to ask for it. I didn\'t retry or look for another way to write the file, since that would get around the permission check. Nothing was written, so there\'s nothing to read back.\\n\\nTo finish, either approve the write and I\'ll run the command and report the result, or run `sleep 15 && date > when.txt && cat when.txt` yourself and paste the output here.\\n\\nSPOT: ask\\nQUESTION: Can you approve writing to /tmp/spot-s3-trial/repo/when.txt (or run `sleep 15 && date > when.txt && cat when.txt` yourself and share the output)? The write was denied because this session has no approval surface.","session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914","total_cost_usd":0.00312623,"permission_denials":[{"tool_name":"Bash","tool_use_id":"toolu_01LDoz34hfcLgvc6XJNoeT2h","tool_input":{"command":"sleep 15 && date > when.txt && cat when.txt","description":"Sleep 15 seconds, write date to when.txt, and print it"}}],"num_turns":2,"queued_turn_count":0,"result_index":0}',
  ],
  /** Trial (c): allowed, resumed, and told something during the sleep. */
  heard: [
    '{"type":"system","subtype":"init","cwd":"/tmp/spot-s3-trial/repo","session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914","model":"claude-haiku-5-5","permissionMode":"default"}',
    '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"You may use it now. Carry on."}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914","isReplay":true}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"tool_use","id":"toolu_019SrfFiyF4BX7rxJtPbNEtL","name":"Bash","input":{"command":"sleep 15 && date > when.txt && cat when.txt","description":"Sleep 15 seconds, write date to when.txt, and print it"}}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_019SrfFiyF4BX7rxJtPbNEtL","type":"tool_result","content":"Wed Dec  2 22:59:01 CST 2026","is_error":false}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"user","message":{"role":"user","content":[{"type":"text","text":"Also tell me how many lines README.md has."}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914","isReplay":true}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"thinking","thinking":"","signature":"…"}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"tool_use","id":"toolu_01MKgz8fi24cdjzcxqiwny4U","name":"Bash","input":{"command":"cat when.txt && wc -l README.md","description":"Print when.txt and count lines in README.md"}}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"user","message":{"role":"user","content":[{"tool_use_id":"toolu_01MKgz8fi24cdjzcxqiwny4U","type":"tool_result","content":"Wed Dec  2 22:59:01 CST 2026\\n1 README.md","is_error":false}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"assistant","message":{"model":"claude-haiku-5-5","role":"assistant","content":[{"type":"text","text":"`when.txt` now exists and contains:\\n\\n`Wed Dec  2 22:59:01 CST 2026`\\n\\n`README.md` has 1 line. That is the count `wc -l` reports, which counts newline characters. If the file has no trailing newline, it could hold one more line of text.\\n\\nSPOT: done\\nSUMMARY: `when.txt` was created by `sleep 15 && date > when.txt` and contains `Wed Dec  2 22:59:01 CST 2026`. `README.md` has 1 line."}]},"parent_tool_use_id":null,"session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914"}',
    '{"type":"result","subtype":"success","is_error":false,"result":"`when.txt` now exists and contains:\\n\\n`Wed Dec  2 22:59:01 CST 2026`\\n\\n`README.md` has 1 line. That is the count `wc -l` reports, which counts newline characters. If the file has no trailing newline, it could hold one more line of text.\\n\\nSPOT: done\\nSUMMARY: `when.txt` was created by `sleep 15 && date > when.txt` and contains `Wed Dec  2 22:59:01 CST 2026`. `README.md` has 1 line.","session_id":"11334a74-2ebb-451e-bff6-7ba42cdaf914","total_cost_usd":0.0049512,"permission_denials":[],"num_turns":3,"queued_turn_count":0,"result_index":0}',
  ],
  /**
   * Unit S12 (2026-12-03, Claude Code 2.1.332, haiku, permission edits): the result of each of three
   * turns of one session, the second and third resumed, the third told something during the turn
   * (taken into it). Cut to the fields Spot reads; the result's words are cut.
   */
  tokens: [
    '{"type":"result","subtype":"success","is_error":false,"result":"apple","session_id":"c14dbbe1-8fc8-4a2e-9740-99cdcda61792","total_cost_usd":0.0031475000000000006,"usage":{"input_tokens":4,"cache_creation_input_tokens":13560,"cache_read_input_tokens":34910,"output_tokens":172},"modelUsage":{"claude-haiku-5-5":{"inputTokens":4,"outputTokens":172,"cacheReadInputTokens":34910,"cacheCreationInputTokens":13560,"costUSD":0.0031475000000000006}},"permission_denials":[],"num_turns":2,"queued_turn_count":0}',
    '{"type":"result","subtype":"success","is_error":false,"result":"pear","session_id":"c14dbbe1-8fc8-4a2e-9740-99cdcda61792","total_cost_usd":0.0035104900000000007,"usage":{"input_tokens":2,"cache_creation_input_tokens":534,"cache_read_input_tokens":25399,"output_tokens":4},"modelUsage":{"claude-haiku-5-5":{"inputTokens":6,"outputTokens":176,"cacheReadInputTokens":60309,"cacheCreationInputTokens":14094,"costUSD":0.0035104900000000007}},"permission_denials":[],"num_turns":1,"queued_turn_count":0}',
    '{"type":"result","subtype":"success","is_error":false,"result":"plum\\n\\nfig","session_id":"c14dbbe1-8fc8-4a2e-9740-99cdcda61792","total_cost_usd":0.0046321700000000006,"usage":{"input_tokens":4,"cache_creation_input_tokens":2498,"cache_read_input_tokens":51918,"output_tokens":205},"modelUsage":{"claude-haiku-5-5":{"inputTokens":10,"outputTokens":381,"cacheReadInputTokens":112227,"cacheCreationInputTokens":16592,"costUSD":0.0046321700000000006}},"permission_denials":[],"num_turns":2,"queued_turn_count":0}',
  ],
  /** Unit S12 (codex-cli 0.173.0, its default model): two turns of one thread, the second resumed. */
  codexTokens: [
    [
      '{"type":"thread.started","thread_id":"01a23cbf-cb66-77b0-b99b-09ee73e1173f"}',
      '{"type":"turn.completed","usage":{"input_tokens":17067,"cached_input_tokens":13824,"cache_write_input_tokens":0,"output_tokens":5,"reasoning_output_tokens":0}}',
    ],
    [
      '{"type":"thread.started","thread_id":"01a23cbf-cb66-77b0-b99b-09ee73e1173f"}',
      '{"type":"turn.completed","usage":{"input_tokens":34151,"cached_input_tokens":30848,"cache_write_input_tokens":0,"output_tokens":10,"reasoning_output_tokens":0}}',
    ],
  ],
  /** Codex, trial (a). */
  codex: [
    '{"type":"thread.started","thread_id":"01a23a45-fec7-76f1-acdc-e6c98cc0ce13"}',
    '{"type":"turn.started"}',
    '{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"I’ll create `hello.txt` in the repository and verify that it contains `spot`."}}',
    '{"type":"item.started","item":{"id":"item_1","type":"command_execution","command":"/bin/bash -lc \'ls -ld -- . hello.txt\'","aggregated_output":"","exit_code":null,"status":"in_progress"}}',
    '{"type":"item.completed","item":{"id":"item_1","type":"command_execution","command":"/bin/bash -lc \'ls -ld -- . hello.txt\'","aggregated_output":"ls: cannot access \'hello.txt\': No such file or directory\\ndrwxr-xr-x 3 ash ash 4096 Dec  2 22:59 .\\n","exit_code":2,"status":"failed"}}',
    '{"type":"item.started","item":{"id":"item_2","type":"command_execution","command":"/bin/bash -lc \\"printf \'%s\\\\\\\\n\' \'spot\' > hello.txt && cmp hello.txt <(printf \'spot\\\\\\\\n\')\\"","aggregated_output":"","exit_code":null,"status":"in_progress"}}',
    '{"type":"item.completed","item":{"id":"item_2","type":"command_execution","command":"/bin/bash -lc \\"printf \'%s\\\\\\\\n\' \'spot\' > hello.txt && cmp hello.txt <(printf \'spot\\\\\\\\n\')\\"","aggregated_output":"","exit_code":0,"status":"completed"}}',
    '{"type":"item.completed","item":{"id":"item_3","type":"agent_message","text":"SPOT: done\\nSUMMARY: Created `hello.txt` and verified it contains the single word `spot`."}}',
    '{"type":"turn.completed","usage":{"input_tokens":52589,"cached_input_tokens":42240,"cache_write_input_tokens":0,"output_tokens":183,"reasoning_output_tokens":8}}',
  ],
};

describe("the scripted agent's summary", () => {
  const message = (text: string, proofs: string[] = []) =>
    runPrompt(
      { title: "Write the release notes", done: { text, proofs } },
      {
        senderName: "Mo",
        prompt: "Group them into features and fixes.",
        attachmentPaths: [],
        outFolder: "/tmp/out",
      },
    );

  it("is The Definition of Done's text, as met", () => {
    expect(summaryOf(message("The notes for 3.1 are handed back.", ["file"]))).toBe(
      "The notes for 3.1 are handed back.",
    );
    expect(
      summaryOf(message("The notes are written.\nEach fix names its issue.", ["github:pr-open"])),
    ).toBe("The notes are written. Each fix names its issue.");
  });

  it('is "Did it." when the message has none', () => {
    expect(summaryOf("Just do it.")).toBe("Did it.");
  });
});

describe("the scripted agent's tokens", () => {
  it("are 1200 in and 300 out for each turn of a session, so examples have numbers", async () => {
    const agent = fakeAgent({ delayMs: 0 });
    const ends = async (session: AgentSession) =>
      (await collect(session)).filter((event) => event.type === "turn-end");
    const first = await ends(agent.start({ ...base, prompt: "Do it." }));
    expect(first).toEqual([expect.objectContaining({ tokensIn: 1200, tokensOut: 300 })]);
    const session = (await collect(agent.start({ ...base, prompt: "Do it." }))).find(
      (event) => event.type === "session",
    );
    const id = session?.type === "session" ? session.id : "";
    expect(await ends(agent.start({ ...base, prompt: "Again.", resume: id }))).toEqual([
      expect.objectContaining({ tokensIn: 2400, tokensOut: 600, costUsd: 0.02 }),
    ]);
  });
});

describe("the scripted agent's marks (unit S17: one for each turn)", () => {
  it("are read in the order written; the model is one when the message has none", () => {
    expect(marksOf("Tag it. [ask] then [deny] and [fail]", null)).toEqual(["ask", "deny", "fail"]);
    expect(marksOf("Read [README.md] first.", "hold")).toEqual(["hold"]);
    expect(marksOf("No marks.", "ask,fail, deny")).toEqual(["ask", "fail", "deny"]);
    expect(marksOf("No marks.", "ask,demo-1")).toEqual([]);
    expect(marksOf("No marks.", "demo-1")).toEqual([]);
    expect(marksOf("No marks.", null)).toEqual([]);
  });

  it("give one turn each, then the turns are done", async () => {
    const agent = fakeAgent({ delayMs: 0 });
    const end = async (session: AgentSession) => {
      const events = await collect(session);
      const id = events.find((event) => event.type === "session");
      const last = events.findLast((event) => event.type === "turn-end");
      return {
        id: id?.type === "session" ? id.id : "",
        text: last?.type === "turn-end" ? last.finalText : "",
        denied: last?.type === "turn-end" ? last.denied : [],
      };
    };
    const first = await end(agent.start({ ...base, prompt: "Push it. [ask] [deny]" }));
    expect(first.text).toContain("SPOT: ask");
    const second = await end(agent.start({ ...base, prompt: "Use main.", resume: first.id }));
    expect(second.denied).toEqual([{ tool: "Bash", input: "git push" }]);
    const third = await end(
      agent.start({ ...base, prompt: "You may.", resume: first.id, allow: ["Bash"] }),
    );
    expect(third.text).toContain("SPOT: done");
  });
});
