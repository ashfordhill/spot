import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type DeskState,
  type LogLine,
  type Person,
  Receipt,
  type Run,
  type Task,
} from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterEach, describe, expect, it } from "vitest";
import { fakeAgent } from "./agents/fake.ts";
import { buildDesk } from "./app.ts";

/*
 * Seed mode (unit S23): the demo's seeding alone starts the hub and the desks with SPOT_SEED=1, and
 * only then is a request's x-spot-at its time, and a scripted run's pretend figures kept. A real hub
 * and two real desks, the scripted agent in its acted way.
 */

const INVITE = "spot-seed-invite";
let root: string;
let hub: FastifyInstance;
let desks: FastifyInstance[] = [];

type Who = { desk: FastifyInstance; me: Person };

/** A hub and two desks, Ash and Bob, joined to it; `seed` for all three, or none. */
async function place(seed: boolean): Promise<{ ash: Who; bob: Who; work: string }> {
  root = mkdtempSync(join(tmpdir(), "spot-seed-test-"));
  hub = await buildHub({ home: join(root, "hub"), invite: INVITE, seed });
  await hub.listen({ port: 0, host: "127.0.0.1" });
  const hubUrl = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
  const work = join(root, "work");
  mkdirSync(work);
  const who = async (name: string): Promise<Who> => {
    const desk = await buildDesk({
      home: join(root, name),
      webDist: join(root, "no-screens"),
      hubRetryMs: 100,
      agents: [fakeAgent({ delayMs: 1, acted: true })],
      seed,
    });
    desks.push(desk);
    const res = await desk.inject({
      method: "POST",
      url: "/api/join",
      payload: { hubUrl, invite: INVITE, name },
    });
    const me = res.json<DeskState>().me;
    if (!me) throw new Error("not joined");
    return { desk, me };
  };
  return { ash: await who("ash"), bob: await who("bob"), work };
}

afterEach(async () => {
  for (const desk of desks) await desk.close();
  desks = [];
  await hub?.close();
  if (root) rmSync(root, { recursive: true, force: true });
});

const post = (who: Who, url: string, payload: object, at?: string) =>
  who.desk.inject({
    method: "POST",
    url,
    payload,
    ...(at ? { headers: { "x-spot-at": at } } : {}),
  });

const send = (ash: Who, bob: Who, at?: string, more: object = {}) =>
  post(
    ash,
    "/api/tasks",
    {
      to: bob.me.id,
      title: "Write the release notes for 3.1",
      prompt: "Write them in release-notes-3.1.md, from the pull requests merged since 3.0.",
      done: { text: "The notes list every change since 3.0.", proofs: ["file"] },
      ...more,
    },
    at,
  );

async function until<T>(read: () => Promise<T>, ok: (value: T) => boolean): Promise<T> {
  const end = Date.now() + 8000;
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() > end) throw new Error(`gave up: ${JSON.stringify(value)}`);
    await new Promise((done) => setTimeout(done, 15));
  }
}

const runOf = (who: Who, id: string) =>
  until(
    async () => (await who.desk.inject({ url: `/api/runs/${id}` })).json<Run>(),
    () => true,
  );
const reach = (who: Who, id: string, state: Run["state"]) =>
  until(
    async () => (await who.desk.inject({ url: `/api/runs/${id}` })).json<Run>(),
    (run) => run.state === state,
  );

const PRETEND = { workMs: 400_000, tokensIn: 61_200, tokensOut: 3150, costUsd: 0.09 };
const ms = (iso: string) => Date.parse(iso);

