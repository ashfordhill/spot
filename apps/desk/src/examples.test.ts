import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  anyArtifact,
  type BoardItem,
  boardBadge,
  boardTime,
  dashboardLanes,
  type Handled,
  type Lane,
  type LogLine,
  type Person,
  type Place,
  placesOf,
  Receipt,
  type Run,
  receivedAt,
  sentLanes,
  sentTime,
  type Task,
  type Todo,
  taskBadge,
  todo,
} from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedExamples, timesOf } from "../../../tools/examples.mjs";
import { fakeAgent } from "./agents/fake.ts";
import { buildDesk } from "./app.ts";

/*
 * The demo's examples (tools/examples.mjs, unit S23), made on a hub and two desks of their own on
 * the test ports (4501, 4512, 4513), in seed mode, with the scripted agent in its acted way, as the
 * demo has it: no network, no real agent. Then checked against the rules (docs/rules.md), from what
 * each desk's API gives the screens, with the app's own functions that say where a state belongs
 * (@spot/core: `todo`, `dashboardLanes`, `sentLanes`, `placesOf`, `boardBadge`, `boardTime`,
 * `sentTime`), so the examples and the screens cannot drift apart; and the place of each task
 * against the table of docs/rules.md (unit S26), written out here from the states alone.
 */

const INVITE = "spot-examples-invite";
const hubUrl = "http://127.0.0.1:4501";
const ashUrl = "http://127.0.0.1:4512";
const bobUrl = "http://127.0.0.1:4513";

let root: string;
let hub: FastifyInstance;
const desks: FastifyInstance[] = [];
const started = new Date();
/** Each person's hub token: Ash's and Bob's from their desks, Priya's and Mo's from the seeding. */
const tokens: Record<string, string> = {};

async function desk(name: string, port: number): Promise<void> {
  const app = await buildDesk({
    home: join(root, name.toLowerCase()),
    webDist: join(root, "no-screens"),
    hubRetryMs: 100,
    agents: [fakeAgent({ delayMs: 5, acted: true })],
    seed: true,
  });
  desks.push(app);
  await app.listen({ port, host: "127.0.0.1" });
  const joined = await app.inject({
    method: "POST",
    url: "/api/join",
    payload: { hubUrl, invite: INVITE, name },
  });
  expect(joined.statusCode).toBe(200);
  // As the demo has it (unit S27): Ash's desk has Tally and GitHub installed, Bob's none.
  if (name === "Ash") {
    for (const id of ["tally", "github"]) {
      const installed = await app.inject({
        method: "POST",
        url: "/api/extensions",
        payload: { id },
      });
      expect(installed.statusCode).toBe(200);
    }
  }
  const config = JSON.parse(readFileSync(join(root, name.toLowerCase(), "config.json"), "utf8"));
  tokens[name] = config.token;
}

const get = async <T>(base: string, path: string, token?: string): Promise<T> =>
  (
    await fetch(`${base}${path}`, token ? { headers: { authorization: `Bearer ${token}` } } : {})
  ).json() as Promise<T>;

beforeAll(async () => {
  root = mkdtempSync(join(tmpdir(), "spot-examples-test-"));
  hub = await buildHub({ home: join(root, "hub"), invite: INVITE, seed: true });
  await hub.listen({ port: 4501, host: "127.0.0.1" });
  await desk("Ash", 4512);
  await desk("Bob", 4513);
  const work = join(root, "work");
  for (const project of ["shop-web", "billing", "feed-service"]) {
    mkdirSync(join(work, project), { recursive: true });
    writeFileSync(join(work, project, "README.md"), `# ${project}\n`);
  }
  const seeded = await seedExamples({
    hubUrl,
    invite: INVITE,
    ash: ashUrl,
    bob: bobUrl,
    work,
    now: started,
  });
  Object.assign(tokens, seeded.tokens);
}, 180_000);

afterAll(async () => {
  for (const app of desks) await app.close();
  await hub?.close();
  rmSync(root, { recursive: true, force: true });
});

// ── what a desk gives its screens ──────────────────────────────────────────

