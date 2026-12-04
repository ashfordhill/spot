import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildAskPrompt, buildRunPrompt, type LogLine, type ProofKind, type Run } from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildDesk } from "../app.ts";
import { ALLOWED_TEXT, REFUSED_TEXT } from "../runs.ts";
import {
  allowedOutput,
  CHECK_HEAD,
  carryOut,
  planOf,
  QUESTION_KINDS,
  questionKind,
  questionOf,
  readBrief,
  refusalOf,
} from "./acting.ts";
import { ACTED_DELAY, type FakeAgent, fakeAgent, HOLD_LINES, scriptOf } from "./fake.ts";
import { builtInAgents } from "./registry.ts";
import type { AgentEvent, AgentSession, StartOptions } from "./types.ts";

/*
 * The scripted agent's acted way (unit S18): lines made from the task, the same for the same task;
 * each mark's ending; each kind of later turn; a held run's slow lines; the ask panel's answer;
 * its pace. The plain way is tested where it always was (adapters.test.ts, runs.test.ts) and is
 * checked unchanged here once more.
 */

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "spot-fake-test-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

type Task = { title: string; done: string; prompt?: string; proofs?: ProofKind[] };
const health: Task = {
  title: "Add the health endpoint",
  done: "GET /health answers 200 with the version.",
  prompt:
    "Add GET /health to the API, next to /ready and in the same style. It should answer 200 with the version from package.json.",
};

const messageOf = (task: Task) =>
  buildRunPrompt({
    task: { title: task.title, done: { text: task.done, proofs: task.proofs ?? [] } },
    senderName: "Bob",
    prompt: task.prompt ?? "",
    attachmentPaths: [],
    outFolder: join(root, "out"),
  });

const options = (more: Partial<StartOptions> = {}): StartOptions => ({
  cwd: "/work/feed-service",
  prompt: messageOf(health),
  extraDirs: [],
  permission: "edits",
  model: null,
  resume: null,
  allow: [],
  ...more,
});

const acted = (more: Parameters<typeof fakeAgent>[0] = {}) =>
  fakeAgent({ acted: true, delayMs: 0, ...more });

async function collect(session: AgentSession): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for await (const event of session.events) events.push(event);
  return events;
}

/** The lines it said, as "text: …", "tool: …", "out: …". */
const said = (events: AgentEvent[]) =>
  events.flatMap((event) =>
    event.type === "text" || event.type === "tool" || event.type === "out"
      ? [`${event.type}: ${event.text}`]
      : [],
  );
const endOf = (events: AgentEvent[]) => {
  const end = events.findLast((event) => event.type === "turn-end");
  if (end?.type !== "turn-end") throw new Error("The turn did not end.");
  return end;
};
const sessionOf = (events: AgentEvent[]) => {
  const found = events.find((event) => event.type === "session");
  return found?.type === "session" ? found.id : "";
};

/** A turn, then the session to carry on. */
async function turn(agent: FakeAgent, more: Partial<StartOptions> = {}) {
  const events = await collect(agent.start(options(more)));
  return { events, lines: said(events), end: endOf(events), id: sessionOf(events) };
}

describe("the plain way", () => {
  it("is as it was, and the default", async () => {
    const events = await collect(fakeAgent({ delayMs: 0 }).start(options({ model: "demo-1" })));
    expect(said(events)).toEqual(["text: Looking at the task.", "tool: Read README.md"]);
    // Asked for no kind of artifact, it gives a link (unit S22).
    expect(endOf(events).finalText).toBe(
      "SPOT: done\nSUMMARY: GET /health answers 200 with the version.\nLINK: https://example.com/result",
    );
  });

  it("is what the registry gives without SPOT_SCRIPTED_ACTING; with it, the acted way", async () => {
    const scripted = (env: NodeJS.ProcessEnv) => {
      const agent = builtInAgents(env).find((adapter) => adapter.id === "fake") as FakeAgent;
      agent.pace(0);
      return agent;
    };
    const plain = await turn(scripted({ SPOT_SCRIPTED_AGENT: "1" }));
    expect(plain.lines).toHaveLength(2);
    const actedTurn = await turn(scripted({ SPOT_SCRIPTED_AGENT: "1", SPOT_SCRIPTED_ACTING: "1" }));
    expect(actedTurn.lines.length).toBeGreaterThanOrEqual(8);
  });
});

