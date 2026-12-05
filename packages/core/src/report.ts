import type { Task } from "./schemas.ts";

/*
 * What the agent is told, and how its last message is read (design section 7).
 */

/** A kind asked for, as the run prompt says it: its label, and how an agent hands it back. */
export type AskedKind = {
  label: string;
  /** The kind's one sentence (unit S27); null for a kind this desk does not have. */
  report: string | null;
};

export type RunPromptInput = {
  task: Pick<Task, "title" | "done">;
  senderName: string;
  /** The prompt as the receiver left it. */
  prompt: string;
  /** Absolute paths of the task's attachments on this machine. */
  attachmentPaths: string[];
  /** Where the agent puts files it hands back. */
  outFolder: string;
  /** The kinds The Definition of Done asks for, in its order, as this desk has them (unit S27). */
  kinds: AskedKind[];
  /**
   * The sentence that asks for an artifact whatever the task (unit S22), from Spot's own kinds
   * (unit S27): Spot names no kind here.
   */
  always: string;
};

export const noPrompt = "No prompt was written. Work from the title and The Definition of Done.";

/** A task of my own may wait with no Definition of Done (unit S19); asking about it says so. */
export const noDone = "None is written yet.";

/** What a Spot is, said once to the agent (unit S33), for an agent that has never met the word. */
export const SPOT_IS = "A Spot is a piece of work one person sends another.";

/**
 * The second line of what the agent is told (unit S33): who sent it, then what a Spot is. Each
 * sentence holds one Spot: the product, then the thing.
 */
export const fromLine = (senderName: string): string =>
  `From ${senderName}, sent through Spot. ${SPOT_IS}`;

/** The line of The Definition of Done that names a kind asked for (unit S27). */
export const askedLine = (label: string): string => `- Artifact asked for: ${label}`;

/**
 * Where the files handed back go: every run has its own folder for them; Spot keeps each file
 * handed back under Artifacts (unit S31), so the agent knows where its work goes.
 */
export const outLine = (outFolder: string): string =>
  `Put any file you hand back in ${outFolder}. Spot keeps each file handed back under Artifacts.`;

/** The sentence for a kind asked for that this desk does not have (unit S27). */
export const unknownKindLine = (label: string): string =>
  `This Spot also asks for ${label}, which this desk cannot check: hand back what you can.`;

/**
 * The Spot as the agent reads it: title, sender, prompt, The Definition of Done, attachments. What
 * the sender wrote (the title, the prompt as the receiver left it, The Definition of Done) is given
 * as written; Spot's own words around it call the thing a Spot (unit S33).
 */
function taskLines(
  task: Pick<Task, "title" | "done">,
  senderName: string,
  promptText: string,
  attachmentPaths: string[],
  labels: string[],
): string[] {
  const prompt = promptText.trim();
  const lines = [
    `# Spot: ${task.title}`,
    fromLine(senderName),
    "",
    prompt === "" ? noPrompt : prompt,
    "",
    "## The Definition of Done",
    task.done.text.trim() === "" ? noDone : task.done.text,
    ...labels.map(askedLine),
    "",
  ];
  if (attachmentPaths.length > 0) {
    lines.push("## Attachments", ...attachmentPaths.map((path) => `- ${path}`), "");
  }
  return lines;
}

/** The run's first message. */
export function buildRunPrompt(input: RunPromptInput): string {
  const { task, senderName, attachmentPaths, outFolder, kinds, always } = input;
  const lines = taskLines(
    task,
    senderName,
    input.prompt,
    attachmentPaths,
    kinds.map((kind) => kind.label),
  );
  lines.push(
    "## How to finish",
    "When The Definition of Done is met, end your last message with these lines:",
    "SPOT: done",
    "SUMMARY: <one or two sentences>",
    outLine(outFolder),
    // Each kind asked for says how it is handed back (unit S27).
    ...kinds.map((kind) => kind.report ?? unknownKindLine(kind.label)),
    // An artifact always (unit S22): whatever the task, something handed back shows the work.
    always,
    "If you cannot go on without the person, end with:",
    "SPOT: ask",
    "QUESTION: <what you need from them>",
    "If the Spot cannot be done, end with:",
    "SPOT: failed",
    "REASON: <why>",
  );
  return lines.join("\n");
}

