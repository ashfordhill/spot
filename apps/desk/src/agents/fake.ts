import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { AgentAdapter, AgentEvent, AgentSession, Refusal, StartOptions } from "./types.ts";

/*
 * The scripted agent (`fake`): what every test uses, registered only when SPOT_SCRIPTED_AGENT=1 or
 * SPOT_FAKE_AGENT=1 (registry.ts).
 *
 * Each turn it gives `session`, `text` "Looking at the task.", `tool` "Read README.md" and
 * `turn-end`, SPOT_FAKE_DELAY ms (30) apart, and costs 0.01 and 1200 tokens in and 300 out. On its first turn a mark in the first
 * message decides how the turn ends ([ask], [deny], [fail], [crash], [silent], [slow], [noproof]),
 * or that it does not end: [hold] says its two lines and then waits, saying "Heard: …" for what it
 * is told, until it is stopped. The mark may also be given as the model (`model: "hold"`), so the
 * prompt reads as it was written (the demo's examples do this). A message with several marks gives
 * one to each turn, in the order written (unit S17: "[ask] [deny]" asks, then is refused, then is
 * done); a model may name several too, parted by commas ("ask,deny"). Every turn past its marks, and a first turn with none, is done, with the proofs the
 * message asks for; its summary is The Definition of Done's text, as met. With permission "read"
 * (asking) it answers "You asked: <the last line of the message>".
 */

export const FAKE_MODEL = "fake-1";
/** The tokens each turn takes, so examples have numbers. */
export const TOKENS_IN = 1200;
export const TOKENS_OUT = 300;

export type FakeAgent = AgentAdapter & {
  /** How many of its turns are still going (for tests: none is left after a stop). */
  running(): number;
};

/** `marks`: the mark of each turn, in order. */
type Memory = { first: string; marks: string[]; turns: number; cost: number };

const MARKS = ["hold", "ask", "deny", "fail", "crash", "silent", "noproof", "slow"];

/**
 * The marks of the first message, in the order written; else the model's, when it names marks
 * ("hold", or several parted by commas: "ask,deny").
 */
export function marksOf(message: string, model: string | null): string[] {
  const written = [...message.matchAll(/\[([a-z]+)\]/g)]
    .map((found) => found[1] ?? "")
    .filter((name) => MARKS.includes(name));
  if (written.length > 0) return written;
  const named = (model ?? "").split(",").map((name) => name.trim());
  return named.every((name) => MARKS.includes(name)) ? named : [];
}

const ASK = "I need to know one thing.\nSPOT: ask\nQUESTION: Which branch should I use?";
const DENIED: Refusal[] = [{ tool: "Bash", input: "git push" }];