describe("the acted way's first turn", () => {
  it("restates the job, looks around, says what it will change, works and is done", async () => {
    const { lines, end } = await turn(acted());
    expect(lines.length).toBeGreaterThanOrEqual(8);
    expect(lines.length).toBeLessThanOrEqual(14);
    expect(lines[0]).toMatch(/^text: .*add the health endpoint.*GET \/health answers 200/);
    expect(lines.slice(1, 5)).toEqual([
      "tool: Read README.md",
      "out: # feed-service",
      'tool: Grep "health"',
      expect.stringMatching(/^out: \d+ matches in \d files$/),
    ]);
    // What it will change, from the prompt; its work; the check passing.
    expect(lines).toContainEqual(
      expect.stringMatching(/^text: .*Add GET \/health to the API.*src\/health-endpoint\.ts/),
    );
    expect(lines).toContain("tool: Edit src/health-endpoint.ts");
    expect(lines).toContain("tool: Bash pnpm test");
    expect(lines).toContainEqual(expect.stringMatching(/^out: \d+ passed$/));
    // It closes saying what it did, then the report; asked for no kind of artifact, it hands back
    // its notes (unit S22).
    expect(end.finalText).toMatch(
      /^Done\. I changed src\/health-endpoint\.ts.*, and the tests pass\. [\w-]+\.md is handed back\.\nSPOT: done\nSUMMARY: GET \/health answers 200 with the version\.\nFILE: \S+\.md$/,
    );
    expect(lines.at(-1)).toBe(`text: ${end.finalText}`);
    expect(end).toMatchObject({ denied: [], error: null, costUsd: 0.01, tokensIn: 1200 });
  });

  it("gives the same lines for the same task, and other lines for another", async () => {
    const one = await turn(acted());
    const again = await turn(acted());
    expect(again.lines).toEqual(one.lines);
    const other = await turn(acted(), {
      prompt: messageOf({
        title: "Rename the billing flags",
        done: "No billing flag has its old name.",
      }),
    });
    expect(other.lines).not.toEqual(one.lines);
    expect(other.lines.join("\n")).toContain("src/billing-flags.ts");
  });

  it("hands back the proofs asked for: a pull request, a file it writes, a link", async () => {
    const task = { ...health, proofs: ["pr-open", "file", "link"] as ProofKind[] };
    const { lines, end } = await turn(acted(), { prompt: messageOf(task) });
    const path = join(root, "out", "health-endpoint-notes.md");
    expect(lines).toContain("tool: Bash gh pr create --fill");
    expect(lines).toContain(`tool: Write ${path}`);
    expect(end.finalText.split("\n").slice(-4)).toEqual([
      "SUMMARY: GET /health answers 200 with the version.",
      "PR: https://github.com/example/repo/pull/7",
      `FILE: ${path}`,
      "LINK: https://example.com/result",
    ]);
    expect(readFileSync(path, "utf8")).toContain("# Add the health endpoint");
    expect(lines.length).toBeLessThanOrEqual(14);
  });

  it("ends as each mark says, in words that fit the task", async () => {
    const plan = planOf(readBrief(messageOf(health), "/work/feed-service"));

    const asked = await turn(acted(), { model: "ask" });
    expect(asked.end.finalText).toMatch(/\nSPOT: ask\nQUESTION: .+\?$/);
    expect(QUESTION_KINDS.map((kind) => questionOf(plan, kind))).toContain(
      asked.end.finalText.split("QUESTION: ")[1],
    );

    const denied = await turn(acted(), { model: "deny" });
    expect(denied.end.denied).toEqual([refusalOf(plan)]);
    expect(denied.lines).toContain(`tool: ${refusalOf(plan).tool} ${refusalOf(plan).input}`);

    const failed = await turn(acted(), { model: "fail" });
    expect(failed.end.finalText).toMatch(
      /\nSPOT: failed\nREASON: The tests cannot pass: "GET \/health answers 200 with the version" expects /,
    );
    expect(failed.lines.filter((line) => line.startsWith("out: 1 failed: "))).toHaveLength(2);

    const crashed = await turn(acted(), { model: "crash" });
    expect(crashed.end.error).toBe("agent crashed while running pnpm test");

    const silent = await turn(acted(), { model: "silent" });
    expect(silent.end.finalText).toBe("I think that is everything.");

    const file = { ...health, proofs: ["file"] as ProofKind[] };
    const noProof = await turn(acted(), { model: "noproof", prompt: messageOf(file) });
    expect(noProof.end.finalText).toMatch(/\nSPOT: done\nSUMMARY: [^\n]+$/);
    expect(existsSync(join(root, "out"))).toBe(false);

    for (const one of [asked, denied, failed, crashed, silent, noProof]) {
      expect(one.lines.length).toBeGreaterThanOrEqual(8);
      expect(one.lines.length).toBeLessThanOrEqual(14);
    }
  });

  it("asks each kind of question with what its own lines named", async () => {
    const found = new Map<string, string[]>();
    for (let i = 0; found.size < QUESTION_KINDS.length && i < 200; i++) {
      const task = { ...health, title: `Add the health endpoint ${i}` };
      const plan = planOf(readBrief(messageOf(task), "/w"));
      const kind = questionKind(plan, 0);
      if (found.has(kind)) continue;
      found.set(kind, (await turn(acted(), { model: "ask", prompt: messageOf(task) })).lines);
    }
    expect([...found.keys()].sort()).toEqual([...QUESTION_KINDS].sort());
    // "Which of the two": both files were named by its search.
    expect(found.get("files")).toContainEqual(
      expect.stringMatching(/^out: \d+ matches in 2 files: src\/\S+\.ts, src\/legacy\/\S+\.ts$/),
    );
    // "May I change the test": the test failed first.
    expect(found.get("test")).toContainEqual(expect.stringMatching(/^out: 1 failed: /));
  });

  it("takes in what it is told while it works, and still ends as its mark says", async () => {
    const agent = acted({ delayMs: 5 });
    const session = agent.start(options({ model: "ask" }));
    session.send("use the staging bucket instead");
    const events = await collect(session);
    const lines = said(events);
    expect(lines).toContain("text: Noted: use the staging bucket instead.");
    expect(lines).toContain(
      "text: Done in src/health-endpoint.ts: use the staging bucket instead.",
    );
    expect(endOf(events).finalText).toContain("SPOT: ask");
  });

  it("carries out a message once it has said what it will change; answers a question at once", async () => {
    const agent = acted({ delayMs: 2 });
    const session = agent.start(options());
    session.send("use the staging bucket instead");
    session.send("what have you changed so far?");
    const lines = said(await collect(session));
    expect(lines[1]).toMatch(/^text: So far I have read nothing yet, and changed nothing yet\./);
    const planned = lines.findIndex((line) =>
      /^text: (The prompt says|From the prompt):/.test(line),
    );
    const noted = lines.indexOf("text: Noted: use the staging bucket instead.");
    expect(planned).toBeGreaterThan(1);
    expect(noted).toBe(planned + 1);
    expect(lines[noted + 1]).toBe("tool: Edit src/health-endpoint.ts");
  });
});

