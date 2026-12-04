import { describe, expect, it } from "vitest";
import {
  DoneByHandBody,
  FinishBody,
  Handled,
  NoteBody,
  PluginInfo,
  PluginManifest,
  Run,
  SendBody,
  TaskResult,
  Usage,
} from "./schemas.ts";

describe("a plugin's manifest", () => {
  const good = { id: "tally", name: "Tally", version: "0.1.0" };

  it("takes the example of the design, and icon, view and main may be left out", () => {
    const example = { ...good, icon: "icon.svg", view: "view/index.html", main: "main.js" };
    expect(PluginManifest.parse(example)).toEqual(example);
    expect(PluginManifest.parse(good)).toEqual(good);
  });

  it("wants an id of lowercase letters, digits and dashes, a name and a version", () => {
    for (const id of ["Tally", "tal ly", "tally_2", "", "tälly"]) {
      expect(PluginManifest.safeParse({ ...good, id }).success, id).toBe(false);
    }
    expect(PluginManifest.safeParse({ ...good, id: "my-plugin-2" }).success).toBe(true);
    expect(PluginManifest.safeParse({ ...good, name: " " }).success).toBe(false);
    expect(PluginManifest.safeParse({ id: "tally", name: "Tally" }).success).toBe(false);
  });

  it("refuses a file that is not named from the plugin's own folder", () => {
    for (const view of ["/etc/passwd", "../other/index.html", "view/../../x", "C:/x", "a\\b"]) {
      expect(PluginManifest.safeParse({ ...good, view }).success, view).toBe(false);
    }
    expect(PluginManifest.safeParse({ ...good, view: "./view/index.html" }).success).toBe(true);
  });

  it("gives PluginInfo the same ids", () => {
    const info = { ...good, path: "/p", enabled: true, icon: null, view: null, error: null };
    expect(PluginInfo.parse(info)).toEqual(info);
    expect(PluginInfo.safeParse({ ...info, id: "Tally" }).success).toBe(false);
  });
});

describe("what a run measures, kept before and after unit S12", () => {
  const run = {
    id: "run-1",
    taskId: "task-1",
    title: "Add the health endpoint",
    from: "bob",
    folder: "/work",
    agent: "claude-code",
    model: null,
    permission: "edits",
    state: "done",
    question: null,
    denied: [],
    proofs: [],
    summary: "Added it.",
    error: null,
    costUsd: 0.06,
    startedAt: "2026-12-03T14:00:00.000Z",
    endedAt: "2026-12-03T14:05:00.000Z",
  };

  it("an old run reads with no usage", () => {
    expect(Run.parse(run).usage).toEqual({
      workMs: 0,
      turns: 0,
      tokensIn: null,
      tokensOut: null,
    });
    const usage = { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 };
    expect(Run.parse({ ...run, usage }).usage).toEqual(usage);
  });

  it("usage is whole numbers, none below zero; the tokens may be null", () => {
    const usage = { workMs: 1, turns: 1, tokensIn: null, tokensOut: null };
    expect(Usage.safeParse(usage).success).toBe(true);
    expect(Usage.safeParse({ ...usage, workMs: -1 }).success).toBe(false);
    expect(Usage.safeParse({ ...usage, turns: 1.5 }).success).toBe(false);
    expect(Usage.safeParse({ ...usage, tokensIn: -3 }).success).toBe(false);
  });

  it("an old result reads with no usage, agent and note; the times are the store's to fill", () => {
    const old = { summary: "Added it.", proofs: [], costUsd: 0.06, model: "opus" };
    const times = { startedAt: run.startedAt, endedAt: run.endedAt };
    expect(TaskResult.parse({ ...old, ...times })).toEqual({
      ...old,
      ...times,
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      agent: "",
      note: "",
      inputs: [],
      inputsCut: false,
      // Not done by hand (unit S19).
      byHand: false,
    });
  });

  it("a finish may leave out the usage, the agent and the times", () => {
    expect(FinishBody.parse({ outcome: "stopped" })).toEqual({
      outcome: "stopped",
      summary: "",
      proofs: [],
      costUsd: null,
      model: null,
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      agent: "",
      startedAt: null,
      endedAt: null,
      inputs: [],
      inputsCut: false,
    });
  });

  it("a note is one line of 200 characters at most, trimmed; it may be empty", () => {
    expect(NoteBody.parse({ note: "  Notes are in the file.  " })).toEqual({
      note: "Notes are in the file.",
    });
    expect(NoteBody.parse({ note: "" })).toEqual({ note: "" });
    expect(NoteBody.safeParse({ note: "x".repeat(200) }).success).toBe(true);
    expect(NoteBody.safeParse({ note: "x".repeat(201) }).success).toBe(false);
    for (const parted of [
      "one\ntwo",
      "one\r\ntwo",
      "one\u2028two",
      "one\u2029two",
      "one\u0085two",
    ]) {
      expect(NoteBody.safeParse({ note: parted }).success, JSON.stringify(parted)).toBe(false);
    }
    expect(NoteBody.safeParse({ note: "one\ttab, two words" }).success).toBe(true);
    expect(NoteBody.safeParse({}).success).toBe(false);
  });
});

describe("unit S19: a task of my own and done by hand", () => {
  it("a send may leave out The Definition of Done (the hub decides whether it may)", () => {
    expect(SendBody.parse({ to: "me", title: "Reply to Dana" })).toEqual({
      to: "me",
      title: "Reply to Dana",
      prompt: "",
      done: { text: "", proofs: [] },
      fileIds: [],
      review: false,
    });
  });

  it("done by hand takes a summary and exactly one of a link and a file", () => {
    const link = "https://git.example.test/shop-web/pull/482";
    expect(DoneByHandBody.parse({ link })).toEqual({ summary: "", link });
    expect(DoneByHandBody.parse({ summary: "  Merged.  ", fileId: "file-1" })).toEqual({
      summary: "Merged.",
      fileId: "file-1",
    });
    expect(DoneByHandBody.safeParse({ summary: "Merged." }).success).toBe(false);
    expect(DoneByHandBody.safeParse({ link, fileId: "file-1" }).success).toBe(false);
    expect(DoneByHandBody.safeParse({ link, summary: "x".repeat(2001) }).success).toBe(false);
  });

  it("a link is a well-formed http or https address", () => {
    for (const good of [
      "https://git.example.test/shop-web/pull/482",
      "http://localhost:3000/build/7",
      "http://10.0.0.5/report",
    ]) {
      expect(DoneByHandBody.safeParse({ link: good }).success, good).toBe(true);
    }
    for (const bad of [
      "git.example.test/pull/1",
      "ftp://example.com/x",
      "https://",
      "javascript:alert(1)",
      "http://exa mple.com",
    ]) {
      expect(DoneByHandBody.safeParse({ link: bad }).success, bad).toBe(false);
    }
  });

  it("a record kept before reads with no summary and no artifact", () => {
    const old = {
      taskId: "task-1",
      title: "Clean up the old flags",
      from: "person-bob",
      what: "sent-back",
      to: null,
      reason: "Not mine.",
      at: "2026-12-03T14:00:00.000Z",
    };
    expect(Handled.parse(old)).toEqual({ ...old, summary: null, artifact: null });
  });
});
