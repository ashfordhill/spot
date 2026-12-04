import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Handled, Receipt, Run, Task } from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedExamples } from "../../../tools/examples.mjs";
import { fakeAgent } from "./agents/fake.ts";
import { buildDesk } from "./app.ts";

/*
 * The demo's examples (tools/examples.mjs), made on a hub and two desks of their own on the test
 * ports (4501, 4512, 4513), with the scripted agent in its acted way, as the demo has it (unit
 * S18): no network, no real agent.
 */

const INVITE = "spot-examples-invite";
const hubUrl = "http://127.0.0.1:4501";
const ashUrl = "http://127.0.0.1:4512";
const bobUrl = "http://127.0.0.1:4513";

let root: string;
let hub: FastifyInstance;
const desks: FastifyInstance[] = [];

async function desk(name: string, port: number): Promise<void> {
  const app = await buildDesk({
    home: join(root, name.toLowerCase()),
    webDist: join(root, "no-screens"),
    hubRetryMs: 100,
    agents: [fakeAgent({ delayMs: 5, acted: true })],
    // No example asks for a pull request; a checker that would say so if one did.
    proofs: { checkPullRequest: async () => "CLOSED" },
  });
  desks.push(app);
  await app.listen({ port, host: "127.0.0.1" });
  const joined = await app.inject({
    method: "POST",
    url: "/api/join",
    payload: { hubUrl, invite: INVITE, name },
  });
  expect(joined.statusCode).toBe(200);
}

/** The two examples whose receipt shows the full trail (unit S18). */
const trails = ["Add rate limits to the feed API", "Retry the failed webhooks"];
/** The two tasks each person gave themselves, waiting in their inbox (unit S19). */
const own = ["Reply to Dana about the staging outage", "Re-run the load test after the cache fix"];

const get = async <T>(base: string, path: string): Promise<T> =>
  (await fetch(`${base}${path}`)).json() as Promise<T>;

const count = (words: string[]) =>
  words.reduce<Record<string, number>>((all, word) => {
    all[word] = (all[word] ?? 0) + 1;
    return all;
  }, {});

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "spot-examples-test-"));
  hub = await buildHub({ home: join(root, "hub"), invite: INVITE });
  await hub.listen({ port: 4501, host: "127.0.0.1" });
  await desk("Ash", 4512);
  await desk("Bob", 4513);
  const work = join(root, "work");
  for (const project of ["shop-web", "billing", "feed-service"]) {
    mkdirSync(join(work, project), { recursive: true });
    writeFileSync(join(work, project, "README.md"), `# ${project}\n`);
  }
  await seedExamples({ hubUrl, invite: INVITE, ash: ashUrl, bob: bobUrl, work });
}, 120_000);

afterAll(async () => {
  for (const app of desks) await app.close();
  await hub?.close();
  rmSync(root, { recursive: true, force: true });
});