type View = {
  me: string;
  people: Person[];
  tasks: Task[];
  byId: Record<string, Task>;
  sent: Task[];
  runs: Run[];
  handled: Handled[];
  set: Todo;
  board: Lane<BoardItem>[];
  sentBoard: Lane<Task>[];
  /** Where each task shows, by its id: "inbox/New", "dashboard/Running", "sent/Waiting", … */
  places: Map<string, string[]>;
};

async function view(url: string): Promise<View> {
  const state = await get<{ me: Person; people: Person[]; handled: Handled[] }>(url, "/api/state");
  const tasks = await get<Task[]>(url, "/api/tasks");
  const sent = await get<Task[]>(url, "/api/tasks?box=sent");
  const runs = await get<Run[]>(url, "/api/runs");
  const byId = Object.fromEntries(tasks.map((task) => [task.id, task]));
  const me = state.me.id;
  const handled = state.handled;
  const set = todo({
    me,
    tasks,
    runs,
    handled: handled.map((record) => record.taskId),
    complete: true,
  });
  const where = (place: Place) => `${place.screen}/${place.where}`;
  const places = new Map(
    [...placesOf({ me, tasks, runs, handled, complete: true })].map(([id, all]) => [
      id,
      all.map(where),
    ]),
  );
  return {
    me,
    people: state.people,
    tasks,
    byId,
    sent,
    runs,
    handled,
    set,
    board: dashboardLanes({ runs, handled, tasks: byId, me }),
    sentBoard: sentLanes(sent),
    places,
  };
}

const titleOf = (item: BoardItem): string => ("run" in item ? item.run.title : item.handled.title);

/** Each place on a board ("Running", "Done", …) and what it holds. */
function places<T>(lanes: Lane<T>[]): [string, T][] {
  return lanes.flatMap((lane) => lane.items.map((item): [string, T] => [lane.name, item]));
}

const counted = (lanes: Lane<unknown>[]) =>
  Object.fromEntries(lanes.map((lane) => [lane.name, lane.items.length]));

/** The inbox's groups, and how many each holds. */
const inboxCounts = (set: Todo) => ({
  New: set.new.length,
  Review: set.review.length,
  "Sent back": set["sent-back"].length,
  Stopped: set.stopped.length,
  Failed: set.failed.length,
});

/**
 * Where the table of docs/rules.md (unit S26, "Each state, from both sides") puts each task of
 * mine, from its state alone: one place for each task, or none.
 *   The doer: not started, inbox/New; agent working, dashboard/Running; the run waits or was
 *   stopped (a question, a permission, an artifact, stopped by me, returned for changes),
 *   inbox/Stopped; the run failed, inbox/Failed; waiting for the sender's sign-off,
 *   dashboard/In review; done, sent back or passed on by me, dashboard/Done.
 *   The sender: with the other person and no agent working, sent/Waiting; their agent working,
 *   sent/Running; done, sent/Done; came for my review, inbox/Review; sent back to me,
 *   inbox/Sent back; withdrawn, Sent's bin (unit S30), in no lane.
 */
function rulePlaces(v: View): Map<string, string> {
  const want = new Map<string, string>();
  const latest = new Map<string, Run>();
  for (const run of v.runs) {
    const now = latest.get(run.taskId);
    if (!now || run.startedAt > now.startedAt) latest.set(run.taskId, run);
  }
  const records = new Map(v.handled.map((record) => [record.taskId, record]));
  for (const task of v.tasks) {
    const record = records.get(task.id);
    if (record) {
      // Sent back, passed on or done by hand by me: what I did with it.
      want.set(task.id, task.status === "in-review" ? "dashboard/In review" : "dashboard/Done");
      continue;
    }
    if (task.to === v.me) {
      const run = latest.get(task.id);
      if (task.status === "waiting") want.set(task.id, "inbox/New");
      else if (task.status === "in-review") want.set(task.id, "dashboard/In review");
      else if (task.status === "done") want.set(task.id, "dashboard/Done");
      else if (run?.state === "running") want.set(task.id, "dashboard/Running");
      else if (run?.state === "failed") want.set(task.id, "inbox/Failed");
      else if (run) want.set(task.id, "inbox/Stopped");
      continue;
    }
    if (task.from !== v.me) continue;
    const place: Record<Task["status"], string | null> = {
      waiting: "sent/Waiting",
      failed: "sent/Waiting",
      stopped: "sent/Waiting",
      running: task.needs ? "sent/Waiting" : "sent/Running",
      done: "sent/Done",
      "in-review": "inbox/Review",
      rejected: "inbox/Sent back",
      withdrawn: "sent/The bin",
    };
    const at = place[task.status];
    if (at) want.set(task.id, at);
  }
  // A task I passed on is no longer mine to read: its record alone says where it is.
  for (const record of v.handled)
    if (!want.has(record.taskId)) want.set(record.taskId, "dashboard/Done");
  return want;
}

