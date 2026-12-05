import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { JoinResult, Metrics, Person, PersonMeasures, Task } from "@spot/core";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildHub } from "./app.ts";

/*
 * Prompt metrics (unit S35): `GET /metrics?period=…`, each measure against Spots made for it
 * through the hub's own routes, at their edges. The hub is in seed mode, so each move is dated
 * (x-spot-at) and the counts are taken at a fixed now.
 */

const INVITE = "spot-metrics-invite";
const NOW = "2026-12-05T12:00:00.000Z";
const DAY = 24 * 60 * 60 * 1000;
/** `days` days before now, and `minutes` more. */
const ago = (days: number, minutes = 0) =>
  new Date(Date.parse(NOW) - days * DAY + minutes * 60_000).toISOString();

let home: string;
let hub: FastifyInstance;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "spot-metrics-test-"));
  hub = await buildHub({ home, invite: INVITE, seed: true });
});

afterEach(async () => {
  await hub.close();
  rmSync(home, { recursive: true, force: true });
});

type Who = { token: string; person: Person };

async function joinHub(name: string): Promise<Who> {
  const res = await hub.inject({
    method: "POST",
    url: "/join",
    payload: { invite: INVITE, name },
    headers: { "x-spot-at": ago(90) },
  });
  expect(res.statusCode).toBe(200);
  return res.json<JoinResult>();
}

async function as<T>(who: Who, method: string, url: string, when: string, payload?: object) {
  const res = await hub.inject({
    method: method as "GET",
    url,
    headers: { authorization: `Bearer ${who.token}`, "x-spot-at": when },
    ...(payload ? { payload } : {}),
  });
  expect(res.statusCode, `${method} ${url}: ${res.body}`).toBe(200);
  return res.json<T>();
}

const LINK = {
  kind: "link",
  value: "https://shop.example.test/done",
  ok: true,
  ask: "link",
  label: "Link",
  checked: true,
};

type SendMore = { title?: string; prompt?: string; done?: string; review?: boolean };

const send = (from: Who, to: Who, when: string, more: SendMore = {}) =>
  as<Task>(from, "POST", "/tasks", when, {
    to: to.person.id,
    title: more.title ?? "Tidy the seeds",
    prompt: more.prompt ?? "Tidy the seeds in billing.",
    done: { text: more.done ?? "The seeds load.", proofs: [] },
    fileIds: [],
    review: more.review ?? false,
  });

const start = (who: Who, task: Task, when: string, runPrompt = task.prompt) =>
  as<Task>(who, "POST", `/tasks/${task.id}/start`, when, { runPrompt });

type Ending = {
  /** Tokens in and out; null: the agent reported none. */
  tokens?: [number | null, number | null];
  /** What the receiver said while it worked, and answered. */
  said?: string[];
  answered?: string[];
  summary?: string;
};

/** The receiver finishes a started Spot as done, at `when`. */
function finish(who: Who, task: Task, when: string, ending: Ending = {}) {
  const [tokensIn, tokensOut] = ending.tokens ?? [1000, 200];
  const inputs = [
    ...(ending.said ?? []).map((text) => ({
      at: when,
      by: who.person.id,
      kind: "message",
      text,
      about: null,
    })),
    ...(ending.answered ?? []).map((text) => ({
      at: when,
      by: who.person.id,
      kind: "answer",
      text,
      about: "Which one?",
    })),
    { at: when, by: who.person.id, kind: "allow", text: "", about: "Bash pnpm test" },
  ];
  return as<Task>(who, "POST", `/tasks/${task.id}/finish`, when, {
    outcome: "done",
    summary: ending.summary ?? "The seeds load.",
    proofs: [LINK],
    usage: { workMs: 60_000, turns: 1, tokensIn, tokensOut },
    agent: "Claude Code",
    startedAt: when,
    endedAt: when,
    inputs,
  });
}

/** Sent, run and done: `to` runs it at `when`. */
async function ranDone(from: Who, to: Who, when: string, ending: Ending = {}, more: SendMore = {}) {
  const task = await send(from, to, when, more);
  await start(to, task, when);
  return finish(to, task, when, ending);
}

const byHand = (who: Who, task: Task, when: string) =>
  as<Task>(who, "POST", `/tasks/${task.id}/done-by-hand`, when, {
    summary: "Merged it.",
    artifact: LINK,
  });