describe("the demo's examples", () => {
  it("give Ash five tasks waiting, oldest first, the last two Ash's own", async () => {
    const inbox = await get<Task[]>(ashUrl, "/api/tasks?box=inbox");
    expect(inbox.map((task) => task.title)).toEqual([
      "Fix the flaky checkout test",
      "Write the migration for orders",
      "Bump the SDK to 4.2",
      ...own,
    ]);
    expect(inbox[0]?.files.map((file) => file.name)).toEqual(["failing-run.log"]);
    expect(inbox[1]?.prompt).toBe("");
    // Mo sent the SDK task to Priya, and Priya passed it on to Ash.
    const { people } = await get<{ people: { id: string; name: string }[] }>(ashUrl, "/api/state");
    const named = (id: string | undefined) => people.find((p) => p.id === id)?.name;
    const sdk = inbox[2];
    expect(named(sdk?.from)).toBe("Mo");
    expect(sdk?.via.map(named)).toEqual(["Priya"]);
    expect(sdk?.events.map((event) => event.kind)).toEqual(["sent", "passed"]);
    expect(inbox[0]?.via).toEqual([]);
  });

  it("give Ash a run in each of the seven states, a second done one with a file handed back and a third with the full trail", async () => {
    const runs = await get<Run[]>(ashUrl, "/api/runs");
    expect(count(runs.map((run) => run.state))).toEqual({
      "needs-input": 1,
      "needs-permission": 1,
      "needs-proof": 1,
      running: 1,
      done: 3,
      failed: 1,
      stopped: 1,
    });
    const handedBack = runs.find((run) => run.title === "Write the release notes for 3.1");
    expect(handedBack?.proofs).toEqual([
      { kind: "file", value: expect.any(String), ok: true, name: "release-notes.md" },
    ]);
    // Its receipt has Ash's line to Mo, and the numbers the scripted agent gives.
    const task = await get<Task>(ashUrl, `/api/tasks/${handedBack?.taskId}`);
    expect(task.result).toMatchObject({
      note: "Notes are in the file. The upgrade guide still needs a human.",
      agent: "Demo agent",
      usage: { turns: 1, tokensIn: 1200, tokensOut: 300 },
    });
    expect(runs.find((run) => run.state === "needs-permission")?.permission).toBe("ask");
    // Every run is the scripted agent's.
    expect(new Set(runs.map((run) => run.agent))).toEqual(new Set(["fake"]));
    const people = await get<{ people: { id: string; name: string }[] }>(ashUrl, "/api/state");
    const names = new Set(
      runs.map((run) => people.people.find((person) => person.id === run.from)?.name),
    );
    expect(names).toEqual(new Set(["Bob", "Priya", "Mo"]));
  });

  it("read as written: no prompt carries a mark, and a done run's summary says what was done", async () => {
    for (const base of [ashUrl, bobUrl]) {
      const runs = await get<Run[]>(base, "/api/runs");
      const tasks = await Promise.all(
        runs.map((run) => get<Task>(base, `/api/tasks/${run.taskId}`)),
      );
      for (const task of tasks) {
        expect(task.prompt).not.toMatch(/\[\w+\]/);
        expect(task.runPrompt).not.toMatch(/\[\w+\]/);
        // The full trail's prompt was run with two sentences added (unit S18); the rest as sent.
        if (trails.includes(task.title)) expect(task.runPrompt?.startsWith(task.prompt)).toBe(true);
        else expect(task.runPrompt).toBe(task.prompt);
      }
      for (const run of runs.filter((r) => r.state === "done" || r.state === "needs-proof")) {
        const task = tasks.find((t) => t.id === run.taskId);
        expect(run.summary).toBe(task?.done.text);
      }
      // The model the run names is the scripted agent's own, not the mark it was given.
      expect(new Set(runs.map((run) => run.model))).toEqual(new Set(["fake-1"]));
    }
  });

  it("save the three work folders on both desks", async () => {
    for (const base of [ashUrl, bobUrl]) {
      const settings = await get<{ folders: string[] }>(base, "/api/settings");
      expect(settings.folders.map((path) => path.split("/").at(-1))).toEqual([
        "shop-web",
        "billing",
        "feed-service",
      ]);
    }
  });

  it("give Ash's Sent one task in each of sent back, waiting, running, done and failed", async () => {
    const sent = await get<Task[]>(ashUrl, "/api/tasks?box=sent");
    // The second waiting one is the task Ash sent Bob for his inbox; the second done one is Bob's
    // full trail.
    expect(count(sent.map((task) => task.status))).toEqual({
      rejected: 1,
      waiting: 2,
      running: 1,
      done: 2,
      failed: 1,
    });
    const back = sent.find((task) => task.status === "rejected");
    expect(back?.events.at(-1)).toMatchObject({
      kind: "rejected",
      text: "Which bucket? There are three.",
    });
  });

  it("give Bob every state too: one task waiting and two of Bob's own, a run in each of the seven states, Sent in each status", async () => {
    const inbox = await get<Task[]>(bobUrl, "/api/tasks?box=inbox");
    expect(inbox.map((task) => task.title)).toEqual(["Add a dark mode to the docs site", ...own]);
    const runs = await get<Run[]>(bobUrl, "/api/runs");
    expect(count(runs.map((run) => run.state))).toEqual({
      "needs-input": 1,
      "needs-permission": 1,
      "needs-proof": 1,
      running: 1,
      done: 2,
      failed: 1,
      stopped: 1,
    });
    const sent = await get<Task[]>(bobUrl, "/api/tasks?box=sent");
    expect(count(sent.map((task) => task.status))).toEqual({
      rejected: 1,
      waiting: 1,
      running: 2,
      done: 2,
      failed: 1,
      stopped: 1,
    });
    expect(sent.find((task) => task.status === "rejected")?.title).toBe(
      "Clean up the old feature flags",
    );
    // One of the two running needs Ash: Bob's Sent shows it with the small spot.
    expect(sent.filter((task) => task.status === "running").map((task) => task.needs)).toContain(
      "input",
    );
    const state = await get<{ signals: Record<string, number> }>(bobUrl, "/api/state");
    // The todo set (unit S21): three waiting, five runs paused or failed (needs input, permission
    // or proof, failed, stopped), one sent back.
    expect(state.signals).toEqual({ inbox: 9, dashboard: 5, sent: 1 });
  });

  it("give each desk two tasks of its own waiting and one done by hand, none of them on Sent (unit S19)", async () => {
    for (const url of [ashUrl, bobUrl]) {
      const { me } = await get<{ me: { id: string } }>(url, "/api/state");
      const inbox = await get<Task[]>(url, "/api/tasks?box=inbox");
      const mine = inbox.filter((task) => task.from === me.id);
      expect(mine.map((task) => [task.title, task.to, task.done.text])).toEqual([
        [own[0], me.id, ""],
        [own[1], me.id, ""],
      ]);
      expect(mine[0]?.prompt).toBe("");
      expect(mine[1]?.prompt).toMatch(/^The cache fix is merged\./);
      const sent = await get<Task[]>(url, "/api/tasks?box=sent");
      expect(sent.some((task) => task.to === me.id)).toBe(false);

      const handled = await get<Handled[]>(url, "/api/handled");
      const hand = handled.find((h) => h.what === "by-hand");
      expect(hand).toMatchObject({
        title: "Merge the hotfix branch",
        from: me.id,
        artifact: { kind: "link", value: "https://git.example.test/shop-web/pull/482", ok: true },
      });
      expect(hand?.summary).toBeTruthy();
      const done = await get<Task>(url, `/api/tasks/${hand?.taskId}`);
      expect(done.status).toBe("done");
      expect(done.result?.byHand).toBe(true);
    }
  });

  it("give each desk one task its person sent back and one they passed on (unit S16)", async () => {
    const people = await get<{ people: { id: string; name: string }[] }>(ashUrl, "/api/state");
    const named = (id: string | null) => people.people.find((p) => p.id === id)?.name ?? id;
    for (const [url, back, passed, to] of [
      [ashUrl, "Clean up the old feature flags", "Update the status page copy", "Priya"],
      [bobUrl, "Audit the S3 bucket rules", "Find why the login page is slow", "Mo"],
    ] as const) {
      const handled = await get<Handled[]>(url, "/api/handled");
      const byWhat = [...handled].sort((a, b) => a.what.localeCompare(b.what));
      expect(byWhat.map((h) => [h.title, h.what, named(h.to)])).toEqual([
        ["Merge the hotfix branch", "by-hand", null],
        [passed, "forwarded", to],
        [back, "sent-back", null],
      ]);
      expect(byWhat[2]?.reason).toBeTruthy();
    }
  });

  it("give each desk a run whose receipt shows the full trail, the same from both desks (unit S18)", async () => {
    for (const [receiver, sender, title] of [
      [ashUrl, bobUrl, trails[0]],
      [bobUrl, ashUrl, trails[1]],
    ] as const) {
      const run = (await get<Run[]>(receiver, "/api/runs")).find((r) => r.title === title);
      expect(run?.state).toBe("done");
      const receipt = await get<Receipt>(receiver, `/api/tasks/${run?.taskId}/receipt`);
      // The prompt as run is the prompt as sent with two sentences added.
      const asRun = receipt.prompts.run?.text ?? "";
      expect(asRun).not.toBe(receipt.prompts.sent.text);
      expect(asRun.startsWith(receipt.prompts.sent.text)).toBe(true);
      const added = asRun.slice(receipt.prompts.sent.text.length).trim();
      expect(added.split(/(?<=\.)\s+/)).toHaveLength(2);
      // One answer with its question, one message said while it worked, one allow; in that order.
      expect(receipt.inputs.map((input) => input.kind)).toEqual(["answer", "message", "allow"]);
      const [answer, message, allow] = receipt.inputs;
      expect(answer?.about).toMatch(/\?$/);
      expect(answer?.text).toBeTruthy();
      expect(message?.about).toBeNull();
      expect(allow?.about).toMatch(/^(Bash|Write) /);
      expect(receipt.status).toBe("done");
      expect(receipt.usage.turns).toBe(3);
      // The sender reads the same receipt.
      expect(await get<Receipt>(sender, `/api/tasks/${run?.taskId}/receipt`)).toEqual(receipt);
      // Its log shows the answer used, the message taken in, and the tool run once allowed.
      const log = await get<{ kind: string; text: string }[]>(receiver, `/api/runs/${run?.id}/log`);
      const texts = log.map((line) => line.text);
      expect(texts).toContain(`Using ${answer?.text}.`);
      expect(texts).toContain(`Noted: ${message?.text.replace(/\.$/, "")}.`);
      expect(log.filter((line) => line.kind === "tool").map((line) => line.text)).toContain(
        allow?.about,
      );
      expect(log.some((line) => line.kind === "out")).toBe(true);
    }
  });

  it("tell each failed example one thing before it failed (unit S18)", async () => {
    for (const base of [ashUrl, bobUrl]) {
      const failed = (await get<Run[]>(base, "/api/runs")).find((run) => run.state === "failed");
      expect(failed?.inputs.map((input) => input.kind)).toEqual(["message"]);
      expect(failed?.error).toMatch(/^The (tests|docs check) cannot pass/);
    }
  });
});
