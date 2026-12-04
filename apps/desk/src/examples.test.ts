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
  PAUSED,
  type Person,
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
 * (@spot/core: `todo`, `dashboardLanes`, `sentLanes`, `boardBadge`, `boardTime`, `sentTime`), so
 * the examples and the screens cannot drift apart.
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
    // No example that runs asks for a pull request; a checker that would say so if one did.
    proofs: { checkPullRequest: async () => "CLOSED" },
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
};

async function view(url: string): Promise<View> {
  const state = await get<{ me: Person; people: Person[]; handled: Handled[] }>(url, "/api/state");
  const tasks = await get<Task[]>(url, "/api/tasks");
  const sent = await get<Task[]>(url, "/api/tasks?box=sent");
  const runs = await get<Run[]>(url, "/api/runs");
  const byId = Object.fromEntries(tasks.map((task) => [task.id, task]));
  const me = state.me.id;
  const set = todo({
    me,
    tasks,
    runs,
    handled: state.handled.map((record) => record.taskId),
    complete: true,
  });
  return {
    me,
    people: state.people,
    tasks,
    byId,
    sent,
    runs,
    handled: state.handled,
    set,
    board: dashboardLanes({ set, runs, handled: state.handled, tasks: byId }),
    sentBoard: sentLanes(sent, me),
  };
}

const titleOf = (item: BoardItem): string =>
  "todo" in item
    ? item.todo.group === "paused"
      ? item.todo.run.title
      : item.todo.task.title
    : "run" in item
      ? item.run.title
      : item.handled.title;

/** What the item is: a run, a task, or a task I handled; the same key wherever it shows. */
const keyOf = (item: BoardItem): string =>
  "todo" in item
    ? item.todo.group === "paused"
      ? `run:${item.todo.run.id}`
      : `task:${item.todo.task.id}`
    : "run" in item
      ? `run:${item.run.id}`
      : `handled:${item.handled.taskId}`;

/** Each place on a board ("Todo/New", "Running", …) and what it holds. */
function places<T>(lanes: Lane<T>[]): [string, T][] {
  return lanes.flatMap((lane) =>
    lane.groups
      ? lane.groups.flatMap((group) =>
          group.items.map((item): [string, T] => [`${lane.name}/${group.name}`, item]),
        )
      : lane.items.map((item): [string, T] => [lane.name, item]),
  );
}

const counted = (lanes: Lane<unknown>[]) =>
  Object.fromEntries(
    lanes.flatMap((lane) => [
      [lane.name, lane.items.length],
      ...(lane.groups ?? []).map((group) => [`${lane.name}/${group.name}`, group.items.length]),
    ]),
  );

/**
 * Where docs/rules.md puts each thing of mine on the Dashboard: the place of every run, task and
 * task I handled that shows there, by its state alone.
 */
function dashboardPlaces(v: View): Map<string, string> {
  const want = new Map<string, string>();
  const mine = new Set(v.handled.map((record) => record.taskId));
  const latest = new Map<string, Run>();
  for (const run of v.runs) {
    const now = latest.get(run.taskId);
    if (!now || run.startedAt > now.startedAt) latest.set(run.taskId, run);
  }
  for (const run of latest.values()) {
    const task = v.byId[run.taskId];
    if (mine.has(run.taskId) || !task) continue;
    if (PAUSED.includes(run.state)) {
      // Paused, failed or stopped: in Todo while the task is still with me, else nowhere.
      if (task.to === v.me && ["running", "failed", "stopped"].includes(task.status))
        want.set(`run:${run.id}`, "Todo/Paused or failed");
    } else if (run.state === "running") want.set(`run:${run.id}`, "Running");
    else if (task.status === "in-review") want.set(`run:${run.id}`, "In review");
    else want.set(`run:${run.id}`, "Done");
  }
  for (const task of v.tasks) {
    if (task.to === v.me && task.status === "waiting") want.set(`task:${task.id}`, "Todo/New");
    if (task.from === v.me && task.to !== v.me && task.status === "in-review")
      want.set(`task:${task.id}`, "Todo/To review");
    if (task.from === v.me && task.to !== v.me && task.status === "rejected")
      want.set(`task:${task.id}`, "Todo/Sent back");
  }
  for (const record of v.handled) {
    const review = record.what === "by-hand" && v.byId[record.taskId]?.status === "in-review";
    want.set(`handled:${record.taskId}`, review ? "In review" : "Done");
  }
  return want;
}

/** Where docs/rules.md puts a task I sent on Sent, by its status. */
const sentPlace: Record<Task["status"], string> = {
  waiting: "Waiting",
  failed: "Waiting",
  stopped: "Waiting",
  running: "Running",
  "in-review": "Todo/To review",
  rejected: "Todo/Sent back",
  done: "Done",
  // Withdrawn: on no board.
  withdrawn: "nowhere",
};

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

// ── the checks ──────────────────────────────────────────────────────────────

