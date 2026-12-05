import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type AgentInfo,
  type ArtifactFile,
  type AskLine,
  askedLine,
  askLead,
  type DeskState,
  type FileRef,
  type Handled,
  type LogLine,
  outLine,
  type Person,
  Receipt,
  type Run,
  type RunState,
  type Task,
  unknownKindLine,
} from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type FakeAgent, fakeAgent } from "./agents/fake.ts";
import type { AgentAdapter, AgentEvent, AgentSession, StartOptions } from "./agents/types.ts";
import { buildDesk, type DeskOptions } from "./app.ts";
import { readEvents } from "./hub-client.ts";
import {
  ALLOWED_TEXT,
  CLOSED_QUESTION,
  type DeskContext,
  fetchAttachments,
  REFUSED_TEXT,
  taskFolders,
} from "./runs.ts";
import { Store } from "./store.ts";

/*
 * Runs, proofs and asking, through the desk's API: a real hub, real desks, and the scripted agent
 * (SPOT_FAKE_DELAY=1) wrapped so each test can see how it was started.
 */

process.env.SPOT_FAKE_DELAY = "1";

const INVITE = "spot-test-invite";
let root: string;
let hub: FastifyInstance;
let hubUrl: string;
let desks: FastifyInstance[];
let made: number;
let work: string;

/** The scripted agent, and every start it was given. */
let fake: FakeAgent;
let starts: StartOptions[];
let recorded: AgentAdapter;

/** SPOT_FAKE_AGENT as the tests found it: a test that sets it (withGitHub) has it put back. */
const fakeAgentWas = process.env.SPOT_FAKE_AGENT;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "spot-runs-test-"));
  hub = await buildHub({ home: join(root, "hub"), invite: INVITE });
  await hub.listen({ port: 0, host: "127.0.0.1" });
  hubUrl = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
  desks = [];
  made = 0;
  work = join(root, "work");
  mkdirSync(work);
  fake = fakeAgent({ delayMs: 1 });
  starts = [];
  recorded = {
    ...fake,
    start(options) {
      starts.push(options);
      return fake.start(options);
    },
  };
});

afterEach(async () => {
  for (const desk of desks) await desk.close();
  await hub.close();
  rmSync(root, { recursive: true, force: true });
  if (fakeAgentWas === undefined) delete process.env.SPOT_FAKE_AGENT;
  else process.env.SPOT_FAKE_AGENT = fakeAgentWas;
});

type Who = { desk: FastifyInstance; me: Person; home: string };

async function newDesk(home: string, more: Partial<DeskOptions> = {}): Promise<FastifyInstance> {
  const desk = await buildDesk({
    home,
    webDist: join(root, "no-screens"),
    hubRetryMs: 100,
    agents: [recorded],
    // No extension unless a test installs one (unit S40: a new desk starts with GitHub).
    startWith: [],
    ...more,
  });
  desks.push(desk);
  return desk;
}

async function joined(name: string, more: Partial<DeskOptions> = {}): Promise<Who> {
  made += 1;
  const home = join(root, `desk-${made}`);
  const desk = await newDesk(home, more);
  const res = await desk.inject({
    method: "POST",
    url: "/api/join",
    payload: { hubUrl, invite: INVITE, name },
  });
  expect(res.statusCode).toBe(200);
  const me = res.json<DeskState>().me;
  if (!me) throw new Error("not joined");
  return { desk, me, home };
}

function call(
  desk: FastifyInstance,
  method: "GET" | "POST" | "PUT",
  url: string,
  payload?: object,
) {
  return desk.inject({ method, url, ...(payload ? { payload } : {}) });
}

/** Expects `{ error: string }` with the status. */
function expectError(res: { statusCode: number; json: () => unknown }, status: number) {
  expect(res.statusCode).toBe(status);
  expect(res.json()).toEqual({ error: expect.any(String) });
}

/** Runs `check` until it passes, for at most `ms`. */
async function eventually(check: () => Promise<void> | void, ms = 4000): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > end) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
}

let ash: Who;
let bob: Who;

/** Ash sends Bob a task; Bob's agent will do it. */
async function send(proofs: string[] = [], more: object = {}): Promise<Task> {
  const res = await call(ash.desk, "POST", "/api/tasks", {
    to: bob.me.id,
    title: "Add rate limits to the feed API",
    prompt: "Use the limiter in the gateway package.",
    done: { text: "Every /feed route answers 429 past 60 calls a minute.", proofs },
    fileIds: [],
    ...more,
  });
  expect(res.statusCode).toBe(200);
  return res.json<Task>();
}

async function execute(task: Task, prompt: string, more: object = {}): Promise<Run> {
  const res = await call(bob.desk, "POST", `/api/tasks/${task.id}/execute`, {
    prompt,
    folder: work,
    agent: "fake",
    model: null,
    permission: "edits",
    ...more,
  });
  expect(res.statusCode, res.payload).toBe(200);
  return res.json<Run>();
}

const getRun = async (who: Who, id: string) =>
  (await call(who.desk, "GET", `/api/runs/${id}`)).json<Run>();

/** Waits for the run to reach the state, and gives it. */
async function reach(id: string, state: RunState, who: Who = bob): Promise<Run> {
  let run: Run | null = null;
  await eventually(async () => {
    run = await getRun(who, id);
    expect(run.state).toBe(state);
  });
  return run as unknown as Run;
}

const logOf = async (id: string, who: Who = bob, after = 0) =>
  (await call(who.desk, "GET", `/api/runs/${id}/log?after=${after}`)).json<LogLine[]>();

/** The task as the sender's desk sees it, once `check` passes. */
async function senderSees(id: string, check: (task: Task) => void): Promise<Task> {
  let seen: Task | null = null;
  await eventually(async () => {
    seen = (await call(ash.desk, "GET", `/api/tasks/${id}`)).json<Task>();
    check(seen);
  });
  return seen as unknown as Task;
}

const say = (id: string, text: string) => call(bob.desk, "POST", `/api/runs/${id}/say`, { text });

/**
 * Kinds of artifact as the desk's registry has them (unit S27): Spot's own File, Link and Email,
 * and the GitHub extension's two pull requests. An artifact carries its kind's label, what it was
 * handed back as (`ask`), and whether anyone checked it: an email has no check.
 */
const FILE = { kind: "file", ask: "file", label: "File", checked: true } as const;
const LINK = { kind: "link", ask: "link", label: "Link", checked: true } as const;
const EMAIL = { kind: "email", ask: "text", label: "Email", checked: false } as const;
const OPEN_PR = {
  kind: "github:pr-open",
  ask: "link",
  label: "Pull request · open",
  checked: true,
} as const;
const MERGED_PR = {
  kind: "github:pr-merged",
  ask: "link",
  label: "Pull request · merged",
  checked: true,
} as const;

/** What the scripted agent hands back when the task asks for no kind of artifact (unit S22). */
const RESULT_LINK = { ...LINK, value: "https://example.com/result", ok: true } as const;

/** The pull request the scripted agent hands back when its mark names it (unit S27). */
const PR = "https://github.com/example/repo/pull/7";

/**
 * Installs the GitHub extension Spot ships on each desk (unit S27: pull requests are its kinds,
 * not Spot's). With SPOT_FAKE_AGENT=1, set here until the test ends, its check asks nobody: it
 * reads the state in its data folder (`prState`), OPEN when none is written.
 */
async function withGitHub(...who: Who[]): Promise<void> {
  process.env.SPOT_FAKE_AGENT = "1";
  for (const one of who) {
    const res = await call(one.desk, "POST", "/api/extensions", { id: "github" });
    expect(res.statusCode, res.payload).toBe(200);
  }
}

/** The state of every pull request, as the GitHub extension on this desk reads it. */
function prState(who: Who, state: "OPEN" | "MERGED" | "CLOSED"): void {
  const folder = join(who.home, "extension-data", "github");
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "fake-pr-state"), state);
}

/** Accepts a run by hand (unit S22), with a link or a file when one is given. */
const accept = (id: string, body: object = {}) =>
  call(bob.desk, "POST", `/api/runs/${id}/done`, body);

beforeEach(async () => {
  ash = await joined("Ash");
  bob = await joined("Bob");
});

