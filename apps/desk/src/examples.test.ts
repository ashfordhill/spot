import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type ArtifactFile,
  anyArtifact,
  artifactHolds,
  type BoardItem,
  binOf,
  boardClock,
  boardTile,
  dashboardLanes,
  faceWords,
  type Handled,
  type Lane,
  type LogLine,
  laneFaces,
  type Metrics,
  type Person,
  type Place,
  passedWay,
  placesOf,
  REVIEW,
  Receipt,
  type Run,
  receivedAt,
  recordLists,
  removedOf,
  sentLanes,
  sentTile,
  type Task,
  TODO_GROUPS,
  type Todo,
  taskWay,
  todo,
  underReview,
} from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedExamples, timesOf } from "../../../tools/examples.mjs";
import { HISTORY } from "../../../tools/history.mjs";
import { fakeAgent } from "./agents/fake.ts";
import { buildDesk } from "./app.ts";

/*
 * The demo's examples (tools/examples.mjs, unit S23), made on a hub and two desks of their own on
 * the test ports (4501, 4512, 4513), in seed mode, with the scripted agent in its acted way, as the
 * demo has it: no network, no real agent. Then checked against the rules (docs/rules.md), from what
 * each desk's API gives the screens, with the app's own functions that say where a state belongs
 * (@spot/core: `todo`, `recordLists`, `dashboardLanes`, `sentLanes`, `placesOf`, `boardTile`,
 * `boardClock`, `underReview`, `sentTile`, `taskWay`), so the examples and the screens cannot
 * drift apart; and the place of each task against the table of docs/rules.md (unit S31), written
 * out here from the states alone.
 */

const INVITE = "spot-examples-invite";
const hubUrl = "http://127.0.0.1:4501";
const ashUrl = "http://127.0.0.1:4512";
const bobUrl = "http://127.0.0.1:4513";

let root: string;
let hub: FastifyInstance;
const desks: FastifyInstance[] = [];
const started = new Date();
/** Each person's hub token: Ash's and Bob's from their desks, everyone else's from the seeding. */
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
  // As the demo has it (unit S40): both desks start as every new desk does, GitHub installed and
  // on, nothing else.
  const listed = (await app.inject({ url: "/api/extensions" })).json() as {
    id: string;
    installed: boolean;
    enabled: boolean;
  }[];
  expect(listed.filter((one) => one.installed).map((one) => [one.id, one.enabled])).toEqual([
    ["github", true],
  ]);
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
  /** In's records: "Forwarded" and "Sent back". */
  records: Lane<Handled>[];
  board: Lane<BoardItem>[];
  sentBoard: Lane<Task>[];
  /** Where each task shows, by its id: "inbox/Sent to you", "dashboard/Running", "sent/Waiting", … */
  places: Map<string, string[]>;
  /** The Artifacts screen's list (unit S31). */
  files: ArtifactFile[];
};

async function view(url: string): Promise<View> {
  const state = await get<{ me: Person; people: Person[]; handled: Handled[] }>(url, "/api/state");
  const tasks = await get<Task[]>(url, "/api/tasks");
  const sent = await get<Task[]>(url, "/api/tasks?box=sent");
  const runs = await get<Run[]>(url, "/api/runs");
  const files = await get<ArtifactFile[]>(url, "/api/artifacts");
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
    records: recordLists(handled, byId, me),
    board: dashboardLanes({ runs, handled, tasks: byId, me, complete: true }),
    sentBoard: sentLanes(sent),
    places,
    files,
  };
}

const titleOf = (item: BoardItem): string => ("run" in item ? item.run.title : item.handled.title);

/** The weeks before the two working days (unit S35): what `who` sent, oldest first. */
const sentBefore = (who: string) =>
  HISTORY.filter((spot) => spot.from === who).map((spot) => spot.title);
/** What `who` ran on their desk in the weeks before. */
const ranBefore = (who: string) =>
  HISTORY.filter((spot) => spot.desk && spot.to === who).map((spot) => spot.title);
const ASH_SENT_BEFORE = sentBefore("Ash").length;

/** Each place on a board ("Running", "Done", …) and what it holds. */
function places<T>(lanes: Lane<T>[]): [string, T][] {
  return lanes.flatMap((lane) => lane.items.map((item): [string, T] => [lane.name, item]));
}

const counted = (lanes: Lane<unknown>[]) =>
  Object.fromEntries(lanes.map((lane) => [lane.name, lane.items.length]));

/** In's "New", group by group, and "Review" (unit S39), and how many each holds. */
const newCounts = (set: Todo) => ({
  ...Object.fromEntries(TODO_GROUPS.map(({ group, name }) => [name, set[group].length])),
  [REVIEW]: set.review.length,
});