const reject = (who: Who, task: Task, when: string, reason = "Which seeds?") =>
  as<Task>(who, "POST", `/tasks/${task.id}/reject`, when, { reason });
const revise = (who: Who, task: Task, when: string) =>
  as<Task>(who, "POST", `/tasks/${task.id}/revise`, when, {
    title: task.title,
    prompt: task.prompt,
    done: task.done,
    fileIds: [],
  });
const pass = (who: Who, task: Task, to: Who, when: string) =>
  as<Task>(who, "POST", `/tasks/${task.id}/pass`, when, { to: to.person.id });
const withdraw = (who: Who, task: Task, when: string) =>
  as<Task>(who, "POST", `/tasks/${task.id}/withdraw`, when);

const metrics = (who: Who, period = "30d", when = NOW) =>
  as<Metrics>(who, "GET", `/metrics?period=${period}`, when);

/** A person's row of the answer. */
const of = (answer: Metrics, who: Who): PersonMeasures => {
  const row = answer.people.find((person) => person.id === who.person.id);
  if (!row) throw new Error(`${who.person.name} has no row.`);
  return row;
};

const ZERO = {
  handled: 0,
  forwarded: 0,
  sentBack: 0,
  done: 0,
  tokensSpent: 0,
  promptsPerSpot: null,
  tokensPerSpot: null,
  sent: 0,
  cameBack: 0,
  promptChanged: 0,
};

let ash: Who;
let bob: Who;
let cleo: Who;

beforeEach(async () => {
  ash = await joinHub("Ash");
  bob = await joinHub("Bob");
  cleo = await joinHub("Cleo");
});

describe("the route", () => {
  it("needs a token", async () => {
    const res = await hub.inject({ method: "GET", url: "/metrics" });
    expect(res.statusCode).toBe(401);
  });

  it("takes the three periods, the last 30 days when none is given, and refuses any other", async () => {
    for (const period of ["7d", "30d", "all"]) {
      expect((await metrics(ash, period)).period).toBe(period);
    }
    const left = await as<Metrics>(ash, "GET", "/metrics", NOW);
    expect(left).toMatchObject({ period: "30d", since: ago(30), until: NOW });
    expect((await metrics(ash, "all")).since).toBeNull();
    const bad = await hub.inject({
      method: "GET",
      url: "/metrics?period=1y",
      headers: { authorization: `Bearer ${ash.token}` },
    });
    expect(bad.statusCode).toBe(400);
  });

  it("gives everyone on the hub a row, in the hub's order, with nothing to count", async () => {
    const answer = await metrics(ash);
    expect(answer.me).toBe(ash.person.id);
    expect(answer.people.map((person) => person.name)).toEqual(["Ash", "Bob", "Cleo"]);
    for (const row of answer.people) expect(row).toMatchObject(ZERO);
    expect(answer.words).toEqual([]);
  });

  it("gives everyone's numbers to anyone, the same numbers whoever asks", async () => {
    await ranDone(bob, ash, ago(2));
    const asAsh = await metrics(ash);
    const asCleo = await metrics(cleo);
    expect(asCleo.people).toEqual(asAsh.people);
    expect(of(asCleo, ash).done).toBe(1);
  });
});