describe("a run", () => {
  it("goes from running to done, tells the hub, and keeps its log", async () => {
    // Bob's event stream, to see runs and log lines as they happen.
    await bob.desk.listen({ port: 0, host: "127.0.0.1" });
    const port = (bob.desk.server.address() as AddressInfo).port;
    const stop = new AbortController();
    const stream = await fetch(`http://127.0.0.1:${port}/api/events`, { signal: stop.signal });
    const seen: { event: string; data: unknown }[] = [];
    if (!stream.body) throw new Error("no body");
    const reading = readEvents(
      stream.body,
      5000,
      () => stop.abort(),
      (event, data) => seen.push({ event, data }),
    ).catch(() => {});

    const task = await send();
    const prompt = "Use the limiter we already have.";
    const run = await execute(task, prompt);
    expect(run).toMatchObject({
      taskId: task.id,
      title: task.title,
      from: ash.me.id,
      folder: work,
      agent: "fake",
      permission: "edits",
      state: "running",
      endedAt: null,
    });
    const done = await reach(run.id, "done");
    expect(done).toMatchObject({
      summary: "Every /feed route answers 429 past 60 calls a minute.",
      costUsd: 0.01,
      model: "demo-1",
      proofs: [RESULT_LINK],
      error: null,
    });
    expect(done.endedAt).not.toBeNull();

    // The hub's task, as the sender sees it.
    const seenBySender = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seenBySender.runPrompt).toBe(prompt);
    expect(done.usage).toEqual({
      workMs: expect.any(Number),
      turns: 1,
      tokensIn: 1200,
      tokensOut: 300,
    });
    expect(seenBySender.result).toEqual({
      summary: "Every /feed route answers 429 past 60 calls a minute.",
      proofs: [RESULT_LINK],
      costUsd: 0.01,
      model: "demo-1",
      usage: done.usage,
      agent: "Demo agent",
      startedAt: done.startedAt,
      endedAt: done.endedAt,
      note: "",
      inputs: [],
      inputsCut: false,
      byHand: false,
    });
    expect(seenBySender.needs).toBeNull();

    // The agent was given the whole task, with the receiver's prompt, in the folder.
    expect(starts).toHaveLength(1);
    expect(starts[0]).toMatchObject({
      cwd: work,
      permission: "edits",
      model: null,
      resume: null,
      allow: [],
    });
    expect(starts[0]?.prompt).toContain(
      `# Spot: ${task.title}\nFrom Ash, sent through Spot. A Spot is`,
    );
    expect(starts[0]?.prompt).toContain(prompt);
    expect(starts[0]?.extraDirs).toEqual([
      join(bob.home, "tasks", task.id, "in"),
      join(bob.home, "tasks", task.id, "out"),
    ]);
    expect(existsSync(join(bob.home, "tasks", task.id, "out"))).toBe(true);

    const log = await logOf(run.id);
    expect(log.map((line) => [line.kind, line.text])).toEqual([
      ["agent", "Looking at the Spot."],
      ["tool", "Read README.md"],
    ]);
    expect(log.map((line) => line.seq)).toEqual([1, 2]);
    expect(await logOf(run.id, bob, 1)).toEqual([log[1]]);

    // Every run, newest first, and the stream told each change as it happened.
    expect((await call(bob.desk, "GET", "/api/runs")).json<Run[]>().map((r) => r.id)).toEqual([
      run.id,
    ]);
    await eventually(() => {
      const states = seen.filter((s) => s.event === "run").map((s) => (s.data as Run).state);
      expect(states[0]).toBe("running");
      expect(states.at(-1)).toBe("done");
    });
    const logged = seen
      .filter((s) => s.event === "log")
      .map((s) => s.data as { runId: string; line: LogLine });
    expect(logged.map((l) => [l.runId, l.line])).toEqual(log.map((line) => [run.id, line]));
    stop.abort();
    await reading;
  });

  it("asks a question, waits for the person, and carries on when they say something", async () => {
    const task = await send();
    const run = await execute(task, "Do it. [ask]");
    const asking = await reach(run.id, "needs-input");
    expect(asking.question).toBe("Which branch should I use?");
    await senderSees(task.id, (t) => {
      expect(t.status).toBe("running");
      expect(t.needs).toBe("input");
    });
    expect((await logOf(run.id)).at(-1)).toMatchObject({
      kind: "ask",
      text: "Which branch should I use?",
    });
    // It needs action on the Dashboard (unit S31): the menu counts it there, not under In.
    expect((await call(bob.desk, "GET", "/api/state")).json<DeskState>().signals).toEqual({
      inbox: 0,
      dashboard: 1,
    });

    expect((await say(run.id, "Use main.")).statusCode).toBe(204);
    const done = await reach(run.id, "done");
    expect(done.question).toBeNull();
    expect(done.costUsd).toBe(0.02);
    expect(starts[1]).toMatchObject({
      prompt: "Use main.",
      resume: expect.stringMatching(/^fake-/),
    });
    expect((await logOf(run.id)).some((l) => l.kind === "me" && l.text === "Use main.")).toBe(true);
    await senderSees(task.id, (t) => {
      expect(t.status).toBe("done");
      expect(t.result?.costUsd).toBe(0.02);
    });
    expect((await call(bob.desk, "GET", "/api/state")).json<DeskState>().signals).toEqual({
      inbox: 0,
      dashboard: 0,
    });

    // A done run hears nothing more.
    expectError(await say(run.id, "One more thing."), 409);
  });

  it("lists a refusal, and starts again with the tool allowed, or told it was refused", async () => {
    const task = await send();
    const run = await execute(task, "Push it. [deny]");
    const waiting = await reach(run.id, "needs-permission");
    expect(waiting.denied).toEqual([{ tool: "Bash", input: "git push" }]);
    await senderSees(task.id, (t) => expect(t.needs).toBe("permission"));

    const permitted = await call(bob.desk, "POST", `/api/runs/${run.id}/permit`, { allow: true });
    expect(permitted.json<Run>()).toMatchObject({ state: "running", denied: [] });
    await reach(run.id, "done");
    expect(starts[1]).toMatchObject({
      prompt: ALLOWED_TEXT,
      allow: ["Bash"],
      resume: expect.stringMatching(/^fake-/),
    });
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));

    // Another run: refused.
    const other = await send();
    const second = await execute(other, "Push it. [deny]");
    await reach(second.id, "needs-permission");
    expectError(await call(bob.desk, "POST", `/api/runs/${second.id}/permit`, {}), 400);
    await call(bob.desk, "POST", `/api/runs/${second.id}/permit`, { allow: false });
    await reach(second.id, "done");
    const resumed = starts.at(-1);
    expect(resumed).toMatchObject({ prompt: REFUSED_TEXT, allow: [] });
    expect(resumed?.resume).toMatch(/^fake-/);
    expect(resumed?.resume).not.toBe(starts[1]?.resume);
    expect((await logOf(second.id)).some((l) => l.text === "Refused: Bash.")).toBe(true);
    // Permit only while waiting for one.
    expectError(
      await call(bob.desk, "POST", `/api/runs/${second.id}/permit`, { allow: true }),
      409,
    );
  });

  it("fails, and goes again when the person says something", async () => {
    const task = await send();
    const run = await execute(task, "Try it. [fail]");
    const failed = await reach(run.id, "failed");
    expect(failed.error).toBe("The tests cannot pass.");
    await senderSees(task.id, (t) => {
      expect(t.status).toBe("failed");
      expect(t.events.at(-1)).toMatchObject({ kind: "failed", text: "The tests cannot pass." });
    });
    expect((await call(bob.desk, "GET", "/api/state")).json<DeskState>().signals).toEqual({
      inbox: 0,
      dashboard: 1,
    });

    expect((await say(run.id, "Try again with the fix.")).statusCode).toBe(204);
    // say answers once the hub is told; the scripted agent (1 ms a step) may be done by then.
    expect(["running", "done"]).toContain((await getRun(bob, run.id)).state);
    await reach(run.id, "done");
    await senderSees(task.id, (t) => {
      expect(t.status).toBe("done");
      expect(t.events.map((e) => e.kind)).toEqual(["sent", "started", "failed", "started", "done"]);
    });
  });

  it("a stopped run needs me (unit S21): it is in the todo set the Dashboard counts (unit S31); its since says when it stopped", async () => {
    const task = await send();
    const run = await execute(task, "", { model: "hold" });
    expect(run.since).toBe(run.startedAt);
    const signals = async () =>
      (await call(bob.desk, "GET", "/api/state")).json<DeskState>().signals;
    expect(await signals()).toEqual({ inbox: 0, dashboard: 0 });
    await eventually(async () => expect((await logOf(run.id)).length).toBeGreaterThanOrEqual(1));

    const stopped = (await call(bob.desk, "POST", `/api/runs/${run.id}/stop`)).json<Run>();
    expect(stopped.state).toBe("stopped");
    expect(stopped.since).toBe(stopped.endedAt);
    expect(Date.parse(stopped.since)).toBeGreaterThanOrEqual(Date.parse(run.since));
    await eventually(async () => expect(await signals()).toEqual({ inbox: 0, dashboard: 1 }));

    // Sent back from there: no longer with Bob, so in no group of his; in Ash's "Sent back to you".
    await call(bob.desk, "POST", `/api/tasks/${task.id}/reject`, { reason: "Not now." });
    await eventually(async () => expect(await signals()).toEqual({ inbox: 0, dashboard: 0 }));
    await eventually(async () => {
      const ashes = (await call(ash.desk, "GET", "/api/state")).json<DeskState>().signals;
      expect(ashes).toEqual({ inbox: 1, dashboard: 0 });
    });
  });

  it("a run's since moves when its state does (unit S21)", async () => {
    const task = await send();
    const run = await execute(task, "Do it. [ask]");
    const asking = await reach(run.id, "needs-input");
    expect(Date.parse(asking.since)).toBeGreaterThanOrEqual(Date.parse(run.startedAt));
    expect(asking.endedAt).toBeNull();
    await pause(20);
    expect((await say(run.id, "Use main.")).statusCode).toBe(204);
    const done = await reach(run.id, "done");
    expect(done.since).toBe(done.endedAt);
    expect(Date.parse(done.since)).toBeGreaterThan(Date.parse(asking.since));
  });

  it("a failed run needs me only while its task stands failed: not sent back, revised or passed on", async () => {
    const cleo = await joined("Cleo");
    const task = await send();
    const run = await execute(task, "Try it. [fail]");
    await reach(run.id, "failed");
    const signals = async () =>
      (await call(bob.desk, "GET", "/api/state")).json<DeskState>().signals;
    expect(await signals()).toEqual({ inbox: 0, dashboard: 1 });

    await call(bob.desk, "POST", `/api/tasks/${task.id}/reject`, { reason: "Not like this." });
    await eventually(async () => expect(await signals()).toEqual({ inbox: 0, dashboard: 0 }));
    const revised = await call(ash.desk, "POST", `/api/tasks/${task.id}/revise`, {
      title: task.title,
      prompt: "Try the other way.",
      done: task.done,
      fileIds: [],
    });
    expect(revised.statusCode).toBe(200);
    // Back in Bob's In: In says so; the run that failed before does not need him.
    await eventually(async () => expect(await signals()).toEqual({ inbox: 1, dashboard: 0 }));

    const passed = await call(bob.desk, "POST", `/api/tasks/${task.id}/pass`, {
      to: cleo.me.id,
    });
    expect(passed.statusCode).toBe(200);
    // The task is no longer Bob's, so his desk lets it go; its old run still needs nobody.
    expect((await call(bob.desk, "GET", `/api/tasks/${task.id}`)).statusCode).toBe(404);
    expect(await signals()).toEqual({ inbox: 0, dashboard: 0 });
  });

  it("fails with the agent's error when it crashes, and asks when it ends without a report", async () => {
    const crash = await execute(await send(), "Go. [crash]");
    const failed = await reach(crash.id, "failed");
    expect(failed.error).toBe("agent crashed");
    expect((await logOf(crash.id)).at(-1)).toMatchObject({ kind: "error", text: "agent crashed" });

    const silent = await execute(await send(), "Go. [silent]");
    expect((await reach(silent.id, "needs-input")).question).toBe("All finished.");
  });

  it("hears the person while it works, and stops at once", async () => {
    const task = await send();
    const run = await execute(task, "Take your time. [slow]");
    await eventually(async () =>
      expect((await logOf(run.id)).some((l) => l.text === "Working…")).toBe(true),
    );
    expect((await say(run.id, "Also check the coupon test.")).statusCode).toBe(204);
    await eventually(async () => {
      const log = await logOf(run.id);
      expect(log).toContainEqual(
        expect.objectContaining({ kind: "me", text: "Also check the coupon test." }),
      );
      expect(log).toContainEqual(
        expect.objectContaining({ kind: "agent", text: "Heard: Also check the coupon test." }),
      );
    });

    const stopped = await call(bob.desk, "POST", `/api/runs/${run.id}/stop`);
    expect(stopped.json<Run>()).toMatchObject({ state: "stopped" });
    // The hub was told before the answer came.
    expect((await call(bob.desk, "GET", `/api/tasks/${task.id}`)).json<Task>().status).toBe(
      "stopped",
    );
    await senderSees(task.id, (t) => expect(t.status).toBe("stopped"));
    await eventually(() => expect(fake.running()).toBe(0));
    const lines = (await logOf(run.id)).length;
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(await logOf(run.id)).toHaveLength(lines);
    expect((await getRun(bob, run.id)).state).toBe("stopped");
    expectError(await call(bob.desk, "POST", `/api/runs/${run.id}/stop`), 409);
  });
});

describe("[hold]", () => {
  it("says two lines, then never ends until the run is stopped", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Keep at it.\n\n[hold]");
    await eventually(async () => expect(await logOf(run.id)).toHaveLength(2));
    expect((await logOf(run.id)).map((line) => [line.kind, line.text])).toEqual([
      ["agent", "Looking at the Spot."],
      ["tool", "Read README.md"],
    ]);
    // Many of its steps later, it is still going and has said nothing more.
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect((await getRun(bob, run.id)).state).toBe("running");
    expect(await logOf(run.id)).toHaveLength(2);
    expect(fake.running()).toBe(1);

    // It hears what it is told, and still does not end.
    expect((await say(run.id, "Any news?")).statusCode).toBe(204);
    await eventually(async () =>
      expect(await logOf(run.id)).toContainEqual(
        expect.objectContaining({ kind: "agent", text: "Heard: Any news?" }),
      ),
    );
    expect((await getRun(bob, run.id)).state).toBe("running");

    const stopped = await call(bob.desk, "POST", `/api/runs/${run.id}/stop`);
    expect(stopped.json<Run>()).toMatchObject({ state: "stopped" });
    await senderSees(task.id, (t) => expect(t.status).toBe("stopped"));
    await eventually(() => expect(fake.running()).toBe(0));
  });

  it("is a mark given as the model too, so the prompt carries none", async () => {
    const task = await send();
    const run = await execute(task, "Keep at it.", { model: "hold" });
    await eventually(async () => expect(await logOf(run.id)).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect((await getRun(bob, run.id)).state).toBe("running");
    // The run names the model the agent gave, and the prompt is as it was written.
    expect((await getRun(bob, run.id)).model).toBe("demo-1");
    await senderSees(task.id, (t) => expect(t.runPrompt).toBe("Keep at it."));
    await call(bob.desk, "POST", `/api/runs/${run.id}/stop`);
    // Carried on, it is done: the model's mark, like the prompt's, holds for the first turn only.
    expect((await say(run.id, "Finish it now.")).statusCode).toBe(204);
    await reach(run.id, "done");
  });

  it("holds only on the first turn: carried on after a stop, the run is done", async () => {
    const task = await send();
    const run = await execute(task, "Keep at it.\n\n[hold]");
    await eventually(async () => expect(await logOf(run.id)).toHaveLength(2));
    await call(bob.desk, "POST", `/api/runs/${run.id}/stop`);
    expect((await say(run.id, "Finish it now.")).statusCode).toBe(204);
    await reach(run.id, "done");
  });
});

