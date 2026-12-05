import { randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, isAbsolute, join } from "node:path";
import { ALLOWED_TEXT, REFUSED_TEXT } from "../runs.ts";
import {
  allowedOutput,
  askAnswer,
  asks,
  type Brief,
  beyondGoOn,
  carryOut,
  closing,
  failedLine,
  failReason,
  filled,
  type Hand,
  handBackFile,
  handBackSteps,
  handKind,
  handsOf,
  insteadOf,
  LINK_ADDRESS,
  lookAround,
  noted,
  out,
  type Plan,
  passed,
  planLine,
  planOf,
  promptAlso,
  type QuestionKind,
  questionKind,
  questionOf,
  readBrief,
  refusalLead,
  refusalOf,
  restate,
  type Step,
  say,
  seeded,
  tool,
  using,
  whereIAm,
  work,
} from "./acting.ts";
import type { AgentAdapter, AgentEvent, AgentSession, Refusal, StartOptions } from "./types.ts";

/*
 * The scripted agent (`fake`): what every test uses, registered only when SPOT_SCRIPTED_AGENT=1 or
 * SPOT_FAKE_AGENT=1 (registry.ts). It runs no model and nothing leaves the machine. It has two ways.
 *
 * The plain way (the default; every test keeps it): each turn it gives `session`, `text` "Looking at
 * the task.", `tool` "Read README.md" and `turn-end`, SPOT_FAKE_DELAY ms (30) apart, and costs 0.01
 * and 1200 tokens in and 300 out. On its first turn a mark in the first
 * message decides how the turn ends ([ask], [deny], [fail], [crash], [silent], [slow], [noproof]),
 * or that it does not end: [hold] says its two lines and then waits, saying "Heard: …" for what it
 * is told, until it is stopped. The mark may also be given as the model (`model: "hold"`), so the
 * prompt reads as it was written (the demo's examples do this). A message with several marks gives
 * one to each turn, in the order written (unit S17: "[ask] [deny]" asks, then is refused, then is
 * done); a model may name several too, parted by commas ("ask,deny"). Every turn past its marks, and a first turn with none, is done, with the artifacts the
 * message asks for (unit S27: it fills in the report line each kind's sentence names, knowing no kind); its summary is The Definition of Done's text, as met. With permission "read"
 * (asking) it answers "You asked: <the last line of the message>".
 *
 * The acted way (unit S18; `acted: true`, which SPOT_SCRIPTED_ACTING=1 gives the desk's own; the demo sets it) acts
 * like an agent at work, so a run's log, its chat and its receipt are worth reading: its lines come
 * 350 ms apart (SPOT_FAKE_DELAY still overrides) and are made from the task and a seed taken from
 * its title (acting.ts), so the same task always gives the same lines. A first turn restates the
 * job, looks around (tools and what they give back, `out`), says what it will change, works, and
 * ends as its mark says, in words that fit the task. A later turn answers what it was given (an
 * answer, a message, a permission allowed or refused, being started again) and works on. A held run
 * adds a work line every 20 s (`holdMs`), up to 150 lines, and takes in what it is told. Asking, it
 * answers the kind of question from the task, then lists what it would check before running. The
 * marks keep their meaning; the costs and tokens are the plain way's.
 *
 * A mark may give its words (unit S23, for the demo's examples, whose texts are given word for
 * word): [ask: the question], [deny: Tool input] (the tool refused), [fail: why]; and, for the turn
 * that is done, [summary: what it says it did], and for each report line its word in small
 * letters (unit S27): [file: the name of the file it hands back], [link: the address it gives],
 * [email: who | subject], an extension's own ([pr: its address]). The demo gives them as the model,
 * so its prompts read as written.
 */

export const FAKE_MODEL = "demo-1";
/** The tokens each turn takes, so examples have numbers. */
export const TOKENS_IN = 1200;
export const TOKENS_OUT = 300;

/** The acted way's time between lines, and the plain way's (ms). */
export const ACTED_DELAY = 350;
export const PLAIN_DELAY = 30;
/** A held run's time between its slow lines (ms), and the most lines it says before it only waits. */
export const HOLD_MS = 20_000;
export const HOLD_LINES = 150;