describe("the demo's examples on Ash's desk (unit S23)", () => {
  it("are counted group by group and lane by lane as the brief has them", () => {
    expect(ash.set.new).toHaveLength(5);
    expect(ash.set.paused).toHaveLength(5);
    expect(ash.set.review).toHaveLength(1);
    expect(ash.set["sent-back"]).toHaveLength(1);
    expect(counted(ash.board)).toEqual({
      Todo: 12,
      "Todo/New": 5,
      "Todo/Paused or failed": 5,
      "Todo/To review": 1,
      "Todo/Sent back": 1,
      Running: 1,
      "In review": 1,
      Done: 6,
    });
    // Waiting holds 21 and 22, and the task Bob's desk has waiting in New (Ash sent it).
    expect(counted(ash.sentBoard)).toEqual({
      Todo: 2,
      "Todo/To review": 1,
      "Todo/Sent back": 1,
      Waiting: 3,
      Running: 1,
      Done: 1,
    });
  });

  it("are the examples of the brief, each in its place", () => {
    const at = (place: string) =>
      places(ash.board)
        .filter(([where]) => where === place)
        .map(([, item]) => titleOf(item));
    expect(at("Todo/New")).toEqual([
      "Add a retry to the image upload",
      "Find out why checkout p95 doubled on Tuesday",
      "Bump the payments SDK to 4.2 in billing",
      "Reply to Dana about the staging outage",
      "Re-run the load test after the cache fix",
    ]);
    expect(ash.set.paused.map((item) => [item.run.title, item.run.state]).sort()).toEqual(
      [
        ["Rename the billing feature flags to the new scheme", "needs-input"],
        ["Backfill the currency column on orders", "needs-permission"],
        ["Write the runbook for rotating the API keys", "needs-proof"],
        ["Make the product search endpoint twice as fast", "failed"],
        ["Move the nightly report job onto the queue", "stopped"],
      ].sort(),
    );
    expect(at("Todo/To review")).toEqual(["Show the delivery estimate on the cart page"]);
    expect(at("Todo/Sent back")).toEqual(["Audit the S3 bucket policies"]);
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
    const sentAt = (place: string) =>
      places(ash.sentBoard)
        .filter(([where]) => where === place)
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
    expect(upload).toMatchObject({ review: true, done: { proofs: ["pr-open"] } });
    expect(upload.files.map((file) => file.name)).toEqual(["upload-errors.log"]);
    const log = await (await fetch(`${ashUrl}/api/files/${upload.files[0]?.id}`)).text();
    expect(log.trimEnd().split("\n")).toHaveLength(12);
    expect(task("Find out why checkout p95 doubled on Tuesday").prompt).toBe("");
    const sdk = task("Bump the payments SDK to 4.2 in billing");
    expect(named(ash, sdk.from)).toBe("Mo");
    expect(sdk.via.map((id) => named(ash, id))).toEqual(["Priya"]);
    const dana = task("Reply to Dana about the staging outage");
    expect([dana.from, dana.to, dana.prompt, dana.done.text]).toEqual([ash.me, ash.me, "", ""]);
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

describe("the demo's examples on Bob's desk (unit S23)", () => {
  it("fill every group of the inbox and every lane of both boards", () => {
    for (const group of ["new", "paused", "review", "sent-back"] as const)
      expect(bob.set[group].length, group).toBeGreaterThan(0);
    for (const [place, count] of Object.entries(counted(bob.board)))
      expect(count, `Dashboard ${place}`).toBeGreaterThan(0);
    for (const [place, count] of Object.entries(counted(bob.sentBoard)))
      expect(count, `Sent ${place}`).toBeGreaterThan(0);
    const titles = bob.set.new.map((item) => item.task.title);
    expect(titles).toEqual(["Add a dark mode to the docs site", "Ask Mo for the new staging URL"]);
    expect(bob.set.paused.map((item) => item.run.state).sort()).toEqual(["failed", "needs-input"]);
  });
});

describe("the demo's examples follow the rules (docs/rules.md)", () => {
  for (const [name, get] of [
    ["Ash", () => ash],
    ["Bob", () => bob],
  ] as const) {
    it(`${name}: every task and run is in exactly the place its state gives`, () => {
      const v = get();
      const want = dashboardPlaces(v);
      const seen = new Map<string, string[]>();
      for (const [place, item] of places(v.board))
        seen.set(keyOf(item), [...(seen.get(keyOf(item)) ?? []), place]);
      expect(Object.fromEntries([...seen].map(([key, where]) => [key, where]))).toEqual(
        Object.fromEntries([...want].map(([key, where]) => [key, [where]])),
      );
      // Sent: each task I sent once, by its status; none of my own.
      const onSent = places(v.sentBoard);
      expect(onSent.map(([, task]) => task.id).sort()).toEqual(
        v.tasks
          .filter((task) => task.from === v.me && task.to !== v.me)
          .map((task) => task.id)
          .sort(),
      );
      for (const [place, task] of onSent) expect(place, task.title).toBe(sentPlace[task.status]);
    });

    it(`${name}: badges only where an outcome is, a clock only on what runs, no time on what waits`, () => {
      const v = get();
      for (const [place, item] of places(v.board)) {
        const badge = boardBadge(item, v.byId);
        const time = boardTime(item, v.byId);
        const what = `${place}: ${titleOf(item)}`;
        if (place.startsWith("Todo") || place === "Running") expect(badge, what).toBeNull();
        if (place === "In review") expect(badge, what).toBe("in-review");
        if (place === "Done") expect(badge, what).not.toBeNull();
        const running = "run" in item && item.run.state === "running";
        expect(time !== null && typeof time === "object" && "running" in time, what).toBe(running);
        if (place.startsWith("Todo") || place === "In review") expect(time, what).toBeNull();
      }
      for (const [place, task] of places(v.sentBoard)) {
        const what = `${place}: ${task.title}`;
        expect(taskBadge(task) !== null, what).toBe(place === "Done");
        const time = sentTime(task);
        const clock = time !== null && typeof time === "object" && "running" in time;
        expect(clock, what).toBe(task.status === "running" && task.needs === null);
        if (place.startsWith("Todo") || place === "Waiting") expect(time, what).toBeNull();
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
