import { describe, expect, it } from "vitest";
import { anyArtifact, artifactHolds, checked, unheldKinds } from "./artifact.ts";
import { buildRunPrompt, emailLine, emailOf, parseReport } from "./report.ts";
import {
  AcceptBody,
  DefinitionOfDone,
  DoneByHandBody,
  ONE_ARTIFACT,
  Proof,
  ProofKind,
} from "./schemas.ts";

/*
 * Email, a new kind of artifact (unit S26): a statement that the email was sent, who it went to
 * (one line of 1 to 200 characters) and its subject (may be left out). It holds when the statement
 * is there; Spot does not check it.
 */

const email = (value: string, more: Partial<Proof> = {}): Proof => ({
  kind: "email",
  value,
  ok: true,
  ...more,
});

describe("the email kind (unit S26)", () => {
  it("can be asked for like the others; there is no message kind", () => {
    expect(ProofKind.options).toEqual(["pr-open", "pr-merged", "file", "link", "email"]);
    expect(DefinitionOfDone.parse({ text: "Dana knows.", proofs: ["email", "pr-open"] })).toEqual({
      text: "Dana knows.",
      proofs: ["email", "pr-open"],
    });
    expect(ProofKind.safeParse("message").success).toBe(false);
  });

  it("holds when who it went to is there: one line of 1 to 200 characters; it is not checked", () => {
    expect(artifactHolds(email("Dana <dana@shop.example.test>"))).toBe(true);
    expect(artifactHolds(email("Dana", { subject: "The staging outage" }))).toBe(true);
    expect(artifactHolds(email(""))).toBe(false);
    expect(artifactHolds(email("   "))).toBe(false);
    expect(artifactHolds(email("Dana\nMo"))).toBe(false);
    expect(artifactHolds(email("x".repeat(200)))).toBe(true);
    expect(artifactHolds(email("x".repeat(201)))).toBe(false);
    expect(artifactHolds(email("Dana", { ok: false }))).toBe(false);
    expect(checked("email")).toBe(false);
    expect(checked("link")).toBe(true);
    expect(anyArtifact([email("Dana")])).toBe(true);
    expect(unheldKinds(["email", "link"], [email("Dana")])).toEqual(["link"]);
  });

  it("reads an old proof as before, and keeps an email's subject", () => {
    expect(Proof.parse({ kind: "link", value: "https://x.example.test", ok: true })).toEqual({
      kind: "link",
      value: "https://x.example.test",
      ok: true,
    });
    expect(Proof.parse(email("Dana", { subject: "Outage" }))).toEqual({
      kind: "email",
      value: "Dana",
      ok: true,
      subject: "Outage",
    });
  });

  it("is handed back by hand with who it went to, and refused with no one", () => {
    expect(DoneByHandBody.parse({ summary: "Wrote to her.", email: { to: " Dana " } })).toEqual({
      summary: "Wrote to her.",
      email: { to: "Dana" },
    });
    expect(DoneByHandBody.safeParse({ email: { to: "" } }).success).toBe(false);
    expect(DoneByHandBody.safeParse({ email: { to: "Dana\nMo" } }).success).toBe(false);
    expect(DoneByHandBody.safeParse({ email: {} }).success).toBe(false);
    const both = DoneByHandBody.safeParse({
      link: "https://x.example.test",
      email: { to: "Dana" },
    });
    expect(both.success).toBe(false);
    expect(both.error?.issues[0]?.message).toBe(ONE_ARTIFACT);
    expect(DoneByHandBody.safeParse({}).success).toBe(false);
    expect(AcceptBody.parse({ email: { to: "Dana", subject: "Outage" } })).toEqual({
      email: { to: "Dana", subject: "Outage" },
    });
    expect(AcceptBody.parse({})).toEqual({});
    expect(AcceptBody.safeParse({ email: { to: "" } }).success).toBe(false);
    expect(AcceptBody.safeParse({ fileId: "f", email: { to: "Dana" } }).success).toBe(false);
  });

  it("is reported by an agent on one more line, in the form the others have", () => {
    const text = [
      "Sent Dana the note.",
      "SPOT: done",
      "SUMMARY: Told Dana what happened.",
      "EMAIL: Dana <dana@shop.example.test> | The staging outage on Tuesday",
      "EMAIL: mo@shop.example.test",
      "LINK: https://status.example.test/1",
    ].join("\n");
    expect(parseReport(text)).toEqual({
      kind: "done",
      summary: "Told Dana what happened.",
      prs: [],
      files: [],
      links: ["https://status.example.test/1"],
      emails: [
        { to: "Dana <dana@shop.example.test>", subject: "The staging outage on Tuesday" },
        { to: "mo@shop.example.test" },
      ],
    });
    expect(emailOf("Dana | ")).toEqual({ to: "Dana" });
    expect(emailOf(" Dana | Re: a | b ")).toEqual({ to: "Dana", subject: "Re: a | b" });
  });

  it("puts one sentence in the run prompt of a task that asks for an email, and none otherwise", () => {
    const prompt = (proofs: ProofKind[]) =>
      buildRunPrompt({
        task: { title: "Reply to Dana", done: { text: "Dana has an answer.", proofs } },
        senderName: "Ash",
        prompt: "",
        attachmentPaths: [],
        outFolder: "/out",
      });
    const asks = prompt(["email"]);
    expect(asks).toContain("- An email must be sent.");
    expect(asks.split("\n").filter((line) => line === emailLine)).toHaveLength(1);
    expect(emailLine).toBe(
      "This task asks for an email: once it is sent, say so with EMAIL: <who it went to> | <its subject> (the subject may be left out).",
    );
    expect(prompt(["link"])).not.toContain("EMAIL:");
  });
});