describe("the acted way's later turns", () => {
  it("after an answer: uses it, works on and is done", async () => {
    const agent = acted();
    const first = await turn(agent, { model: "ask" });
    const next = await turn(agent, { prompt: "Main, please.", resume: first.id, model: "ask" });
    expect(next.lines[0]).toBe("text: Using main, please.");
    expect(next.lines.length).toBeGreaterThanOrEqual(3);
    expect(next.lines.length).toBeLessThanOrEqual(7);
    expect(next.end.finalText).toContain("SPOT: done");
  });

  it("says what began the turn first, then what it is told meanwhile; its test count never goes down", async () => {
    const agent = acted({ delayMs: 2 });
    const first = await turn(agent, { model: "ask,deny" });
    const session = agent.start(options({ prompt: "main", resume: first.id, model: "ask,deny" }));
    session.send("Log each key that gets a 429.");
    const lines = said(await collect(session));
    expect(lines.slice(0, 2)).toEqual([
      "text: Using main.",
      "text: Noted: Log each key that gets a 429.",
    ]);
    const counts = lines.flatMap((line) => /^out: (\d+) passed$/.exec(line)?.[1] ?? []).map(Number);
    expect(counts.length).toBeGreaterThan(1);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
  });

  it("after an answer, a [deny] that comes next is refused", async () => {
    const agent = acted();
    const first = await turn(agent, { model: "ask,deny" });
    const next = await turn(agent, { prompt: "main", resume: first.id, model: "ask,deny" });
    expect(next.lines[0]).toBe("text: Using main.");
    expect(next.end.denied).toHaveLength(1);
    expect(next.lines.length).toBeLessThanOrEqual(7);
  });

  it("after allowed: runs the tool it was refused, shows what it gave, and is done", async () => {
    const agent = acted();
    const first = await turn(agent, { model: "deny" });
    const [refused] = first.end.denied;
    if (!refused) throw new Error("Nothing was refused.");
    const plan = planOf(readBrief(messageOf(health), "/work/feed-service"));
    const next = await turn(agent, {
      prompt: ALLOWED_TEXT,
      resume: first.id,
      allow: [refused.tool],
      model: "deny",
    });
    expect(next.lines.slice(0, 3)).toEqual([
      "text: Thank you. Running it now.",
      `tool: ${refused.tool} ${refused.input}`,
      `out: ${allowedOutput(plan, refused)}`,
    ]);
    expect(next.end).toMatchObject({ denied: [] });
    expect(next.end.finalText).toContain("SPOT: done");
  });

  it("after refused: does something else, is done, and says in its summary what it left out", async () => {
    const agent = acted();
    const push = { ...health, title: "Push the health endpoint branch" };
    const first = await turn(agent, { model: "deny", prompt: messageOf(push) });
    const next = await turn(agent, { prompt: REFUSED_TEXT, resume: first.id, model: "deny" });
    expect(next.lines[0]).toBe("text: Then I will leave it on this machine for you to push.");
    expect(next.lines).not.toContain("tool: Bash git push origin health-endpoint");
    expect(next.end.finalText).toContain(
      "SUMMARY: GET /health answers 200 with the version. Left out: Bash git push origin health-endpoint, which was refused.",
    );
  });

  it("after a message (waiting for a proof): takes it in, carries it out and is done", async () => {
    const agent = acted();
    const first = await turn(agent, { model: "noproof" });
    const next = await turn(agent, { prompt: "Name it /healthz.", resume: first.id });
    expect(next.lines.slice(0, 4)).toEqual([
      "text: Noted: Name it /healthz.",
      "tool: Edit src/health-endpoint.ts",
      "text: Done in src/health-endpoint.ts: name it /healthz.",
      "tool: Bash pnpm test",
    ]);
    expect(next.end.finalText).toContain("SPOT: done");
  });

  it("answers a question with where it is, the files it named and what is left", async () => {
    const agent = acted();
    const first = await turn(agent, { model: "noproof" });
    const next = await turn(agent, { prompt: "what have you changed so far?", resume: first.id });
    expect(next.lines[0]).toMatch(
      /^text: So far I have read README\.md.*, and changed src\/health-endpoint\.ts.*\. I am .+ now\. What is left: making sure GET \/health answers 200 with the version\.$/,
    );
  });

  it("started again after it failed or was stopped: picks up where it was and is done", async () => {
    const agent = acted();
    const failed = await turn(agent, { model: "fail" });
    const again = await turn(agent, { prompt: "Try the cache.", resume: failed.id });
    expect(again.lines[0]).toBe("text: Picking up where I stopped: running pnpm test.");
    expect(again.lines[1]).toBe("text: Noted: Try the cache.");
    expect(again.end.finalText).toContain("SPOT: done");

    const slow = acted({ delayMs: 20 });
    const session = slow.start(options({ model: "hold" }));
    const events: AgentEvent[] = [];
    for await (const event of session.events) {
      events.push(event);
      if (said(events).length === 3) session.stop();
    }
    const resumed = await turn(slow, { prompt: "Carry on.", resume: sessionOf(events) });
    expect(resumed.lines[0]).toMatch(/^text: Picking up where I stopped: /);
    // "Carry on" says only to go on: nothing is noted or fixed for it (unit S25).
    expect(resumed.lines.join("\n")).not.toMatch(/Noted: Carry on|Fixed in/);
    expect(resumed.end.finalText).toContain("SPOT: done");
  });

  it("told to carry on and something more, takes in the more (unit S25)", async () => {
    const agent = acted();
    const failed = await turn(agent, { model: "fail" });
    const again = await turn(agent, {
      prompt: "Carry on, and keep the wait under ten seconds in all.",
      resume: failed.id,
    });
    expect(again.lines[0]).toBe("text: Picking up where I stopped: running pnpm test.");
    expect(again.lines[1]).toBe("text: Noted: keep the wait under ten seconds in all.");
    expect(again.lines).toContain(
      "text: Done in src/health-endpoint.ts: keep the wait under ten seconds in all.",
    );
  });

  describe("a desk started again, with its sessions kept (unit S25)", () => {
    let folder = "";
    beforeEach(() => {
      folder = mkdtempSync(join(tmpdir(), "spot-scripted-"));
    });
    afterEach(() => rmSync(folder, { recursive: true, force: true }));

    it("carries on a refusal it was allowed, as before it stopped", async () => {
      const keep = join(folder, "scripted-sessions.json");
      const first = await turn(acted({ keep }), { model: "deny" });
      const [refused] = first.end.denied;
      if (!refused) throw new Error("Nothing was refused.");
      const again = acted({ keep });
      const next = await turn(again, {
        prompt: ALLOWED_TEXT,
        resume: first.id,
        allow: [refused.tool],
      });
      expect(next.lines.slice(0, 2)).toEqual([
        "text: Thank you. Running it now.",
        `tool: ${refused.tool} ${refused.input}`,
      ]);
      expect(next.lines.join("\n")).not.toMatch(/Noted: You may use it now/);
      expect(next.end.finalText).toContain("SPOT: done");
    });

    it("picks up a turn the desk's closing cut off where it was", async () => {
      const keep = join(folder, "scripted-sessions.json");
      const session = acted({ keep, delayMs: 5 }).start(options({ model: "hold" }));
      const events: AgentEvent[] = [];
      for await (const event of session.events) {
        events.push(event);
        if (said(events).length === 3) break;
      }
      const again = acted({ keep });
      session.stop();
      const next = await turn(again, { prompt: "Carry on.", resume: sessionOf(events) });
      expect(next.lines[0]).toBe("text: Picking up where I was.");
      expect(next.lines.join("\n")).not.toMatch(/Noted: Carry on|src\/carry/);
      expect(next.end.finalText).toContain("SPOT: done");
    });
  });

  it("carries on a session it never saw (the desk started again)", async () => {
    const next = await turn(acted(), { prompt: "Go on.", resume: "fake-gone" });
    expect(next.lines[0]).toBe("text: Picking up where I was.");
    expect(next.end.finalText).toContain("SPOT: done");
  });
});