export type FakeAgent = AgentAdapter & {
  /** How many of its turns are still going (for tests: none is left after a stop). */
  running(): number;
  /**
   * Sets the time between its lines from now on, in ms; null puts back its own (unit S18: the
   * demo's seeding runs its examples quickly, then gives the desks back their pace).
   */
  pace(ms: number | null): void;
};

export type FakeOptions = {
  /** The time between its lines (ms); else SPOT_FAKE_DELAY; else 350 acted, 30 plain. */
  delayMs?: number;
  /** The acted way (unit S18); false by default. The registry turns it on for SPOT_SCRIPTED_ACTING=1. */
  acted?: boolean;
  /** A held run's time between its slow lines in the acted way (20 s). */
  holdMs?: number;
  /**
   * A file where it keeps what it remembers of its sessions (unit S25), so that a desk started
   * again carries them on, as a real agent carries on its own: the desk gives `<home>/
   * scripted-sessions.json`. None: it remembers them only while the desk runs (the tests).
   */
  keep?: string;
};

/** How a turn of the acted way ended: what the next turn answers. */
type Ending = "done" | "ask" | "deny" | "fail" | "crash" | "silent" | "stopped" | "lost";

/** What the acted way remembers of a session. */
type Acting = {
  plan: Plan;
  /** The words its marks gave (unit S23). */
  script: Script;
  /** This turn fails for the reason its mark gave: what it is told meanwhile counts no tests. */
  failing: boolean;
  /** Files it read and changed, as its lines named them; where it is in the work. */
  read: string[];
  changed: string[];
  stage: string;
  ending: Ending | null;
  /** The tool refused at its last [deny], and the question of its last [ask]. */
  refused: Refusal | null;
  asked: QuestionKind | null;
  /** Tests added so far (the check's count goes up by them), and the most it has said pass. */
  extra: number;
  passing: number;
  /** What it left out because it was refused, for its summary. */
  leftOut: string | null;
  handedBack: boolean;
};

/** `marks`: the mark of each turn, in order. */
type Memory = {
  first: string;
  marks: string[];
  script: Script;
  turns: number;
  cost: number;
  acting?: Acting;
};

const MARKS = ["hold", "ask", "deny", "fail", "crash", "silent", "noproof", "slow"];
/**
 * The marks that only give words for the turn that is done (unit S23): [summary: …], and one for
 * each report line by its word (unit S27): [file: notes.md], [link: https://…], [email: Dana |
 * Outage], an extension's own ([pr: https://…]).
 */
const TEXT_MARK = /^[a-z][a-z0-9-]*$/;

/**
 * What the marks say (unit S23): the mark of each turn, the words each gave ([ask: …], [deny: …],
 * [fail: …]; null for none), and the done turn's own words.
 */
export type Script = {
  marks: string[];
  words: (string | null)[];
  summary: string | null;
  /**
   * What each report line gives, by its word in small letters (unit S27): the name of the file it
   * hands back, the address, the words ("Dana | Outage").
   */
  given: Record<string, string>;
};

const MARK = /\[([a-z][a-z0-9-]*)(?::\s*([^\]]*))?\]/g;

function scriptFrom(found: { name: string; words: string | null }[]): Script {
  const turns = found.filter((mark) => MARKS.includes(mark.name));
  const words = (name: string) =>
    found.findLast((mark) => mark.name === name)?.words?.trim() || null;
  return {
    marks: turns.map((mark) => mark.name),
    words: turns.map((mark) => mark.words?.trim() || null),
    summary: words("summary"),
    given: Object.fromEntries(
      found
        .filter((mark) => !MARKS.includes(mark.name) && mark.name !== "summary")
        .flatMap((mark) => {
          const said = words(mark.name);
          return said ? [[mark.name, said]] : [];
        }),
    ),
  };
}

/**
 * The marks of the first message, in the order written; else the model's, when it names marks
 * ("hold", several parted by commas: "ask,deny", or marks with their words, as written in a
 * message: "[ask: Which branch?] [summary: …]").
 */