/**
 * Where the table of docs/rules.md (unit S31, "Each state, from both sides") puts each task of
 * mine, from its state alone: one place for each task, or none.
 *   Sent to me: waiting, sent straight to me, inbox/Sent to you; reached me by a pass, inbox/
 *   Forwarded to you; I passed it on, inbox/Forwarded; I sent it back, inbox/Sent back; my run
 *   running, dashboard/Running; my run stopped (any kind), failed or waiting for my look,
 *   dashboard/Needs action; done, waiting for its sender's sign-off or not, dashboard/Done.
 *   Sent by me: not finished, sent/Waiting, passed on by its receiver or not (unit S40: Out has
 *   no lane "Forwarded"); handed back for my sign-off, inbox/Review (unit S39); sent back to me,
 *   inbox/Sent back to you; done, sent/Done; withdrawn, Out's bin, in no lane.
 *   Mine, removed (unit S36): In's bin, in no group.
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
      // Passed on or sent back by me: In's records; done by hand: the Dashboard's Done.
      const lists = { forwarded: "inbox/Forwarded", "sent-back": "inbox/Sent back" } as const;
      want.set(task.id, record.what === "by-hand" ? "dashboard/Done" : lists[record.what]);
      continue;
    }
    if (task.to === v.me) {
      const run = latest.get(task.id);
      if (task.status === "withdrawn" && task.from === v.me) want.set(task.id, "inbox/The bin");
      else if (task.status === "waiting")
        want.set(task.id, task.via.length > 0 ? "inbox/Forwarded to you" : "inbox/Sent to you");
      else if (task.status === "in-review" || task.status === "done")
        want.set(task.id, "dashboard/Done");
      else if (run?.state === "running") want.set(task.id, "dashboard/Running");
      else if (run) want.set(task.id, "dashboard/Needs action");
      continue;
    }
    if (task.from !== v.me) continue;
    const place: Record<Task["status"], string | null> = {
      waiting: "sent/Waiting",
      failed: "sent/Waiting",
      stopped: "sent/Waiting",
      running: "sent/Waiting",
      done: "sent/Done",
      "in-review": "inbox/Review",
      rejected: "inbox/Sent back to you",
      withdrawn: "sent/The bin",
    };
    const at = place[task.status];
    if (at) want.set(task.id, at);
  }
  // A task I passed on is no longer mine to read: its record alone says where it is.
  for (const record of v.handled)
    if (!want.has(record.taskId))
      want.set(record.taskId, record.what === "forwarded" ? "inbox/Forwarded" : "inbox/Sent back");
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

describe("the demo's examples on Ash's desk (units S23, S26, S31)", () => {
  it("are counted group by group and lane by lane as the brief has them", () => {
    // Every group of New holds something (unit S31), and Review (unit S39).
    expect(newCounts(ash.set)).toEqual({
      "Sent to you": 3,
      "Forwarded to you": 1,
      "Sent back to you": 1,
      Review: 1,
    });
    // Two passed on, two sent back.
    expect(counted(ash.records)).toEqual({ Forwarded: 2, "Sent back": 2 });
    // Done: six of the two working days, and four Ash ran in the weeks before (unit S35).
    expect(counted(ash.board)).toEqual({ Running: 1, "Needs action": 6, Done: 10 });
    // Waiting holds 21 and 22, the task Bob's desk has in New and the one Bob's agent works on, and
    // (unit S34) one each for Mo, Cleo, Femi, Jun and Rosa; Done Bob's, and Priya's and Mo's, and
    // the fifteen Ash sent in the weeks before (unit S35).
    // Unit S40: the two its receivers passed on wait in Waiting too (Out has no lane "Forwarded").
    expect(counted(ash.sentBoard)).toEqual({ Waiting: 11, Done: 3 + ASH_SENT_BEFORE });
    expect(ASH_SENT_BEFORE).toBe(15);
    // In's bin (unit S36): one of Ash's own, removed; Out's bin (unit S40): one Ash withdrew.
    expect(removedOf(ash.tasks, ash.me).map((item) => item.task.title)).toEqual([
      "Tidy my notes on the cache rollout",
    ]);
    expect(binOf(ash.tasks, ash.me).map((item) => item.task.title)).toEqual([
      "Try a refund to a gift card on staging",
    ]);
  });

  it("are the examples of the brief, each in its place", () => {
    const titles = (items: { task: Task }[]) => items.map((item) => item.task.title);
    expect(titles(ash.set.direct)).toEqual([
      "Add a retry to the image upload",
      "Reply to Dana about the staging outage",
      "Re-run the load test after the cache fix",
    ]);
    expect(titles(ash.set.forwarded)).toEqual(["Bump the payments SDK to 4.2 in billing"]);
    expect(titles(ash.set["sent-back"])).toEqual(["Audit the S3 bucket policies"]);
    expect(titles(ash.set.review)).toEqual(["Show the delivery estimate on the cart page"]);
    // Needs action: every kind of stop, a failure and my own look, oldest first.
    expect(ash.set.action.map((item) => [item.run.title, item.why])).toEqual([
      ["Make the product search endpoint twice as fast", "failed"],
      ["Write the runbook for rotating the API keys", "artifact"],
      ["Rename the billing feature flags to the new scheme", "question"],
      ["Backfill the currency column on orders", "permission"],
      ["Move the nightly report job onto the queue", "stopped"],
      ["Find out why checkout p95 doubled on Tuesday", "look"],
    ]);
    expect(ash.records.map((list) => [list.name, list.items.map((r) => r.title)])).toEqual([
      [
        "Forwarded",
        [
          "Translate the onboarding emails to German",
          "Update the status page copy for Sunday's maintenance",
        ],
      ],
      ["Sent back", ["Check the VAT rounding on invoices", "Clean up the old feature flags"]],
    ]);
    const at = (lane: string) =>
      places(ash.board)
        .filter(([where]) => where === lane)
        .map(([, item]) => titleOf(item));
    expect(at("Running")).toEqual(["Cut the image proxy's cold start"]);
    expect(at("Done").sort()).toEqual(
      [
        "Write the release notes for 3.1",
        "Add an index on orders.created_at",
        "Fix the empty last page in the product list",
        "Merge the hotfix for the login redirect",
        "Add a health endpoint to feed-service",
        "Share last week's checkout load test report",
        // The weeks before (unit S35).
        ...ranBefore("Ash"),
      ].sort(),
    );
    // One under review, with Bob's face.
    const review = places(ash.board).flatMap(([, item]) => {
      const by = underReview(item, ash.byId);
      return by ? [[titleOf(item), named(ash, by)]] : [];
    });
    expect(review).toEqual([["Add a health endpoint to feed-service", "Bob"]]);
    const sentAt = (lane: string) =>
      places(ash.sentBoard)
        .filter(([where]) => where === lane)
        .map(([, task]) => [task.title, sentTile(task)]);
    expect(sentAt("Waiting").sort()).toEqual(
      [
        ["Rewrite the CSV importer to read rows as a stream", "awaiting"],
        ["Move shop-web to React 19", "in-progress"],
        ["Add a dark mode to the docs site", "awaiting"],
        ["Make every /feed route answer within 200 ms", "in-progress"],
        // Unit S34: the rows of faces.
        ["Raise the disk alert on feed-service to 85%", "awaiting"],
        ["Write the help page for the delivery estimate", "awaiting"],
        ["Draw the empty state for the order history page", "awaiting"],
        ["Test the refund flow on staging before Friday's release", "in-progress"],
        ["Check the words of the new checkout error messages", "awaiting"],
        // Passed on by their receivers (unit S40: Waiting, with their way in faces); the second
        // started by Mo, who has it now.
        ["Tidy the staging database seeds", "awaiting"],
        ["Add rate limits to the public API", "in-progress"],
      ].sort(),
    );
    expect(ash.sentBoard.map((lane) => lane.name)).toEqual(["Waiting", "Done"]);
    // The two working days', newest first; then the weeks before (unit S35), newest first.
    expect(sentAt("Done")).toEqual([
      ["Export November's refund totals for the accountant", "done"],
      ["Renew the staging TLS certificate", "done"],
      ["Bump the Node image to 24 in shop-web", "done"],
      ...sentBefore("Ash")
        .reverse()
        .map((title) => [title, "done"]),
    ]);
    // What came for my review and what was sent back to me are not on Out (unit S26); what Ash
    // withdrew is in Out's bin alone (unit S40).
    expect(titlesAt(ash, "sent/Waiting")).not.toContain("Audit the S3 bucket policies");
    expect(titlesAt(ash, "sent/The bin")).toEqual(["Try a refund to a gift card on staging"]);
    expect(
      [...ash.places.values()].flat().filter((place) => place.startsWith("sent/")),
    ).toHaveLength(15 + ASH_SENT_BEFORE);
  });

  it("give each lane of Out its row of faces, most cards first, one of them long (unit S34)", () => {
    const name = (id: string) => named(ash, id) ?? "";
    const row = (lane: string) =>
      laneFaces(ash.sentBoard.find((one) => one.name === lane)?.items ?? [], name).map(
        ({ id, count }) => faceWords(name(id), count),
      );
    // At least four people in Waiting, more than a window 420 wide shows: its row moves there.
    // A Spot its receiver passed on counts under whoever has it now (unit S40): Priya and Mo.
    expect(row("Waiting")).toEqual([
      "Bob: 3 Spots",
      "Mo: 2 Spots",
      "Priya: 2 Spots",
      "Cleo: 1 Spot",
      "Femi: 1 Spot",
      "Jun: 1 Spot",
      "Rosa: 1 Spot",
    ]);
    // At least three in Done; with the weeks before (unit S35), all seven, Rosa with the one Jun
    // passed on to her.
    expect(row("Done")).toEqual([
      "Mo: 4 Spots",
      "Priya: 4 Spots",
      "Bob: 3 Spots",
      "Cleo: 2 Spots",
      "Femi: 2 Spots",
      "Rosa: 2 Spots",
      "Jun: 1 Spot",
    ]);
    // Bob's Out: Waiting holds Ash's, and since unit S40 the one Ash passed on to Mo, who has it
    // now: a row of two. Done, since the weeks before, has one too.
    const bobName = (id: string) => named(bob, id) ?? "";
    const bobRow = (lane: string) =>
      laneFaces(bob.sentBoard.find((one) => one.name === lane)?.items ?? [], bobName).map(
        ({ id, count }) => faceWords(bobName(id), count),
      );
    expect(bobRow("Waiting")).toEqual(["Ash: 4 Spots", "Mo: 1 Spot"]);
    expect(bobRow("Done").length).toBeGreaterThan(1);
  });

  it("show the way a task went in faces and words (unit S31)", () => {
    const name = (id: string) => named(ash, id) ?? "";
    const way = (title: string) => {
      const task = ash.sent.find((t) => t.title === title);
      if (!task) throw new Error(`no task "${title}"`);
      const shown = taskWay(task, ash.me, name);
      if (!shown) throw new Error(`"${title}" was not passed on`);
      return [shown.faces.map((id) => (id === ash.me ? "You" : name(id))), shown.words];
    };
    // The whole way (unit S40): passed on twice, four faces.
    expect(way("Tidy the staging database seeds")).toEqual([
      ["You", "Bob", "Mo", "Priya"],
      "You sent it to Bob. Bob passed it to Mo. Mo passed it to Priya.",
    ]);
    expect(way("Add rate limits to the public API")).toEqual([
      ["You", "Priya", "Mo"],
      "You sent it to Priya. Priya passed it to Mo.",
    ]);
    const passed = ash.handled.find((r) => r.title.startsWith("Update the status page copy"));
    expect(passedWay(passed as Handled, ash.me, name).words).toBe(
      "Mo sent it to you. You passed it to Priya.",
    );
  });

  it("keep every file handed back under Artifacts, of several types, with who made it (unit S31)", () => {
    const shown = ash.files.map((file) => [
      file.name,
      named(ash, file.by),
      file.byHand ? "by hand" : file.agent,
      file.size !== null && file.size > 0,
    ]);
    expect(shown.sort()).toEqual(
      [
        ["release-notes-3.1.md", "Ash", "Demo agent", true],
        ["2026_12_02_orders_created_at.sql", "Ash", "Demo agent", true],
        ["empty-last-page.md", "Ash", "Demo agent", true],
        ["health.md", "Ash", "Demo agent", true],
        ["checkout-p95.csv", "Ash", "Demo agent", true],
        ["load-test-report.pdf", "Ash", "by hand", true],
        ["build-node-24.log", "Bob", "Demo agent", true],
        ["cart-estimate.png", "Bob", "Demo agent", true],
        // The weeks before (unit S40): the files Ash's Spots asked for, handed back at the hub.
        ["invoice-layout-notes.md", "Femi", "Claude Code", true],
        ["order-page-sketch.png", "Jun", "Claude Code", true],
        ["checkout-feedback.md", "Cleo", "Claude Code", true],
        ["sale-banner-colours.png", "Rosa", "Claude Code", true],
        ["slow-report-query.md", "Priya", "Claude Code", true],
      ].sort(),
    );
    // Newest first.
    const times = ash.files.map((file) => file.at);
    expect(times).toEqual([...times].sort().reverse());
    // Each a name with its extension; several types.
    const types = new Set(ash.files.map((file) => file.name.split(".").at(-1)));
    expect([...types].sort()).toEqual(["csv", "log", "md", "pdf", "png", "sql"]);
    // Bob reads the files of the tasks he can read, the weeks before's too (unit S40).
    expect(bob.files.map((file) => file.name).sort()).toEqual(
      [
        "build-node-24.log",
        "cart-estimate.png",
        "empty-last-page.md",
        "health.md",
        "checkout-browsers.csv",
        "checkout-button-states.png",
        "refunds-against-bank.csv",
        "shop-error-page.png",
        "search-on-a-phone.md",
      ].sort(),
    );
  });

  it("open as what their names say", async () => {
    const open = async (name: string) => {
      const file = ash.files.find((one) => one.name === name);
      const res = await fetch(`${ashUrl}/api/files/${file?.id}`);
      return {
        type: res.headers.get("content-type") ?? "",
        body: Buffer.from(await res.arrayBuffer()),
      };
    };
    const csv = await open("checkout-p95.csv");
    expect(csv.body.toString().split("\n")[0]).toBe("hour,p95_ms,requests,errors");
    const png = await open("cart-estimate.png");
    expect(png.type).toContain("image/png");
    expect([...png.body.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    const pdf = await open("load-test-report.pdf");
    expect(pdf.type).toContain("application/pdf");
    expect(pdf.body.subarray(0, 8).toString()).toBe("%PDF-1.4");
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
    // 1: twelve lines attached; 2: Priya's, brief; 3: Mo's, passed on by Priya.
    const upload = task("Add a retry to the image upload");
    // The kind is carried with its label (unit S27), as Bob's desk has it (GitHub, unit S40).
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
    const p95 = task("Find out why checkout p95 doubled on Tuesday");
    expect(p95.prompt).toBe(
      "Checkout p95 doubled on Tuesday afternoon and stayed there. Find out why. Only the checkout path. Hand back the figures by hour.",
    );
    // Its run waits for Ash's own look at the figures it made (unit S31); Priya sees it started.
    expect(run("Find out why checkout p95 doubled on Tuesday")).toMatchObject({
      state: "needs-look",
      proofs: [expect.objectContaining({ kind: "file", name: "checkout-p95.csv", ok: true })],
    });
    expect(p95).toMatchObject({ status: "running", needs: "look", result: null });
    const sdk = task("Bump the payments SDK to 4.2 in billing");
    expect(named(ash, sdk.from)).toBe("Mo");
    expect(sdk.via.map((id) => named(ash, id))).toEqual(["Priya"]);
    // 4: Ash's own, asking for an email (unit S26), with a prompt (unit S40).
    const dana = task("Reply to Dana about the staging outage");
    expect([dana.from, dana.to, dana.prompt, dana.done.proofs]).toEqual([
      ash.me,
      ash.me,
      expect.stringMatching(/^Dana asked what happened to staging/),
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
      expect.objectContaining({ kind: "file", name: "cart-estimate.png", ok: true }),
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
    // 18: by hand, with the link; one more by hand, with a PDF; 19, 20 and two more (unit S31):
    // what Ash did with them.
    expect(
      ash.handled
        .map((record) => [record.title, record.what, record.to && named(ash, record.to)])
        .sort(),
    ).toEqual(
      [
        ["Merge the hotfix for the login redirect", "by-hand", null],
        ["Share last week's checkout load test report", "by-hand", null],
        ["Clean up the old feature flags", "sent-back", null],
        ["Check the VAT rounding on invoices", "sent-back", null],
        ["Update the status page copy for Sunday's maintenance", "forwarded", "Priya"],
        ["Translate the onboarding emails to German", "forwarded", "Mo"],
      ].sort(),
    );
    const record = (title: string) => ash.handled.find((one) => one.title === title);
    expect(record("Merge the hotfix for the login redirect")?.artifact).toMatchObject({
      kind: "link",
      value: "https://git.example.test/shop-web/pull/482",
    });
    expect(record("Share last week's checkout load test report")?.artifact).toMatchObject({
      kind: "file",
      name: "load-test-report.pdf",
      by: ash.me,
    });
    expect(record("Clean up the old feature flags")?.reason).toBe(
      "Which ones? There's no list of the flags that are dead.",
    );
    expect(record("Check the VAT rounding on invoices")?.reason).toBe(
      "Which invoices? The rounding changed twice this year.",
    );
    // 22.
    expect(task("Move shop-web to React 19").events.at(-1)).toMatchObject({
      kind: "failed",
      text: "Could not finish: the build fails in three class components under src/legacy/.",
    });
  });
});

describe("the demo's examples on Bob's desk (units S23, S26, S31)", () => {
  it("fill every group of In but Forwarded to you, In's two lists, and every lane of both boards", () => {
    for (const [group, count] of Object.entries(newCounts(bob.set)))
      if (group !== "Forwarded to you") expect(count, `In ${group}`).toBeGreaterThan(0);
    for (const [list, count] of Object.entries(counted(bob.records)))
      expect(count, `In ${list}`).toBeGreaterThan(0);
    for (const [lane, count] of Object.entries(counted(bob.board)))
      expect(count, `Dashboard ${lane}`).toBeGreaterThan(0);
    for (const [lane, count] of Object.entries(counted(bob.sentBoard)))
      expect(count, `Out ${lane}`).toBeGreaterThan(0);
    const titles = bob.set.direct.map((item) => item.task.title);
    expect(titles).toEqual(["Add a dark mode to the docs site", "Ask Mo for the new staging URL"]);
    expect(bob.set.action.map((item) => [item.run.title, item.why])).toEqual([
      ["Move shop-web to React 19", "failed"],
      ["Show the refund status on the order page", "question"],
    ]);
    // Ash's run of Bob's task that asks a question: on Bob's Out, Waiting, In progress.
    const rename = bob.sent.find((t) => t.title.startsWith("Rename the billing feature flags"));
    expect(titlesAt(bob, "sent/Waiting")).toContain(rename?.title);
    expect(rename && sentTile(rename)).toBe("in-progress");
    // Bob's Spot that Ash passed on to Mo: in Bob's Waiting, its way in faces (unit S40).
    expect(titlesAt(bob, "sent/Waiting")).toContain("Translate the onboarding emails to German");
    expect(titlesAt(bob, "sent/Forwarded")).toEqual([]);
    // Bob passed the seeds on: his record, nowhere on his Out.
    expect(titlesAt(bob, "inbox/Forwarded")).toEqual([]);
    expect(bob.records[0]?.items.map((record) => record.title)).toEqual([
      "Tidy the staging database seeds",
    ]);
  });
});

describe("the demo's Prompt metrics (unit S35)", () => {
  const metrics = (url: string, period: string) =>
    get<Metrics>(url, `/api/metrics?period=${period}`);
  const COLUMNS = [
    "forwarded",
    "sentBack",
    "done",
    "promptsPerSpot",
    "tokensPerSpot",
    "cameBack",
    "promptChanged",
    "sent",
    "tokensSpent",
  ] as const;

  it("give every column numbers at the last 30 days and at all time", async () => {
    for (const period of ["30d", "all"]) {
      const { people } = await metrics(ashUrl, period);
      expect(people.map((one) => one.name).sort()).toEqual(
        ["Ash", "Bob", "Priya", "Mo", "Cleo", "Femi", "Jun", "Rosa"].sort(),
      );
      for (const column of COLUMNS) {
        const numbers = people.map((one) => one[column] ?? 0);
        expect(Math.max(...numbers), `${column} ${period}`).toBeGreaterThan(0);
      }
      // A mean of prompts above one: someone said more to their agent than the first prompt.
      expect(Math.max(...people.map((one) => one.promptsPerSpot ?? 0))).toBeGreaterThan(1);
    }
  });

  it("change with the period: all time holds more than the last 30 days, which holds more than the last 7", async () => {
    const [week, month, all] = await Promise.all([
      metrics(ashUrl, "7d"),
      metrics(ashUrl, "30d"),
      metrics(ashUrl, "all"),
    ]);
    const mine = (m: Metrics) => m.people.find((one) => one.id === m.me);
    for (const key of ["handled", "sent", "tokensSpent"] as const) {
      expect(mine(month)?.[key], key).toBeGreaterThan(mine(week)?.[key] ?? 0);
      expect(mine(all)?.[key], key).toBeGreaterThan(mine(month)?.[key] ?? 0);
    }
  });

  it("give Ash and Bob each a full cloud of their own words at their own desk, each in their manner", async () => {
    const words = async (url: string, period: string) =>
      (await metrics(url, period)).words.map((word) => word.text);
    const ashAll = await words(ashUrl, "all");
    const bobAll = await words(bobUrl, "all");
    expect(ashAll).toHaveLength(30);
    expect(bobAll).toHaveLength(30);
    expect((await words(ashUrl, "30d")).length).toBeGreaterThanOrEqual(25);
    expect((await words(bobUrl, "30d")).length).toBeGreaterThanOrEqual(25);
    // Ash hedges, Bob insists: each one's most used are their own.
    expect(ashAll.slice(0, 5)).toEqual(expect.arrayContaining(["maybe", "I guess", "just"]));
    expect(bobAll.slice(0, 5)).toEqual(expect.arrayContaining(["please", "make sure", "every"]));
    expect(ashAll).not.toContain("please");
    expect(bobAll).not.toContain("maybe");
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
      // Out: none of my own, none withdrawn, none I passed on.
      const passed = new Set(
        v.handled.filter((r) => r.what === "forwarded").map((record) => record.taskId),
      );
      for (const [place, task] of places(v.sentBoard)) {
        expect(task.to, `${place}: ${task.title}`).not.toBe(v.me);
        expect(task.status, `${place}: ${task.title}`).not.toBe("withdrawn");
        expect(passed.has(task.id), `${place}: ${task.title}`).toBe(false);
      }
    });

    it(`${name}: a clock only on what runs on the Dashboard; tiles as the lanes say; nothing of their run on Out`, () => {
      const v = get();
      for (const [place, item] of places(v.board)) {
        const what = `${place}: ${titleOf(item)}`;
        const running = "run" in item && item.run.state === "running";
        expect(boardClock(item, v.byId) !== null, what).toBe(running);
        const tile = boardTile(item);
        if (place === "Running") expect(tile, what).toBe("running");
        if (place === "Needs action") expect(["stopped", "failed", "review"], what).toContain(tile);
        if (place === "Done") expect(tile, what).toBe("done");
        if (place !== "Done") expect(underReview(item, v.byId), what).toBeNull();
      }
      for (const [place, task] of places(v.sentBoard)) {
        const what = `${place}: ${task.title}`;
        const tile = sentTile(task);
        if (place === "Waiting") expect(["awaiting", "in-progress"], what).toContain(tile);
        if (place === "Forwarded") expect(tile, what).toBe("forwarded");
        if (place === "Done") expect(tile, what).toBe("done");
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
    for (const name of Object.keys(tokens))
      for (const task of await get<Task[]>(hubUrl, "/tasks", tokens[name]))
        known.set(task.id, task);
    expect(known.size).toBeGreaterThan(25);
    // Everyone: the two desks, Priya and Mo, and the four teammates of unit S34.
    expect(Object.keys(tokens).sort()).toEqual(
      ["Ash", "Bob", "Cleo", "Femi", "Jun", "Mo", "Priya", "Rosa"].sort(),
    );
    for (const task of known.values()) {
      for (const name of Object.keys(tokens)) {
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
    for (const name of Object.keys(tokens))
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
      for (const item of [...v.set.direct, ...v.set.forwarded]) {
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

describe("the demo's examples, made as the Create page makes a Spot (unit S40)", () => {
  /** Every example at the hub, the two working days' and the weeks before's, read by its people. */
  const everySpot = async (): Promise<Task[]> => {
    const known = new Map<string, Task>();
    for (const token of Object.values(tokens))
      for (const task of await get<Task[]>(hubUrl, "/tasks", token)) known.set(task.id, task);
    return [...known.values()];
  };
  /** Each kind's label, as a desk has it (unit S27): Spot's own three and GitHub's two. */
  const LABELS: Record<string, string> = {
    file: "File",
    link: "Link",
    email: "Email",
    "github:pr-open": "Pull request · open",
    "github:pr-merged": "Pull request · merged",
  };
  const typeOf = (name: string) => name.split(".").at(-1) ?? "";

  it("each has a title, a Definition of Done, a prompt and a kind it needs, carried with its label", async () => {
    const all = await everySpot();
    // The two working days' forty and more, and the weeks before.
    expect(all.length).toBeGreaterThanOrEqual(40 + HISTORY.length);
    const lacking = all.flatMap((task) =>
      [
        task.title.trim() === "" && "a title",
        task.done.text.trim() === "" && "a Definition of Done",
        task.prompt.trim() === "" && "a prompt",
        task.done.proofs.length === 0 && "a kind of artifact",
        ...task.done.proofs.map(
          (kind) => task.done.labels?.[kind] !== LABELS[kind] && `the label of ${kind}`,
        ),
      ].flatMap((part) => (part ? [`"${task.title}" has no ${part}`] : [])),
    );
    expect(lacking).toEqual([]);
  });

  it("ask for each of Spot's kinds and both of GitHub's, several times each, in every state", async () => {
    const all = await everySpot();
    for (const kind of Object.keys(LABELS))
      expect(all.filter((task) => task.done.proofs.includes(kind)).length, kind).toBeGreaterThan(2);
    // Each state has examples, so each kind of box opens on one that says what it needs.
    expect(new Set(all.map((task) => task.status))).toEqual(
      new Set([
        "waiting",
        "running",
        "failed",
        "stopped",
        "done",
        "in-review",
        "rejected",
        "withdrawn",
      ]),
    );
    // What came back holds for a kind it needs: "Handed back:" answers "Needs:".
    const ended = all.filter((task) => task.status === "done" || task.status === "in-review");
    for (const task of ended) {
      const proofs = task.result?.proofs ?? [];
      const answers = proofs.some((p) => artifactHolds(p) && task.done.proofs.includes(p.kind));
      expect(answers, task.title).toBe(true);
    }
    // A pull request is never asked of a run of the scripted agent (the head of tools/examples.mjs).
    const ran = new Set([...ash.runs, ...bob.runs].map((run) => run.taskId));
    const pulls = all.filter(
      (task) => ran.has(task.id) && task.done.proofs.some((k) => k.startsWith("github:")),
    );
    expect(pulls.map((task) => task.title)).toEqual([]);
  });

  it("have files attached on six at least, of several types, each opened from where its box shows it", async () => {
    const all = await everySpot();
    const attached = all.filter((task) => task.files.length > 0);
    expect(attached.length).toBeGreaterThanOrEqual(6);
    const types = new Set(attached.flatMap((task) => task.files.map((file) => typeOf(file.name))));
    for (const type of ["png", "csv", "pdf", "md"]) expect(types.has(type), type).toBe(true);
    // Where each is opened in a Spot's box (not a run's screen): In, Out, In's bin and Review.
    const shown = (v: View) =>
      v.tasks
        .filter((task) => task.files.length > 0)
        .map((task) => [task.title, v.places.get(task.id), task.files.map((file) => file.name)]);
    expect(shown(ash).sort()).toEqual(
      [
        ["Add a retry to the image upload", ["inbox/Sent to you"], ["upload-errors.log"]],
        [
          "Re-run the load test after the cache fix",
          ["inbox/Sent to you"],
          ["load-test-report.pdf"],
        ],
        [
          "Bump the payments SDK to 4.2 in billing",
          ["inbox/Forwarded to you"],
          ["payments-sdk-4.2-changes.md"],
        ],
        ["Audit the S3 bucket policies", ["inbox/Sent back to you"], ["s3-buckets.csv"]],
        ["Show the delivery estimate on the cart page", ["inbox/Review"], ["cart-arrives-by.png"]],
        [
          "Draw the empty state for the order history page",
          ["sent/Waiting"],
          ["order-history-now.png"],
        ],
        ["Tidy my notes on the cache rollout", ["inbox/The bin"], ["cache-rollout-notes.md"]],
        // On Ash's Dashboard: the run's screen.
        [
          "Add a health endpoint to feed-service",
          ["dashboard/Done"],
          ["load-balancer-health-check.md"],
        ],
      ].sort(),
    );
    expect(shown(bob).find(([title]) => title === "Add a health endpoint to feed-service")).toEqual(
      [
        "Add a health endpoint to feed-service",
        ["inbox/Review"],
        ["load-balancer-health-check.md"],
      ],
    );
    // Each opens from the desk as what its name says.
    const TYPES: Record<string, string> = {
      png: "image/png",
      pdf: "application/pdf",
      csv: "text/csv",
      md: "text/markdown",
      log: "text/plain",
    };
    for (const [url, v] of [
      [ashUrl, ash],
      [bobUrl, bob],
    ] as const)
      for (const file of v.tasks.flatMap((task) => task.files)) {
        const res = await fetch(`${url}/api/files/${file.id}`);
        expect(res.status, file.name).toBe(200);
        expect(res.headers.get("content-type"), file.name).toContain(TYPES[typeOf(file.name)]);
        const body = Buffer.from(await res.arrayBuffer());
        if (typeOf(file.name) === "png")
          expect([...body.subarray(0, 4)], file.name).toEqual([0x89, 0x50, 0x4e, 0x47]);
        else if (typeOf(file.name) === "pdf")
          expect(body.subarray(0, 5).toString(), file.name).toBe("%PDF-");
        else expect(body.toString().trim().length, file.name).toBeGreaterThan(20);
      }
  });

  it("ask for review on eight at least: waiting, running, handed back for sign-off, signed off", async () => {
    const all = await everySpot();
    const reviewed = all.filter((task) => task.review);
    expect(reviewed.length).toBeGreaterThanOrEqual(8);
    const where = (task: Task) =>
      task.status === "done" && task.events.at(-1)?.kind === "signed-off"
        ? "signed off"
        : task.status;
    expect(new Set(reviewed.map(where))).toEqual(
      new Set(["waiting", "running", "in-review", "signed off"]),
    );
    // Handed back for my sign-off: In's Review, on both desks.
    expect(ash.set.review.map((item) => item.task.title)).toEqual([
      "Show the delivery estimate on the cart page",
    ]);
    expect(bob.set.review.map((item) => item.task.title)).toEqual([
      "Add a health endpoint to feed-service",
    ]);
  });
});