describe("an email (unit S26)", () => {
  const dana: Task = {
    title: "Reply to Dana about the staging outage",
    done: "Dana knows what happened and when staging is back.",
    proofs: ["email"],
  };

  it("the plain way says it sent one, to the sender about the title, or as its mark says", async () => {
    const plain = fakeAgent({ delayMs: 0 });
    const end = endOf(await collect(plain.start(options({ prompt: messageOf(dana) }))));
    expect(end.finalText).toBe(
      "SPOT: done\nSUMMARY: Dana knows what happened and when staging is back.\nEMAIL: Bob | Reply to Dana about the staging outage",
    );
    const marked = endOf(
      await collect(
        plain.start(
          options({
            prompt: messageOf(dana),
            model: "[email: Dana <dana@shop.example.test> | Staging is back]",
          }),
        ),
      ),
    );
    expect(marked.finalText).toContain("EMAIL: Dana <dana@shop.example.test> | Staging is back");
    expect(scriptOf("Do it. [email: Dana | Outage]", null).email).toBe("Dana | Outage");
  });

  it("the acted way too, and it says it will send it", async () => {
    const { end } = await turn(acted(), { prompt: messageOf(dana) });
    expect(end.finalText).toContain("EMAIL: Bob | Reply to Dana about the staging outage");
    expect(end.finalText).not.toContain("FILE:");
  });
});

