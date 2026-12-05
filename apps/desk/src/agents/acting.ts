import { readFileSync } from "node:fs";
import { basename, dirname, extname, join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { askedLine, askLead, fnv1a, mulberry32, noPrompt, outLine } from "@spot/core";
import { ALWAYS } from "../spot-artifacts/main.ts";
import type { Refusal } from "./types.ts";

/*
 * The scripted agent's acted way (unit S18): the words it says, made from what it was given (the
 * task's title, the prompt, The Definition of Done, the artifacts asked for, the folder's name, what
 * the person typed) and from a seed taken from the task's title, so the same task always gives the
 * same lines. Everything here is pure, but `firstLineOf` (an attachment's first line, read from the
 * file it was given). How the lines are paced, and how a turn ends, is fake.ts's.
 */

// ── what it was given ───────────────────────────────────────────────────────

/**
 * A line of the report a run's message asks for (unit S27), as a kind's sentence says it: its word
 * ("FILE", "LINK", an extension's own), what follows the word with the parts to fill in angle
 * brackets ("<who it went to> | <its subject>"), and the label of the kind it is for (null for the
 * line asked of every task). The scripted agent knows no kind: it reads these.
 */
export type Hand = { word: string; template: string; label: string | null };

/** The task, as the scripted agent reads it back from its first message. */
export type Brief = {
  /** "" when the message is not a task (a session it never saw, after the desk started again). */
  title: string;
  sender: string;
  /** "" when no prompt was written. */
  prompt: string;
  /** The Definition of Done's text, on one line. */
  done: string;
  /** The labels of the kinds of artifact asked for, in order. */
  asked: string[];
  /** How each kind asked for is handed back, as a run's message says; none when asking. */
  hands: Hand[];
  /** How an artifact is handed back whatever the task (unit S22). */
  always: Hand[];
  /** The attachments' paths on this machine. */
  attachments: string[];
  /** Where files handed back go (every run's message says, since unit S22). */
  outFolder: string | null;
  /** When asking (the ask panel): the person's first question. */
  question: string | null;
  /** The folder it works in, and that folder's name. */
  cwd: string;
  folder: string;
};

const escaped = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ASKED = askedLine("");
const [OUT_BEFORE = "", OUT_AFTER = ""] = outLine("\u0000").split("\u0000");

/** Where the files go, as a run's message says. */
export const OUT_FOLDER = new RegExp(`^${escaped(OUT_BEFORE)}(.+?)${escaped(OUT_AFTER)}\\s*$`, "m");

/** A report line in a sentence: its word, a colon, and parts in angle brackets. */
const HAND = /\b([A-Z][A-Z0-9-]*): (<[^>]+>(?:\s?[|/;,]\s?<[^>]+>)*)/g;

/** The report lines a sentence asks for. */
export function handsIn(sentence: string, label: string | null): Hand[] {
  return [...sentence.matchAll(HAND)].map((found) => ({
    word: found[1] ?? "",
    template: found[2] ?? "",
    label,
  }));
}

/** What a hand gives: a file it writes, an address, or words. */
export function handKind(hand: Hand): "file" | "address" | "text" {
  if (/<[^>]*\bpath\b[^>]*>/i.test(hand.template)) return "file";
  if (/<[^>]*\b(?:address|url)\b[^>]*>/i.test(hand.template)) return "address";
  return "text";
}

/** What fills a hand's parts. */
export type Filling = { path: string; address: string; who: string; text: string };

/** A hand's line filled in: "EMAIL: Ann | Fix the footer". */
export function filled(hand: Hand, filling: Filling): string {
  const value = hand.template.replace(/<([^>]*)>/g, (_, part: string) => {
    if (/\bpath\b/i.test(part)) return filling.path;
    if (/\b(?:address|url)\b/i.test(part)) return filling.address;
    if (/\b(?:who|whom|to)\b/i.test(part)) return filling.who;
    return filling.text;
  });
  return `${hand.word}: ${value}`;
}

/** A mark of the scripted agent's, with its words if it has any, and the spaces after it. */
const MARKS_IN_PROMPT =
  /\[(?:hold|ask|deny|fail|crash|silent|noproof|slow)(?::[^\]]*)?\][ \t]*|\[[a-z][a-z0-9-]*:[^\]]*\][ \t]*/g;