export function scriptOf(message: string, model: string | null): Script {
  const read = (text: string) =>
    [...text.matchAll(MARK)]
      .map((found) => ({ name: found[1] ?? "", words: found[2] ?? null }))
      .filter(
        (mark) => MARKS.includes(mark.name) || (mark.words !== null && TEXT_MARK.test(mark.name)),
      );
  const written = read(message);
  if (written.length > 0) return scriptFrom(written);
  if (model?.trim().startsWith("[")) return scriptFrom(read(model));
  const named = (model ?? "").split(",").map((name) => name.trim());
  const marks = named.every((name) => MARKS.includes(name)) ? named : [];
  return scriptFrom(marks.map((name) => ({ name, words: null })));
}

/** The mark of each turn, in order (`scriptOf`'s). */
export function marksOf(message: string, model: string | null): string[] {
  return scriptOf(message, model).marks;
}

/** A refusal written as "Tool input" ([deny: Bash psql -f backfill.sql]). */
const refusalIn = (words: string): Refusal => {
  const [tool = "Bash", ...rest] = words.split(" ");
  return { tool, input: rest.join(" ") };
};

const ASK = "I need to know one thing.\nSPOT: ask\nQUESTION: Which branch should I use?";
const DENIED: Refusal[] = [{ tool: "Bash", input: "git push" }];