describe("marks that give their words (unit S23)", () => {
  it("are read from the message, or from the model when the message has none", () => {
    const model =
      '[ask: Rename them there too, or keep aliases?] [deny: Bash psql "$URL" -f a.sql] [summary: Done as asked.] [file: notes.md] [link: https://shop-web.example.test/x]';
    expect(scriptOf("No marks.", model)).toEqual({
      marks: ["ask", "deny"],
      words: ["Rename them there too, or keep aliases?", 'Bash psql "$URL" -f a.sql'],
      summary: "Done as asked.",
      file: "notes.md",
      link: "https://shop-web.example.test/x",
      email: null,
    });
    expect(scriptOf("Push it. [fail: The build fails.]", "hold")).toMatchObject({
      marks: ["fail"],
      words: ["The build fails."],
    });
    expect(scriptOf("No marks.", "ask,deny")).toMatchObject({
      marks: ["ask", "deny"],
      words: [null, null],
      summary: null,
    });
  });

  it("ask, are refused, fail and are done in those words", async () => {
    const asked = await turn(acted(), { model: "[ask: Which of the two flags?]" });
    expect(asked.end.finalText).toContain("QUESTION: Which of the two flags?");

    const agent = acted();
    const refused = await turn(agent, {
      model: '[deny: Bash psql "$STAGING_URL" -f backfill.sql]',
    });
    expect(refused.end.denied).toEqual([
      { tool: "Bash", input: 'psql "$STAGING_URL" -f backfill.sql' },
    ]);
    expect(refused.lines.at(-2)).toBe('tool: Bash psql "$STAGING_URL" -f backfill.sql');
    const allowed = await turn(agent, {
      prompt: ALLOWED_TEXT,
      resume: refused.id,
      allow: ["Bash"],
    });
    expect(allowed.lines.slice(0, 2)).toEqual([
      "text: Thank you. Running it now.",
      'tool: Bash psql "$STAGING_URL" -f backfill.sql',
    ]);
    expect(allowed.end.finalText).toContain("SPOT: done");

    const reason = "Could not finish: 2 of 14 search tests fail after the index change.";
    const failed = await turn(acted(), { model: `[fail: ${reason}]` });
    expect(failed.end.finalText).toContain(`REASON: ${reason}`);
    expect(failed.lines.some((line) => line.startsWith("out: 1 failed"))).toBe(false);

    const done = await turn(acted(), {
      prompt: messageOf({ ...health, proofs: ["file", "link"] }),
      model:
        "[summary: The endpoint answers.] [file: health.md] [link: https://shop-web.example.test/h]",
    });
    expect(done.end.finalText).toContain("SUMMARY: The endpoint answers.");
    expect(done.end.finalText).toContain("LINK: https://shop-web.example.test/h");
    const file = /FILE: (.+)$/m.exec(done.end.finalText)?.[1] ?? "";
    expect(file.endsWith("/health.md")).toBe(true);
    expect(existsSync(file)).toBe(true);
  });
});