/** Reads the task back out of a run's first message (buildRunPrompt) or an ask's (buildAskPrompt). */
export function readBrief(message: string, cwd: string): Brief {
  const lines = message.split("\n");
  const brief: Brief = {
    title: /^# Spot: (.*)$/.exec(lines[0] ?? "")?.[1]?.trim() ?? "",
    sender: /^From (.*), sent through Spot\.(?: |$)/.exec(lines[1] ?? "")?.[1]?.trim() ?? "",
    prompt: "",
    done: "",
    asked: [],
    hands: [],
    always: [],
    attachments: [],
    outFolder: OUT_FOLDER.exec(message)?.[1] ?? null,
    question: null,
    cwd,
    folder: basename(cwd) || cwd,
  };
  const lead = lines.lastIndexOf(askLead);
  const head = lines.lastIndexOf("## The Definition of Done", lead >= 0 ? lead : lines.length);
  if (!brief.title || head < 0) return brief;

  const prompt = lines.slice(3, head).join("\n").trim();
  // The scripted agent's marks ("[ask: …]", unit S23) say how it acts: it never reads them out.
  brief.prompt = prompt === noPrompt ? "" : prompt.replace(MARKS_IN_PROMPT, "").trim();
  let i = head + 1;
  const text: string[] = [];
  for (; i < lines.length; i++) {
    const line = lines[i] ?? "";
    if (line.trim() === "" || line.startsWith(ASKED)) break;
    text.push(line.trim());
  }
  for (; i < lines.length && (lines[i] ?? "").startsWith(ASKED); i++) {
    brief.asked.push((lines[i] ?? "").slice(ASKED.length).trim());
  }
  brief.done = text.join(" ");
  const attached = lines.indexOf("## Attachments", i);
  if (attached >= 0) {
    for (let j = attached + 1; (lines[j] ?? "").startsWith("- "); j++) {
      brief.attachments.push((lines[j] ?? "").slice(2));
    }
  }
  // How to finish: after where the files go, one sentence for each kind asked for, in its order;
  // then the one asked of every task.
  const finish = lines.indexOf("## How to finish", i);
  const out = finish < 0 ? -1 : lines.findIndex((line, at) => at > finish && OUT_FOLDER.test(line));
  if (out >= 0) {
    let kind = 0;
    for (let j = out + 1; j < lines.length; j++) {
      const line = lines[j] ?? "";
      if (line === ALWAYS) {
        brief.always = handsIn(line, null);
        break;
      }
      if (line.startsWith("If you cannot go on")) break;
      brief.hands.push(...handsIn(line, brief.asked[kind] ?? null));
      kind += 1;
    }
  }
  if (lead >= 0)
    brief.question =
      lines
        .slice(lead + 1)
        .join("\n")
        .trim() || null;
  return brief;
}

// ── small words ─────────────────────────────────────────────────────────────

/** One line, its spaces closed up. */
export const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** At most `max` characters, cut at a word, with "…" when cut. */
export function clip(text: string, max: number): string {
  const line = oneLine(text);
  if (line.length <= max) return line;
  const cut = line.slice(0, max - 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, "")}…`;
}

/** Without the stop at its end. */
export const unstopped = (text: string): string => text.trim().replace(/[.!?…]+$/, "");

/**
 * `text` up to `max` characters with a stop of its own: "." when it is whole, "…" when it was cut,
 * so that a cut never reads as all that was said (unit S25).
 */
export function ending(text: string, max: number): string {
  const cut = clip(unstopped(text), max);
  return cut.endsWith("…") ? cut : `${cut}.`;
}

/** The first letter small, unless the first word is a name in capitals ("GET", "SDK"). */
export function lowerFirst(text: string): string {
  const first = text.split(/\s/)[0] ?? "";
  if (/^[A-Z0-9]{2,}/.test(first) || first.includes("/")) return text;
  return text.charAt(0).toLowerCase() + text.slice(1);
}

/** The first letter big. */
export const upperFirst = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The sentences of a text. */
export function sentences(text: string): string[] {
  return oneLine(text)
    .split(/(?<=[.!?])\s+(?=[A-Z0-9"'`(])/)
    .map((sentence) => sentence.trim())
    .filter(Boolean);
}