let ash: View;
let bob: View;
beforeAll(async () => {
  ash = await view(ashUrl);
  bob = await view(bobUrl);
});

/** The names of the files handed back with the task's result. */
const fileNames = (task: Task): string[] =>
  (task.result?.proofs ?? []).flatMap((proof) =>
    proof.kind === "file" ? [proof.name ?? proof.value] : [],
  );

const named = (v: View, id: string | null | undefined) =>
  v.people.find((person) => person.id === id)?.name;

/** The titles of the tasks in one place ("inbox/New", …), in the order of the store. */
const titlesAt = (v: View, place: string) =>
  v.tasks.filter((task) => v.places.get(task.id)?.includes(place)).map((task) => task.title);

// ── the checks ──────────────────────────────────────────────────────────────

describe("the demo's examples on Ash's desk (units S23, S26)", () => {
  it("are counted group by group and lane by lane as the brief has them", () => {
    expect(inboxCounts(ash.set)).toEqual({
      New: 5,
      Review: 1,
      "Sent back": 1,
      Stopped: 4,
      Failed: 1,
    });
    expect(counted(ash.board)).toEqual({ Running: 1, "In review": 1, Done: 6 });
    // Waiting holds 21 and 22, and the task Bob's desk has waiting in New (Ash sent it).
    expect(counted(ash.sentBoard)).toEqual({ Waiting: 3, Running: 1, Done: 1 });
  });

  it("are the examples of the brief, each in its place", () => {
    expect(ash.set.new.map((item) => item.task.title)).toEqual([
      "Add a retry to the image upload",
      "Find out why checkout p95 doubled on Tuesday",
      "Bump the payments SDK to 4.2 in billing",
      "Reply to Dana about the staging outage",
      "Re-run the load test after the cache fix",
    ]);
    expect(ash.set.stopped.map((item) => [item.run.title, item.run.state]).sort()).toEqual(
      [
        ["Rename the billing feature flags to the new scheme", "needs-input"],
        ["Backfill the currency column on orders", "needs-permission"],
        ["Write the runbook for rotating the API keys", "needs-proof"],
        ["Move the nightly report job onto the queue", "stopped"],
      ].sort(),
    );
    expect(ash.set.failed.map((item) => item.run.title)).toEqual([
      "Make the product search endpoint twice as fast",
    ]);
    expect(ash.set.review.map((item) => item.task.title)).toEqual([
      "Show the delivery estimate on the cart page",
    ]);
    expect(ash.set["sent-back"].map((item) => item.task.title)).toEqual([
      "Audit the S3 bucket policies",
    ]);
    const at = (lane: string) =>
      places(ash.board)
        .filter(([where]) => where === lane)
        .map(([, item]) => titleOf(item));
    expect(at("Running")).toEqual(["Cut the image proxy's cold start"]);
    expect(at("In review")).toEqual(["Add a health endpoint to feed-service"]);
    expect(at("Done").sort()).toEqual(
      [
        "Write the release notes for 3.1",
        "Add an index on orders.created_at",
        "Fix the empty last page in the product list",
        "Merge the hotfix for the login redirect",
        "Clean up the old feature flags",
        "Update the status page copy for Sunday's maintenance",
      ].sort(),
    );
    const sentAt = (lane: string) =>
      places(ash.sentBoard)
        .filter(([where]) => where === lane)
        .map(([, task]) => task.title);
    expect(sentAt("Waiting").sort()).toEqual(
      [
        "Rewrite the CSV importer to read rows as a stream",
        "Move shop-web to React 19",
        "Add a dark mode to the docs site",
      ].sort(),
    );
    expect(sentAt("Running")).toEqual(["Make every /feed route answer within 200 ms"]);
    expect(sentAt("Done")).toEqual(["Bump the Node image to 24 in shop-web"]);
    // What came for my review and what was sent back to me are not on Sent (unit S26).
    expect(titlesAt(ash, "sent/Waiting")).not.toContain("Audit the S3 bucket policies");
    expect(
      [...ash.places.values()].flat().filter((place) => place.startsWith("sent/")),
    ).toHaveLength(5);
  });

  it("say what the brief gives them to say", async () => {
    const task = (title: string) => {
      const found = [...ash.tasks, ...bob.tasks].find((t) => t.title === title);
      if (!found) throw new Error(`no task "${title}"`);
      return found;
    };
    const run = (title: string) => {
      const found = [...ash.runs, ...bob.runs].find((r) => r.title === title);
      if (!found) throw new Error(`no run "${title}"`);
      return found;
    };
    // 1: twelve lines attached; 2: no prompt; 3: Mo's, passed on by Priya.
    const upload = task("Add a retry to the image upload");
    // Bob's desk has no GitHub (unit S27): the kind is carried with its label.
    expect(upload).toMatchObject({
      review: true,
      done: {
        proofs: ["github:pr-open"],
        labels: { "github:pr-open": "Pull request · open" },
      },
    });
    expect(upload.files.map((file) => file.name)).toEqual(["upload-errors.log"]);
    const log = await (await fetch(`${ashUrl}/api/files/${upload.files[0]?.id}`)).text();
    expect(log.trimEnd().split("\n")).toHaveLength(12);
    expect(task("Find out why checkout p95 doubled on Tuesday").prompt).toBe("");
    const sdk = task("Bump the payments SDK to 4.2 in billing");
    expect(named(ash, sdk.from)).toBe("Mo");
    expect(sdk.via.map((id) => named(ash, id))).toEqual(["Priya"]);
    // 4: Ash's own, asking for an email (unit S26).
    const dana = task("Reply to Dana about the staging outage");
    expect([dana.from, dana.to, dana.prompt, dana.done.proofs]).toEqual([
      ash.me,
      ash.me,
      "",
      ["email"],
    ]);
    // 6 to 10.
    expect(run("Rename the billing feature flags to the new scheme").question).toBe(
      "Two of the flags (billing.new_invoice and billing.tax_v2) are also read by shop-web. Rename them there too, or keep the old names as aliases?",
    );
    const backfill = run("Backfill the currency column on orders");
    expect(backfill.permission).toBe("ask");
    expect(backfill.denied).toEqual([
      { tool: "Bash", input: 'psql "$STAGING_URL" -f backfill.sql' },
    ]);
    expect(run("Write the runbook for rotating the API keys").proofs).toEqual([
      expect.objectContaining({ kind: "file", ok: false }),
    ]);
    const search = run("Make the product search endpoint twice as fast");
    expect(search.error).toBe(
      "Could not finish: 2 of 14 search tests fail after the index change (search.sort.test.ts).",
    );
    expect(search.inputs).toEqual([
      expect.objectContaining({
        kind: "message",
        text: "try the trigram index before touching the query",
      }),
    ]);
    const nightly = run("Move the nightly report job onto the queue");
    expect(Date.parse(nightly.endedAt ?? "") - Date.parse(nightly.startedAt)).toBe(4 * 60_000);
    // 11, 12.
    const eta = task("Show the delivery estimate on the cart page");
    expect(eta.result?.summary).toBe(
      "The cart shows 'Arrives by <date>' under the total, from the estimate the shipping service returns; hidden when there is none.",
    );
    expect(eta.result?.proofs).toEqual([
      expect.objectContaining({
        kind: "link",
        value: "https://shop-web.example.test/preview/cart-eta",
        ok: true,
      }),
    ]);
    expect(task("Audit the S3 bucket policies").events.at(-1)).toMatchObject({
      kind: "rejected",
      text: "Which account? There are three (prod, staging, sandbox).",
    });
    // 14 waits for Bob, with health.md.
    const health = task("Add a health endpoint to feed-service");
    expect(health.status).toBe("in-review");
    expect(fileNames(health)).toEqual(["health.md"]);
    // 15: the full trail, the note and the pretend figures.
    const notes = run("Write the release notes for 3.1");
    expect(notes.inputs.map((input) => input.kind)).toEqual(["answer", "message", "allow"]);
    expect(notes.usage).toMatchObject({ workMs: 400_000, tokensIn: 61_200, tokensOut: 3_150 });
    expect(notes.costUsd).toBe(0.09);
    const notesTask = task("Write the release notes for 3.1");
    expect(notesTask.runPrompt?.startsWith(notesTask.prompt)).toBe(true);
    expect(notesTask.runPrompt?.length).toBeGreaterThan(notesTask.prompt.length);
    expect(notesTask.result).toMatchObject({
      note: "Notes are in the file. The upgrade guide still needs a human.",
      agent: "Demo agent",
    });
    expect(fileNames(notesTask)).toEqual(["release-notes-3.1.md"]);
    // It asked for an email too (unit S26): who it went to, and its subject; it holds, unchecked.
    expect(notesTask.done.proofs).toEqual(["file", "email"]);
    expect(notesTask.result?.proofs.filter((proof) => proof.kind === "email")).toEqual([
      {
        kind: "email",
        value: "Support team <support@shop.example.test> | Release notes for 3.1",
        ok: true,
        ask: "text",
        label: "Email",
        checked: false,
      },
    ]);
    // 16.
    const index = run("Add an index on orders.created_at");
    expect(index.usage).toMatchObject({ workMs: 125_000, tokensIn: 18_400, tokensOut: 920 });
    expect(index.costUsd).toBe(0.03);
    expect(fileNames(task("Add an index on orders.created_at"))).toEqual([
      "2026_12_02_orders_created_at.sql",
    ]);
    // 17: returned once, sent on as it was, signed off.
    const lastPage = task("Fix the empty last page in the product list");
    const change = "The last page is still empty when the total is an exact multiple of 20.";
    expect(lastPage.events.map((event) => event.kind)).toEqual([
      "sent",
      "started",
      "done",
      "returned",
      "done",
      "signed-off",
    ]);
    expect(run("Fix the empty last page in the product list").inputs).toEqual([
      expect.objectContaining({ kind: "answer", text: change }),
    ]);
    // 18: by hand, with the link; 19, 20: what Ash did with them.
    expect(
      ash.handled
        .map((record) => [record.title, record.what, record.to && named(ash, record.to)])
        .sort(),
    ).toEqual(
      [
        ["Merge the hotfix for the login redirect", "by-hand", null],
        ["Clean up the old feature flags", "sent-back", null],
        ["Update the status page copy for Sunday's maintenance", "forwarded", "Priya"],
      ].sort(),
    );
    expect(ash.handled.find((record) => record.what === "by-hand")?.artifact).toMatchObject({
      kind: "link",
      value: "https://git.example.test/shop-web/pull/482",
    });
    expect(ash.handled.find((record) => record.what === "sent-back")?.reason).toBe(
      "Which ones? There's no list of the flags that are dead.",
    );
    // 22.
    expect(task("Move shop-web to React 19").events.at(-1)).toMatchObject({
      kind: "failed",
      text: "Could not finish: the build fails in three class components under src/legacy/.",
    });
  });
});