describe("done, tokens and prompts: the Spots a person finished", () => {
  it("counts a Spot an agent ran: done, its tokens, its prompts", async () => {
    await ranDone(bob, ash, ago(2), {
      tokens: [1000, 200],
      said: ["Also the docs."],
      answered: ["The blue one."],
    });
    expect(of(await metrics(ash), ash)).toMatchObject({
      done: 1,
      handled: 1,
      tokensSpent: 1200,
      // The prompt as run, a message and an answer; the permission allowed is no prompt.
      promptsPerSpot: 3,
      tokensPerSpot: 1200,
    });
  });

  it("counts a Spot done by hand as done, with no tokens and no prompts", async () => {
    const task = await send(bob, ash, ago(2));
    await byHand(ash, task, ago(2));
    expect(of(await metrics(ash), ash)).toMatchObject({
      done: 1,
      tokensSpent: 0,
      promptsPerSpot: null,
      tokensPerSpot: null,
    });
  });

  it("leaves a run that reported no tokens out of the tokens, not out of the prompts", async () => {
    await ranDone(bob, ash, ago(2), { tokens: [null, null], said: ["Again."] });
    await ranDone(bob, ash, ago(3), { tokens: [3000, null] });
    expect(of(await metrics(ash), ash)).toMatchObject({
      done: 2,
      tokensSpent: 3000,
      tokensPerSpot: 3000,
      promptsPerSpot: 1.5,
    });
  });

  it("gives the mean of the prompts and the median of the tokens", async () => {
    await ranDone(bob, ash, ago(1), { tokens: [900, 100] });
    await ranDone(bob, ash, ago(2), { tokens: [2500, 500], said: ["More.", "And more."] });
    await ranDone(bob, ash, ago(3), { tokens: [1800, 200], said: ["More."] });
    expect(of(await metrics(ash), ash)).toMatchObject({
      tokensSpent: 6000,
      tokensPerSpot: 2000,
      promptsPerSpot: 2,
    });
    await ranDone(bob, ash, ago(4), { tokens: [3500, 500] });
    // Four: the mean of the two in the middle, 2000 and 3000.
    expect(of(await metrics(ash), ash).tokensPerSpot).toBe(2500);
  });

  it("counts what is not done for nobody: a run under way, failed, or under review", async () => {
    const running = await send(bob, ash, ago(2));
    await start(ash, running, ago(2));
    const failed = await send(bob, ash, ago(2));
    await start(ash, failed, ago(2));
    await as(ash, "POST", `/tasks/${failed.id}/finish`, ago(2), {
      outcome: "failed",
      summary: "No.",
    });
    const review = await send(bob, ash, ago(3), { review: true });
    await start(ash, review, ago(3));
    await finish(ash, review, ago(3));
    expect(of(await metrics(ash), ash)).toMatchObject({ done: 0, tokensSpent: 0 });
    // Signed off, it is done, when it was signed off: in a week that begins after its run ended
    // and before the sign-off, not in one that begins after the sign-off.
    await as(bob, "POST", `/tasks/${review.id}/sign-off`, ago(1));
    expect(of(await metrics(ash, "7d", ago(-5)), ash).done).toBe(1);
    expect(of(await metrics(ash, "7d", ago(-6, 12 * 60)), ash).done).toBe(0);
  });
});

describe("sent, came back and prompt changed: the Spots a person sent", () => {
  it("counts a Spot sent to someone else", async () => {
    await send(bob, ash, ago(2));
    await send(bob, cleo, ago(2));
    expect(of(await metrics(ash), bob)).toMatchObject({ sent: 2, cameBack: 0, promptChanged: 0 });
    expect(of(await metrics(ash), ash).sent).toBe(0);
  });

  it("counts a Spot sent back twice as one that came back, and two sent back by its receiver", async () => {
    const task = await send(bob, ash, ago(5));
    await reject(ash, task, ago(5));
    await revise(bob, task, ago(4));
    await reject(ash, task, ago(4));
    const answer = await metrics(ash);
    expect(of(answer, bob)).toMatchObject({ sent: 1, cameBack: 1 });
    expect(of(answer, ash)).toMatchObject({ sentBack: 2, handled: 2 });
  });

  it("counts a prompt changed by the receiver before it ran; space at its ends does not count", async () => {
    const changed = await send(bob, ash, ago(2), { prompt: "Tidy the seeds." });
    await start(ash, changed, ago(2), "Tidy the seeds. Leave the users table alone.");
    const spaced = await send(bob, ash, ago(2), { prompt: "Tidy the seeds." });
    await start(ash, spaced, ago(2), "  Tidy the seeds.\n");
    const same = await send(bob, ash, ago(2));
    await start(ash, same, ago(2));
    const waiting = await send(bob, ash, ago(2));
    expect(waiting.runPrompt).toBeNull();
    expect(of(await metrics(ash), bob)).toMatchObject({ sent: 4, promptChanged: 1 });
  });
});

describe("forwarded and sent back: what a person handed on or back", () => {
  it("counts each pass: one passed on twice is a pass for each who passed it", async () => {
    const task = await send(bob, ash, ago(3));
    await pass(ash, task, cleo, ago(3));
    await pass(cleo, task, ash, ago(2));
    await pass(ash, task, cleo, ago(1));
    const answer = await metrics(ash);
    expect(of(answer, ash)).toMatchObject({ forwarded: 2, handled: 2 });
    expect(of(answer, cleo)).toMatchObject({ forwarded: 1, handled: 1 });
    expect(of(answer, bob)).toMatchObject({ sent: 1, forwarded: 0 });
  });

  it("adds forwarded, sent back and done into handled", async () => {
    const passed = await send(bob, ash, ago(3));
    await pass(ash, passed, cleo, ago(3));
    const back = await send(bob, ash, ago(3));
    await reject(ash, back, ago(3));
    await ranDone(bob, ash, ago(2));
    await ranDone(cleo, ash, ago(2));
    expect(of(await metrics(ash), ash)).toMatchObject({
      forwarded: 1,
      sentBack: 1,
      done: 2,
      handled: 4,
    });
  });
});