describe("what it is told, said back (unit S23)", () => {
  it("a message that says what is wrong is fixed, not repeated as done", () => {
    const plan = planOf(readBrief(messageOf(health), "/work/feed-service"), messageOf(health));
    expect(carryOut(plan, "Use the staging bucket instead.", 1)[1]?.text).toBe(
      `Done in ${plan.file}: use the staging bucket instead.`,
    );
    const fixed = carryOut(plan, "The last page is still empty when the total is 20.", 1);
    expect(fixed.map((step) => step.text)).toEqual([
      `Edit ${plan.file}`,
      `Fixed in ${plan.file}; that case is covered now.`,
      `Bash ${plan.check}`,
      `${plan.base + 1} passed`,
    ]);
    expect(carryOut(plan, "try the index", 1, false)).toHaveLength(2);
  });

  it("takes in what it is told between lines, never between a tool and what it gave back", async () => {
    const agent = acted({ delayMs: 3 });
    const session = agent.start(options());
    session.send("Use the staging bucket instead.");
    const lines = said(await collect(session));
    lines.forEach((line, i) => {
      if (line.startsWith("out: ")) expect(lines[i - 1], lines.join("\n")).toMatch(/^tool: /);
    });
  });

  it("a turn that fails in its mark's words counts no tests for what it is told", async () => {
    const agent = acted({ delayMs: 2 });
    const session = agent.start(options({ model: "[fail: Could not finish: 2 of 14 fail.]" }));
    session.send("try the trigram index first");
    const lines = said(await collect(session));
    expect(lines).toContain("text: Noted: try the trigram index first.");
    expect(lines.some((line) => /^out: \d+ passed$/.test(line))).toBe(false);
    expect(lines.at(-1)).toContain("REASON: Could not finish: 2 of 14 fail.");
  });
});