export function fakeAgent(options: FakeOptions = {}): FakeAgent {
  const acted = options.acted ?? false;
  const fromEnv = Number(process.env.SPOT_FAKE_DELAY);
  const own =
    options.delayMs ??
    (process.env.SPOT_FAKE_DELAY && fromEnv >= 0 ? fromEnv : acted ? ACTED_DELAY : PLAIN_DELAY);
  let paced: number | null = null;
  /** The time between its lines now. */
  const delay = () => paced ?? own;
  const holdMs = options.holdMs ?? HOLD_MS;
  const sessions = new Map<string, Memory>(recalled(options.keep));
  /** Keeps what it remembers, when it has a file to keep it in. */
  const keepAll = () => {
    if (!options.keep) return;
    try {
      writeFileSync(options.keep, JSON.stringify([...sessions]));
    } catch {
      // Not kept: a desk started again has forgotten, as it would have before.
    }
  };
  let live = 0;

  return {
    id: "fake",
    // Shown as "Demo agent" (unit S21); its id stays "fake".
    name: "Demo agent",
    check: async () => ({ ok: true, version: "1.0.0", reason: null }),
    models: () => [FAKE_MODEL],
    running: () => live,
    pace(ms) {
      paced = ms;
    },

    start(start: StartOptions): AgentSession {
      let id = start.resume;
      let memory = id ? sessions.get(id) : undefined;
      if (!id || !memory) {
        // A session it never saw (say, from before the desk started again) carries on as done.
        id ??= `fake-${randomUUID()}`;
        const script = start.resume ? scriptFrom([]) : scriptOf(start.prompt, start.model);
        memory = {
          first: start.prompt,
          marks: script.marks,
          script,
          turns: start.resume ? 1 : 0,
          cost: 0,
        };
        if (acted) memory.acting = actingOf(start, start.resume ? "lost" : null, script);
        sessions.set(id, memory);
      }
      const sessionId = id;
      const mem = memory;
      /** This turn's mark, if it has one, and which turn it is (0 for the first). */
      const turnMark = mem.marks[mem.turns] ?? null;
      /** The words this turn's mark gave, if any (unit S23). */
      const turnWords = mem.script.words[mem.turns] ?? null;
      const turnIndex = mem.turns;
      mem.turns += 1;
      mem.cost = Math.round((mem.cost + 0.01) * 100) / 100;
      keepAll();

      let stopped = false;
      /** This turn has given its end (or begun to hold, in the acted way). */
      let over = false;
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
            await wait(delay());
          };
          const read = start.permission === "read";
          const answer = `You asked: ${lastLine(start.prompt)}`;

          yield* step({ type: "session", id: sessionId, model: FAKE_MODEL });
          if (stopped) return;
          yield* step({ type: "text", text: read ? answer : "Looking at the Spot." });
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
          else if (mark("ask")) {
            last = end(
              turnWords ? `I need to know one thing.\nSPOT: ask\nQUESTION: ${turnWords}` : ASK,
            );
          } else if (mark("deny") && start.allow.length === 0) {
            const denied = turnWords ? [refusalIn(turnWords)] : DENIED;
            last = end("I was not allowed to push.", { denied });
          } else if (mark("fail")) {
            last = end(`SPOT: failed\nREASON: ${turnWords ?? "The tests cannot pass."}`);
          } else if (mark("crash")) last = end("", { error: "agent crashed" });
          else if (mark("silent")) last = end("All finished.");
          else if (mark("noproof")) {
            last = end(`SPOT: done\nSUMMARY: ${mem.script.summary ?? summaryOf(mem.first)}`);
          } else {
            if (mark("slow")) {
              for (let i = 0; i < 200; i++) {
                await wait(10 * delay());
                if (stopped) return;
                for (const text of heard.splice(0)) yield { type: "text", text: `Heard: ${text}` };
                yield { type: "text", text: "Working…" };
              }
            }
            last = end(doneText(mem.first, mem.script));
          }
          for (const text of heard.splice(0)) yield { type: "text", text: `Heard: ${text}` };
          if (!stopped) yield last;
        } finally {
          if (timer) clearTimeout(timer);
          live -= 1;
          keepAll();
        }
      }

      /** Waits `ms` (forever when null), or less when told something or stopped. */
      const pause = (ms: number | null) =>
        new Promise<void>((resolve) => {
          if (stopped || heard.length > 0) return resolve();
          const wakeUp = () => {
            if (timer) clearTimeout(timer);
            timer = null;
            rouse = null;
            resolve();
          };
          rouse = wakeUp;
          if (ms !== null) timer = setTimeout(wakeUp, ms);
        });

      /** The acted way's turn (unit S18). */
      async function* actedTurn(): AsyncGenerator<AgentEvent> {
        live += 1;
        const acting = mem.acting as Acting;
        const { plan } = acting;
        acting.failing = turnMark === "fail" && turnWords !== null;
        /** The lines it has said this turn. */
        let said = 0;
        /**
         * Whether it knows where the work goes: a first turn does once it has said what it will
         * change. Until then a message to carry out waits; a question is answered at once.
         */
        let settled = turnIndex > 0;
        const plans = planLine(plan).text;
        try {
          /** Says one line, then waits. */
          const one = async function* (line: Step): AsyncGenerator<AgentEvent> {
            yield keep(acting, line);
            said += 1;
            if (line.type === "text" && line.text === plans) settled = true;
            await wait(delay());
          };
          /**
           * Says one line; what it was told first is taken in, once the turn has said its first
           * line (which answers what began the turn), and never between a tool and what it gave
           * back (unit S23).
           */
          const emit = async function* (line: Step): AsyncGenerator<AgentEvent> {
            if (said > 0 && line.type !== "out") yield* takeIn();
            if (stopped) return;
            yield* one(line);
          };
          /** What it was told while it works: a question answered, a message carried out. */
          const takeIn = async function* (): AsyncGenerator<AgentEvent> {
            let at = 0;
            while (at < heard.length && !stopped) {
              const message = heard[at] ?? "";
              if (!settled && !asks(message)) {
                at += 1;
                continue;
              }
              heard.splice(at, 1);
              for (const line of told(acting, message)) {
                if (stopped) return;
                yield* one(line);
              }
            }
          };
          const sayAll = async function* (lines: Step[]): AsyncGenerator<AgentEvent> {
            for (const line of lines) {
              if (stopped) return;
              yield* emit(line);
            }
          };

          yield { type: "session", id: sessionId, model: FAKE_MODEL };
          await wait(delay());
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

          if (start.permission === "read") {
            // Asking: the answer to the kind of question, then what it would check first.
            const question =
              turnIndex === 0 ? (plan.brief.question ?? lastLine(start.prompt)) : start.prompt;
            const answer = plan.brief.title
              ? askAnswer(plan, question)
              : { first: `You asked: ${lastLine(question)}`, checks: "" };
            yield* sayAll([say(answer.first), ...(answer.checks ? [say(answer.checks)] : [])]);
            const text = [answer.first, answer.checks].filter(Boolean).join("\n\n");
            over = true;
            if (!stopped) yield end(text);
            return;
          }

          // How it begins: the first turn looks around; a later one answers what it was given.
          // A [deny] whose tool has been allowed since is done.
          const refusal = turnWords && turnMark === "deny" ? refusalIn(turnWords) : refusalOf(plan);
          const mark = turnMark === "deny" && start.allow.includes(refusal.tool) ? null : turnMark;
          const lead =
            turnIndex === 0 ? firstLead(acting, mark, turnWords) : laterLead(acting, start.prompt);
          // Under way: kept so, a turn the desk's closing cuts off is read back as lost (unit S25).
          acting.ending = null;
          keepAll();
          yield* sayAll(lead);
          if (stopped) return;
          settled = true;

          if (mark === "hold") {
            // It goes on working, one line every holdMs, up to HOLD_LINES; it never ends.
            acting.ending = null;
            let beat = 0;
            while (!stopped) {
              const room = said < HOLD_LINES;
              await pause(room ? holdMs : null);
              if (stopped) return;
              if (heard.length > 0) {
                yield* takeIn();
                continue;
              }
              if (!room) continue;
              const lines = pulse(acting, beat++);
              if (said + lines.length > HOLD_LINES) {
                said = HOLD_LINES;
                continue;
              }
              yield* sayAll(lines);
            }
            return;
          }

          if (mark === "slow") {
            for (let i = 0; i < 200 && !stopped; i++) {
              await wait(10 * delay());
              if (stopped) return;
              yield* sayAll(pulse(acting, i));
            }
          }

          const ending = endingOf(acting, mark, turnIndex, mem.first, turnWords);
          yield* sayAll(ending.lines);
          yield* takeIn();
          if (stopped) return;
          ending.before?.();
          acting.ending = ending.ending;
          over = true;
          keepAll();
          yield end(ending.finalText, ending.more);
        } finally {
          if (timer) clearTimeout(timer);
          live -= 1;
          keepAll();
        }
      }

      return {
        events: acted ? actedTurn() : turn(),
        send(text) {
          heard.push(text);
          rouse?.();
        },
        stop() {
          if (acted && !over && mem.acting) mem.acting.ending = "stopped";
          keepAll();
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

/**
 * The sessions kept in `file` (unit S25); none when there is no file or it cannot be read. A turn
 * that had not ended when they were kept was cut off by the desk closing: it picks up where it was.
 */
function recalled(file: string | undefined): [string, Memory][] {
  if (!file) return [];
  try {
    const kept = JSON.parse(readFileSync(file, "utf8")) as [string, Memory][];
    if (!Array.isArray(kept)) return [];
    for (const [, memory] of kept) {
      if (memory.acting && memory.acting.ending === null) memory.acting.ending = "lost";
      // Kept before unit S27: the words its marks gave, and the task read back, as now.
      const script = memory.script as Script & { file?: string; link?: string; email?: string };
      if (script && !script.given) {
        script.given = {};
        for (const word of ["file", "link", "email"] as const) {
          const said = script[word];
          if (said) script.given[word] = said;
        }
      }
      const brief = memory.acting?.plan.brief as Partial<Brief> | undefined;
      if (brief && !brief.asked) Object.assign(brief, { asked: [], hands: [], always: [] });
    }
    return kept;
  } catch {
    return [];
  }
}

function lastLine(text: string): string {
  const lines = text.trimEnd().split("\n");
  return (lines[lines.length - 1] ?? "").trim();
}

/** What it says it did: The Definition of Done's text, as met (or "Did it." without one). */
export function summaryOf(message: string): string {
  return readBrief(message, "").done || "Did it.";
}

/** The file it hands back on a hand's line: named by the hand's mark, else `name`. */
const fileName = (hand: Hand, script: Script, name: string): string =>
  script.given[hand.word.toLowerCase()] ?? name;

/**
 * Each report line it gives (unit S27): one for each kind the message asks for that it can fill,
 * else the line asked of every task that `kind` names; its mark's words, or what it fills in itself
 * (an address, the file it writes into the run's folder for files, the sender and the title).
 * `write` writes a file it hands back.
 */
export function handLines(
  brief: Brief,
  script: Script,
  kind: "file" | "address",
  name: string,
  write: (path: string) => void,
): string[] {
  const lines: string[] = [];
  for (const hand of handsOf(brief, kind)) {
    const given = script.given[hand.word.toLowerCase()];
    if (handKind(hand) === "file") {
      if (!brief.outFolder) continue;
      const path = join(brief.outFolder, fileName(hand, script, name));
      write(path);
      lines.push(`${hand.word}: ${path}`);
      continue;
    }
    if (given) {
      lines.push(`${hand.word}: ${given}`);
      continue;
    }
    lines.push(
      filled(hand, {
        path: "",
        address: LINK_ADDRESS,
        who: brief.sender || "the sender",
        text: brief.title,
      }),
    );
  }
  return lines;
}

/**
 * "SPOT: done", and the artifacts the message asks for; a link when it asks for none (unit S22:
 * whatever the task, an artifact shows the work).
 */
function doneText(message: string, script: Script): string {
  const brief = readBrief(message, "");
  const lines = ["SPOT: done", `SUMMARY: ${script.summary ?? summaryOf(message)}`];
  lines.push(
    ...handLines(brief, script, "address", "result.txt", (path) => {
      mkdirSync(dirname(path), { recursive: true });
      writeFileSync(path, "result");
    }),
  );
  return lines.join("\n");
}

// ── the acted way's turns (unit S18) ────────────────────────────────────────

function actingOf(start: StartOptions, ending: Ending | null, script: Script): Acting {
  const brief = readBrief(start.prompt, start.cwd);
  const plan = planOf(brief, start.prompt);
  const fileHand = handsOf(brief, "file").find((hand) => handKind(hand) === "file");
  return {
    // The file it hands back is named as its mark says (unit S23).
    plan: {
      ...plan,
      handBack: fileHand ? fileName(fileHand, script, plan.handBack) : plan.handBack,
    },
    script,
    failing: false,
    read: [],
    changed: [],
    stage: "looking at the Spot",
    ending,
    refused: null,
    asked: null,
    extra: 0,
    passing: 0,
    leftOut: null,
    handedBack: false,
  };
}

/**
 * Keeps what a line says it did (files read and changed, where it is in the work), and gives the
 * line to say: a count of tests passing never goes down (the lines of a turn are made before what
 * it is told meanwhile adds a test).
 */
function keep(acting: Acting, line: Step): Step {
  const count = line.type === "out" ? /^(\d+) passed$/.exec(line.text) : null;
  if (count) {
    const passing = Math.max(Number(count[1]), acting.passing);
    acting.passing = passing;
    return { ...line, text: `${passing} passed` };
  }
  if (line.type !== "tool") return line;
  const [name = "", ...rest] = line.text.split(" ");
  const what = rest.join(" ");
  const shown = isAbsolute(what) ? basename(what) : what;
  const add = (list: string[]) => {
    if (!list.includes(shown)) list.push(shown);
  };
  const outFolder = acting.plan.brief.outFolder;
  if (name === "Read") {
    add(acting.read);
    acting.stage = `reading ${shown}`;
  } else if (name === "Edit" || name === "Write") {
    if (outFolder && what.startsWith(outFolder)) {
      acting.handedBack = true;
      acting.stage = `handing back ${shown}`;
    } else {
      add(acting.changed);
      acting.stage = `changing ${shown}`;
    }
  } else if (name === "Bash") {
    acting.stage = `running ${what}`;
  } else if (name === "Grep") {
    acting.stage = `looking for ${what}`;
  }
  return line;
}

/** What it says when told something: an answer to a question, or the message carried out. */
function told(acting: Acting, message: string): Step[] {
  if (asks(message)) return [say(whereIAm(acting.plan, acting))];
  // "Carry on" says only to go on; "Carry on, and keep …" says the rest too (unit S25).
  const rest = beyondGoOn(message);
  if (rest === "") return [say("Carrying on.")];
  acting.extra += 1;
  return [say(noted(rest)), ...carryOut(acting.plan, rest, 1 + acting.extra, !acting.failing)];
}

/** The most lines a first turn says. */
const MOST_LINES = 14;

/**
 * A first turn's lines before its end: the job, looking around, the plan, the work. A mark that
 * gives its words (unit S23) asks its own question, or fails for its own reason, after the work it
 * tried, with no line of its own about the check.
 */
function firstLead(acting: Acting, mark: string | null, words: string | null = null): Step[] {
  const { plan } = acting;
  const asked = mark === "ask" ? (words ? "branch" : questionKind(plan, 0)) : null;
  acting.asked = asked;
  let look = lookAround(plan, { namesBoth: asked === "files" });
  const head = () => [restate(plan), ...look, planLine(plan)];
  const failing = [tool(`Edit ${plan.file}`), tool(`Bash ${plan.check}`), out(failedLine(plan))];
  switch (mark) {
    case "ask":
      return asked === "test" ? [...head(), ...failing] : head();
    case "hold":
      return [...head(), tool(`Edit ${plan.file}`)];
    case "crash":
      return [...head(), tool(`Edit ${plan.file}`), tool(`Bash ${plan.check}`)];
    case "fail": {
      if (words) return [...head(), tool(`Edit ${plan.file}`), tool(`Bash ${plan.check}`)];
      // Two tries at the check, then the end's one line.
      if (head().length + 2 * failing.length + 1 > MOST_LINES) look = look.slice(0, 4);
      return [...head(), ...failing, ...failing];
    }
  }
  // Done, or nearly: the work, then the end's lines.
  let failOnce = seeded(plan, "work")() < 0.5;
  let also = promptAlso(plan);
  const endLines =
    mark === "deny"
      ? 3
      : mark === "silent" || mark === "noproof"
        ? 1
        : handBackSteps(plan).length + 1;
  const count = () => head().length + work(plan, { failOnce }).length + (also ? 1 : 0) + endLines;
  if (count() > MOST_LINES) look = look.slice(0, 4);
  if (count() > MOST_LINES) also = null;
  if (count() > MOST_LINES) failOnce = false;
  const [first, ...rest] = work(plan, { failOnce });
  return [...head(), ...(first ? [first] : []), ...(also ? [also] : []), ...rest];
}

/** A later turn's first lines: what it was given, answered. */
function laterLead(acting: Acting, prompt: string): Step[] {
  const { plan, refused } = acting;
  const before = acting.ending;
  // A refusal its mark gave (unit S23) is run with no output of its own, or left to the person.
  const own = acting.script.words.some(
    (words) => words && refusalIn(words).input === refused?.input,
  );
  if (before === "deny" && refused && prompt === ALLOWED_TEXT) {
    return [
      say("Thank you. Running it now."),
      tool(`${refused.tool} ${refused.input}`),
      ...(own ? [] : [out(allowedOutput(plan, refused))]),
    ];
  }
  if (before === "deny" && refused && prompt === REFUSED_TEXT) {
    acting.leftOut = `${refused.tool} ${refused.input}`;
    if (own) return [say("Then I will leave that step to you.")];
    return insteadOf(plan, refused);
  }
  if (before === "ask" || before === "silent") {
    const onTest = acting.asked === "test" && plan.test;
    return [
      say(using(prompt)),
      tool(`Edit ${onTest ? plan.test : plan.file}`),
      tool(`Bash ${plan.check}`),
      out(passed(plan, 1 + acting.extra)),
    ];
  }
  const again =
    before === "lost"
      ? [say("Picking up where I was.")]
      : before === "fail" || before === "crash" || before === "stopped"
        ? [say(`Picking up where I stopped: ${acting.stage}.`)]
        : [];
  // Picking up already says it goes on: "Carry on" alone needs no more.
  if (again.length > 0 && beyondGoOn(prompt) === "") return again;
  return [...again, ...told(acting, prompt)];
}

/** One of a held run's slow lines: a Read, an Edit, a test run with its output, turn about. */
function pulse(acting: Acting, beat: number): Step[] {
  const { plan } = acting;
  const second = plan.test ?? plan.other;
  const check = [tool(`Bash ${plan.check}`), out(passed(plan, 1 + acting.extra))];
  switch (beat % 6) {
    case 0:
      return [tool(`Read ${plan.other}`)];
    case 1:
      return [tool(`Edit ${plan.file}`)];
    case 3:
      return [tool(`Read ${second}`)];
    case 4:
      // Changing the test adds one.
      if (plan.test) acting.extra += 1;
      return [tool(`Edit ${second}`)];
    default:
      return check;
  }
}

type TurnEnd = {
  /** Its last lines. */
  lines: Step[];
  finalText: string;
  more?: { denied?: Refusal[]; error?: string };
  ending: Ending;
  /** Done just before the end is given: the file handed back is written. */
  before?: () => void;
};

/**
 * How a turn ends, as its mark says (none: done), in the words the mark gave when it gave any
 * (unit S23).
 */
function endingOf(
  acting: Acting,
  mark: string | null,
  turn: number,
  first: string,
  words: string | null = null,
): TurnEnd {
  const { plan, script } = acting;
  switch (mark) {
    case "ask": {
      const kind = acting.asked ?? questionKind(plan, turn);
      acting.asked = kind;
      const question = words ?? questionOf(plan, kind);
      const text = `Before I go on I need one thing from you.\nSPOT: ask\nQUESTION: ${question}`;
      return { lines: [say(text)], finalText: text, ending: "ask" };
    }
    case "deny": {
      const refused = words ? refusalIn(words) : refusalOf(plan);
      acting.refused = refused;
      const text = "That step needs your permission.";
      return {
        lines: [
          say(words ? "The next step needs a tool I may not use yet." : refusalLead(plan, refused)),
          tool(`${refused.tool} ${refused.input}`),
          say(text),
        ],
        finalText: text,
        more: { denied: [refused] },
        ending: "deny",
      };
    }
    case "fail": {
      const text = `I have to stop here.\nSPOT: failed\nREASON: ${words ?? failReason(plan)}`;
      return { lines: [say(text)], finalText: text, ending: "fail" };
    }
    case "crash":
      return {
        lines: [],
        finalText: "",
        more: { error: `agent crashed while running ${plan.check}` },
        ending: "crash",
      };
    case "silent": {
      const text = "I think that is everything.";
      return { lines: [say(text)], finalText: text, ending: "silent" };
    }
  }
  // Done; [noproof] says so but hands back no artifact.
  const steps = mark === "noproof" ? [] : handBackSteps(plan);
  const handing = steps.length > 0;
  const report = ["SPOT: done", `SUMMARY: ${script.summary ?? summaryOf(first)}`];
  if (acting.leftOut) report[1] += ` Left out: ${acting.leftOut}, which was refused.`;
  let before: (() => void) | undefined;
  if (mark !== "noproof") {
    const writes: string[] = [];
    report.push(
      ...handLines(plan.brief, script, "file", plan.handBack, (path) => writes.push(path)),
    );
    if (writes.length > 0) {
      before = () => {
        for (const path of writes) {
          mkdirSync(dirname(path), { recursive: true });
          writeFileSync(path, handBackFile(plan, acting.changed, path));
        }
      };
    }
  }
  // Its closing names what it changed by then (a message taken in meanwhile changes the file it
  // named already).
  const changed = [...acting.changed];
  const close = closing(plan, changed, acting.leftOut, handing ? plan.handBack : null);
  const text = [close, ...report].join("\n");
  return { lines: [...steps, say(text)], finalText: text, ending: "done", before };
}