describe("a Spot to oneself", () => {
  it("counts for what its person did, and in nothing about sending", async () => {
    await ranDone(ash, ash, ago(2), { tokens: [500, 100], said: ["Faster."] });
    expect(of(await metrics(ash), ash)).toMatchObject({
      done: 1,
      tokensSpent: 600,
      promptsPerSpot: 2,
      sent: 0,
      forwarded: 0,
    });
  });

  it("passed on, it was sent when its sender passed it: a sending, not a forwarding", async () => {
    const mine = await send(ash, ash, ago(10));
    await pass(ash, mine, bob, ago(3));
    expect(of(await metrics(ash, "7d"), ash)).toMatchObject({ sent: 1, forwarded: 0, handled: 0 });
    // Passed on by its new receiver, it is a forwarding of theirs.
    await pass(bob, mine, cleo, ago(2));
    expect(of(await metrics(ash, "7d"), bob).forwarded).toBe(1);
  });
});

describe("a withdrawn Spot", () => {
  it("counts nowhere: not sent, not came back, not sent back", async () => {
    const task = await send(bob, ash, ago(3));
    await reject(ash, task, ago(3));
    const passed = await send(bob, ash, ago(3));
    await pass(ash, passed, cleo, ago(3));
    await withdraw(bob, task, ago(2));
    await withdraw(bob, passed, ago(2));
    const answer = await metrics(ash);
    expect(of(answer, bob)).toMatchObject({ sent: 0, cameBack: 0 });
    expect(of(answer, ash)).toMatchObject({ sentBack: 0, forwarded: 0, handled: 0 });
    expect(of(answer, cleo)).toMatchObject(ZERO);
    // Restored, it counts again.
    await as(bob, "POST", `/tasks/${task.id}/restore`, ago(1));
    expect(of(await metrics(ash), bob)).toMatchObject({ sent: 1, cameBack: 1 });
  });
});

describe("the three periods", () => {
  it("counts each thing by when it happened: the last 7 days, the last 30, all time", async () => {
    await ranDone(bob, ash, ago(3), { tokens: [100, 0] });
    await ranDone(bob, ash, ago(20), { tokens: [200, 0] });
    await ranDone(bob, ash, ago(60), { tokens: [400, 0] });
    const back = await send(cleo, ash, ago(40));
    await reject(ash, back, ago(10));
    const passed = await send(cleo, ash, ago(45));
    await pass(ash, passed, bob, ago(45));
    const counts = async (period: string) => {
      const answer = await metrics(ash, period);
      const me = of(answer, ash);
      return [
        me.done,
        me.tokensSpent,
        me.sentBack,
        me.forwarded,
        me.handled,
        of(answer, cleo).sent,
      ];
    };
    expect(await counts("7d")).toEqual([1, 100, 0, 0, 1, 0]);
    expect(await counts("30d")).toEqual([2, 300, 1, 0, 3, 0]);
    expect(await counts("all")).toEqual([3, 700, 1, 1, 5, 2]);
  });

  it("counts a Spot sent by when it was sent, and done by when it was done", async () => {
    const task = await send(bob, ash, ago(40));
    await start(ash, task, ago(2));
    await finish(ash, task, ago(2));
    const answer = await metrics(ash);
    expect(of(answer, bob).sent).toBe(0);
    expect(of(answer, ash).done).toBe(1);
  });
});

