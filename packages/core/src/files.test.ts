import { describe, expect, it } from "vitest";
import { artifactFiles, heldFile } from "./artifact.ts";
import { noUsage, type Proof, type Run, type Task, type TaskResult } from "./schemas.ts";

/*
 * The Artifacts screen (unit S31): every file handed back as an artifact in a task I can read, as
 * its sender or as one who worked on it, newest first; who made it, with the agent's name; what is
 * known of an older file.
 */

const ME = "person-me";
const BOB = "person-bob";
const CLEO = "person-cleo";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 4, 9, minute)).toISOString();

const file = (id: string, more: Partial<Proof> = {}): Proof => ({
  kind: "file",
  value: id,
  ok: true,
  ask: "file",
  name: `${id}.md`,
  ...more,
});

const result = (proofs: Proof[], more: Partial<TaskResult> = {}): TaskResult => ({
  summary: "Done.",
  proofs,
  costUsd: null,
  model: null,
  usage: noUsage(),
  agent: "Claude Code",
  startedAt: at(1),
  endedAt: at(10),
  note: "",
  inputs: [],
  inputsCut: false,
  byHand: false,
  ...more,
});

let made = 0;
const task = (more: Partial<Task> = {}): Task => {
  made += 1;
  return {
    id: `t-${made}`,
    from: BOB,
    to: ME,
    title: `Task ${made}`,
    prompt: "",
    done: { text: "It is done.", proofs: ["file"] },
    files: [],
    status: "done",
    needs: null,
    runPrompt: null,
    result: null,
    costUsd: null,
    events: [],
    via: [],
    review: false,
    createdAt: at(0),
    updatedAt: at(0),
    ...more,
  };
};

const run = (of: Task, more: Partial<Run> = {}): Run => ({
  id: `r-${of.id}`,
  taskId: of.id,
  title: of.title,
  from: of.from,
  folder: "/work",
  agent: "fake",
  model: null,
  permission: "edits",
  state: "needs-look",
  question: null,
  denied: [],
  proofs: [],
  summary: null,
  error: null,
  costUsd: null,
  usage: noUsage(),
  inputs: [],
  startedAt: at(2),
  endedAt: null,
  since: at(12),
  ...more,
});

const names = (id: string) => (id === "fake" ? "Demo agent" : id);

describe("the Artifacts list (unit S31)", () => {
  it("lists the files handed back in tasks I sent and tasks I worked on, newest first, and none of others'", () => {
    const mine = task({
      result: result([file("f-a", { by: ME, at: at(10), size: 2048 })]),
    });
    const sent = task({
      from: ME,
      to: BOB,
      result: result([file("f-b", { by: BOB, at: at(20), size: 10 })]),
    });
    const theirs = task({ from: BOB, to: CLEO, result: result([file("f-c")]) });
    const list = artifactFiles({ me: ME, tasks: [mine, sent, theirs], runs: [], agentName: names });
    expect(list).toEqual([
      {
        id: "f-b",
        name: "f-b.md",
        size: 10,
        taskId: sent.id,
        title: sent.title,
        by: BOB,
        agent: "Claude Code",
        byHand: false,
        at: at(20),
      },
      {
        id: "f-a",
        name: "f-a.md",
        size: 2048,
        taskId: mine.id,
        title: mine.title,
        by: ME,
        agent: "Claude Code",
        byHand: false,
        at: at(10),
      },
    ]);
  });

  it("keeps files only: not links, emails, an extension's kinds, a file that does not hold, nor a task's attachments", () => {
    const one = task({
      files: [{ id: "f-sent-with", name: "limits.txt", size: 12, mime: "text/plain" }],
      result: result([
        { kind: "link", value: "https://x.example.test", ok: true, ask: "link" },
        { kind: "email", value: "Sent to Dana", ok: true, ask: "text" },
        { kind: "github:pr-open", value: "https://github.com/a/b/pull/1", ok: true },
        file("f-missing", { ok: false }),
        file("f-held"),
      ]),
    });
    const list = artifactFiles({ me: ME, tasks: [one], runs: [], agentName: names });
    expect(list.map((f) => f.id)).toEqual(["f-held"]);
    expect(heldFile(file("x"))).toBe(true);
    expect(heldFile(file("x", { ok: false }))).toBe(false);
    expect(heldFile({ kind: "link", value: "https://x.example.test", ok: true })).toBe(false);
  });

  it("names no agent for a file handed back by hand", () => {
    const byHand = task({ result: result([file("f-h", { by: ME })], { byHand: true, agent: "" }) });
    const [only] = artifactFiles({ me: ME, tasks: [byHand], runs: [], agentName: names });
    expect(only).toMatchObject({ by: ME, agent: null, byHand: true });
  });

  it("shows what is known of an older file: made by the one the task was with, when the work ended, no size", () => {
    const old = task({ to: BOB, from: ME, result: result([file("f-old")]) });
    const [only] = artifactFiles({ me: ME, tasks: [old], runs: [], agentName: names });
    expect(only).toMatchObject({ by: BOB, size: null, at: at(10), agent: "Claude Code" });
  });

  it("lists a file my run made that the task's result does not hold yet (waiting for my look), once", () => {
    const looking = task({ status: "running", result: null });
    const made = file("f-look", { by: ME, at: at(11), size: 5 });
    const list = artifactFiles({
      me: ME,
      tasks: [looking],
      runs: [run(looking, { proofs: [made] })],
      agentName: names,
    });
    expect(list).toEqual([
      {
        id: "f-look",
        name: "f-look.md",
        size: 5,
        taskId: looking.id,
        title: looking.title,
        by: ME,
        agent: "Demo agent",
        byHand: false,
        at: at(11),
      },
    ]);
    // Once its task's result holds it, it is listed once.
    const done = { ...looking, status: "done" as const, result: result([made]) };
    const again = artifactFiles({
      me: ME,
      tasks: [done],
      runs: [run(done, { proofs: [made], state: "done" })],
      agentName: names,
    });
    expect(again.map((f) => f.id)).toEqual(["f-look"]);
  });

  it("is empty with no file handed back", () => {
    expect(artifactFiles({ me: ME, tasks: [task()], runs: [], agentName: names })).toEqual([]);
  });
});
