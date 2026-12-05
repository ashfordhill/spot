import { describe, expect, it } from "vitest";
import {
  anyArtifact,
  artifactHolds,
  checkedProof,
  formHolds,
  kindExtension,
  kindLabel,
  unheldKinds,
} from "./artifact.ts";
import { OLD_KINDS, readOldNamed } from "./old-kinds.ts";
import { buildRunPrompt, parseReport, REPORT_FIELDS } from "./report.ts";
import {
  AcceptBody,
  DefinitionOfDone,
  DoneByHandBody,
  HubDoneByHandBody,
  ONE_ARTIFACT,
  Proof,
  ProofKind,
  Task,
} from "./schemas.ts";

/*
 * The kinds of artifact are not a fixed list (unit S27): core knows none of them by name. A kind is
 * `name` (Spot's own) or `extension:name`; whether an artifact holds is what the desk's check said
 * (`ok`), handed back as its `ask` says. What was kept before S27 is read by one table.
 */

const proof = (more: Partial<Proof>): Proof => ({ kind: "x", value: "", ok: true, ...more });

describe("a kind of artifact (unit S27)", () => {
  it("is name or extension:name, in lowercase letters, digits and dashes", () => {
    for (const good of ["file", "email", "github:pr-merged", "my-ext:a-1"]) {
      expect(ProofKind.parse(good)).toBe(good);
    }
    for (const bad of ["", "File", "a:b:c", "a b", ":x", "x:", "github/pr"]) {
      expect(ProofKind.safeParse(bad).success).toBe(false);
    }
    expect(kindExtension("github:pr-open")).toBe("github");
    expect(kindExtension("file")).toBeNull();
  });

  it("reads the old pull request kinds as the GitHub extension's, with their labels", () => {
    expect(ProofKind.parse("pr-open")).toBe("github:pr-open");
    expect(ProofKind.parse("pr-merged")).toBe("github:pr-merged");
    expect(DefinitionOfDone.parse({ text: "Merged.", proofs: ["pr-merged", "file"] })).toEqual({
      text: "Merged.",
      proofs: ["github:pr-merged", "file"],
      labels: { "github:pr-merged": "Pull request · merged" },
    });
    expect(Object.keys(OLD_KINDS)).toEqual(["pr-open", "pr-merged"]);
    // A Definition of Done of today is read as it is.
    const now = { text: "x", proofs: ["file"], labels: { file: "File" } };
    expect(DefinitionOfDone.parse(now)).toEqual(now);
    const twice = DefinitionOfDone.safeParse({ text: "x", proofs: ["file", "file"] });
    expect(twice.success).toBe(false);
    // A person reads it (unit S29's review): "artifact", never "proof".
    expect(twice.error?.issues.map((issue) => issue.message)).toEqual([
      "Each artifact may be asked for once.",
    ]);
  });

  it("reads an old artifact with what it was handed back as, whether it was checked, its label", () => {
    expect(
      Proof.parse({ kind: "pr-open", value: "https://x.example.test/pull/1", ok: true }),
    ).toEqual({
      kind: "github:pr-open",
      value: "https://x.example.test/pull/1",
      ok: true,
      ask: "link",
      checked: true,
      label: "Pull request · open",
    });
    expect(Proof.parse({ kind: "file", value: "f1", ok: true, name: "a.md" })).toMatchObject({
      ask: "file",
      checked: true,
      name: "a.md",
    });
    // An email kept with its subject apart is one line now; nobody checked it.
    expect(Proof.parse({ kind: "email", value: "Dana", ok: true, subject: "Outage" })).toEqual({
      kind: "email",
      value: "Dana | Outage",
      ok: true,
      ask: "text",
      checked: false,
    });
    // One of today is read as it is.
    const today = { kind: "a:b", value: "t", ok: false, ask: "text", checked: false, note: "n" };
    expect(Proof.parse(today)).toEqual(today);
  });

  it("reads a task kept before with the new ids, everywhere they are", () => {
    const task = Task.parse({
      id: "t",
      from: "a",
      to: "b",
      title: "T",
      prompt: "",
      done: { text: "x", proofs: ["pr-open"] },
      files: [],
      status: "done",
      needs: null,
      runPrompt: null,
      result: {
        summary: "s",
        proofs: [{ kind: "pr-open", value: "https://x.example.test/pull/2", ok: true }],
        costUsd: null,
        model: null,
        startedAt: "2026-12-01T00:00:00.000Z",
        endedAt: "2026-12-01T00:00:00.000Z",
      },
      costUsd: null,
      events: [],
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    });
    expect(task.done.proofs).toEqual(["github:pr-open"]);
    expect(task.result?.proofs[0]?.kind).toBe("github:pr-open");
  });

  it("reads what an old run's report named as the report's lines", () => {
    expect(
      readOldNamed({
        prs: ["https://x.example.test/pull/1"],
        files: ["a.md"],
        links: ["https://x.example.test"],
        emails: [{ to: "Dana", subject: "Hi" }, { to: "Mo" }],
      }),
    ).toEqual([
      { key: "PR", value: "https://x.example.test/pull/1" },
      { key: "FILE", value: "a.md" },
      { key: "LINK", value: "https://x.example.test" },
      { key: "EMAIL", value: "Dana | Hi" },
      { key: "EMAIL", value: "Mo" },
    ]);
    expect(readOldNamed(null)).toBeNull();
    expect(readOldNamed([{ key: "X", value: "y" }])).toEqual([{ key: "X", value: "y" }]);
  });
});