describe("the most used words", () => {
  const MANNER = [
    "Maybe keep the cache small. Also check the docs, but quickly.",
    "Maybe split it in two. Also the tests, but only the fast ones.",
    "Maybe ask Mo first. Also, keep it small, but tidy.",
  ];

  it("gives the asker their own words, from the prompts they sent and the prompts they gave their agent", async () => {
    await send(ash, bob, ago(3), { prompt: MANNER[0] });
    await send(ash, ash, ago(3), { prompt: MANNER[1] });
    // Ash's own prompt after the first, in a run of a Spot Bob sent.
    await ranDone(bob, ash, ago(2), { said: [MANNER[2] ?? ""] });
    const words = (await metrics(ash)).words.map((word) => word.text);
    expect(words).toEqual(expect.arrayContaining(["maybe", "also", "but"]));
  });

  it("gives nobody another's words: Bob's prompts are Bob's alone", async () => {
    for (const prompt of MANNER) await send(bob, ash, ago(3), { prompt });
    expect((await metrics(ash)).words).toEqual([]);
    expect((await metrics(cleo)).words).toEqual([]);
    expect((await metrics(bob)).words.map((word) => word.text)).toContain("maybe");
  });

  it("counts the prompt as run for nobody: not its sender's, not its receiver's", async () => {
    for (const prompt of ["Tidy it.", "Tidy them.", "Tidy all."]) {
      const task = await send(bob, ash, ago(3), { prompt });
      await start(ash, task, ago(3), "Perhaps perhaps perhaps.");
      await finish(ash, task, ago(3));
    }
    expect((await metrics(ash)).words).toEqual([]);
    expect((await metrics(bob)).words).toEqual([{ text: "tidy", count: 3 }]);
  });

  it("counts the prompts written in the period, and none of a withdrawn Spot", async () => {
    await send(ash, bob, ago(3), { prompt: "Maybe now." });
    await send(ash, bob, ago(20), { prompt: "Maybe later." });
    await send(ash, bob, ago(50), { prompt: "Maybe never." });
    const gone = await send(ash, bob, ago(2), { prompt: "Maybe not." });
    expect((await metrics(ash, "all")).words).toEqual([{ text: "maybe", count: 4 }]);
    await withdraw(ash, gone, ago(1));
    expect((await metrics(ash, "all")).words).toEqual([{ text: "maybe", count: 3 }]);
    expect((await metrics(ash, "30d")).words).toEqual([]);
  });
});

describe("what the answer holds", () => {
  it("holds no prompt, title, Definition of Done, reason, summary or note, whole or in part", async () => {
    // Every text carries a marked sentence; Bob's prompts and what Ash gives her agent carry
    // marked words of their own, three times each, so section 4 lets them through to their writer.
    const marked = (where: string) => `Quokka ${where} zebrafish marker sentence.`;
    const tasks: Task[] = [];
    for (let k = 0; k < 3; k += 1) {
      const task = await send(bob, ash, ago(3, k), {
        title: marked("titlemark"),
        prompt: `${marked("promptmark")} Bobword.`,
        done: marked("donemark"),
      });
      tasks.push(task);
      await start(ash, task, ago(3, k), marked("runmark"));
      await finish(ash, task, ago(3, k), {
        said: [`${marked("saidmark")} Ashword.`],
        summary: marked("summarymark"),
      });
      await as(ash, "PUT", `/tasks/${task.id}/note`, ago(3, k), { note: marked("notemark") });
    }
    const back = await send(bob, ash, ago(2), { prompt: "Fix it." });
    await reject(ash, back, ago(2), marked("reasonmark"));

    const asAsh = JSON.stringify(await metrics(ash));
    const asBob = JSON.stringify(await metrics(bob));
    const asCleo = JSON.stringify(await metrics(cleo));
    for (const answer of [asAsh, asBob, asCleo]) {
      // No marked sentence, whole, in any case.
      expect(answer).not.toMatch(/quokka \w+ zebrafish marker sentence/i);
      for (const mark of [
        "titlemark",
        "donemark",
        "runmark",
        "summarymark",
        "notemark",
        "reasonmark",
      ]) {
        expect(answer).not.toContain(mark);
      }
    }
    // A word of a prompt reaches its writer alone, as a word or in a short phrase.
    expect(asBob).toContain('"bobword"');
    expect(asBob).toContain("promptmark");
    expect(asAsh).not.toContain("bobword");
    expect(asAsh).not.toContain("promptmark");
    expect(asAsh).toContain('"ashword"');
    expect(asAsh).toContain("saidmark");
    expect(asBob).not.toContain("ashword");
    expect(asCleo).not.toMatch(/bobword|ashword|promptmark|saidmark|quokka|zebrafish/);
    // What reaches the asker is words and short phrases: three words at most.
    for (const word of (await metrics(ash)).words)
      expect(word.text.split(" ").length).toBeLessThanOrEqual(3);
    // And nothing else of a Spot: no title, no ids of Spots.
    for (const task of tasks) expect(asAsh).not.toContain(task.id);
  });
});