/** "a", "a and b", "a, b and c". */
export function listed(items: string[]): string {
  if (items.length <= 1) return items[0] ?? "";
  return `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** The first line of a file it was given, or null when it cannot be read. */
export function firstLineOf(path: string): string | null {
  try {
    const line = readFileSync(path, "utf8").split("\n")[0]?.trim() ?? "";
    return line ? clip(line, 100) : null;
  } catch {
    return null;
  }
}

// ── the plan: names made from the title ─────────────────────────────────────

const STOP = new Set(
  (
    "a an the to of in on for and or but with by from up down out into onto over under about as at " +
    "it its is are be been being so that this these those than then when why what how which who " +
    "every all each any some no not one two once again now only just also more less most very " +
    "new old fast faster slow slower flaky twice half sure our their your my we us you me i " +
    "there here where way ways thing things it's"
  ).split(" "),
);
const VERBS = new Set(
  (
    "fix add make write rename push merge speed move bump tag tidy rebuild clean find audit rewrite " +
    "update cut remove delete drop change refactor improve check build create set use port upgrade " +
    "migrate document review split replace support handle show hide let stop start run get put send " +
    "read keep give cache log list sort test"
  ).split(" "),
);
/** Words that make a task about documents: its file is Markdown under docs/. */
const DOC_WORDS = new Set([
  "docs",
  "doc",
  "notes",
  "readme",
  "changelog",
  "copy",
  "guide",
  "wiki",
  "runbook",
]);

/** Words that make a task about the database: its file is a migration under migrations/. */
const SQL_WORDS = new Set(["migration", "migrations", "index", "backfill", "column", "schema"]);
/** Is the task about the container image (its file the Dockerfile)? "Bump the Node image". */
const aboutImage = (words: readonly string[]): boolean =>
  words.includes("dockerfile") ||
  words.includes("docker") ||
  (words.includes("image") && (words.includes("node") || words.includes("base")));

/** The words of a title that name its thing: no leading verb, no small words, no bare numbers. */
export function titleWords(title: string): string[] {
  const words = title
    .toLowerCase()
    .split(/[^a-z0-9-]+/)
    .map((word) => word.replace(/^-+|-+$/g, ""))
    .filter(Boolean);
  if (words.length > 1 && VERBS.has(words[0] ?? "")) words.shift();
  return words.filter(
    (word) => !STOP.has(word) && /[a-z]/.test(word) && (word.length >= 3 || /\d/.test(word)),
  );
}

/** What the scripted agent works with, made once for a task. */
export type Plan = {
  brief: Brief;
  /** The seed's text: the title (or the message's first line). */
  key: string;
  /** A word of the title, as written there: what it looks for. */
  word: string;
  /** The thing's name, in dashes ("billing-flags"). */
  name: string;
  /** A task about documents (Markdown under docs/), not code. */
  doc: boolean;
  /**
   * The file it changes: Markdown under docs/ for documents, a migration under migrations/ for the
   * database, the Dockerfile for the container image, else code under src/. Another file of the
   * same name; its test, for code and migrations.
   */
  file: string;
  other: string;
  test: string | null;
  /** The test that checks The Definition of Done (code), or the check's name (documents). */
  testName: string;
  /** The command that checks the work. */
  check: string;
  /** How many tests pass before its own. */
  base: number;
  /** The branch it would work on. */
  branch: string;
  /** The file it hands back, when a file is asked for. */
  handBack: string;
};

/** A seeded generator for one use (`salt`) of the task: the same task, the same numbers. */
export function seeded(plan: Pick<Plan, "key">, salt: string): () => number {
  return mulberry32(fnv1a(`${plan.key}\n${salt}`));
}

export function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length) % items.length] as T;
}

export function planOf(brief: Brief, message = ""): Plan {
  const key = brief.title || oneLine(message.split("\n")[0] ?? "") || "the Spot";
  const words = titleWords(key);
  const doc = words.some((word) => DOC_WORDS.has(word));
  const image = !doc && aboutImage(words);
  const sql = !doc && !image && words.some((word) => SQL_WORDS.has(word));
  const named = words.filter((word) => !["docs", "doc", "test", "tests"].includes(word));
  const name = named.slice(0, 2).join("-") || "main";
  const lead = named[0] ?? "TODO";
  const word = key.split(/[^A-Za-z0-9-]+/).find((w) => w.toLowerCase() === lead) ?? lead;
  const random = mulberry32(fnv1a(`${key}\nplan`));
  const base = 8 + Math.floor(random() * 20);
  // A clause ends at a comma, semicolon or colon before a space: "node:24-slim" is one word.
  const firstClause = sentences(brief.done)[0]?.split(/[,;:](?=\s|$)/)[0] ?? "";
  const testName = firstClause
    ? lowerFirst(unstopped(clip(firstClause, 60)).replace(/…$/, ""))
    : `${name.replace(/-/g, " ")} works`;
  return {
    brief,
    key,
    word,
    name,
    doc,
    file: doc
      ? `docs/${name}.md`
      : image
        ? "Dockerfile"
        : sql
          ? `migrations/${name}.sql`
          : `src/${name}.ts`,
    other: doc
      ? `docs/old/${name}.md`
      : image
        ? "ci/Dockerfile.test"
        : sql
          ? `migrations/old/${name}.sql`
          : `src/legacy/${name}.ts`,
    test: doc || image ? null : `src/${name}.test.ts`,
    testName,
    check: doc ? "pnpm docs:check" : "pnpm test",
    base,
    branch: name,
    handBack: doc ? `${name}.md` : `${name}-notes.md`,
  };
}

/** What the check says when it passes, with `extra` more tests than before. */
export function passed(plan: Plan, extra: number): string {
  return plan.doc ? "0 broken links" : `${plan.base + extra} passed`;
}

/** What the check says when one thing fails. */
export function failedLine(plan: Plan): string {
  return plan.doc ? `1 broken link: ${plan.file} → ${plan.other}` : `1 failed: ${plan.testName}`;
}

// ── a step of a turn ────────────────────────────────────────────────────────

/** One line of the agent's: its words, a tool it uses, or what the tool gave back. */
export type Step = { type: "text" | "tool" | "out"; text: string };

export const say = (text: string): Step => ({ type: "text", text });
export const tool = (text: string): Step => ({ type: "tool", text });
export const out = (text: string): Step => ({ type: "out", text });

/** The first sentence: what it was asked to do, from the title and The Definition of Done. */
export function restate(plan: Plan): Step {
  const { title, done, sender } = plan.brief;
  if (!title) return say("Carrying on with the Spot.");
  const what = lowerFirst(unstopped(title));
  const until = done ? lowerFirst(ending(done, 160)) : "it works.";
  const random = seeded(plan, "restate");
  const forms = [
    `The Spot: ${what}. It is done when ${until}`,
    `So the job is to ${what}, and it counts as done when ${until}`,
    ...(sender ? [`${sender} wants me to ${what}; done means ${until}`] : []),
  ];
  return say(pick(random, forms));
}

/** Looking around: the README, where the title's word is, and the file it will change. */
export function lookAround(plan: Plan, options: { namesBoth?: boolean } = {}): Step[] {
  const random = seeded(plan, "look");
  const places = options.namesBoth ? 2 : 2 + Math.floor(random() * 3);
  const matches = places + 1 + Math.floor(random() * 6);
  const steps: Step[] = [
    tool("Read README.md"),
    out(`# ${plan.brief.folder}`),
    tool(`Grep "${plan.word}"`),
    out(
      options.namesBoth
        ? `${matches} matches in 2 files: ${plan.file}, ${plan.other}`
        : `${matches} matches in ${places} files`,
    ),
  ];
  const attachment = plan.brief.attachments[0];
  if (attachment) {
    steps.push(tool(`Read ${attachment}`));
    const first = firstLineOf(attachment);
    if (first) steps.push(out(first));
  } else {
    steps.push(tool(`Read ${plan.file}`), out(firstLineOfFile(plan)));
  }
  return steps;
}