describe("proofs", () => {
  it("holds a run without its pull request until it is accepted by hand, with a link", async () => {
    await withGitHub(ash, bob);
    // Every pull request is closed here, so the link given below is not taken for the open pull
    // request: Spot's own Link holds it.
    prState(bob, "CLOSED");
    const task = await send(["github:pr-open"]);
    const run = await execute(task, "Do it. [noproof]");
    const held = await reach(run.id, "needs-proof");
    expect(held.proofs).toEqual([{ ...OPEN_PR, value: "", ok: false }]);
    expect(held.summary).toBe("Every /feed route answers 429 past 60 calls a minute.");
    await senderSees(task.id, (t) => expect(t.needs).toBe("proof"));
    expect((await logOf(run.id)).map((line) => line.text)).toContain(
      "Waiting for an artifact: Pull request · open.",
    );

    // Nothing holds: it cannot be accepted (unit S22).
    expectError(await accept(run.id), 422);
    expectError(await accept(run.id, { link: "not a link" }), 400);
    expect((await getRun(bob, run.id)).state).toBe("needs-proof");

    // A link given holds; the pull request asked for is accepted without it.
    const link = "https://shop.example.test/preview/1";
    const byHand = await accept(run.id, { link });
    expect(byHand.json<Run>()).toMatchObject({ state: "done" });
    expect(byHand.json<Run>().inputs).toEqual([
      { at: expect.any(String), by: bob.me.id, kind: "by-hand", text: "", about: link },
    ]);
    expect((await call(bob.desk, "GET", `/api/tasks/${task.id}`)).json<Task>().status).toBe("done");
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result).toMatchObject({
      summary: "Every /feed route answers 429 past 60 calls a minute.",
      proofs: [
        { ...OPEN_PR, value: "", ok: false },
        { ...LINK, value: link, ok: true },
      ],
    });
    expect((await logOf(run.id)).map((line) => line.text)).toContain(
      `Accepted by hand, with ${link}.`,
    );
    expectError(await accept(run.id), 409);
  });

  it("waits for a pull request to be merged, and checks again when asked", async () => {
    await withGitHub(ash, bob);
    prState(bob, "OPEN");
    const task = await send(["github:pr-merged"]);
    const run = await execute(task, `Merge it. [pr: ${PR}]`);
    const held = await reach(run.id, "needs-proof");
    // Open, not merged: it waits, with what the check said.
    expect(held.proofs).toEqual([
      { ...MERGED_PR, value: PR, ok: false, note: "It is open, not merged yet." },
    ]);
    expect(starts[0]?.prompt).toContain(askedLine("Pull request · merged"));

    // Checked again: still open.
    const again = await call(bob.desk, "POST", `/api/runs/${run.id}/check`);
    expect(again.json<Run>()).toMatchObject({ state: "needs-proof" });

    prState(bob, "MERGED");
    const merged = await call(bob.desk, "POST", `/api/runs/${run.id}/check`);
    expect(merged.json<Run>()).toMatchObject({
      state: "done",
      proofs: [{ ...MERGED_PR, value: PR, ok: true }],
    });
    expect(merged.json<Run>().proofs[0]).not.toHaveProperty("note");
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.proofs).toEqual([{ ...MERGED_PR, value: PR, ok: true }]);
    expectError(await call(bob.desk, "POST", `/api/runs/${run.id}/check`), 409);
  });

  it("an open pull request is met by OPEN", async () => {
    await withGitHub(ash, bob);
    prState(bob, "OPEN");
    const run = await execute(await send(["github:pr-open"]), `Open one. [pr: ${PR}]`);
    const done = await reach(run.id, "done");
    expect(done.proofs).toEqual([{ ...OPEN_PR, value: PR, ok: true }]);
  });

  it("hands a file back, and the sender downloads it through their own desk", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Write the file.");
    // A file handed back waits for my look (unit S31); accepted, the task goes on.
    await reach(run.id, "needs-look");
    expect((await accept(run.id)).statusCode).toBe(200);
    const done = await reach(run.id, "done");
    const out = join(bob.home, "tasks", task.id, "out", "result.txt");
    expect(starts[0]?.prompt).toContain(outLine(join(bob.home, "tasks", task.id, "out")));
    expect(readFileSync(out, "utf8")).toBe("result");
    expect(done.proofs).toEqual([
      {
        ...FILE,
        value: expect.any(String),
        ok: true,
        name: "result.txt",
        size: 6,
        by: bob.me.id,
        at: expect.any(String),
      },
    ]);

    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    // The hub keeps who made it, its size and when, as the desk said (unit S31).
    expect(seen.result?.proofs).toEqual(done.proofs);
    const fileId = seen.result?.proofs[0]?.value ?? "";
    expect(fileId).toBe(done.proofs[0]?.value);
    const down = await call(ash.desk, "GET", `/api/files/${fileId}`);
    expect(down.statusCode).toBe(200);
    expect(down.payload).toBe("result");
    expect(down.headers["content-type"]).toContain("text/plain");
  });

  it("takes a link", async () => {
    const run = await execute(await send(["link"]), "Put it up.");
    const done = await reach(run.id, "done");
    expect(done.proofs).toEqual([RESULT_LINK]);
  });

  it("a kind this desk does not have is not checked and does not hold; a link beyond is enough to accept", async () => {
    // Ash has GitHub, so his task carries the kind's label; Bob has not installed it (unit S27).
    await withGitHub(ash);
    const task = await send(["github:pr-merged"]);
    expect(task.done.labels).toEqual({ "github:pr-merged": "Pull request · merged" });
    const kinds = (await call(bob.desk, "GET", "/api/artifact-kinds")).json<{ id: string }[]>();
    expect(kinds.map((kind) => kind.id)).toEqual(["file", "link", "email"]);

    const run = await execute(task, "Merge it.");
    // The run prompt names it by the task's label, and says this desk cannot check it.
    expect(starts[0]?.prompt).toContain(askedLine("Pull request · merged"));
    expect(starts[0]?.prompt).toContain(unknownKindLine("Pull request · merged"));
    // The scripted agent hands back the link asked of every task; the kind asked for is not held.
    const held = await reach(run.id, "needs-proof");
    const unchecked = {
      kind: "github:pr-merged",
      value: "",
      ok: false,
      checked: false,
      label: "Pull request · merged",
    };
    expect(held.proofs).toEqual([unchecked, RESULT_LINK]);
    expect((await logOf(run.id)).map((line) => line.text)).toContain(
      "Waiting for an artifact: Pull request · merged.",
    );

    // The hub needs only one artifact that holds: Accept takes the run as done with the link.
    const done = await accept(run.id);
    expect(done.json<Run>()).toMatchObject({ state: "done", proofs: [unchecked, RESULT_LINK] });
    expect(done.json<Run>().inputs.at(-1)).toMatchObject({
      kind: "by-hand",
      about: "Pull request · merged",
    });
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.proofs).toEqual([unchecked, RESULT_LINK]);
  });
});

describe("a desk that stopped while a run was going", () => {
  it("finds the run waiting for the person, and carries on when they speak", async () => {
    const task = await send();
    const run = await execute(task, "Take your time. [slow]");
    await eventually(async () =>
      expect((await logOf(run.id)).some((l) => l.text === "Working…")).toBe(true),
    );
    await bob.desk.close();
    desks = desks.filter((desk) => desk !== bob.desk);
    expect(fake.running()).toBe(0);

    // A second desk on the same home.
    const again = await newDesk(bob.home);
    bob = { ...bob, desk: again };
    const found = await getRun(bob, run.id);
    expect(found).toMatchObject({ state: "needs-input", question: CLOSED_QUESTION });
    await senderSees(task.id, (t) => {
      expect(t.status).toBe("running");
      expect(t.needs).toBe("input");
    });
    await say(run.id, "Carry on.");
    await reach(run.id, "done");
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));
  });
});

describe("refusals", () => {
  it("refuses a folder that is not one, an agent that is not installed, and a task that cannot start", async () => {
    const task = await send();
    const url = `/api/tasks/${task.id}/execute`;
    const body = { prompt: "", folder: work, agent: "fake", model: null, permission: "edits" };
    writeFileSync(join(root, "a-file.txt"), "x");
    for (const folder of [join(root, "missing"), join(root, "a-file.txt"), "relative/path"]) {
      expectError(await call(bob.desk, "POST", url, { ...body, folder }), 400);
    }
    expectError(await call(bob.desk, "POST", url, { ...body, agent: "nobody" }), 400);
    expectError(await call(bob.desk, "POST", url, { ...body, permission: "sometimes" }), 400);

    // An agent that is there but not installed.
    const absent: AgentAdapter = {
      id: "absent",
      name: "Absent",
      check: async () => ({ ok: false, version: null, reason: "absent was not found on PATH." }),
      models: () => [],
      start: () => {
        throw new Error("not installed");
      },
    };
    const carl = await joined("Carl", { agents: [recorded, absent] });
    const toCarl = await call(ash.desk, "POST", "/api/tasks", {
      to: carl.me.id,
      title: "T",
      done: { text: "D", proofs: [] },
    });
    const refused = await call(carl.desk, "POST", `/api/tasks/${toCarl.json<Task>().id}/execute`, {
      ...body,
      agent: "absent",
    });
    expectError(refused, 400);
    expect(refused.json<{ error: string }>().error).toContain("absent was not found on PATH.");

    // Ash sent it: only Bob may run it. Once running, it cannot be run again.
    expectError(await call(ash.desk, "POST", url, body), 403);
    const run = await execute(task, "");
    expectError(await call(bob.desk, "POST", url, body), 403);
    await reach(run.id, "done");
    expectError(await call(bob.desk, "POST", url, body), 403);
    expect(starts[0]?.prompt).toContain("No prompt was written.");

    expectError(await call(bob.desk, "GET", "/api/runs/no-such-run"), 404);
    expectError(await say("no-such-run", "hi"), 404);
    expectError(await say(run.id, " "), 400);
    expectError(await call(bob.desk, "GET", `/api/runs/${run.id}/log?after=x`), 400);
  });
});