describe("an artifact holds", () => {
  it("when its check said so and it is there in the form its ask names", () => {
    expect(formHolds("link", "https://x.example.test/a")).toBe(true);
    expect(formHolds("link", "#12")).toBe(false);
    expect(formHolds("file", "f1")).toBe(true);
    expect(formHolds("file", " ")).toBe(false);
    expect(formHolds("text", "Dana | Outage")).toBe(true);
    expect(formHolds("text", "Dana\nMo")).toBe(false);
    expect(formHolds("text", "x".repeat(500))).toBe(true);
    expect(formHolds("text", "x".repeat(501))).toBe(false);
    expect(artifactHolds(proof({ ask: "text", value: "Dana" }))).toBe(true);
    expect(artifactHolds(proof({ ask: "text", value: "Dana", ok: false }))).toBe(false);
    // An artifact that says nothing of its form is an address.
    expect(artifactHolds(proof({ value: "https://x.example.test" }))).toBe(true);
    expect(artifactHolds(proof({ value: "none" }))).toBe(false);
  });

  it("is not checked when its kind has no check, or this desk lacks it", () => {
    expect(checkedProof(proof({ checked: false }))).toBe(false);
    expect(checkedProof(proof({}))).toBe(true);
    expect(anyArtifact([proof({ ask: "text", value: "Dana", checked: false })])).toBe(true);
    expect(unheldKinds(["a", "b:c"], [proof({ kind: "a", ask: "text", value: "x" })])).toEqual([
      "b:c",
    ]);
  });

  it("is said by its label: the desk's, the artifact's, the task's, else its id", () => {
    expect(kindLabel("b:c", undefined, null, "From the task")).toBe("From the task");
    expect(kindLabel("b:c", "The desk's", "The artifact's")).toBe("The desk's");
    expect(kindLabel("b:c")).toBe("b:c");
  });
});

describe("what is handed back by hand", () => {
  it("is one of a link, a file or a line of text at the desk", () => {
    expect(DoneByHandBody.parse({ summary: "Wrote to her.", text: " Dana " })).toEqual({
      summary: "Wrote to her.",
      text: "Dana",
    });
    expect(DoneByHandBody.safeParse({ text: "" }).success).toBe(false);
    expect(DoneByHandBody.safeParse({ text: "Dana\nMo" }).success).toBe(false);
    const both = DoneByHandBody.safeParse({ link: "https://x.example.test", text: "Dana" });
    expect(both.success).toBe(false);
    expect(both.error?.issues[0]?.message).toBe(ONE_ARTIFACT);
    expect(DoneByHandBody.safeParse({}).success).toBe(false);
    expect(AcceptBody.parse({ text: "Dana | Outage" })).toEqual({ text: "Dana | Outage" });
    expect(AcceptBody.parse({})).toEqual({});
    expect(AcceptBody.safeParse({ fileId: "f", text: "Dana" }).success).toBe(false);
  });

  it("is the artifact itself at the hub, of any kind", () => {
    const artifact = { kind: "x:y", value: "Dana", ok: true, ask: "text", checked: false };
    expect(HubDoneByHandBody.parse({ artifact })).toEqual({ summary: "", artifact });
    expect(HubDoneByHandBody.safeParse({ link: "https://x.example.test" }).success).toBe(false);
  });
});

describe("the agent's report and the run prompt know no kind", () => {
  it("reads every line in capitals after SPOT: done, but Spot's own, in order", () => {
    const text = [
      "Sent Dana the note.",
      "SPOT: done",
      "SUMMARY: Told Dana what happened.",
      "EMAIL: Dana <dana@shop.example.test> | The staging outage",
      "PR: https://x.example.test/pull/7",
      "ANY-KIND2: what it says",
      "Not a field: words",
      "LINK:",
    ].join("\n");
    expect(parseReport(text)).toEqual({
      kind: "done",
      summary: "Told Dana what happened.",
      lines: [
        { key: "EMAIL", value: "Dana <dana@shop.example.test> | The staging outage" },
        { key: "PR", value: "https://x.example.test/pull/7" },
        { key: "ANY-KIND2", value: "what it says" },
      ],
    });
    expect(REPORT_FIELDS).toEqual(["SPOT", "SUMMARY", "QUESTION", "REASON"]);
  });

  it("puts each kind asked for by its label, its sentence, and the sentence for any artifact", () => {
    const prompt = buildRunPrompt({
      task: { title: "Reply to Dana", done: { text: "Dana has an answer.", proofs: ["a", "x:b"] } },
      senderName: "Ash",
      prompt: "",
      attachmentPaths: [],
      outFolder: "/out",
      kinds: [
        { label: "Email", report: "Say who it went to with EMAIL: <who>." },
        { label: "Pull request · merged", report: null },
      ],
      always: "Whatever the Spot, hand something back.",
    });
    const lines = prompt.split("\n");
    expect(lines).toContain("- Artifact asked for: Email");
    expect(lines).toContain("- Artifact asked for: Pull request · merged");
    expect(lines).toContain(
      "Put any file you hand back in /out. Spot keeps each file handed back under Artifacts.",
    );
    expect(lines).toContain("Say who it went to with EMAIL: <who>.");
    expect(lines).toContain(
      "This Spot also asks for Pull request · merged, which this desk cannot check: hand back what you can.",
    );
    expect(lines.indexOf("Whatever the Spot, hand something back.")).toBe(
      lines.indexOf("If you cannot go on without the person, end with:") - 1,
    );
  });
});