/** The first line of the file it reads: made up, from the name. */
function firstLineOfFile(plan: Plan): string {
  if (plan.doc) return `# ${upperFirst(plan.name.replace(/-/g, " "))}`;
  if (plan.file === "Dockerfile") return "FROM node:20-slim";
  if (plan.file.endsWith(".sql")) return `-- ${plan.name.replace(/-/g, " ")}`;
  const camel = plan.name.replace(/-([a-z0-9])/g, (_, letter: string) => letter.toUpperCase());
  return `export function ${camel}(options) {`;
}

/** What it will change, in one sentence. */
export function planLine(plan: Plan): Step {
  const { prompt } = plan.brief;
  const where = plan.test ? `${plan.file}, with a test beside it` : plan.file;
  if (!prompt) {
    return say(
      `There is no prompt, so I will work from the title and The Definition of Done, in ${where}.`,
    );
  }
  // A sentence whole up to 160 characters; a longer one cut, and said so (unit S25).
  const first = ending(sentences(prompt)[0] ?? prompt, 160);
  const random = seeded(plan, "plan");
  return say(
    pick(random, [
      `From the prompt: ${first} The change goes in ${where}.`,
      `The prompt says: ${first} So I will change ${where}.`,
    ]),
  );
}

/** When the prompt says more than one thing, it says it keeps to the last one too. */
export function promptAlso(plan: Plan): Step | null {
  const all = sentences(plan.brief.prompt);
  if (all.length < 2) return null;
  return say(`The prompt also says: ${ending(all.at(-1) ?? "", 160)} Doing that as well.`);
}

/** Changing the file and checking it: straight through, or failing once and then passing. */
export function work(plan: Plan, options: { failOnce: boolean }): Step[] {
  if (options.failOnce) {
    return [
      tool(`Edit ${plan.file}`),
      tool(`Bash ${plan.check}`),
      out(failedLine(plan)),
      tool(`Edit ${plan.file}`),
      tool(`Bash ${plan.check}`),
      out(passed(plan, 1)),
    ];
  }
  return [
    tool(`Edit ${plan.file}`),
    ...(plan.test ? [tool(`Write ${plan.test}`)] : []),
    tool(`Bash ${plan.check}`),
    out(passed(plan, 1)),
  ];
}

/**
 * The report lines it gives: one for each kind asked for that it can fill, else (unit S22:
 * whatever the task, an artifact shows the work) the line asked of every task that `kind` names: a
 * file in the acted way, an address in the plain way.
 */
export function handsOf(brief: Brief, kind: "file" | "address"): Hand[] {
  if (brief.hands.length > 0) return brief.hands;
  const always = brief.always.find((hand) => handKind(hand) === kind) ?? brief.always[0];
  return always ? [always] : [];
}

/** Whether it hands back a file. */
export const handsBackFile = (brief: Brief): boolean =>
  handsOf(brief, "file").some((hand) => handKind(hand) === "file");

/** Handing back the file, when it hands one back. */
export function handBackSteps(plan: Plan): Step[] {
  const { outFolder } = plan.brief;
  if (!outFolder || !handsBackFile(plan.brief)) return [];
  return [tool(`Write ${join(outFolder, plan.handBack)}`)];
}

/** The address it gives when its mark gives none. */
export const LINK_ADDRESS = "https://example.com/result";