export type AskPromptInput = {
  task: Pick<Task, "title" | "prompt" | "done">;
  senderName: string;
  /** Absolute paths of the task's attachments on this machine. */
  attachmentPaths: string[];
  /** The labels of the kinds The Definition of Done asks for, in its order (unit S27). */
  labels: string[];
  question: string;
};

export const askLead =
  "The person who received this Spot asks you about it. Answer them; change nothing.";

/**
 * The first message of "ask my agent" (design section 7): the task as it was sent, then the lead
 * and the question. Later questions are sent alone, into the same session.
 */
export function buildAskPrompt(input: AskPromptInput): string {
  const { task, senderName, attachmentPaths, labels, question } = input;
  return [
    ...taskLines(task, senderName, task.prompt, attachmentPaths, labels),
    askLead,
    "",
    question.trim(),
  ].join("\n");
}

/**
 * One line of a `SPOT: done` report that hands something back (unit S27): its word, as a kind's
 * sentence names it ("FILE", "LINK", an extension's own), and what follows the colon.
 */
export type ReportLine = { key: string; value: string };

export type Report =
  | { kind: "done"; summary: string; lines: ReportLine[] }
  | { kind: "ask"; question: string }
  | { kind: "failed"; reason: string }
  | { kind: "none" };

const spotLine = /^\s*SPOT:(.*)$/;
/** A report's field: a word in capitals (letters, digits, dashes), a colon, its value. */
const fieldLine = /^\s*([A-Z][A-Z0-9-]*):(.*)$/;
/** The fields that are Spot's own; any other is a line that hands something back. */
const OWN_FIELDS = new Set(["SPOT", "SUMMARY", "QUESTION", "REASON"]);

/** The index of the last `SPOT:` line, or -1. */
function lastSpotLine(lines: string[]): number {
  for (let i = lines.length - 1; i >= 0; i--) {
    if (spotLine.test(lines[i] ?? "")) return i;
  }
  return -1;
}

/**
 * The agent's words without its report: the last `SPOT:` line and the report's fields after it
 * (the lines parseReport reads) are taken out; words before and after them stay, a blank line
 * between. The report is Spot's to read; a run's screen shows what it says in other places (the
 * summary, the question, the reason). Text with no report is given back as is.
 */
export function withoutReport(text: string): string {
  const lines = text.split(/\r?\n/);
  const at = lastSpotLine(lines);
  if (at < 0) return text;
  const before = lines.slice(0, at).join("\n").trimEnd();
  const after = lines
    .slice(at + 1)
    .filter((line) => !fieldLine.test(line))
    .join("\n")
    .trim();
  return [before, after].filter((part) => part !== "").join("\n\n");
}

/**
 * Reads the last `SPOT:` line of the agent's final message and only the lines after it. Lines
 * after it that are not a field (a word in capitals and a colon) are ignored. A done report's
 * lines are every field but Spot's own, in order, with a value.
 */
export function parseReport(finalText: string): Report {
  const lines = finalText.split(/\r?\n/);
  const at = lastSpotLine(lines);
  if (at < 0) return { kind: "none" };

  const word = (spotLine.exec(lines[at] ?? "")?.[1] ?? "").trim().toLowerCase();
  const fields: ReportLine[] = [];
  for (const line of lines.slice(at + 1)) {
    const match = fieldLine.exec(line);
    if (!match) continue;
    const [, key = "", raw = ""] = match;
    const value = raw.trim();
    if (value === "") continue;
    fields.push({ key, value });
  }
  const first = (key: string) => fields.find((field) => field.key === key)?.value ?? "";

  switch (word) {
    case "done":
      return {
        kind: "done",
        summary: first("SUMMARY"),
        lines: fields.filter((field) => !OWN_FIELDS.has(field.key)),
      };
    case "ask":
      return { kind: "ask", question: first("QUESTION") };
    case "failed":
      return { kind: "failed", reason: first("REASON") };
    default:
      return { kind: "none" };
  }
}

/** The words a report line may begin with that are Spot's own: no kind may hand back on them. */
export const REPORT_FIELDS: readonly string[] = [...OWN_FIELDS];