describe("the demo's examples on Bob's desk (units S23, S26)", () => {
  it("fill every group of the inbox and every lane of both boards", () => {
    for (const [group, count] of Object.entries(inboxCounts(bob.set)))
      expect(count, `Inbox ${group}`).toBeGreaterThan(0);
    for (const [lane, count] of Object.entries(counted(bob.board)))
      expect(count, `Dashboard ${lane}`).toBeGreaterThan(0);
    for (const [lane, count] of Object.entries(counted(bob.sentBoard)))
      expect(count, `Sent ${lane}`).toBeGreaterThan(0);
    const titles = bob.set.new.map((item) => item.task.title);
    expect(titles).toEqual(["Add a dark mode to the docs site", "Ask Mo for the new staging URL"]);
    expect(bob.set.stopped.map((item) => item.run.state)).toEqual(["needs-input"]);
    expect(bob.set.failed.map((item) => item.run.title)).toEqual(["Move shop-web to React 19"]);
    // Ash's run of Bob's task that asks a question: on Bob's Sent, Waiting, not Running.
    expect(titlesAt(bob, "sent/Waiting")).toContain(
      "Rename the billing feature flags to the new scheme",
    );
    expect(titlesAt(bob, "sent/Running")).toEqual(["Cut the image proxy's cold start"]);
  });
});