/** What it says when it is done: what it changed, and that the check passes. */
export function closing(
  plan: Plan,
  changed: string[],
  leftOut: string | null,
  handedBack: string | null,
): string {
  const files = changed.length > 0 ? `I changed ${listed(changed)}` : "Nothing needed changing";
  const checked = plan.doc ? "the docs check is clean" : "the tests pass";
  const handed = handedBack ? ` ${handedBack} is handed back.` : "";
  const left = leftOut ? ` I left out ${leftOut}, as it was refused.` : "";
  return `Done. ${files}, and ${checked}.${handed}${left}`;
}

/** The text of the file it hands back. */
export function handBackText(plan: Plan, changed: string[]): string {
  const { title, done, prompt } = plan.brief;
  const lines = [`# ${title || plan.name}`, "", done || "The Spot is done.", ""];
  if (prompt) lines.push(`Asked: ${clip(prompt, 300)}`, "");
  lines.push("What was done:");
  for (const file of changed) lines.push(`- ${file} changed`);
  lines.push(`- ${plan.check}: ${passed(plan, 1)}`, "");
  return lines.join("\n");
}

/**
 * What a file it hands back holds, by the kind its name says (unit S31: the demo's files are of
 * several types, and each opens as what its name says): a CSV of the figures, a small picture for a
 * PNG, a one-page PDF, the text above for anything else.
 */
export function handBackFile(plan: Plan, changed: string[], name: string): string | Buffer {
  const text = handBackText(plan, changed);
  switch (extname(name).toLowerCase()) {
    case ".csv":
      return csvOf(plan);
    case ".png":
      return pngOf(seeded(plan, "picture"));
    case ".pdf":
      return pdfOf(text.split("\n").filter((line) => line.trim() !== ""));
    default:
      return text;
  }
}

/** Figures by the hour, from the seed: the hour, p95 in ms, the requests, the errors. */
function csvOf(plan: Plan): string {
  const random = seeded(plan, "figures");
  const rows = ["hour,p95_ms,requests,errors"];
  for (let hour = 0; hour < 24; hour += 1) {
    const busy = hour >= 9 && hour <= 20;
    const p95 = Math.round((busy ? 420 : 260) + random() * (busy ? 480 : 90));
    const requests = Math.round((busy ? 5200 : 900) + random() * 1800);
    const errors = Math.round(random() * (busy ? 14 : 3));
    rows.push(`${String(hour).padStart(2, "0")}:00,${p95},${requests},${errors}`);
  }
  return `${rows.join("\n")}\n`;
}