describe("a held run in the acted way", () => {
  it("adds a work line every holdMs, takes in what it is told, and never ends until stopped", async () => {
    const agent = acted({ delayMs: 1, holdMs: 30 });
    const session = agent.start(options({ model: "hold" }));
    const events: AgentEvent[] = [];
    const reading = (async () => {
      for await (const event of session.events) events.push(event);
    })();
    const until = async (ok: () => boolean) => {
      for (let i = 0; i < 400 && !ok(); i++) await new Promise((done) => setTimeout(done, 5));
      expect(ok()).toBe(true);
    };
    // Its first lines, then the slow ones: a Read, an Edit, a test run with its output.
    await until(() => said(events).length >= 14);
    const slow = said(events).slice(-5).join("\n");
    expect(slow).toMatch(/tool: (Read|Edit|Bash) /);

    session.send("use the staging bucket instead");
    await until(() => said(events).includes("text: Noted: use the staging bucket instead."));
    await until(() =>
      said(events).includes(
        "text: Done in src/health-endpoint.ts: use the staging bucket instead.",
      ),
    );
    session.send("what have you changed so far?");
    await until(() => said(events).some((line) => line.startsWith("text: So far I have read")));
    const answer = said(events).find((line) => line.startsWith("text: So far")) ?? "";
    expect(answer).toContain("changed src/health-endpoint.ts");

    expect(events.some((event) => event.type === "turn-end")).toBe(false);
    session.stop();
    await reading;
    expect(events.some((event) => event.type === "turn-end")).toBe(false);
    expect(agent.running()).toBe(0);
  });

  it(`stops adding lines at ${HOLD_LINES}, then only waits`, async () => {
    const agent = acted({ delayMs: 0, holdMs: 1 });
    const session = agent.start(options({ model: "hold" }));
    const events: AgentEvent[] = [];
    const reading = (async () => {
      for await (const event of session.events) events.push(event);
    })();
    for (let i = 0; i < 400 && said(events).length < HOLD_LINES; i++) {
      await new Promise((done) => setTimeout(done, 5));
    }
    await new Promise((done) => setTimeout(done, 100));
    expect(said(events).length).toBeLessThanOrEqual(HOLD_LINES);
    expect(said(events).length).toBeGreaterThan(HOLD_LINES - 3);
    // Told something, it still takes it in.
    session.send("Done yet?");
    await new Promise((done) => setTimeout(done, 50));
    expect(said(events).at(-1)).toMatch(/^text: So far I have read/);
    session.stop();
    await reading;
  });
});

describe("asking the acted way about a task", () => {
  const ask = (question: string, more: Partial<StartOptions> = {}) =>
    options({
      permission: "read",
      prompt: buildAskPrompt({
        task: {
          title: "Add a dark mode to the docs site",
          prompt: "",
          done: { text: "Every page of the docs reads well in the dark.", proofs: [] },
        },
        senderName: "Ash",
        attachmentPaths: [],
        question,
      }),
      ...more,
    });

  it("answers the kind of question, then says what it would check before running", async () => {
    const agent = acted();
    const events = await collect(agent.start(ask("what is unclear here?")));
    const end = endOf(events);
    const [first, checks] = end.finalText.split("\n\n");
    expect(first).toBe(
      'Some things in "Add a dark mode to the docs site" are not said; the list is below.',
    );
    expect(checks?.split("\n")).toEqual([
      CHECK_HEAD,
      "- There is no prompt: only the title and The Definition of Done say what to do.",
      '- The Definition of Done has no number or name to check it by: "Every page of the docs reads well in the dark."',
    ]);
    expect(said(events)).toEqual([`text: ${first}`, `text: ${checks}`]);

    // A later question in the same session is about the same task.
    const later = await collect(
      agent.start(
        options({
          permission: "read",
          prompt: "How long will it take?",
          resume: sessionOf(events),
        }),
      ),
    );
    expect(endOf(later).finalText).toMatch(
      /^About \d steps: read the README, .*docs\/dark-mode\.md/,
    );
  });
});

describe("the acted way's pace", () => {
  const timed = async (agent: FakeAgent) => {
    const began = Date.now();
    await collect(agent.start(options()));
    return Date.now() - began;
  };

  it("is 350 ms between lines unless SPOT_FAKE_DELAY or delayMs says otherwise", async () => {
    const before = process.env.SPOT_FAKE_DELAY;
    delete process.env.SPOT_FAKE_DELAY;
    try {
      expect(ACTED_DELAY).toBe(350);
      const agent = fakeAgent({ acted: true });
      const session = agent.start(options());
      const reading = session.events[Symbol.asyncIterator]();
      await reading.next();
      const began = Date.now();
      await reading.next();
      expect(Date.now() - began).toBeGreaterThanOrEqual(300);
      session.stop();
      process.env.SPOT_FAKE_DELAY = "0";
      expect(await timed(fakeAgent({ acted: true }))).toBeLessThan(300);
    } finally {
      if (before === undefined) delete process.env.SPOT_FAKE_DELAY;
      else process.env.SPOT_FAKE_DELAY = before;
    }
  });

  it("is set by pace, and put back by pace(null)", async () => {
    const agent = acted();
    agent.pace(40);
    expect(await timed(agent)).toBeGreaterThanOrEqual(8 * 40);
    agent.pace(null);
    expect(await timed(agent)).toBeLessThan(200);
  });
});