describe("the demo's examples follow the rules (docs/rules.md)", () => {
  for (const [name, get] of [
    ["Ash", () => ash],
    ["Bob", () => bob],
  ] as const) {
    it(`${name}: every task is in exactly the place its state gives, on one screen only`, () => {
      const v = get();
      const want = rulePlaces(v);
      expect(Object.fromEntries(v.places)).toEqual(
        Object.fromEntries([...want].map(([id, where]) => [id, [where]])),
      );
      // Sent: none of my own, none withdrawn.
      for (const [place, task] of places(v.sentBoard)) {
        expect(task.to, `${place}: ${task.title}`).not.toBe(v.me);
        expect(task.status, `${place}: ${task.title}`).not.toBe("withdrawn");
      }
    });

    it(`${name}: badges only where an outcome is, a clock only on what runs, no time on what waits`, () => {
      const v = get();
      for (const [place, item] of places(v.board)) {
        const badge = boardBadge(item, v.byId);
        const time = boardTime(item, v.byId);
        const what = `${place}: ${titleOf(item)}`;
        if (place === "Running") expect(badge, what).toBeNull();
        if (place === "In review") expect(badge, what).toBe("in-review");
        if (place === "Done") expect(badge, what).not.toBeNull();
        const running = "run" in item && item.run.state === "running";
        expect(time !== null && typeof time === "object" && "running" in time, what).toBe(running);
        if (place === "In review") expect(time, what).toBeNull();
      }
      for (const [place, task] of places(v.sentBoard)) {
        const what = `${place}: ${task.title}`;
        expect(taskBadge(task) !== null, what).toBe(place === "Done");
        const time = sentTime(task);
        const clock = time !== null && typeof time === "object" && "running" in time;
        expect(clock, what).toBe(task.status === "running" && task.needs === null);
        if (place === "Waiting") expect(time, what).toBeNull();
      }
    });
  }

  it("every task done or in review has an artifact that holds; review went through in-review", () => {
    const all = new Map([...ash.tasks, ...bob.tasks].map((task) => [task.id, task]));
    const ended = [...all.values()].filter((t) => t.status === "done" || t.status === "in-review");
    expect(ended.length).toBeGreaterThan(5);
    for (const task of ended) expect(anyArtifact(task.result?.proofs ?? []), task.title).toBe(true);
    for (const task of all.values()) {
      const kinds = task.events.map((event) => event.kind);
      if (task.review && task.status === "done") {
        expect(kinds.at(-1), task.title).toBe("signed-off");
        expect(kinds.at(-2), task.title).toBe("done");
      }
      if (!task.review) expect(kinds, task.title).not.toContain("signed-off");
    }
  });

  it("nobody but its two people can read a task or its receipt", async () => {
    const people = await get<Person[]>(hubUrl, "/people", tokens.Ash);
    const id = (name: string) => people.find((person) => person.name === name)?.id ?? "";
    const known = new Map<string, Task>();
    for (const name of ["Ash", "Bob", "Priya", "Mo"])
      for (const task of await get<Task[]>(hubUrl, "/tasks", tokens[name]))
        known.set(task.id, task);
    expect(known.size).toBeGreaterThan(25);
    for (const task of known.values()) {
      for (const name of ["Ash", "Bob", "Priya", "Mo"]) {
        const res = await fetch(`${hubUrl}/tasks/${task.id}`, {
          headers: { authorization: `Bearer ${tokens[name]}` },
        });
        const party = id(name) === task.from || id(name) === task.to;
        expect(res.status, `${name} reading "${task.title}"`).toBe(party ? 200 : 404);
        if (task.result && !party) {
          const receipt = await fetch(`${hubUrl}/tasks/${task.id}/receipt`, {
            headers: { authorization: `Bearer ${tokens[name]}` },
          });
          expect(receipt.status, `${name} reading the receipt of "${task.title}"`).not.toBe(200);
        }
      }
    }
  });

  it("every receipt's inputs are in time order, between its start and its end", async () => {
    const people = await get<Person[]>(hubUrl, "/people", tokens.Ash);
    const tokenOf = (id: string) => tokens[people.find((person) => person.id === id)?.name ?? ""];
    const tasks = new Map<string, Task>();
    for (const name of ["Ash", "Bob", "Priya", "Mo"])
      for (const task of await get<Task[]>(hubUrl, "/tasks", tokens[name]))
        tasks.set(task.id, task);
    let read = 0;
    for (const task of tasks.values()) {
      if (!task.result) continue;
      const reader = tokenOf(task.from);
      const receipt = Receipt.parse(await get(hubUrl, `/tasks/${task.id}/receipt`, reader));
      const times = receipt.inputs.map((input) => Date.parse(input.at));
      expect(times, task.title).toEqual([...times].sort((a, b) => a - b));
      for (const at of times) {
        expect(at, task.title).toBeGreaterThanOrEqual(Date.parse(receipt.startedAt));
        expect(at, task.title).toBeLessThanOrEqual(Date.parse(receipt.endedAt));
      }
      read += 1;
    }
    expect(read).toBeGreaterThan(8);
  });

  it("happened in working hours before the demo, in order; what waits came this morning", async () => {
    const { morning } = timesOf(started);
    const tasks = new Map([...ash.tasks, ...bob.tasks].map((task) => [task.id, task]));
    for (const task of tasks.values()) {
      const times = task.events.map((event) => event.at);
      expect(times, task.title).toEqual([...times].sort());
      expect(Date.parse(task.createdAt), task.title).toBeLessThanOrEqual(Date.now());
    }
    for (const v of [ash, bob])
      for (const item of v.set.new) {
        const at = Date.parse(receivedAt(item.task, v.me));
        expect(at, item.task.title).toBeGreaterThanOrEqual(Date.parse(morning(0)));
        expect(at, item.task.title).toBeLessThanOrEqual(started.getTime());
      }
    // A run's log: in order, between its start and its end (or now).
    for (const [url, v] of [
      [ashUrl, ash],
      [bobUrl, bob],
    ] as const)
      for (const run of v.runs) {
        const log = await get<LogLine[]>(url, `/api/runs/${run.id}/log`);
        const times = log.map((line) => Date.parse(line.at));
        expect(times, run.title).toEqual([...times].sort((a, b) => a - b));
        expect(Math.min(...times), run.title).toBeGreaterThanOrEqual(Date.parse(run.startedAt));
        if (run.endedAt)
          expect(Math.max(...times), run.title).toBeLessThanOrEqual(Date.parse(run.endedAt));
      }
  });

  it('no text of any example says "[", "fake", "scripted" or "lorem"', async () => {
    const texts: string[] = [];
    const tasks = new Map([...ash.tasks, ...bob.tasks].map((task) => [task.id, task]));
    for (const task of tasks.values()) {
      texts.push(task.title, task.prompt, task.done.text, task.runPrompt ?? "");
      texts.push(...task.events.map((event) => event.text), ...task.files.map((file) => file.name));
      if (task.result) {
        const { summary, note, agent, model } = task.result;
        texts.push(summary, note, agent, model ?? "", ...fileNames(task));
      }
    }
    for (const [url, v] of [
      [ashUrl, ash],
      [bobUrl, bob],
    ] as const) {
      for (const record of v.handled)
        texts.push(record.title, record.reason ?? "", record.summary ?? "");
      for (const run of v.runs) {
        texts.push(
          run.title,
          run.question ?? "",
          run.error ?? "",
          run.summary ?? "",
          run.model ?? "",
        );
        texts.push(...run.denied.map((denied) => `${denied.tool} ${denied.input}`));
        texts.push(...run.inputs.flatMap((input) => [input.text, input.about ?? ""]));
        const log = await get<LogLine[]>(url, `/api/runs/${run.id}/log`);
        texts.push(...log.map((line) => line.text));
      }
    }
    const bad = texts.filter((text) => /\[|fake|scripted|lorem/i.test(text));
    expect(bad).toEqual([]);
  });
});
