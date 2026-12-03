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
};

export const noPrompt = "No prompt was written. Work from the title and The Definition of Done.";

/** The run's first message. */
export function buildRunPrompt(input: RunPromptInput): string {
  const { task, senderName, attachmentPaths, outFolder } = input;
  const proofs = task.done.proofs;
  const prompt = input.prompt.trim();
  const lines = [
    `# Task: ${task.title}`,
    `From ${senderName}, sent through Spot.`,
    "",
    prompt === "" ? noPrompt : prompt,
    "",
    "## The Definition of Done",
    task.done.text,
    ...proofs.map((kind) => proofLines[kind]),
    "",
  ];
  if (attachmentPaths.length > 0) {
    lines.push("## Attachments", ...attachmentPaths.map((path) => `- ${path}`), "");
  }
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

export type Report =
  | { kind: "done"; summary: string; prs: string[]; files: string[]; links: string[] }
  | { kind: "ask"; question: string }
  | { kind: "failed"; reason: string }
  | { kind: "none" };

const spotLine = /^\s*SPOT:(.*)$/;
const fieldLine = /^\s*(SUMMARY|PR|FILE|LINK|QUESTION|REASON):(.*)$/;

/**
 * Reads the last `SPOT:` line of the agent's final message and only the lines after it. Lines
 * after it that are not one of the report's fields are ignored.
 */
export function parseReport(finalText: string): Report {
  const lines = finalText.split(/\r?\n/);
  let at = -1;
  for (let i = lines.length - 1; i >= 0; i--) {
    if (spotLine.test(lines[i] ?? "")) {
      at = i;
      break;
    }
  }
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
      };
    case "ask":
      return { kind: "ask", question: first("QUESTION") };
    case "failed":
      return { kind: "failed", reason: first("REASON") };
    default:
      return { kind: "none" };
  }
}