describe("asking my agent", () => {
  it("answers two questions in one session, with the attachments in the task's in/", async () => {
    const bytes = Buffer.from("limit,60\n");
    const up = await ash.desk.inject({
      method: "POST",
      url: "/api/files?name=limits.csv",
      headers: { "content-type": "text/csv" },
      payload: bytes,
    });
    const file = up.json<FileRef>();
    const task = await send([], { fileIds: [file.id] });
    const url = `/api/tasks/${task.id}/ask`;
    const ask = (text: string) =>
      call(bob.desk, "POST", url, { text, folder: work, agent: "fake" });
    const lines = async () => (await call(bob.desk, "GET", url)).json<AskLine[]>();

    expect(await lines()).toEqual([]);
    expect((await ask("Which limiter?")).statusCode).toBe(204);
    await eventually(async () => expect((await lines())[1]?.open).toBe(false));
    expect((await ask("And the window?")).statusCode).toBe(204);
    await eventually(async () => expect((await lines())[3]?.open).toBe(false));

    const transcript = await lines();
    expect(transcript.map((l) => [l.seq, l.who, l.text, l.open])).toEqual([
      [1, "me", "Which limiter?", false],
      [2, "agent", "You asked: Which limiter?", false],
      [3, "me", "And the window?", false],
      [4, "agent", "You asked: And the window?", false],
    ]);

    // One session: the second question carried the first one's on, with only the question.
    expect(starts).toHaveLength(2);
    expect(starts[0]).toMatchObject({ permission: "read", resume: null, cwd: work });
    const inDir = join(bob.home, "tasks", task.id, "in");
    expect(starts[0]?.prompt).toContain(`# Spot: ${task.title}`);
    expect(starts[0]?.prompt).toContain(`## Attachments\n- ${join(inDir, "limits.csv")}`);
    expect(starts[0]?.prompt).toContain(`${askLead}\n\nWhich limiter?`);
    expect(starts[1]).toMatchObject({
      permission: "read",
      prompt: "And the window?",
      resume: expect.stringMatching(/^fake-/),
    });
    expect(readFileSync(join(inDir, "limits.csv")).equals(bytes)).toBe(true);

    expectError(await call(bob.desk, "POST", url, { text: "", folder: work, agent: "fake" }), 400);
    const missing = { text: "x", folder: join(root, "missing"), agent: "fake" };
    expectError(await call(bob.desk, "POST", url, missing), 400);
  });

  it("refuses a second question while the first is being answered", async () => {
    const slow = fakeAgent({ delayMs: 40 });
    const carl = await joined("Carl", { agents: [slow] });
    const res = await call(ash.desk, "POST", "/api/tasks", {
      to: carl.me.id,
      title: "T",
      done: { text: "D", proofs: [] },
    });
    const url = `/api/tasks/${res.json<Task>().id}/ask`;
    const body = { text: "What?", folder: work, agent: "fake" };
    expect((await call(carl.desk, "POST", url, body)).statusCode).toBe(204);
    expectError(await call(carl.desk, "POST", url, body), 409);
    const lines = async () => (await call(carl.desk, "GET", url)).json<AskLine[]>();
    expect((await lines())[1]).toMatchObject({ who: "agent", open: true });
    await eventually(async () => expect((await lines())[1]?.open).toBe(false));
  });
});

describe("the agents", () => {
  it("lists the scripted agent when SPOT_FAKE_AGENT=1, and reads the fake pull request state", async () => {
    process.env.SPOT_FAKE_AGENT = "1";
    try {
      // No agents given: the desk's own.
      const dana = await joined("Dana", { agents: undefined });
      const agents = (await call(dana.desk, "GET", "/api/agents")).json<AgentInfo[]>();
      expect(agents.map((a) => a.id)).toEqual(["claude-code", "codex", "fake"]);
      expect(agents.find((a) => a.id === "fake")).toEqual({
        id: "fake",
        name: "Demo agent",
        ok: true,
        version: "1.0.0",
        reason: null,
        models: ["demo-1"],
      });
      expect(agents.find((a) => a.id === "claude-code")?.models).toEqual([
        "opus",
        "sonnet",
        "haiku",
        "fable",
      ]);

      // The GitHub extension's check reads fake-pr-state in its data folder (unit S27).
      await withGitHub(ash, dana);
      writeFileSync(join(dana.home, "extension-data", "github", "fake-pr-state"), " MERGED\n");
      const res = await call(ash.desk, "POST", "/api/tasks", {
        to: dana.me.id,
        title: "Merge",
        done: { text: "Merged.", proofs: ["github:pr-merged"] },
      });
      const run = await call(dana.desk, "POST", `/api/tasks/${res.json<Task>().id}/execute`, {
        prompt: `[pr: ${PR}]`,
        folder: work,
        agent: "fake",
      });
      const done = await reach(run.json<Run>().id, "done", dana);
      expect(done.proofs).toEqual([{ ...MERGED_PR, value: PR, ok: true }]);
    } finally {
      delete process.env.SPOT_FAKE_AGENT;
    }
  });

  it("leaves the scripted agent out otherwise", async () => {
    const desk = await newDesk(join(root, "plain"), { agents: undefined });
    const agents = (await call(desk, "GET", "/api/agents")).json<AgentInfo[]>();
    expect(agents.map((a) => a.id)).toEqual(["claude-code", "codex"]);
  });
});

// ── added in the review (unit S7) ───────────────────────────────────────────

/** An agent that ends its first turn with `finalText`, for reports the scripted agent never gives. */
function reporting(id: string, finalText: string): AgentAdapter {
  return {
    id,
    name: id,
    check: async () => ({ ok: true, version: "1", reason: null }),
    models: () => [],
    start() {
      async function* events(): AsyncGenerator<AgentEvent> {
        yield { type: "session", id: `${id}-session`, model: null };
        yield {
          type: "turn-end",
          finalText,
          denied: [],
          costUsd: null,
          tokensIn: null,
          tokensOut: null,
          error: null,
        };
      }
      return { events: events(), send() {}, stop() {} };
    },
  };
}

/** Ash sends a task to `who`. */
async function sendTo(who: Who, proofs: string[] = []): Promise<Task> {
  const res = await call(ash.desk, "POST", "/api/tasks", {
    to: who.me.id,
    title: "Add rate limits to the feed API",
    done: { text: "Every /feed route answers 429 past 60 calls a minute.", proofs },
  });
  expect(res.statusCode).toBe(200);
  return res.json<Task>();
}

/** The task as the hub has it, asked with the token in the desk's config.json. */
async function onHub(who: Who, taskId: string): Promise<Task> {
  const { token } = JSON.parse(readFileSync(join(who.home, "config.json"), "utf8"));
  const res = await hub.inject({
    method: "GET",
    url: `/tasks/${taskId}`,
    headers: { authorization: `Bearer ${token}` },
  });
  return res.json<Task>();
}

/** Closes the hub; `back()` starts it again on the same port with the same home. */
async function hubAway(): Promise<{ back: () => Promise<void> }> {
  const port = Number(new URL(hubUrl).port);
  await hub.close();
  return {
    back: async () => {
      hub = await buildHub({ home: join(root, "hub"), invite: INVITE });
      await hub.listen({ port, host: "127.0.0.1" });
    },
  };
}

describe("what is handed back", () => {
  it("is never a file from outside the run's folder and the task's out/", async () => {
    const secret = join(root, "secret.txt");
    writeFileSync(secret, "not for the sender");
    symlinkSync(secret, join(work, "link-to-secret.txt"));
    const report = [
      "SPOT: done",
      "SUMMARY: Handed back what I found.",
      `FILE: ${secret}`,
      "FILE: ../secret.txt",
      "FILE: link-to-secret.txt",
    ].join("\n");
    const carl = await joined("Carl", { agents: [recorded, reporting("reporter", report)] });
    const task = await sendTo(carl, ["file"]);
    const res = await call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "reporter",
    });
    const held = await reach(res.json<Run>().id, "needs-proof", carl);
    expect(held.proofs).toEqual([{ ...FILE, value: "", ok: false }]);
    const notes = (await logOf(held.id, carl)).map((line) => line.text);
    for (const path of [secret, "../secret.txt", "link-to-secret.txt"]) {
      expect(notes).toContain(
        `Not handed back: ${path} is not a file in the run's folder or out/.`,
      );
    }
    expect(notes.some((text) => text.startsWith("Handed back:"))).toBe(false);
  });

  it("is sent as text when it is text, so the sender's tab shows it rather than saving it", async () => {
    // Found by use (unit S9): hello.sh went as application/octet-stream, and the browser saved it.
    writeFileSync(join(work, "hello.sh"), "#!/usr/bin/env bash\necho hello\n");
    writeFileSync(join(work, "notes.txt"), "plain words\n");
    writeFileSync(join(work, "blob.bin"), Buffer.from([0x89, 0x00, 0x01, 0xff, 0x00]));
    writeFileSync(join(work, "picture.png"), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x00]));
    const report = [
      "SPOT: done",
      "SUMMARY: Four files.",
      "FILE: hello.sh",
      "FILE: notes.txt",
      "FILE: blob.bin",
      "FILE: picture.png",
    ].join("\n");
    const carl = await joined("Carl", { agents: [recorded, reporting("reporter", report)] });
    const task = await sendTo(carl, ["file"]);
    const res = await call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "reporter",
    });
    const id = res.json<Run>().id;
    await reach(id, "needs-look", carl);
    expect((await call(carl.desk, "POST", `/api/runs/${id}/done`, {})).statusCode).toBe(200);
    const done = await reach(id, "done", carl);
    const types = [];
    for (const proof of done.proofs) {
      const down = await call(ash.desk, "GET", `/api/files/${proof.value}`);
      types.push(down.headers["content-type"]);
    }
    expect(types).toEqual([
      "text/plain; charset=utf-8",
      "text/plain",
      "application/octet-stream",
      "image/png",
    ]);
  });
});

describe("attachments", () => {
  it("are written inside the task's in/ only, whatever names and ids the hub gives", async () => {
    // The hub refuses such names (apps/hub); the desk does not take a hub's word for it.
    const home = join(root, "stub-desk");
    const ctx = {
      home,
      hub: () => ({ download: async () => new Response("bytes") }),
    } as unknown as DeskContext;
    const file = { id: "f1", size: 5, mime: "text/plain" };
    for (const name of ["../../escape.txt", "..", "a/../../b.txt"]) {
      const task = { id: "t1", files: [{ ...file, name }] } as unknown as Task;
      await expect(fetchAttachments(ctx, task)).rejects.toMatchObject({ status: 502 });
    }
    const twice = {
      id: "t1",
      files: [
        { ...file, name: "notes.txt" },
        { ...file, id: "../../..", name: "notes.txt" },
      ],
    } as unknown as Task;
    await expect(fetchAttachments(ctx, twice)).rejects.toMatchObject({ status: 502 });
    expect(existsSync(join(home, "tasks", "escape.txt"))).toBe(false);
    expect(existsSync(join(home, "tasks", "..-notes.txt"))).toBe(false);
    expect(existsSync(join(home, "tasks", "t1", "b.txt"))).toBe(false);
    for (const id of ["..", "../outside", "a/b"]) {
      expect(() => taskFolders(home, id)).toThrow();
    }
    const good = { id: "t2", files: [{ ...file, name: "notes.txt" }] } as unknown as Task;
    expect(await fetchAttachments(ctx, good)).toEqual([
      join(home, "tasks", "t2", "in", "notes.txt"),
    ]);
  });
});

describe("one agent at a time", () => {
  it("starts one run when the same task is executed twice at once", async () => {
    const task = await send();
    const body = { prompt: "", folder: work, agent: "fake", permission: "edits" };
    const url = `/api/tasks/${task.id}/execute`;
    const answers = await Promise.all([
      call(bob.desk, "POST", url, body),
      call(bob.desk, "POST", url, body),
    ]);
    expect(answers.map((res) => res.statusCode).sort()).toEqual([200, 403]);
    expect(starts).toHaveLength(1);
    expect((await call(bob.desk, "GET", "/api/runs")).json<Run[]>()).toHaveLength(1);
  });

  it("never has two turns going when two things are said at once to a run that waits", async () => {
    const going: number[] = [];
    const watching: AgentAdapter = {
      ...recorded,
      start(options) {
        going.push(fake.running());
        return recorded.start(options);
      },
    };
    const carl = await joined("Carl", { agents: [watching] });
    const task = await sendTo(carl);
    const res = await call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "Do it. [ask]",
      folder: work,
      agent: "fake",
    });
    const run = res.json<Run>();
    await reach(run.id, "needs-input", carl);
    const tell = (text: string) => call(carl.desk, "POST", `/api/runs/${run.id}/say`, { text });
    const said = ["Use main.", "And be quick."];
    const answers = await Promise.all(said.map(tell));
    expect(answers.map((answer) => answer.statusCode)).toEqual([204, 204]);
    await reach(run.id, "done", carl);

    // Each turn began once the last had gone. The second message went into the turn the first
    // began, or, when that turn had just ended, into one more turn after it.
    expect(going.every((count) => count === 0)).toBe(true);
    expect([2, 3]).toContain(starts.length);
    const log = await logOf(run.id, carl);
    for (const text of said) {
      expect(log).toContainEqual(expect.objectContaining({ kind: "me", text }));
      const heard =
        log.some((line) => line.text === `Heard: ${text}`) ||
        starts.slice(1).some((start) => start.prompt.includes(text));
      expect(heard, text).toBe(true);
    }
  });
});