export function fakeAgent(options: { delayMs?: number } = {}): FakeAgent {
  const fromEnv = Number(process.env.SPOT_FAKE_DELAY);
  const delay = options.delayMs ?? (process.env.SPOT_FAKE_DELAY && fromEnv >= 0 ? fromEnv : 30);
  const sessions = new Map<string, Memory>();
  let live = 0;

  return {
    id: "fake",
    name: "Scripted agent",
    check: async () => ({ ok: true, version: "1.0.0", reason: null }),
    models: () => [FAKE_MODEL],
    running: () => live,

    start(start: StartOptions): AgentSession {
      let id = start.resume;
      let memory = id ? sessions.get(id) : undefined;
      if (!id || !memory) {
        // A session it never saw (say, from before the desk started again) carries on as done.
        id ??= `fake-${randomUUID()}`;
        const marks = start.resume ? [] : marksOf(start.prompt, start.model);
        memory = { first: start.prompt, marks, turns: start.resume ? 1 : 0, cost: 0 };
        sessions.set(id, memory);
      }
      const sessionId = id;
      const mem = memory;
      /** This turn's mark, if it has one. */
      const turnMark = mem.marks[mem.turns] ?? null;
      mem.turns += 1;
      mem.cost = Math.round((mem.cost + 0.01) * 100) / 100;

      let stopped = false;
      let timer: NodeJS.Timeout | null = null;
      let wake: (() => void) | null = null;
      /** While a [hold] turn waits: what wakes it (being told something, or stopped). */
      let rouse: (() => void) | null = null;
      const heard: string[] = [];

      /** Waits `ms`, or less when stopped. */
      const wait = (ms: number) =>
        new Promise<void>((resolve) => {
          if (stopped) return resolve();
          wake = resolve;
          timer = setTimeout(() => {
            timer = null;
            wake = null;
            resolve();
          }, ms);
        });

      async function* turn(): AsyncGenerator<AgentEvent> {
        live += 1;
        try {
          const step = async function* (event: AgentEvent): AsyncGenerator<AgentEvent> {
            for (const text of heard.splice(0)) yield { type: "text", text: `Heard: ${text}` };
            yield event;
            await wait(delay);
          };
          const read = start.permission === "read";
          const answer = `You asked: ${lastLine(start.prompt)}`;

          yield* step({ type: "session", id: sessionId, model: FAKE_MODEL });
          if (stopped) return;
          yield* step({ type: "text", text: read ? answer : "Looking at the task." });
          if (stopped) return;
          yield* step({ type: "tool", text: "Read README.md" });
          if (stopped) return;

          type End = AgentEvent & { type: "turn-end" };
          const end = (finalText: string, more: Partial<End> = {}): End => ({
            type: "turn-end",
            finalText,
            denied: [],
            costUsd: mem.cost,
            tokensIn: mem.turns * TOKENS_IN,
            tokensOut: mem.turns * TOKENS_OUT,
            error: null,
            ...more,
          });

          let last: AgentEvent;
          const mark = (name: string) => !read && turnMark === name;
          if (mark("hold")) {
            // Its two lines are said; the turn never ends, and only a stop takes it away.
            while (!stopped) {
              for (const text of heard.splice(0)) yield { type: "text", text: `Heard: ${text}` };
              if (stopped) return;
              await new Promise<void>((resolve) => {
                rouse = resolve;
                if (stopped || heard.length > 0) resolve();
              });
              rouse = null;
            }
            return;
          }
          if (read) last = end(answer);
          else if (mark("ask")) last = end(ASK);
          else if (mark("deny") && start.allow.length === 0) {
            last = end("I was not allowed to push.", { denied: DENIED });
          } else if (mark("fail")) last = end("SPOT: failed\nREASON: The tests cannot pass.");
          else if (mark("crash")) last = end("", { error: "agent crashed" });
          else if (mark("silent")) last = end("All finished.");
          else if (mark("noproof")) last = end(`SPOT: done\nSUMMARY: ${summaryOf(mem.first)}`);
          else {
            if (mark("slow")) {
              for (let i = 0; i < 200; i++) {
                await wait(10 * delay);
                if (stopped) return;
                for (const text of heard.splice(0)) yield { type: "text", text: `Heard: ${text}` };
                yield { type: "text", text: "Working…" };
              }
            }
            last = end(doneText(mem.first));
          }
          for (const text of heard.splice(0)) yield { type: "text", text: `Heard: ${text}` };
          if (!stopped) yield last;
        } finally {
          if (timer) clearTimeout(timer);
          live -= 1;
        }
      }

      return {
        events: turn(),
        send(text) {
          heard.push(text);
          rouse?.();
        },
        stop() {
          stopped = true;
          if (timer) clearTimeout(timer);
          timer = null;
          const resolve = wake;
          wake = null;
          resolve?.();
          rouse?.();
        },
      };
    },
  };
}

function lastLine(text: string): string {
  const lines = text.trimEnd().split("\n");
  return (lines[lines.length - 1] ?? "").trim();
}

/** The lines of the message's proofs, which follow The Definition of Done's text. */
const proofSentences = [
  "- A pull request must be open.",
  "- A pull request must be merged.",
  "- A file must be handed back.",
  "- A link must be given.",
];

/** What it says it did: The Definition of Done's text, as met (or "Did it." without one). */
export function summaryOf(message: string): string {
  const after = message.split("\n## The Definition of Done\n")[1] ?? "";
  const text: string[] = [];
  for (const line of after.split("\n")) {
    if (line.trim() === "" || proofSentences.includes(line)) break;
    text.push(line.trim());
  }
  return text.join(" ") || "Did it.";
}

/** "SPOT: done", and the proofs the message asks for. */
function doneText(message: string): string {
  const lines = ["SPOT: done", `SUMMARY: ${summaryOf(message)}`];
  if (/pull request must be/.test(message))
    lines.push("PR: https://github.com/example/repo/pull/7");
  if (message.includes("A file must be handed back.")) {
    const out = /put the files in (.+?)\)\s*$/m.exec(message)?.[1];
    if (out) {
      mkdirSync(out, { recursive: true });
      const path = join(out, "result.txt");
      writeFileSync(path, "result");
      lines.push(`FILE: ${path}`);
    }
  }
  if (message.includes("A link must be given.")) lines.push("LINK: https://example.com/result");
  return lines.join("\n");
}
