import type { ProofKind, Task } from "./schemas.ts";

/*
 * What the agent is told, and how its last message is read (design section 7).
 */

export type RunPromptInput = {
  task: Pick<Task, "title" | "done">;
  senderName: string;
  /** The prompt as the receiver left it. */
  prompt: string;
  /** Absolute paths of the task's attachments on this machine. */
  attachmentPaths: string[];
  /** Where the agent puts files it hands back. */
  outFolder: string;
};

const proofLines: Record<ProofKind, string> = {
  "pr-open": "- A pull request must be open.",
  "pr-merged": "- A pull request must be merged.",
  file: "- A file must be handed back.",
  link: "- A link must be given.",
  email: "- An email must be sent.",
};

/**
 * The one sentence for a task that asks for an email (unit S26): the agent sends it, then says so
 * on one report line. Spot does not check it.
 */
export const emailLine =
  "This task asks for an email: once it is sent, say so with EMAIL: <who it went to> | <its subject> (the subject may be left out).";

/** The sentence that asks for an artifact whatever the task (unit S22). */
export const artifactLine = (outFolder: string): string =>
  `Whatever the task, hand back at least one artifact that shows the work, a link or a file: LINK: <address> (http or https), or FILE: <path> (put the files in ${outFolder}).`;

export const noPrompt = "No prompt was written. Work from the title and The Definition of Done.";

/** A task of my own may wait with no Definition of Done (unit S19); asking about it says so. */
export const noDone = "None is written yet.";

/** The task as the agent reads it: title, sender, prompt, The Definition of Done, attachments. */
function taskLines(
  task: Pick<Task, "title" | "done">,
  senderName: string,
  promptText: string,
  attachmentPaths: string[],
): string[] {
  const prompt = promptText.trim();
  const lines = [
    `# Task: ${task.title}`,
    `From ${senderName}, sent through Spot.`,
    "",
    prompt === "" ? noPrompt : prompt,
    "",
    "## The Definition of Done",
    task.done.text.trim() === "" ? noDone : task.done.text,
    ...task.done.proofs.map((kind) => proofLines[kind]),
    "",
  ];
  if (attachmentPaths.length > 0) {
    lines.push("## Attachments", ...attachmentPaths.map((path) => `- ${path}`), "");
  }
  return lines;
}

/** The run's first message. */
export function buildRunPrompt(input: RunPromptInput): string {
  const { task, senderName, attachmentPaths, outFolder } = input;
  const proofs = task.done.proofs;
  const lines = taskLines(task, senderName, input.prompt, attachmentPaths);
  lines.push(
    "## How to finish",
    "When The Definition of Done is met, end your last message with these lines:",
    "SPOT: done",
    "SUMMARY: <one or two sentences>",
  );
  if (proofs.includes("pr-open") || proofs.includes("pr-merged")) {
    lines.push("PR: <the pull request's address>");
  }
  if (proofs.includes("file")) {
    lines.push(`FILE: <path> (one line for each file handed back; put the files in ${outFolder})`);
  }
  if (proofs.includes("link")) lines.push("LINK: <address>");
  if (proofs.includes("email")) lines.push(emailLine);
  // An artifact always (unit S22): whatever the task, something handed back shows the work.
  lines.push(artifactLine(outFolder));
  lines.push(
    "If you cannot go on without the person, end with:",
    "SPOT: ask",
    "QUESTION: <what you need from them>",
    "If the task cannot be done, end with:",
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
  question: string;
};

export const askLead =
  "The person who received this task asks you about it. Answer them; change nothing.";

/**
 * The first message of "ask my agent" (design section 7): the task as it was sent, then the lead
 * and the question. Later questions are sent alone, into the same session.
 */
export function buildAskPrompt(input: AskPromptInput): string {
  const { task, senderName, attachmentPaths, question } = input;
  return [
    ...taskLines(task, senderName, task.prompt, attachmentPaths),
    askLead,
    "",
    question.trim(),
  ].join("\n");
}

/** An email the report says was sent (unit S26): `EMAIL: <who it went to> | <its subject>`. */
export type ReportedEmail = { to: string; subject?: string };

export type Report =
  | {
      kind: "done";
      summary: string;
      prs: string[];
      files: string[];
      links: string[];
      emails: ReportedEmail[];
    }
  | { kind: "ask"; question: string }
  | { kind: "failed"; reason: string }
  | { kind: "none" };

const spotLine = /^\s*SPOT:(.*)$/;
const fieldLine = /^\s*(SUMMARY|PR|FILE|LINK|EMAIL|QUESTION|REASON):(.*)$/;

/** An `EMAIL:` line's value: who it went to, then after the first "|" its subject. */
export function emailOf(value: string): ReportedEmail {
  const bar = value.indexOf("|");
  if (bar < 0) return { to: value.trim() };
  const to = value.slice(0, bar).trim();
  const subject = value.slice(bar + 1).trim();
  return subject === "" ? { to } : { to, subject };
}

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
 * after it that are not one of the report's fields are ignored.
 */
export function parseReport(finalText: string): Report {
  const lines = finalText.split(/\r?\n/);
  const at = lastSpotLine(lines);
  if (at < 0) return { kind: "none" };

  const word = (spotLine.exec(lines[at] ?? "")?.[1] ?? "").trim().toLowerCase();
  const fields = new Map<string, string[]>();
  for (const line of lines.slice(at + 1)) {
    const match = fieldLine.exec(line);
    if (!match) continue;
    const [, key = "", raw = ""] = match;
    const value = raw.trim();
    if (value === "") continue;
    fields.set(key, [...(fields.get(key) ?? []), value]);
  }
  const first = (key: string) => fields.get(key)?.[0] ?? "";
  const all = (key: string) => fields.get(key) ?? [];

  switch (word) {
    case "done":
      return {
        kind: "done",
        summary: first("SUMMARY"),
        prs: all("PR"),
        files: all("FILE"),
        links: all("LINK"),
        emails: all("EMAIL").map(emailOf),
      };
    case "ask":
      return { kind: "ask", question: first("QUESTION") };
    case "failed":
      return { kind: "failed", reason: first("REASON") };
    default:
      return { kind: "none" };
  }
}