describe("the hub away as a run ends", () => {
  it("is told the outcome when it is back", async () => {
    const task = await send();
    const run = await execute(task, "Do it. [ask]");
    await reach(run.id, "needs-input");
    const away = await hubAway();
    expect((await say(run.id, "Use main.")).statusCode).toBe(204);
    await reach(run.id, "done");
    await away.back();
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));
  });

  it("gets the file handed back as soon as it is back, not at the next check", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Do it. [ask]");
    await reach(run.id, "needs-input");
    const away = await hubAway();
    expect((await say(run.id, "Use main.")).statusCode).toBe(204);
    // The file could not be uploaded: the run waits for it.
    await reach(run.id, "needs-proof");
    await away.back();
    await reach(run.id, "needs-look");
    expect((await accept(run.id)).statusCode).toBe(200);
    const done = await reach(run.id, "done");
    expect(done.proofs).toEqual([
      expect.objectContaining({ ...FILE, ok: true, name: "result.txt", size: 6 }),
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    const down = await call(ash.desk, "GET", `/api/files/${seen.result?.proofs[0]?.value}`);
    expect(down.payload).toBe("result");
  });
});

describe("the desk closing while a run is being started", () => {
  /** The scripted agent, installed only once `open()` is called. */
  function slowToCheck(): { adapter: AgentAdapter; checks: () => number; open: () => void } {
    let open = () => {};
    const gate = new Promise<void>((resolve) => {
      open = resolve;
    });
    let checks = 0;
    const adapter: AgentAdapter = {
      ...recorded,
      id: "slow-check",
      async check() {
        checks += 1;
        await gate;
        return { ok: true, version: "1", reason: null };
      },
    };
    return { adapter, checks: () => checks, open };
  }

  it("does not tell the hub the task started, so the task is not left running with no run", async () => {
    const slow = slowToCheck();
    const carl = await joined("Carl", { agents: [recorded, slow.adapter] });
    const task = await sendTo(carl);
    const answer = call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "slow-check",
    });
    await eventually(() => expect(slow.checks()).toBe(1));
    await carl.desk.close();
    desks = desks.filter((desk) => desk !== carl.desk);
    slow.open();

    expectError(await answer, 503);
    expect(starts).toHaveLength(0);
    expect((await onHub(carl, task.id)).status).toBe("waiting");
  });

  it("starts no agent for a question asked as it closes", async () => {
    // The first answer's agent takes its time to go once stopped, so the desk waits for it; the
    // second question's agent is found installed only once the desk has begun to close.
    const slow = slowToCheck();
    let gone = () => {};
    const going = new Promise<void>((resolve) => {
      gone = resolve;
    });
    const lingering: AgentAdapter = {
      id: "lingering",
      name: "Lingering",
      check: async () => ({ ok: true, version: "1", reason: null }),
      models: () => [],
      start() {
        let stopped = () => {};
        const stopping = new Promise<void>((resolve) => {
          stopped = resolve;
        });
        async function* events(): AsyncGenerator<AgentEvent> {
          yield { type: "session", id: "lingering-session", model: null };
          yield { type: "text", text: "Reading the task." };
          await stopping;
          await going;
        }
        return {
          events: events(),
          send() {},
          stop() {
            stopped();
            slow.open();
          },
        };
      },
    };
    const carl = await joined("Carl", { agents: [recorded, slow.adapter, lingering] });
    const [first, second] = [await sendTo(carl), await sendTo(carl)];
    const asked = await call(carl.desk, "POST", `/api/tasks/${first.id}/ask`, {
      text: "What is it about?",
      folder: work,
      agent: "lingering",
    });
    expect(asked.statusCode).toBe(204);
    const answer = call(carl.desk, "POST", `/api/tasks/${second.id}/ask`, {
      text: "And this one?",
      folder: work,
      agent: "slow-check",
    });
    void answer.then(() => gone());
    await eventually(() => expect(slow.checks()).toBe(1));
    await carl.desk.close();
    desks = desks.filter((desk) => desk !== carl.desk);

    expectError(await answer, 503);
    expect(starts).toHaveLength(0);
  });

  it("keeps a run the hub was told of, and starts no agent for it", async () => {
    // Bob's first run works on; his desk stops its agent as it closes, and that is when the hub
    // answers the second run's start.
    let answerStart = () => {};
    const held = new Promise<void>((resolve) => {
      answerStart = resolve;
    });
    let startsSeen = 0;
    // The hub as before, except that it holds the second `start` until it is let go.
    await hub.close();
    hub = await buildHub({ home: join(root, "hub"), invite: INVITE });
    hub.addHook("onRequest", async (request) => {
      if (!request.url.endsWith("/start")) return;
      startsSeen += 1;
      if (startsSeen === 2) await held;
    });
    await hub.listen({ port: Number(new URL(hubUrl).port), host: "127.0.0.1" });
    await eventually(async () => {
      const state = (await call(bob.desk, "GET", "/api/state")).json<DeskState>();
      expect(state.hub.connected).toBe(true);
    });

    let startedBeforeClosing = -1;
    const watched: AgentAdapter = {
      ...recorded,
      start(options) {
        const session = recorded.start(options);
        return {
          ...session,
          stop() {
            startedBeforeClosing = starts.length;
            answerStart();
            session.stop();
          },
        } satisfies AgentSession;
      },
    };
    const bobAgain = await joined("Bobby", { agents: [watched] });
    const first = await sendTo(bobAgain);
    const working = await call(bobAgain.desk, "POST", `/api/tasks/${first.id}/execute`, {
      prompt: "Take your time. [slow]",
      folder: work,
      agent: "fake",
    });
    expect(working.statusCode).toBe(200);
    const second = await sendTo(bobAgain);
    const answer = call(bobAgain.desk, "POST", `/api/tasks/${second.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "fake",
    });
    await eventually(() => expect(startsSeen).toBe(2));
    await bobAgain.desk.close();
    desks = desks.filter((desk) => desk !== bobAgain.desk);
    await answer;

    expect(startedBeforeClosing).toBe(1);
    expect(starts).toHaveLength(1);
    expect(fake.running()).toBe(0);
    // The hub has the task running: the desk kept the run, and finds it waiting when it starts.
    expect((await onHub(bobAgain, second.id)).status).toBe("running");
    const again = await newDesk(bobAgain.home, { agents: [watched] });
    const runs = (await call(again, "GET", "/api/runs")).json<Run[]>();
    expect(runs.find((run) => run.taskId === second.id)).toMatchObject({
      state: "needs-input",
      question: CLOSED_QUESTION,
    });
  });
});

// ── what a run measures, and the note (unit S12) ────────────────────────────

/** An agent whose every turn takes `ms`: its first asks a question, the next is done. */
function timed(ms: number): AgentAdapter {
  const turns = new Map<string, number>();
  return {
    id: "timed",
    name: "Timed agent",
    check: async () => ({ ok: true, version: "1", reason: null }),
    models: () => [],
    start(options) {
      const id = options.resume ?? `timed-${turns.size + 1}`;
      const turn = (turns.get(id) ?? 0) + 1;
      turns.set(id, turn);
      let wake = () => {};
      async function* events(): AsyncGenerator<AgentEvent> {
        yield { type: "session", id, model: "timed-1" };
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, ms);
          wake = () => {
            clearTimeout(timer);
            resolve();
          };
        });
        yield {
          type: "turn-end",
          finalText:
            turn === 1
              ? "SPOT: ask\nQUESTION: Which branch?"
              : "SPOT: done\nSUMMARY: Done.\nLINK: https://example.com/timed",
          denied: [],
          costUsd: 0.01 * turn,
          tokensIn: 100 * turn,
          tokensOut: 10 * turn,
          error: null,
        };
      }
      return { events: events(), send() {}, stop: () => wake() };
    },
  };
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe("what a run measures", () => {
  it("adds up the time each turn worked; the wait for the person between them is not in it", async () => {
    const cy = await joined("Cy", { agents: [timed(200)] });
    const task = await sendTo(cy);
    const res = await call(cy.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "timed",
    });
    const run = res.json<Run>();
    const asked = await reach(run.id, "needs-input", cy);
    expect(asked.usage).toMatchObject({ turns: 1, tokensIn: 100, tokensOut: 10 });
    expect(asked.usage.workMs).toBeGreaterThanOrEqual(190);

    await pause(1000); // the person takes their time
    const said = await call(cy.desk, "POST", `/api/runs/${run.id}/say`, { text: "Use main." });
    expect(said.statusCode).toBe(204);
    const done = await reach(run.id, "done", cy);
    expect(done.usage).toMatchObject({ turns: 2, tokensIn: 200, tokensOut: 20 });
    expect(done.usage.workMs).toBeGreaterThanOrEqual(390);
    expect(done.usage.workMs).toBeLessThan(1000);
    // From start to end holds the wait.
    expect(Date.parse(done.endedAt ?? "") - Date.parse(done.startedAt)).toBeGreaterThan(1300);

    // The sender's result has the same numbers, the agent's name and the times.
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result).toMatchObject({
      summary: "Done.",
      costUsd: 0.02,
      model: "timed-1",
      usage: done.usage,
      agent: "Timed agent",
      startedAt: done.startedAt,
      endedAt: done.endedAt,
      note: "",
    });
  });

  it("a stopped run counts its time until the stop, and the sender gets its numbers", async () => {
    const task = await send();
    const run = await execute(task, "", { model: "hold" });
    await eventually(async () => expect((await logOf(run.id)).length).toBeGreaterThanOrEqual(2));
    await pause(300);
    const stopped = (await call(bob.desk, "POST", `/api/runs/${run.id}/stop`)).json<Run>();
    expect(stopped.state).toBe("stopped");
    // A turn that never ended reported no tokens or cost.
    expect(stopped.usage).toMatchObject({ turns: 1, tokensIn: null, tokensOut: null });
    expect(stopped.usage.workMs).toBeGreaterThanOrEqual(290);

    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("stopped"));
    expect(seen.result).toEqual({
      summary: "",
      proofs: [],
      costUsd: null,
      model: "demo-1",
      usage: stopped.usage,
      agent: "Demo agent",
      startedAt: stopped.startedAt,
      endedAt: stopped.endedAt,
      note: "",
      inputs: [{ at: expect.any(String), by: bob.me.id, kind: "stop", text: "", about: null }],
      inputsCut: false,
      byHand: false,
    });
  });

  it("a failed run gives the sender a result: no summary, the numbers; the reason is the event's", async () => {
    const task = await send();
    const run = await execute(task, "", { model: "fail" });
    const failed = await reach(run.id, "failed");
    expect(failed.usage).toMatchObject({ turns: 1, tokensIn: 1200, tokensOut: 300 });
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("failed"));
    expect(seen.result).toEqual({
      summary: "",
      proofs: [],
      costUsd: 0.01,
      model: "demo-1",
      usage: failed.usage,
      agent: "Demo agent",
      startedAt: failed.startedAt,
      endedAt: failed.endedAt,
      note: "",
      inputs: [],
      inputsCut: false,
      byHand: false,
    });
    expect(seen.events.at(-1)).toMatchObject({ kind: "failed", text: "The tests cannot pass." });
  });

  it("a run stopped while it waits for a proof gives the proofs as far as they were checked", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "", { model: "noproof" });
    await reach(run.id, "needs-proof");
    await call(bob.desk, "POST", `/api/runs/${run.id}/stop`);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("stopped"));
    expect(seen.result?.proofs).toEqual([{ ...FILE, value: "", ok: false }]);
    expect(seen.result?.usage).toMatchObject({ turns: 1, tokensIn: 1200, tokensOut: 300 });
  });

  it("keeps the time a turn worked when the desk closes while its proofs are being checked", async () => {
    // An extension's kind whose check never answers (unit S27): the desk closes while it is asked.
    // Its check leaves a file in its data folder, so the test knows it was asked.
    const folder = join(root, "slow-extension");
    mkdirSync(folder);
    writeFileSync(
      join(folder, "spot-extension.json"),
      JSON.stringify({ id: "slow", name: "Slow", version: "0.1.0", main: "main.js" }),
    );
    writeFileSync(
      join(folder, "main.js"),
      `import { writeFileSync } from "node:fs";
import { join } from "node:path";
export function activate(spot) {
  spot.artifacts.register({
    id: "never",
    label: "Never",
    ask: "link",
    hint: "x",
    report: "This Spot asks for never: give it on a line NEVER: <address>.",
    check: () => {
      writeFileSync(join(spot.home, "asked"), "asked");
      return new Promise(() => {});
    },
  });
}
`,
    );
    const dee = await joined("Dee");
    const added = await call(dee.desk, "POST", "/api/extensions", { path: folder });
    expect(added.statusCode, added.payload).toBe(200);
    const asked = join(dee.home, "extension-data", "slow", "asked");
    const task = await sendTo(dee, ["slow:never"]);
    const res = await call(dee.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "Take your time. [slow]",
      folder: work,
      agent: "fake",
    });
    const run = res.json<Run>();
    await eventually(() => expect(existsSync(asked)).toBe(true), 20_000);
    await dee.desk.close();
    desks = desks.filter((desk) => desk !== dee.desk);

    const again = await newDesk(dee.home);
    const found = (await call(again, "GET", `/api/runs/${run.id}`)).json<Run>();
    expect(found.state).toBe("needs-input");
    expect(found.usage.turns).toBe(1);
    // The [slow] turn worked for a while before its report; that time is still the run's.
    expect(found.usage.workMs).toBeGreaterThan(100);
    expect(found.usage).toMatchObject({ tokensIn: 1200, tokensOut: 300 });
  }, 30_000);

  it("a run carried on after it failed adds the new turn to the same numbers", async () => {
    const task = await send();
    const run = await execute(task, "", { model: "fail" });
    await reach(run.id, "failed");
    expect((await say(run.id, "Try once more.")).statusCode).toBe(204);
    const done = await reach(run.id, "done");
    expect(done.usage).toMatchObject({ turns: 2, tokensIn: 2400, tokensOut: 600 });
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.usage).toEqual(done.usage);
  });
});

describe("the note", () => {
  const note = (who: Who, taskId: string, text: string) =>
    call(who.desk, "PUT", `/api/tasks/${taskId}/note`, { note: text });

  it("the receiver writes one line once the run has ended; the sender's desk hears it", async () => {
    const task = await send();
    expectError(await note(bob, task.id, "Too soon."), 409);
    const run = await execute(task, "");
    await reach(run.id, "done");
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));

    const res = await note(
      bob,
      task.id,
      " Notes are in the file. The upgrade guide still needs a human. ",
    );
    expect(res.statusCode).toBe(200);
    expect(res.json<Task>().result?.note).toBe(
      "Notes are in the file. The upgrade guide still needs a human.",
    );
    await senderSees(task.id, (t) =>
      expect(t.result?.note).toBe("Notes are in the file. The upgrade guide still needs a human."),
    );
    // Bob's desk keeps the hub's answer too.
    const mine = (await call(bob.desk, "GET", `/api/tasks/${task.id}`)).json<Task>();
    expect(mine.result?.note).toBe("Notes are in the file. The upgrade guide still needs a human.");
  });

  it("is refused to the sender (403), and when it is not one line of 200 at most (400)", async () => {
    const task = await send();
    const run = await execute(task, "");
    await reach(run.id, "done");
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expectError(await note(ash, task.id, "From the sender."), 403);
    expectError(await note(bob, task.id, "x".repeat(201)), 400);
    expectError(await note(bob, task.id, "one\ntwo"), 400);
  });
});

// ── what the person gave the agent, and the receipt (unit S17) ──────────────

describe("the inputs: what the person gave the agent", () => {
  const permit = (id: string, allow: boolean) =>
    call(bob.desk, "POST", `/api/runs/${id}/permit`, { allow });
  const kinds = (run: Run) => run.inputs.map((input) => input.kind);

  it("an answer keeps the question; the hub gets the inputs when the run is done", async () => {
    const task = await send();
    const run = await execute(task, "Do it. [ask]");
    await reach(run.id, "needs-input");
    expect((await say(run.id, "Use main.")).statusCode).toBe(204);
    const done = await reach(run.id, "done");
    expect(done.inputs).toEqual([
      {
        at: expect.any(String),
        by: bob.me.id,
        kind: "answer",
        text: "Use main.",
        about: "Which branch should I use?",
      },
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.inputs).toEqual(done.inputs);
    expect(seen.result?.inputsCut).toBe(false);
  });

  it("a message said while it runs; a stop; the hub gets both when it is stopped", async () => {
    const task = await send();
    const run = await execute(task, "", { model: "hold" });
    await eventually(async () => expect((await logOf(run.id)).length).toBeGreaterThanOrEqual(2));
    expect((await say(run.id, "Also check the coupon test.")).statusCode).toBe(204);
    await eventually(async () =>
      expect((await logOf(run.id)).map((line) => line.text)).toContain(
        "Heard: Also check the coupon test.",
      ),
    );
    await call(bob.desk, "POST", `/api/runs/${run.id}/stop`);
    const stopped = await getRun(bob, run.id);
    expect(stopped.inputs.map((input) => [input.kind, input.text, input.about])).toEqual([
      ["message", "Also check the coupon test.", null],
      ["stop", "", null],
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("stopped"));
    expect(seen.result?.inputs).toEqual(stopped.inputs);
  });

  it("a permission allowed and one refused: what was asked for, as the run's screen shows it", async () => {
    const allowed = await execute(await send(), "Push it. [deny]");
    await reach(allowed.id, "needs-permission");
    await permit(allowed.id, true);
    const one = await reach(allowed.id, "done");
    expect(one.inputs).toEqual([
      { at: expect.any(String), by: bob.me.id, kind: "allow", text: "", about: "Bash git push" },
    ]);

    const refused = await execute(await send(), "Push it. [deny]");
    await reach(refused.id, "needs-permission");
    await permit(refused.id, false);
    const two = await reach(refused.id, "done");
    expect(two.inputs.map((input) => [input.kind, input.about])).toEqual([
      ["refuse", "Bash git push"],
    ]);
  });

  it("accepted by hand: with what held, the kinds that had not", async () => {
    await withGitHub(ash, bob);
    const task = await send(["github:pr-merged", "link"]);
    // The pull request is open, not merged; the link holds.
    const run = await execute(task, `Merge it. [pr: ${PR}]`);
    await reach(run.id, "needs-proof");
    await accept(run.id);
    const done = await reach(run.id, "done");
    expect(done.inputs).toEqual([
      {
        at: expect.any(String),
        by: bob.me.id,
        kind: "by-hand",
        text: "",
        about: "Pull request · merged",
      },
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.inputs).toEqual(done.inputs);
  });

  it("in order, through a failure: a run started again keeps what it had and adds to it", async () => {
    const task = await send(["link"]);
    // The scripted agent asks, is refused, fails, then is done without the link.
    const run = await execute(task, "Do it. [ask] [deny] [fail] [noproof]");
    await reach(run.id, "needs-input");
    await say(run.id, "Use main.");
    await reach(run.id, "needs-permission");
    await permit(run.id, false);
    const failed = await reach(run.id, "failed");
    expect(kinds(failed)).toEqual(["answer", "refuse"]);
    // The hub had them with the failure.
    const first = await senderSees(task.id, (t) => expect(t.status).toBe("failed"));
    expect(first.result?.inputs).toEqual(failed.inputs);

    // Said to start it again: a message; then accepted by hand, with the link.
    expect((await say(run.id, "Try once more, from main.")).statusCode).toBe(204);
    await reach(run.id, "needs-proof");
    await accept(run.id, { link: "https://example.com/by-hand" });
    const done = await reach(run.id, "done");
    expect(kinds(done)).toEqual(["answer", "refuse", "message", "by-hand"]);
    expect(done.inputs[2]).toMatchObject({ text: "Try once more, from main.", about: null });
    expect(done.inputs[3]).toMatchObject({ about: "https://example.com/by-hand" });
    const times = done.inputs.map((input) => Date.parse(input.at));
    expect([...times].sort((a, b) => a - b)).toEqual(times);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.inputs).toEqual(done.inputs);
  });

  it("keeps 20,000 characters of a question; past 500 inputs the rest are dropped", async () => {
    const question = `Which of these? ${"q".repeat(25_000)}`;
    const carl = await joined("Carl", { agents: [recorded, reporting("asker", question)] });
    const task = await sendTo(carl);
    const res = await call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "asker",
    });
    const run = res.json<Run>();
    await reach(run.id, "needs-input", carl);
    await call(carl.desk, "POST", `/api/runs/${run.id}/say`, { text: "The first." });
    const asked = await reach(run.id, "needs-input", carl);
    const about = asked.inputs[0]?.about ?? "";
    expect(about).toHaveLength(20_000);
    expect(about.endsWith("q …")).toBe(true);

    // 499 more, as if said before: one more fills it, the next is dropped and the run says so.
    const store = new Store(carl.home);
    const record = store.run(run.id);
    if (!record) throw new Error("no run");
    const filler = { ...asked.inputs[0], kind: "message" as const, text: "x", about: null };
    record.run = { ...record.run, inputs: [...asked.inputs, ...Array(499).fill(filler)] };
    store.putRun(record);
    store.close();
    await call(carl.desk, "POST", `/api/runs/${run.id}/say`, { text: "The 501st." });
    await reach(run.id, "needs-input", carl);
    await call(carl.desk, "POST", `/api/runs/${run.id}/stop`);
    const stopped = await reach(run.id, "stopped", carl);
    expect(stopped.inputs).toHaveLength(500);
    expect(stopped.inputs.at(-1)?.text).toBe("x");
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("stopped"));
    expect(seen.result?.inputs).toHaveLength(500);
    expect(seen.result?.inputsCut).toBe(true);
  });
});

describe("the receipt through the desk", () => {
  const receipt = (who: Who, taskId: string) =>
    call(who.desk, "GET", `/api/tasks/${taskId}/receipt`);

  it("is the hub's: the same for the sender's desk and the receiver's, with the inputs", async () => {
    const task = await send([], { prompt: "Tag the release." });
    expectError(await receipt(ash, task.id), 404);
    const run = await execute(task, "Tag the release, from main. [ask]");
    await reach(run.id, "needs-input");
    expectError(await receipt(bob, task.id), 404);
    await say(run.id, "Use main.");
    await reach(run.id, "done");

    // Asked as soon as the run has ended, the receiver's desk waits for the hub to be told.
    const mine = await receipt(bob, task.id);
    expect(mine.statusCode).toBe(200);
    const body = mine.json<Receipt>();
    expect(Receipt.parse(body)).toEqual(body);
    expect(body).toMatchObject({
      task: { id: task.id, from: ash.me.id, to: bob.me.id },
      status: "done",
      prompts: {
        sent: { by: ash.me.id, text: "Tag the release." },
        run: { by: bob.me.id, text: "Tag the release, from main. [ask]" },
      },
      inputs: [{ kind: "answer", text: "Use main.", about: "Which branch should I use?" }],
      inputsCut: false,
      agent: "Demo agent",
      model: "demo-1",
    });
    expect((await receipt(ash, task.id)).json()).toEqual(body);
    // Carl, who is neither, is refused by the hub.
    const carl = await joined("Carl");
    expectError(await receipt(carl, task.id), 403);
  });

  it("with the hub away: the receiver's desk answers from its own run; the sender's cannot", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Do it. [ask]");
    await reach(run.id, "needs-input");
    await senderSees(task.id, (t) => expect(t.needs).toBe("input"));
    const away = await hubAway();
    await say(run.id, "Use main.");
    // The file cannot be handed back while the hub is away: the run waits for it; accepted by
    // hand, with a link.
    await reach(run.id, "needs-proof");
    await accept(run.id, { link: "https://example.com/by-hand" });
    const done = await reach(run.id, "done");

    const own = await receipt(bob, task.id);
    expect(own.statusCode).toBe(200);
    const body = own.json<Receipt>();
    expect(Receipt.parse(body)).toEqual(body);
    expect(body).toMatchObject({
      task: { id: task.id, title: task.title, from: ash.me.id, to: bob.me.id },
      status: "done",
      startedAt: done.startedAt,
      endedAt: done.endedAt,
      prompts: { run: { by: bob.me.id, text: "Do it. [ask]" } },
      agent: "Demo agent",
      // The run's time and tokens; not its turns (unit S30).
      usage: {
        workMs: done.usage.workMs,
        tokensIn: done.usage.tokensIn,
        tokensOut: done.usage.tokensOut,
      },
      files: [],
      note: "",
    });
    expect(body.usage).not.toHaveProperty("turns");
    expect(body).not.toHaveProperty("followUps");
    expect(body.inputs.map((input) => input.kind)).toEqual(["answer", "by-hand"]);
    expectError(await receipt(ash, task.id), 502);

    // Back: the hub has it all, and answers.
    await away.back();
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    const hubs = (await receipt(ash, task.id)).json<Receipt>();
    expect(hubs.inputs).toEqual(body.inputs);
  });

  it("with the hub away and no run of mine ended, the hub's 502 is passed on", async () => {
    const task = await send();
    const run = await execute(task, "Do it. [ask]");
    await reach(run.id, "needs-input");
    await hubAway();
    expectError(await receipt(bob, task.id), 502);
  });
});

describe("email, a kind of artifact (unit S26)", () => {
  it("an agent hands it back on its report line: held, with who it went to and its subject", async () => {
    const task = await send(["email"]);
    const run = await execute(
      task,
      "Write to Dana. [email: Dana <dana@shop.example.test> | Outage]",
    );
    const done = await reach(run.id, "done");
    // One line of text (unit S27): the subject after " | "; an email is never checked.
    expect(done.proofs).toEqual([
      { ...EMAIL, value: "Dana <dana@shop.example.test> | Outage", ok: true },
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.proofs).toEqual(done.proofs);
    // The run prompt asked for it in one sentence.
    expect(seen.runPrompt).toBe("Write to Dana. [email: Dana <dana@shop.example.test> | Outage]");
  });

  it("by hand on a run that waits for one: Accept with who it went to; refused with no one", async () => {
    const task = await send(["email"]);
    const run = await execute(task, "Do it. [noproof]");
    const held = await reach(run.id, "needs-proof");
    expect(held.proofs).toEqual([{ ...EMAIL, value: "", ok: false }]);
    expect((await logOf(run.id)).map((line) => line.text)).toContain(
      "Waiting for an artifact: Email.",
    );
    // An email is given as a line of text (unit S27): not empty, and one line.
    expectError(await accept(run.id, { text: "" }), 400);
    expectError(await accept(run.id, { text: "Dana | a\nb" }), 400);
    expect((await getRun(bob, run.id)).state).toBe("needs-proof");
    const done = (await accept(run.id, { text: "Dana" })).json<Run>();
    expect(done).toMatchObject({
      state: "done",
      proofs: [{ ...EMAIL, value: "Dana", ok: true }],
    });
    expect(done.inputs.at(-1)).toMatchObject({ kind: "by-hand", about: "Dana" });
    await senderSees(task.id, (t) => expect(t.result?.proofs).toEqual(done.proofs));
  });

  it("finished by hand: who it went to is the artifact; with no one it is refused", async () => {
    const task = await send(["email"]);
    const by = (body: object) => call(bob.desk, "POST", `/api/tasks/${task.id}/done-by-hand`, body);
    // Who it went to is a line of text (unit S27): blank is no one; none given is refused too.
    expectError(await by({ summary: "Wrote to her.", text: "  " }), 400);
    expectError(await by({ summary: "Wrote to her." }), 400);
    const res = await by({ summary: "Wrote to her.", text: "Dana" });
    expect(res.statusCode).toBe(200);
    expect(res.json<Task>().result?.proofs).toEqual([{ ...EMAIL, value: "Dana", ok: true }]);
    // The desk keeps it as what I did by hand.
    const handled = (await call(bob.desk, "GET", "/api/handled")).json<Handled[]>();
    expect(handled[0]).toMatchObject({
      what: "by-hand",
      artifact: { ...EMAIL, value: "Dana", ok: true },
    });
  });
});

describe("an artifact always (unit S22)", () => {
  it("a run done with nothing handed back waits; a file given makes it acceptable", async () => {
    const task = await send();
    const run = await execute(task, "Do it. [noproof]");
    const held = await reach(run.id, "needs-proof");
    expect(held.proofs).toEqual([]);
    expect((await logOf(run.id)).map((line) => line.text)).toContain("Waiting for an artifact.");
    await senderSees(task.id, (t) => expect(t.needs).toBe("proof"));
    // Checked again, nothing has changed.
    expect((await call(bob.desk, "POST", `/api/runs/${run.id}/check`)).json<Run>().state).toBe(
      "needs-proof",
    );
    expectError(await accept(run.id), 422);
    // Not a file at the hub; not both at once.
    expectError(await accept(run.id, { fileId: "no-such-file" }), 422);
    const both = { link: "https://example.com/a", fileId: "no-such-file" };
    expectError(await accept(run.id, both), 400);

    const up = await bob.desk.inject({
      method: "POST",
      url: "/api/files?name=report.md",
      headers: { "content-type": "text/markdown" },
      payload: Buffer.from("# Done\n"),
    });
    const file = up.json<FileRef>();
    const done = (await accept(run.id, { fileId: file.id })).json<Run>();
    expect(done).toMatchObject({
      state: "done",
      proofs: [{ kind: "file", value: file.id, ok: true, name: "report.md" }],
    });
    expect(done.inputs).toEqual([
      { at: expect.any(String), by: bob.me.id, kind: "by-hand", text: "", about: "report.md" },
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.proofs).toEqual(done.proofs);
    // The sender reads it through their own desk.
    const down = await call(ash.desk, "GET", `/api/files/${file.id}`);
    expect(down.body).toBe("# Done\n");
  });

  it("a file given must be one of mine: the task's attachment is refused (422), the run waits", async () => {
    const up = await ash.desk.inject({
      method: "POST",
      url: "/api/files?name=spec.md",
      headers: { "content-type": "text/markdown" },
      payload: Buffer.from("# Spec\n"),
    });
    const attachment = up.json<FileRef>();
    const task = await send([], { fileIds: [attachment.id] });
    const run = await execute(task, "Do it. [noproof]");
    await reach(run.id, "needs-proof");
    // Bob can read it, but the hub takes no file he did not upload as handed back.
    expect((await call(bob.desk, "GET", `/api/files/${attachment.id}`)).statusCode).toBe(200);
    expectError(await accept(run.id, { fileId: attachment.id }), 422);
    expect(await getRun(bob, run.id)).toMatchObject({ state: "needs-proof", inputs: [] });
    await senderSees(task.id, (t) =>
      expect(t).toMatchObject({ status: "running", needs: "proof" }),
    );
  });

  it("a kind asked for that fails is accepted beside another that holds", async () => {
    const report = [
      "SPOT: done",
      "SUMMARY: Opened it, and the preview is up.",
      "PR: https://github.com/example/repo/pull/9",
      "LINK: https://preview.example.test/9",
      "LINK: not-a-link",
    ].join("\n");
    const carl = await joined("Carl", { agents: [recorded, reporting("reporter", report)] });
    await withGitHub(ash, carl);
    const task = await sendTo(carl, ["github:pr-merged"]);
    const res = await call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "reporter",
    });
    // Open, not merged: it waits, with the link it named beside (checked for its form only).
    const held = await reach(res.json<Run>().id, "needs-proof", carl);
    expect(held.proofs).toEqual([
      {
        ...MERGED_PR,
        value: "https://github.com/example/repo/pull/9",
        ok: false,
        note: "It is open, not merged yet.",
      },
      { ...LINK, value: "https://preview.example.test/9", ok: true },
    ]);
    expect((await logOf(held.id, carl)).map((line) => line.text)).toContain(
      "Waiting for an artifact: Pull request · merged.",
    );
    const done = await call(carl.desk, "POST", `/api/runs/${held.id}/done`);
    expect(done.json<Run>()).toMatchObject({ state: "done", proofs: held.proofs });
    expect(done.json<Run>().inputs.at(-1)).toMatchObject({
      kind: "by-hand",
      about: "Pull request · merged",
    });
  });

  it("asked for no kind, what the report names and holds is enough", async () => {
    const report = "SPOT: done\nSUMMARY: Opened it.\nPR: https://github.com/example/repo/pull/9";
    const carl = await joined("Carl", { agents: [recorded, reporting("reporter", report)] });
    // Its PR line is read by the first of GitHub's kinds that holds for it: open.
    await withGitHub(carl);
    const task = await sendTo(carl);
    const res = await call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "reporter",
    });
    const done = await reach(res.json<Run>().id, "done", carl);
    expect(done.proofs).toEqual([
      { ...OPEN_PR, value: "https://github.com/example/repo/pull/9", ok: true },
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.proofs).toEqual(done.proofs);
  });

  it("a pull request named that is closed is no artifact", async () => {
    const report = "SPOT: done\nSUMMARY: Opened it.\nPR: https://github.com/example/repo/pull/9";
    const carl = await joined("Carl", { agents: [recorded, reporting("reporter", report)] });
    await withGitHub(carl);
    prState(carl, "CLOSED");
    const task = await sendTo(carl);
    const res = await call(carl.desk, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: "",
      folder: work,
      agent: "reporter",
    });
    const held = await reach(res.json<Run>().id, "needs-proof", carl);
    expect(held.proofs).toEqual([]);
  });

  it("the run's message asks for an artifact, whatever the task", async () => {
    const run = await execute(await send(), "Do it.");
    await reach(run.id, "done");
    expect(starts[0]?.prompt).toContain("hand back at least one artifact that shows the work");
  });
});

describe("my own look at what my agent made (unit S31)", () => {
  const signals = async (who: Who) =>
    (await call(who.desk, "GET", "/api/state")).json<DeskState>().signals;
  const artifacts = async (who: Who) =>
    (await call(who.desk, "GET", "/api/artifacts")).json<ArtifactFile[]>();

  it("a run that hands back a file waits for me; the sender sees it running, as any started task", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Write the file.");
    const looking = await reach(run.id, "needs-look");
    expect(looking.proofs).toEqual([
      expect.objectContaining({ ...FILE, ok: true, name: "result.txt", size: 6, by: bob.me.id }),
    ]);
    expect(looking.summary).not.toBeNull();
    expect(looking.endedAt).toBeNull();
    expect((await logOf(run.id)).at(-1)).toMatchObject({
      kind: "note",
      text: "Look at what the agent made, then accept it or ask for changes.",
    });
    // The hub has it running, waiting for its receiver's look; nothing is done or in review yet.
    const seen = await senderSees(task.id, (t) => expect(t.needs).toBe("look"));
    expect(seen).toMatchObject({ status: "running", result: null });
    expect(seen.events.map((event) => event.kind)).toEqual(["sent", "started"]);
    // It needs action on Bob's Dashboard; Ash has nothing to do.
    await eventually(async () => expect(await signals(bob)).toEqual({ inbox: 0, dashboard: 1 }));
    expect(await signals(ash)).toEqual({ inbox: 0, dashboard: 0 });
  });

  it("not for a link, an email or an extension's kind, and not for a task finished by hand", async () => {
    await withGitHub(bob);
    const link = await execute(await send(["link"]), "Put it up.");
    await reach(link.id, "done");
    const email = await execute(
      await send(["email"]),
      "Write to Dana. [email: Dana <dana@shop.example.test> | Outage]",
    );
    await reach(email.id, "done");
    const pr = await execute(await send(["github:pr-open"]), `Open it. [pr: ${PR}]`);
    await reach(pr.id, "done");
    // Asked for nothing, the scripted agent hands back a link.
    const plain = await execute(await send(), "Do it.");
    expect((await reach(plain.id, "done")).proofs).toEqual([RESULT_LINK]);
    // By hand, with a file: no run, no look; done at once.
    const task = await send(["file"]);
    const up = await bob.desk.inject({
      method: "POST",
      url: "/api/files?name=notes.md",
      headers: { "content-type": "text/markdown" },
      payload: Buffer.from("# Notes\n"),
    });
    const byHand = await call(bob.desk, "POST", `/api/tasks/${task.id}/done-by-hand`, {
      summary: "Wrote the notes.",
      fileId: up.json<FileRef>().id,
    });
    expect(byHand.json<Task>()).toMatchObject({ status: "done" });
  });

  it("Accept: the task goes on as it would have at the run's end; nothing is given with it", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Write the file.");
    const looking = await reach(run.id, "needs-look");
    expectError(await accept(run.id, { link: "https://example.com/other" }), 400);
    const accepted = (await accept(run.id)).json<Run>();
    expect(accepted).toMatchObject({ state: "done", proofs: looking.proofs });
    expect(accepted.inputs).toEqual([]);
    expect((await logOf(run.id)).at(-1)).toMatchObject({ kind: "note", text: "Accepted." });
    const seen = await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    expect(seen.result?.proofs).toEqual(looking.proofs);
    expect(await signals(bob)).toEqual({ inbox: 0, dashboard: 0 });
    // Done, it is accepted no more.
    expectError(await accept(run.id), 409);
  });

  it("Accept on a task sent with Review before done: it goes to its sender's review", async () => {
    const task = await send(["file"], { review: true });
    const run = await execute(task, "Write the file.");
    await reach(run.id, "needs-look");
    expect((await accept(run.id)).statusCode).toBe(200);
    await senderSees(task.id, (t) => expect(t.status).toBe("in-review"));
    await eventually(async () => expect(await signals(ash)).toEqual({ inbox: 1, dashboard: 0 }));
  });

  it("Ask for changes: what I write goes to the agent in the same session; it runs again and stops for my look again", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Write the file.");
    await reach(run.id, "needs-look");
    const turns = starts.length;
    expect((await say(run.id, "Name the limit in the file.")).statusCode).toBe(204);
    expect(starts).toHaveLength(turns + 1);
    expect(starts.at(-1)).toMatchObject({
      prompt: "Name the limit in the file.",
      resume: expect.stringMatching(/^fake-/),
    });
    // Still nothing for the sender but a started task.
    const again = await reach(run.id, "needs-look");
    expect(again.inputs.at(-1)).toMatchObject({
      kind: "message",
      text: "Name the limit in the file.",
    });
    expect(again.proofs).toEqual([
      expect.objectContaining({ ...FILE, ok: true, name: "result.txt" }),
    ]);
    const seen = await senderSees(task.id, (t) => expect(t.needs).toBe("look"));
    expect(seen.status).toBe("running");
    expect((await accept(run.id)).json<Run>().state).toBe("done");
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));
  });

  it("a desk that was closed when it happened catches up: the sender's hears of it as a started task; the receiver's keeps the look through a restart", async () => {
    const task = await send(["file"]);
    // Ash's desk is closed while Bob's agent works and hands back its file.
    await ash.desk.close();
    desks = desks.filter((desk) => desk !== ash.desk);
    const run = await execute(task, "Write the file.");
    await reach(run.id, "needs-look");
    ash = { ...ash, desk: await newDesk(ash.home) };
    const seen = await senderSees(task.id, (t) => expect(t.needs).toBe("look"));
    expect(seen).toMatchObject({ status: "running", result: null });
    expect(await signals(ash)).toEqual({ inbox: 0, dashboard: 0 });

    // Bob's desk closes and starts again: the run still waits for his look, and counts.
    await bob.desk.close();
    desks = desks.filter((desk) => desk !== bob.desk);
    bob = { ...bob, desk: await newDesk(bob.home) };
    expect((await getRun(bob, run.id)).state).toBe("needs-look");
    await eventually(async () => expect((await signals(bob)).dashboard).toBe(1));
    expect((await accept(run.id)).json<Run>().state).toBe("done");
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));
  });

  it("lists the file on Artifacts for the one who made it and for the sender, with who made it and with what", async () => {
    const task = await send(["file"]);
    const run = await execute(task, "Write the file.");
    const looking = await reach(run.id, "needs-look");
    const fileId = looking.proofs[0]?.value ?? "";
    // While it waits for my look: mine to see; the sender has nothing yet.
    expect(await artifacts(bob)).toEqual([
      {
        id: fileId,
        name: "result.txt",
        size: 6,
        taskId: task.id,
        title: task.title,
        by: bob.me.id,
        agent: expect.any(String),
        byHand: false,
        at: expect.any(String),
      },
    ]);
    expect(await artifacts(ash)).toEqual([]);
    await accept(run.id);
    await senderSees(task.id, (t) => expect(t.status).toBe("done"));
    const [mine] = await artifacts(bob);
    await eventually(async () => expect(await artifacts(ash)).toEqual([mine]));
    expect(mine).toMatchObject({ id: fileId, by: bob.me.id, byHand: false });
    // Someone the task never reached sees none of it.
    const cleo = await joined("Cleo");
    expect(await artifacts(cleo)).toEqual([]);
  });
});

describe("review before done (unit S22)", () => {
  const signOff = (who: Who, id: string) => call(who.desk, "POST", `/api/tasks/${id}/sign-off`);
  const giveBack = (who: Who, id: string, reason: string) =>
    call(who.desk, "POST", `/api/tasks/${id}/return`, { reason });
  const signals = async (who: Who) =>
    (await call(who.desk, "GET", "/api/state")).json<DeskState>().signals;

  it("done goes to review; returned, the run asks with the reason; signed off, it is done", async () => {
    const task = await send([], { review: true });
    expect(task.review).toBe(true);
    const run = await execute(task, "Do it.");
    const first = await reach(run.id, "done");
    const inReview = await senderSees(task.id, (t) => expect(t.status).toBe("in-review"));
    expect(inReview.result?.proofs).toEqual(first.proofs);
    // It is the sender's to review: it counts in their In, not in the receiver's.
    await eventually(async () => expect(await signals(ash)).toEqual({ inbox: 1, dashboard: 0 }));
    expect(await signals(bob)).toEqual({ inbox: 0, dashboard: 0 });

    // Only the sender, only with what should change.
    expectError(await signOff(bob, task.id), 403);
    expectError(await giveBack(bob, task.id, "Mine."), 403);
    expectError(await giveBack(ash, task.id, "   "), 400);
    const reason = "The 429 needs a Retry-After header.";
    const back = await giveBack(ash, task.id, reason);
    expect(back.json<Task>()).toMatchObject({ status: "running", needs: "input" });

    // The receiver's run waits for them, asked what the sender wants changed.
    const asked = await reach(run.id, "needs-input");
    expect(asked.question).toBe(`Ash wants changes: ${reason}`);
    expect(asked.proofs).toEqual([]);
    expect(asked.endedAt).toBeNull();
    expect((await logOf(run.id)).at(-1)).toMatchObject({
      kind: "ask",
      text: `Ash wants changes: ${reason}`,
    });
    await eventually(async () => expect((await signals(bob)).dashboard).toBe(1));
    // Not in review now: nothing to sign off (the hub's 403, as for every move out of turn).
    expectError(await signOff(ash, task.id), 403);

    // Answered, the same session carries on, and the work is in review again.
    const turns = starts.length;
    expect((await say(run.id, reason)).statusCode).toBe(204);
    const again = await reach(run.id, "done");
    expect(starts).toHaveLength(turns + 1);
    expect(starts.at(-1)?.resume).not.toBeNull();
    expect(starts.at(-1)?.prompt).toBe(reason);
    expect(again.inputs.at(-1)).toMatchObject({
      kind: "answer",
      text: reason,
      about: `Ash wants changes: ${reason}`,
    });
    await senderSees(task.id, (t) => expect(t.status).toBe("in-review"));
    // One return reopens the run once.
    await pause(60);
    expect((await getRun(bob, run.id)).state).toBe("done");

    const signed = await signOff(ash, task.id);
    expect(signed.json<Task>()).toMatchObject({ status: "done" });
    await eventually(async () =>
      expect((await call(bob.desk, "GET", `/api/tasks/${task.id}`)).json<Task>().status).toBe(
        "done",
      ),
    );
    expect((await call(ash.desk, "GET", `/api/tasks/${task.id}/receipt`)).json()).toMatchObject({
      status: "done",
      returned: 1,
      inputs: [expect.objectContaining({ kind: "answer", text: reason })],
    });
    expectError(await signOff(ash, task.id), 403);
  });

  it("a return that came while the receiver's desk was closed reopens the run when it starts", async () => {
    const task = await send([], { review: true });
    const run = await execute(task, "Do it.");
    await reach(run.id, "done");
    await senderSees(task.id, (t) => expect(t.status).toBe("in-review"));
    await bob.desk.close();
    desks = desks.filter((desk) => desk !== bob.desk);

    const reason = "Say what the limit is in the README.";
    expect((await giveBack(ash, task.id, reason)).statusCode).toBe(200);

    const again = await newDesk(bob.home);
    bob = { ...bob, desk: again };
    const asked = await reach(run.id, "needs-input");
    expect(asked.question).toBe(`Ash wants changes: ${reason}`);
    expect((await say(run.id, reason)).statusCode).toBe(204);
    await reach(run.id, "done");
    await senderSees(task.id, (t) => expect(t.status).toBe("in-review"));
  });

  it("a task done by hand and returned waits in the receiver's inbox again", async () => {
    const task = await send([], { review: true });
    const done = await call(bob.desk, "POST", `/api/tasks/${task.id}/done-by-hand`, {
      summary: "Done in the gateway.",
      link: "https://git.example.test/pull/482",
    });
    expect(done.json<Task>()).toMatchObject({ status: "in-review" });
    // The desk keeps its record of it, for the receiver's Dashboard.
    const handled = async () =>
      (await call(bob.desk, "GET", "/api/state")).json<DeskState>().handled;
    expect((await handled()).map((record) => record.taskId)).toEqual([task.id]);

    const back = await giveBack(ash, task.id, "Link the issue too.");
    expect(back.json<Task>()).toMatchObject({ status: "waiting", needs: null });
    await eventually(async () => expect(await handled()).toEqual([]));
    await eventually(async () => expect((await signals(bob)).inbox).toBe(1));
  });
});