describe("seed mode (unit S23)", () => {
  it("is off without SPOT_SEED: the given time is ignored, pretend figures are refused", async () => {
    const { ash, bob, work } = await place(false);
    const before = Date.now();
    const sent = await send(ash, bob, "2026-12-02T09:30:00.000Z");
    expect(sent.statusCode).toBe(200);
    expect(ms(sent.json<Task>().createdAt)).toBeGreaterThanOrEqual(before - 1000);
    const body = { prompt: "Go.", folder: work, agent: "fake", model: null, permission: "edits" };
    const id = sent.json<Task>().id;
    const refused = await post(bob, `/api/tasks/${id}/execute`, { ...body, pretend: PRETEND });
    expect(refused.statusCode).toBe(400);
    expect(refused.json<{ error: string }>().error).toMatch(/SPOT_SEED/);
    // Even a time that is not one is ignored.
    const run = await post(bob, `/api/tasks/${id}/execute`, body, "yesterday");
    expect(run.statusCode).toBe(200);
    expect(ms(run.json<Run>().startedAt)).toBeGreaterThanOrEqual(before - 1000);
  });

  it("keeps the given times and the pretend figures, and spreads the lines between", async () => {
    const { ash, bob, work } = await place(true);
    const sentAt = "2026-12-02T09:30:00.000Z";
    const startAt = "2026-12-02T10:02:00.000Z";
    const answerAt = "2026-12-02T10:20:00.000Z";
    const acceptAt = "2026-12-02T10:40:00.000Z";
    const sent = (await send(ash, bob, sentAt)).json<Task>();
    expect(sent.createdAt).toBe(sentAt);

    // Not a time: refused, in seed mode.
    const bad = await post(ash, "/api/tasks", {}, "yesterday");
    expect(bad.statusCode).toBe(400);
    // Pretend figures are the scripted agent's alone.
    const other = await post(
      bob,
      `/api/tasks/${sent.id}/execute`,
      { prompt: "Go.", folder: work, agent: "claude-code", permission: "edits", pretend: PRETEND },
      startAt,
    );
    expect(other.statusCode).toBe(400);

    const question = "Which pull requests count: all merged since 3.0, or only those labelled?";
    const started = await post(
      bob,
      `/api/tasks/${sent.id}/execute`,
      {
        prompt: "Start from the merged pull requests.",
        folder: work,
        agent: "fake",
        model: `[ask: ${question}] [summary: The notes are in the file.] [file: release-notes-3.1.md]`,
        permission: "edits",
        pretend: PRETEND,
      },
      startAt,
    );
    expect(started.statusCode, started.payload).toBe(200);
    const id = started.json<Run>().id;
    expect(started.json<Run>().startedAt).toBe(startAt);

    const asking = await reach(bob, id, "needs-input");
    expect(asking.question).toBe(question);
    const said = await post(
      bob,
      `/api/runs/${id}/say`,
      { text: "Only the labelled ones." },
      answerAt,
    );
    expect(said.statusCode).toBe(204);
    // A file handed back waits for its maker's look (unit S31), from when the pretend turn ended.
    const looking = await reach(bob, id, "needs-look");
    const lookedAt = looking.since;
    expect(ms(lookedAt)).toBeGreaterThan(ms(answerAt));
    expect(ms(lookedAt)).toBeLessThanOrEqual(ms(answerAt) + PRETEND.workMs);
    // The file was handed back then.
    expect(looking.proofs[0]?.at).toBe(lookedAt);
    const accepted = await post(bob, `/api/runs/${id}/done`, {}, acceptAt);
    expect(accepted.statusCode, accepted.payload).toBe(200);
    const run = await reach(bob, id, "done");

    // The pretend figures, in place of what the agent measured.
    expect(run.usage).toMatchObject({
      workMs: PRETEND.workMs,
      tokensIn: PRETEND.tokensIn,
      tokensOut: PRETEND.tokensOut,
    });
    expect(run.costUsd).toBe(PRETEND.costUsd);
    expect(run.summary).toBe("The notes are in the file.");
    expect(run.proofs).toEqual([
      expect.objectContaining({ kind: "file", name: "release-notes-3.1.md", ok: true }),
    ]);
    expect(run.startedAt).toBe(startAt);
    const endedAt = run.endedAt ?? "";
    // Accepted when the request said; the wait for the look is not the agent's time.
    expect(endedAt).toBe(acceptAt);

    // Every line between the start and the end, in order; the answer at its given time.
    const log = (await bob.desk.inject({ url: `/api/runs/${id}/log` })).json<LogLine[]>();
    const times = log.map((line) => ms(line.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(Math.min(...times)).toBeGreaterThanOrEqual(ms(startAt));
    expect(Math.max(...times)).toBeLessThanOrEqual(ms(endedAt));
    expect(new Set(times).size).toBeGreaterThan(log.length / 2);
    expect(log.find((line) => line.kind === "me")?.at).toBe(answerAt);
    expect(run.inputs).toEqual([
      expect.objectContaining({ kind: "answer", at: answerAt, about: question }),
    ]);

    // The hub was told the same times: the receipt's run is the desk's.
    const receipt = Receipt.parse(
      (await ash.desk.inject({ url: `/api/tasks/${sent.id}/receipt` })).json(),
    );
    expect(receipt.startedAt).toBe(startAt);
    expect(receipt.endedAt).toBe(endedAt);
    expect(receipt.usage.workMs).toBe(PRETEND.workMs);
    expect(receipt.costUsd).toBe(PRETEND.costUsd);
    const task = (await ash.desk.inject({ url: `/api/tasks/${sent.id}` })).json<Task>();
    expect(task.status).toBe("done");
    expect(task.events.map((event) => event.at)).toEqual(
      expect.arrayContaining([sentAt, startAt, endedAt]),
    );
  });

  it("ends a stopped pretend turn when the stop was given", async () => {
    const { ash, bob, work } = await place(true);
    const sent = (await send(ash, bob, "2026-12-03T13:00:00.000Z")).json<Task>();
    const startAt = "2026-12-03T14:00:00.000Z";
    const stopAt = "2026-12-03T14:04:00.000Z";
    const started = await post(
      bob,
      `/api/tasks/${sent.id}/execute`,
      {
        prompt: "Go.",
        folder: work,
        agent: "fake",
        model: "hold",
        permission: "edits",
        pretend: PRETEND,
      },
      startAt,
    );
    const id = started.json<Run>().id;
    // Its first lines said, it is stopped four minutes in.
    await until(
      async () => (await bob.desk.inject({ url: `/api/runs/${id}/log` })).json<LogLine[]>(),
      (log) => log.length >= 4,
    );
    const stopped = await post(bob, `/api/runs/${id}/stop`, {}, stopAt);
    expect(stopped.json<Run>()).toMatchObject({ state: "stopped", endedAt: stopAt });
    const run = await runOf(bob, id);
    const log = (await bob.desk.inject({ url: `/api/runs/${id}/log` })).json<LogLine[]>();
    const times = log.map((line) => ms(line.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(Math.min(...times)).toBeGreaterThan(ms(startAt));
    expect(log.at(-1)).toMatchObject({ kind: "note", text: "Stopped.", at: stopAt });
    expect(run.inputs).toEqual([expect.objectContaining({ kind: "stop", at: stopAt })]);
  });
});