/** A PNG chunk: its length, its type, its data, its CRC. */
function chunk(type: string, data: Buffer): Buffer {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/** A small picture: bars on a light ground, their heights from the seed (240 by 120). */
function pngOf(random: () => number): Buffer {
  const width = 240;
  const height = 120;
  const bars = Array.from({ length: 8 }, () => 20 + Math.round(random() * 80));
  const rows: Buffer[] = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    for (let x = 0; x < width; x += 1) {
      const bar = Math.floor((x - 12) / 28);
      const inBar = x >= 12 && (x - 12) % 28 < 20 && bar < bars.length;
      const up = inBar && height - 10 - y < (bars[bar] ?? 0) && y < height - 10;
      const [r, g, b] = up ? [232, 106, 51] : [246, 241, 234];
      row.writeUInt8(r, 1 + x * 3);
      row.writeUInt8(g, 2 + x * 3);
      row.writeUInt8(b, 3 + x * 3);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/** A one-page PDF with the lines in Helvetica, top to bottom. */
function pdfOf(lines: string[]): Buffer {
  const safe = (line: string) =>
    line
      .replace(/[^\x20-\x7e]/g, "?")
      .replace(/[\\()]/g, (c) => `\\${c}`)
      .slice(0, 90);
  const text = lines
    .slice(0, 40)
    .map((line, i) => `BT /F1 11 Tf 56 ${780 - i * 16} Td (${safe(line)}) Tj ET`)
    .join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(text)} >>\nstream\n${text}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

// ── how a turn may end ──────────────────────────────────────────────────────

export type QuestionKind = "branch" | "flag" | "files" | "test";
export const QUESTION_KINDS: QuestionKind[] = ["branch", "flag", "files", "test"];

/** The question an [ask] asks: one of a small set, chosen by the seed (and the turn). */
export function questionKind(plan: Plan, turn: number): QuestionKind {
  return pick(seeded(plan, `question ${turn}`), QUESTION_KINDS);
}

export function questionOf(plan: Plan, kind: QuestionKind): string {
  switch (kind) {
    case "branch":
      return `Should I work on main, or on a new branch called ${plan.branch}?`;
    case "flag":
      return `Should I keep the old behaviour of ${plan.file} behind a flag, or replace it outright?`;
    case "files":
      return `"${plan.word}" is in ${plan.file} and in ${plan.other}. Which of the two is the right one to change?`;
    case "test":
      return plan.doc
        ? `${plan.other} is linked from ${plan.file} and no longer there. May I take the link out?`
        : `"${plan.testName}" fails, and it checks the old behaviour. May I change the test?`;
  }
}

/** The tool a [deny] is refused: one that fits its last step. */
export function refusalOf(plan: Plan): Refusal {
  const title = plan.brief.title.toLowerCase();
  if (/\b(publish|sdk|package|library|bump)\b/.test(title)) {
    return { tool: "Bash", input: "pnpm publish" };
  }
  const version = /\b(\d+\.\d+(?:\.\d+)?)\b/.exec(plan.brief.title)?.[1];
  if (/\btag\b/.test(title) && version) {
    const full = version.split(".").length === 2 ? `${version}.0` : version;
    return { tool: "Bash", input: `git push origin v${full}` };
  }
  const push = { tool: "Bash", input: `git push origin ${plan.branch}` };
  if (/\b(push|branch|release|merge|review|deploy|tag)\b/.test(title)) return push;
  const outside = {
    tool: "Write",
    input: join(dirname(plan.brief.cwd), "shared", `${plan.name}.json`),
  };
  return pick(seeded(plan, "deny"), [push, outside]);
}

/** What it says as it takes the step it is refused. */
export function refusalLead(plan: Plan, refused: Refusal): string {
  if (refused.input === "pnpm publish") return "The build is green; publishing the package.";
  if (refused.input.startsWith("git push origin v")) return "Everything is in; pushing the tag.";
  if (refused.input.startsWith("git push")) {
    return `The change is ready on ${plan.branch}; pushing it so it can be reviewed.`;
  }
  return `${plan.name} also needs an entry in the shared settings, one folder up; writing it there.`;
}

/** What the refused tool gives back once it is allowed. */
export function allowedOutput(plan: Plan, refused: Refusal): string {
  if (refused.input === "pnpm publish") {
    const version = /\b(\d+\.\d+(?:\.\d+)?)\b/.exec(plan.brief.title)?.[1] ?? "1.0.1";
    return `+ @example/${plan.brief.folder}@${version.split(".").length === 2 ? `${version}.0` : version}`;
  }
  const pushed = /^git push origin (.+)$/.exec(refused.input)?.[1];
  if (pushed) {
    return pushed.startsWith("v")
      ? `* [new tag] ${pushed} -> ${pushed}`
      : `* [new branch] ${pushed} -> ${pushed}`;
  }
  return `Wrote ${refused.input}`;
}

/** What it does instead when the tool is refused. */
export function insteadOf(plan: Plan, refused: Refusal): Step[] {
  if (refused.input === "pnpm publish") {
    return [
      say("Then I will leave publishing to you; the package is built and packed."),
      tool("Bash pnpm pack"),
      out(`example-${plan.brief.folder}.tgz`),
    ];
  }
  if (refused.input.startsWith("git push")) {
    return [
      say("Then I will leave it on this machine for you to push."),
      tool("Bash git status --short --branch"),
      out(`## ${plan.branch}...origin/${plan.branch} [ahead 1]`),
    ];
  }
  return [say("Then I will leave the shared settings alone and say what they need.")];
}

/** Why the tests cannot pass, for a [fail]. */
export function failReason(plan: Plan): string {
  if (plan.doc) {
    return `The docs check cannot pass: ${plan.file} has to link to ${plan.other}, which is not in ${plan.brief.folder}.`;
  }
  const test = `"${plan.testName}"`;
  return pick(seeded(plan, "fail"), [
    `The tests cannot pass: ${test} expects data that is not in ${plan.brief.folder}.`,
    `The tests cannot pass: ${test} expects ${plan.word} to be set up before the first request, and nothing in ${plan.brief.folder} does that.`,
    `The tests cannot pass: ${test} expects a service that does not run on this machine.`,
    `The tests cannot pass: ${test} expects the old ${plan.word} API, which ${plan.file} no longer has.`,
  ]);
}

// ── what the person said ────────────────────────────────────────────────────

/** "Noted: …": a message taken in, up to 120 characters. */
export const noted = (message: string): string => `Noted: ${ending(message, 120)}`;

/**
 * An answer taken, up to 120 characters: "Using …" for a choice ("Main."); "Will do: …" for one
 * that tells it what to do ("Rename both …", unit S25), which "Using" would make nonsense of.
 */
export const using = (answer: string): string =>
  IMPERATIVE.test(answer.trim())
    ? `Will do: ${lowerFirst(ending(answer, 120))}`
    : `Using ${lowerFirst(ending(answer, 120))}`;

/** Whether a message asks it something. */
export const asks = (message: string): boolean => message.trim().endsWith("?");

/** The words at a message's start that only say to go on: "Carry on", "Continue, and …". */
const GO_ON =
  /^(?:please\s+)?(?:carry on|go on|keep going|continue|go ahead|resume|proceed)\b[\s,;:.!-]*(?:(?:and|then)\b\s*)?/i;

/**
 * What a message says beyond "carry on" (unit S25), its first letter as written there: "" when that
 * is all it says ("Carry on."), "keep the wait short" of "Carry on, and keep the wait short".
 */
export function beyondGoOn(message: string): string {
  const text = message.trim();
  const rest = text.replace(GO_ON, "").trim();
  return rest === text ? text : rest;
}

/** Carrying out a message: in the file it named before, then the check. */
/** A message that tells it what to do ("Use …", "try …"), not one that says what is wrong. */
const IMPERATIVE =
  /^(?:please\s+)?(?:add|avoid|be|call|change|check|delete|do|don't|drop|fix|give|go|hide|keep|leave|log|look|make|merge|move|name|put|remove|rename|run|show|skip|split|start|stop|take|try|use|write)\b/i;

/**
 * What it does with a message: the change, said; then the check, unless `check` is false (a turn
 * that will fail for its own reason, unit S23, says no count of its own before it). A message that
 * says what is wrong ("The last page is still empty …") is fixed, not repeated as done.
 */
export function carryOut(plan: Plan, message: string, extra: number, check = true): Step[] {
  const done = IMPERATIVE.test(message.trim())
    ? `Done in ${plan.file}: ${lowerFirst(ending(message, 120))}`
    : `Fixed in ${plan.file}; that case is covered now.`;
  return [
    tool(`Edit ${plan.file}`),
    say(done),
    ...(check ? [tool(`Bash ${plan.check}`), out(passed(plan, extra))] : []),
  ];
}

/** Where it is in the work, as far as its lines have gone. */
export type Progress = { read: string[]; changed: string[]; stage: string };

/** An answer to a question said while it works: where it is, what it touched, what is left. */
export function whereIAm(plan: Plan, progress: Progress): string {
  const read =
    progress.read.length > 0 ? `I have read ${listed(progress.read)}` : "I have read nothing yet";
  const changed =
    progress.changed.length > 0
      ? `and changed ${listed(progress.changed)}`
      : "and changed nothing yet";
  const left = plan.brief.done
    ? `What is left: making sure ${lowerFirst(ending(plan.brief.done, 120))}`
    : "What is left: the check, then the report.";
  return `So far ${read}, ${changed}. I am ${progress.stage} now. ${left}`;
}

// ── asking my agent about a task (the ask panel) ────────────────────────────

/** No prompt was written. */
export function checkNoPrompt(brief: Brief): string | null {
  return brief.prompt.trim() === ""
    ? "There is no prompt: only the title and The Definition of Done say what to do."
    : null;
}

/** Whether a text names a folder or a file ("tools/import", "src/", "package.json"). */
export function namesAPlace(text: string): boolean {
  const bare = text.replace(/https?:\/\/\S+/g, " ");
  return (
    /\w\/\w|\w\/(\s|$|[.,;:)])/.test(bare) ||
    /\b[\w-]+\.(ts|tsx|js|jsx|mjs|cjs|json|md|py|go|rs|java|rb|ya?ml|toml|sql|sh|css|html|txt|log|env)\b/.test(
      bare,
    )
  );
}

/** A prompt that names no folder or file to work in. */
export function checkNoFolder(brief: Brief, word: string): string | null {
  if (brief.prompt.trim() === "" || namesAPlace(brief.prompt)) return null;
  return `The prompt names no folder or file, so I would have to find where "${word}" lives in ${brief.folder} myself.`;
}

/** Words of a label too common to say the prompt mentions its kind. */
const COMMON = new Set(["the", "and", "for", "with", "open", "new", "one", "all"]);

/** Whether the prompt mentions a kind of artifact: a word of its label, or one beginning so. */
export function mentions(prompt: string, label: string): boolean {
  const said = prompt.toLowerCase().split(/[^a-z0-9]+/);
  return label
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length >= 3 && !COMMON.has(word))
    .some((word) => said.some((one) => one.startsWith(word)));
}

/** Each kind of artifact asked for that the prompt does not mention. */
export function checkProofsUnmentioned(brief: Brief): string[] {
  if (brief.prompt.trim() === "") return [];
  return [...new Set(brief.asked)]
    .filter((label) => !mentions(brief.prompt, label))
    .map(
      (label) => `The Definition of Done asks for "${label}", and the prompt does not mention it.`,
    );
}

const NUMBER_WORDS =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|thirty|fifty|hundred|thousand|million|half|twice|double|triple|percent|second|seconds|minute|minutes|hour|hours|ms)\b/i;

/** Whether a text holds something to measure or check by: a number, or a name. */
export function holdsACheck(text: string): boolean {
  if (/\d|%/.test(text) || NUMBER_WORDS.test(text)) return true;
  // A name: capitals ("GET", "API"), a path or address, a dotted name, something quoted.
  if (/\b[A-Z]{2,}\b|\w\/\w|(^|\s)\/\w|\w\.\w|[`"]/.test(text)) return true;
  // A word with a capital that does not begin a sentence ("Redis", "Go").
  return /[^.!?\s]\s+[A-Z][a-z]/.test(text.trim());
}

/** A Definition of Done with no number or name in it that could be checked. */
export function checkUncheckableDone(brief: Brief): string | null {
  if (!brief.done || holdsACheck(brief.done)) return null;
  return `The Definition of Done has no number or name to check it by: "${clip(brief.done, 100)}"`;
}

const VAGUE: Record<string, string> = {
  fast: "how fast is fast enough?",
  faster: "how much faster?",
  quick: "how quick is quick enough?",
  quickly: "how quickly?",
  slow: "how slow is it now, and what would be fast enough?",
  speed: "how fast is fast enough?",
  better: "better by what?",
  improve: "improved by how much?",
  clean: "what counts as clean?",
  cleaner: "what counts as clean?",
  tidy: "what counts as tidy?",
  nice: "nice by what?",
  nicer: "nicer by what?",
  simple: "simple by what?",
  simpler: "simpler by what?",
  easy: "easy for whom?",
  easier: "easier for whom?",
  good: "good by what?",
  properly: "what counts as proper?",
  robust: "robust against what?",
  efficient: "efficient by what measure?",
  modern: "modern by what?",
  readable: "readable by what?",
};

/** Words such as "fast", "better", "clean" with no measure in their sentence or in the Done. */
export function checkVagueWords(brief: Brief): string[] {
  const doneMeasured = /\d|%/.test(brief.done) || NUMBER_WORDS.test(brief.done);
  if (doneMeasured) return [];
  const found: string[] = [];
  for (const sentence of [brief.title, ...sentences(brief.prompt), ...sentences(brief.done)]) {
    if (/\d|%/.test(sentence) || NUMBER_WORDS.test(sentence)) continue;
    for (const word of sentence.toLowerCase().split(/[^a-z]+/)) {
      if (VAGUE[word] && !found.includes(word)) found.push(word);
    }
  }
  return found.map((word) => `"${word}" has no measure: ${VAGUE[word]}`);
}

/** What is really missing from the task, one line each. */
export function missing(plan: Plan): string[] {
  const { brief } = plan;
  return [
    checkNoPrompt(brief),
    checkNoFolder(brief, plan.word),
    ...checkProofsUnmentioned(brief),
    checkUncheckableDone(brief),
    ...checkVagueWords(brief),
  ].filter((line): line is string => line !== null);
}

export const CHECK_HEAD = "Before running I would check:";
export const NOTHING_MISSING = "Nothing is missing that I can see.";

/** The list that ends every answer in the ask panel. */
export function checksText(plan: Plan): string {
  const lines = missing(plan);
  return [
    CHECK_HEAD,
    ...(lines.length > 0 ? lines.map((line) => `- ${line}`) : [NOTHING_MISSING]),
  ].join("\n");
}

export type AskKind = "unclear" | "effort" | "want" | "other";

/** What kind of question the person asks about a task. */
export function askKind(question: string): AskKind {
  const q = question.toLowerCase();
  if (
    /unclear|missing|\bclear\b|vague|ambig|unsure|unknown|assum|\bgaps?\b|confus|underspec/.test(q)
  )
    return "unclear";
  if (
    /how long|how hard|how much|how big|\btime\b|\bhard\b|difficult|effort|estimate|complex|\bwork is\b/.test(
      q,
    )
  )
    return "effort";
  if (
    /\bwants?\b|\bask(s|ing)? (for|me)\b|\bgoal\b|\bpurpose\b|\bmean\b|what is (this|it) about|what does (it|this)|summar|explain/.test(
      q,
    )
  )
    return "want";
  return "other";
}

/** The steps it would take, from the first turn's shape. */
export function stepsOf(plan: Plan): string[] {
  const steps = [
    "read the README",
    `find where "${plan.word}" is used`,
    `change ${plan.file}`,
    ...(plan.test ? [`add a test in ${plan.test}`] : []),
    `run ${plan.check}`,
  ];
  const { asked } = plan.brief;
  if (asked.length === 0 || handsBackFile(plan.brief)) steps.push(`hand back ${plan.handBack}`);
  for (const label of asked) {
    const file = plan.brief.hands.some((hand) => hand.label === label && handKind(hand) === "file");
    if (!file) steps.push(`hand back the ${label.toLowerCase()}`);
  }
  return steps;
}

/** The first line of an answer in the ask panel: it answers the kind of question. */
export function askFirstLine(plan: Plan, question: string): string {
  const { title, done } = plan.brief;
  const steps = stepsOf(plan);
  switch (askKind(question)) {
    case "unclear":
      return missing(plan).length > 0
        ? `Some things in "${title}" are not said; the list is below.`
        : `"${title}" reads clearly to me.`;
    case "want":
      return `It asks me to ${lowerFirst(unstopped(title))}, and it is done when ${lowerFirst(ending(done, 200))}`;
    case "effort":
      return `About ${steps.length} steps: ${listed(steps)}. Most of the time would go on ${plan.check}.`;
    case "other":
      return `You asked: ${clip(question, 120)} If I ran it now, I would ${listed(steps)}.`;
  }
}

/** The whole answer in the ask panel: the first line, then what it would check. */
export function askAnswer(plan: Plan, question: string): { first: string; checks: string } {
  return { first: askFirstLine(plan, question), checks: checksText(plan) };
}
