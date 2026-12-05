import { describe, expect, it } from "vitest";
import {
  askLead,
  buildAskPrompt,
  buildRunPrompt,
  parseReport,
  SPOT_IS,
  unknownKindLine,
  withoutReport,
} from "./report.ts";

// The sentences a desk's kinds give (unit S27): here as Spot's own and the GitHub extension's say them.
const PR_OPEN = {
  label: "Pull request · open",
  report:
    "This Spot asks for an open pull request: once it is open, give its address on a line PR: <the pull request's address>.",
};
const FILE = {
  label: "File",
  report: "This Spot asks for a file: hand each one back on a line of its own, FILE: <its path>.",
};
const ALWAYS =
  "Whatever the Spot, hand back at least one artifact that shows the work, a link or a file: LINK: <address> (http or https), or FILE: <path>.";

describe("what Spot writes to the agent (unit S33: a Spot, never a task)", () => {
  // The sender's own words may say anything, "task" too: they are given as written.
  const prompt = "Fix the task runner's flaky test.\n\n  Keep the old TASKS table; see task #12.";
  const title = "Retry the nightly task";
  const doneText = "The task passes 50 runs in a row.";
  const sent = {
    task: { title, done: { text: doneText, proofs: ["file", "acme:ticket"] } },
    senderName: "Bob",
    prompt,
    attachmentPaths: ["/home/b/.spot/tasks/t1/in/trace.txt"],
    outFolder: "/home/b/.spot/tasks/t1/out",
    kinds: [FILE, { label: "Ticket", report: null }],
    always: ALWAYS,
  };
  const ours = (text: string) =>
    text
      .replace(prompt, "")
      .replace(title, "")
      .replace(doneText, "")
      .replace(/\/tasks\//g, "/");

  it("calls it a Spot, and says once, near its start, what a Spot is", () => {
    const text = buildRunPrompt(sent);
    const lines = text.split("\n");
    expect(lines[0]).toBe(`# Spot: ${title}`);
    expect(lines[1]).toBe(`From Bob, sent through Spot. ${SPOT_IS}`);
    expect(SPOT_IS).toBe("A Spot is a piece of work one person sends another.");
    expect(text.split(SPOT_IS)).toHaveLength(2);
    expect(text).toContain("If the Spot cannot be done, end with:");
    expect(text).toContain(unknownKindLine("Ticket"));
    expect(unknownKindLine("Ticket")).toBe(
      "This Spot also asks for Ticket, which this desk cannot check: hand back what you can.",
    );
  });

  it("leaves the sender's words as they were, and says task nowhere else", () => {
    const text = buildRunPrompt(sent);
    expect(text).toContain(`\n\n${prompt}\n\n## The Definition of Done\n${doneText}\n`);
    expect(ours(text)).not.toMatch(/\btasks?\b/i);
    const asked = buildAskPrompt({
      task: { title, prompt, done: sent.task.done },
      senderName: "Bob",
      attachmentPaths: [],
      labels: ["File"],
      question: "What does the task want?",
    });
    expect(asked.split(SPOT_IS)).toHaveLength(2);
    expect(asked).toContain(`\n\n${prompt}\n\n`);
    expect(asked.endsWith("What does the task want?")).toBe(true);
    expect(ours(asked.replace("What does the task want?", ""))).not.toMatch(/\btasks?\b/i);
  });
});

describe("buildRunPrompt", () => {
  it("writes the whole first message for an empty prompt, two kinds and two attachments", () => {
    const text = buildRunPrompt({
      task: {
        title: "Fix the flaky checkout test",
        done: {
          text: "The checkout test passes 50 runs in a row.",
          proofs: ["github:pr-open", "file"],
        },
      },
      senderName: "BobBobber",
      prompt: "  \n ",
      attachmentPaths: [
        "/home/b/.spot/tasks/t1/in/trace.txt",
        "/home/b/.spot/tasks/t1/in/load.csv",
      ],
      outFolder: "/home/b/.spot/tasks/t1/out",
      kinds: [PR_OPEN, FILE],
      always: ALWAYS,
    });
    expect(text).toBe(
      [
        "# Spot: Fix the flaky checkout test",
        "From BobBobber, sent through Spot. A Spot is a piece of work one person sends another.",
        "",
        "No prompt was written. Work from the title and The Definition of Done.",
        "",
        "## The Definition of Done",
        "The checkout test passes 50 runs in a row.",
        "- Artifact asked for: Pull request · open",
        "- Artifact asked for: File",
        "",
        "## Attachments",
        "- /home/b/.spot/tasks/t1/in/trace.txt",
        "- /home/b/.spot/tasks/t1/in/load.csv",
        "",
        "## How to finish",
        "When The Definition of Done is met, end your last message with these lines:",
        "SPOT: done",
        "SUMMARY: <one or two sentences>",
        "Put any file you hand back in /home/b/.spot/tasks/t1/out. Spot keeps each file handed back under Artifacts.",
        PR_OPEN.report,
        FILE.report,
        ALWAYS,
        "If you cannot go on without the person, end with:",
        "SPOT: ask",
        "QUESTION: <what you need from them>",
        "If the Spot cannot be done, end with:",
        "SPOT: failed",
        "REASON: <why>",
      ].join("\n"),
    );
  });

  it("keeps a written prompt and leaves out attachments when there are none", () => {
    const text = buildRunPrompt({
      task: { title: "Docs", done: { text: "The page is up.", proofs: ["file"] } },
      senderName: "Lady Allady",
      prompt: "Write the export docs.",
      attachmentPaths: [],
      outFolder: "/out",
      kinds: [FILE],
      always: ALWAYS,
    });
    expect(text).toContain("\n\nWrite the export docs.\n\n## The Definition of Done\n");
    expect(text).toContain("The page is up.\n- Artifact asked for: File\n\n## How to finish");
    expect(text).not.toContain("## Attachments");
  });

  it("asks for an artifact whatever the task, in the sentence it is given (unit S22)", () => {
    const text = buildRunPrompt({
      task: { title: "Reply to Dana", done: { text: "Dana has an answer.", proofs: [] } },
      senderName: "Bob",
      prompt: "",
      attachmentPaths: [],
      outFolder: "/out",
      kinds: [],
      always: ALWAYS,
    });
    expect(text).toContain(
      `SUMMARY: <one or two sentences>\nPut any file you hand back in /out. Spot keeps each file handed back under Artifacts.\n${ALWAYS}\nIf you cannot go on`,
    );
    expect(text.match(/artifact/g)).toHaveLength(1);
  });
});

describe("parseReport", () => {
  it("reads done with every kind of line", () => {
    const text = [
      "I added the limiter and its tests.",
      "",
      "SPOT: done",
      "SUMMARY: Added a 60-a-minute limit to every /feed route.",
      "PR: https://github.com/acme/feed/pull/12",
      "FILE: /home/b/out/report.md",
      "FILE: /home/b/out/load.csv",
      "LINK: https://ci.example.com/run/9",
    ].join("\n");
    expect(parseReport(text)).toEqual({
      kind: "done",
      summary: "Added a 60-a-minute limit to every /feed route.",
      lines: [
        { key: "PR", value: "https://github.com/acme/feed/pull/12" },
        { key: "FILE", value: "/home/b/out/report.md" },
        { key: "FILE", value: "/home/b/out/load.csv" },
        { key: "LINK", value: "https://ci.example.com/run/9" },
      ],
    });
  });

  it("reads done with nothing but the word", () => {
    expect(parseReport("SPOT: done")).toEqual({
      kind: "done",
      summary: "",
      lines: [],
    });
  });

  it("reads ask", () => {
    expect(parseReport("Which one?\r\n  SPOT: ask\r\nQUESTION: May I add a fake timer?")).toEqual({
      kind: "ask",
      question: "May I add a fake timer?",
    });
  });

  it("reads failed", () => {
    expect(parseReport("SPOT: failed\nREASON: The repository is archived.")).toEqual({
      kind: "failed",
      reason: "The repository is archived.",
    });
  });

  it("gives none without a SPOT line, or with a word it does not know", () => {
    expect(parseReport("I am done.\nSUMMARY: all good")).toEqual({ kind: "none" });
    expect(parseReport("")).toEqual({ kind: "none" });
    expect(parseReport("SPOT: finished\nSUMMARY: all good")).toEqual({ kind: "none" });
  });

  it("reads the last of two SPOT lines and only the lines after it", () => {
    const text = [
      "SPOT: ask",
      "QUESTION: Shall I go on?",
      "PR: https://example.com/old",
      "You said yes, so:",
      "SPOT: done",
      "SUMMARY: Went on.",
    ].join("\n");
    expect(parseReport(text)).toEqual({
      kind: "done",
      summary: "Went on.",
      lines: [],
    });
  });

  it("ignores text after the report", () => {
    const text = [
      "SPOT: failed",
      "REASON: No access to the bucket.",
      "",
      "Let me know if you want me to try another way.",
      "Thanks!",
    ].join("\n");
    expect(parseReport(text)).toEqual({ kind: "failed", reason: "No access to the bucket." });
  });
});

describe("buildAskPrompt", () => {
  it("gives the task as it was sent, then the lead and the question", () => {
    const text = buildAskPrompt({
      task: {
        title: "Fix the flaky checkout test",
        prompt: "Find why it fails.",
        done: { text: "It passes 50 runs in a row.", proofs: ["github:pr-open"] },
      },
      senderName: "BobBobber",
      attachmentPaths: ["/home/b/.spot/tasks/t1/in/trace.txt"],
      labels: ["Pull request · open"],
      question: "  Which test file is it?\n",
    });
    expect(text).toBe(
      [
        "# Spot: Fix the flaky checkout test",
        "From BobBobber, sent through Spot. A Spot is a piece of work one person sends another.",
        "",
        "Find why it fails.",
        "",
        "## The Definition of Done",
        "It passes 50 runs in a row.",
        "- Artifact asked for: Pull request · open",
        "",
        "## Attachments",
        "- /home/b/.spot/tasks/t1/in/trace.txt",
        "",
        "The person who received this Spot asks you about it. Answer them; change nothing.",
        "",
        "Which test file is it?",
      ].join("\n"),
    );
    expect(askLead).toBe(
      "The person who received this Spot asks you about it. Answer them; change nothing.",
    );
  });

  it("says when no prompt was written, and leaves out attachments when there are none", () => {
    const text = buildAskPrompt({
      task: { title: "Docs", prompt: "", done: { text: "The page is up.", proofs: [] } },
      senderName: "Lady Allady",
      attachmentPaths: [],
      labels: [],
      question: "Where are the docs?",
    });
    expect(text).toContain("No prompt was written.");
    expect(text).not.toContain("## Attachments");
    expect(text.endsWith(`${askLead}\n\nWhere are the docs?`)).toBe(true);
  });

  it("says when no Definition of Done is written yet (a task of my own, unit S19)", () => {
    const text = buildAskPrompt({
      task: { title: "Reply to Dana", prompt: "", done: { text: "", proofs: [] } },
      senderName: "Ash",
      attachmentPaths: [],
      labels: [],
      question: "What would you check?",
    });
    expect(text).toContain("## The Definition of Done\nNone is written yet.\n");
  });
});

describe("withoutReport", () => {
  // Added by the review by use (unit S9): the report is for Spot, and a run's screen shows what it
  // says elsewhere (the summary, the question, the reason), so the log shows the words before it.
  it("keeps the words before the last SPOT: line and drops the report", () => {
    const text = [
      "I wrote hello.sh and ran it.",
      "",
      "SPOT: done",
      "SUMMARY: Wrote hello.sh.",
      "FILE: /tmp/out/hello.sh",
    ].join("\n");
    expect(withoutReport(text)).toBe("I wrote hello.sh and ran it.");
    expect(parseReport(text)).toMatchObject({
      kind: "done",
      lines: [{ key: "FILE", value: "/tmp/out/hello.sh" }],
    });
  });

  it("keeps words the agent wrote after its report, as parseReport ignores them", () => {
    // Seen with Claude Code: a question to the person after the FILE: lines.
    const text = [
      "It prints hello.",
      "",
      "SPOT: done",
      "SUMMARY: hello.sh prints hello.",
      "FILE: /repo/hello.sh",
      "FILE: /out/hello.sh",
      "",
      "The file is not committed. Say if you want a commit.",
    ].join("\n");
    expect(withoutReport(text)).toBe(
      "It prints hello.\n\nThe file is not committed. Say if you want a commit.",
    );
  });

  it("drops only the last report, as parseReport reads only the last", () => {
    const text = [
      "SPOT: ask",
      "QUESTION: Which?",
      "Then I went on.",
      "  SPOT: failed",
      "REASON: No.",
    ];
    expect(withoutReport(text.join("\n"))).toBe("SPOT: ask\nQUESTION: Which?\nThen I went on.");
  });

  it("gives nothing for a report alone, and the text as it is when there is no report", () => {
    expect(withoutReport("SPOT: done\nSUMMARY: Done.")).toBe("");
    expect(withoutReport("Reading the tests first.\n")).toBe("Reading the tests first.\n");
    expect(withoutReport("The word SPOT: in a sentence stays.")).toBe(
      "The word SPOT: in a sentence stays.",
    );
  });
});