describe("PUT /api/agents/fake/delay", () => {
  it("paces the desk's scripted agent: 204; a bad body 400; no scripted agent 404", async () => {
    const fake = acted();
    const desk = await buildDesk({
      home: join(root, "desk"),
      webDist: join(root, "none"),
      agents: [fake],
    });
    const none = await buildDesk({ home: join(root, "bare"), webDist: join(root, "none") });
    try {
      const put = (app: FastifyInstance, payload: object) =>
        app.inject({ method: "PUT", url: "/api/agents/fake/delay", payload });
      expect((await put(desk, { ms: 30 })).statusCode).toBe(204);
      const began = Date.now();
      await collect(fake.start(options()));
      expect(Date.now() - began).toBeGreaterThanOrEqual(8 * 30);
      expect((await put(desk, { ms: null })).statusCode).toBe(204);
      expect((await put(desk, { ms: "fast" })).statusCode).toBe(400);
      expect((await put(desk, { ms: -1 })).statusCode).toBe(400);
      expect((await put(none, { ms: 20 })).statusCode).toBe(404);
    } finally {
      await desk.close();
      await none.close();
    }
  });
});

describe("an acted run through the desk", () => {
  it("logs what its tools gave back, and takes in what is said to a held run", async () => {
    const hub = await buildHub({ home: join(root, "hub"), invite: "spot-test" });
    await hub.listen({ port: 0, host: "127.0.0.1" });
    const hubUrl = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
    const desk = await buildDesk({
      home: join(root, "ash"),
      webDist: join(root, "none"),
      hubRetryMs: 100,
      agents: [acted({ delayMs: 2, holdMs: 60_000 })],
    });
    try {
      const call = async <T>(method: string, url: string, payload?: unknown): Promise<T> => {
        const res = await desk.inject({ method: method as "GET", url, payload: payload as object });
        expect(res.statusCode, res.body).toBeLessThan(300);
        return (res.body ? res.json() : null) as T;
      };
      const { me } = await call<{ me: { id: string } }>("POST", "/api/join", {
        hubUrl,
        invite: "spot-test",
        name: "Ash",
      });
      const task = await call<{ id: string }>("POST", "/api/tasks", {
        to: me.id,
        title: "Speed up the image proxy",
        prompt: "Cache the resized images.",
        done: { text: "A cached image comes back in under 100 ms.", proofs: [] },
      });
      const folder = join(root, "shop-web");
      mkdirSync(folder);
      const run = await call<Run>("POST", `/api/tasks/${task.id}/execute`, {
        prompt: "Cache the resized images.",
        folder,
        agent: "fake",
        model: "hold",
      });
      const log = () => call<LogLine[]>("GET", `/api/runs/${run.id}/log`);
      const until = async (ok: (lines: LogLine[]) => boolean) => {
        for (let i = 0; i < 400; i++) {
          if (ok(await log())) return;
          await new Promise((done) => setTimeout(done, 10));
        }
        throw new Error(`Not in the log: ${JSON.stringify(await log())}`);
      };
      await until((lines) =>
        lines.some((line) => line.kind === "tool" && line.text.startsWith("Edit ")),
      );
      const lines = await log();
      const readme = lines.findIndex((line) => line.text === "Read README.md");
      expect(lines[readme + 1]).toMatchObject({ kind: "out", text: "# shop-web" });

      await call("POST", `/api/runs/${run.id}/say`, { text: "use the staging bucket instead" });
      await until((all) =>
        all.some(
          (line) => line.kind === "agent" && line.text === "Noted: use the staging bucket instead.",
        ),
      );
      await until((all) =>
        all.some(
          (line) =>
            line.kind === "agent" && line.text.endsWith(": use the staging bucket instead."),
        ),
      );
      await call("POST", `/api/runs/${run.id}/say`, { text: "what have you changed so far?" });
      await until((all) =>
        all.some(
          (line) =>
            line.kind === "agent" &&
            /^So far I have read .*changed src\/image-proxy\.ts/.test(line.text),
        ),
      );
      expect((await call<Run>("GET", `/api/runs/${run.id}`)).state).toBe("running");
      const stopped = await call<Run>("POST", `/api/runs/${run.id}/stop`);
      expect(stopped.inputs.map((input) => input.kind)).toEqual(["message", "message", "stop"]);
    } finally {
      await desk.close();
      await hub.close();
    }
  });
});
