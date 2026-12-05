/*
 * seedExamples({ hubUrl, invite, ash, bob, work, now }): the examples `pnpm demo` starts with (unit
 * S23): a believable week of one small team, a shop, made by driving the hub's and the desks' real
 * routes, so each task is in the state the rules (docs/rules.md) give it.
 *
 *   hubUrl, invite  the hub, and its invite code: Priya, Mo and the four teammates of unit S34 join
 *                   it directly (no desk).
 *   ash, bob        the addresses of the two desks, joined already. Both have the scripted agent
 *                   (SPOT_SCRIPTED_AGENT=1) in its acted way; every example that runs, runs with it.
 *                   Both start as every new desk does (unit S40): the GitHub extension installed and
 *                   on, nothing else, so both draw GitHub's kinds as their own.
 *   work            a folder holding shop-web, billing and feed-service: the runs' folders.
 *   now             when the demo starts (default: now); the history is laid out before it.
 *
 * The people: Ash (the first desk; backend, looks after billing and feed-service), Bob (the second
 * desk; frontend, looks after shop-web), Priya (data and payments) and Mo (operations), who join the
 * hub directly; and since unit S34, so that Out's rows of faces show (one of them too long for a
 * narrow window), four more who join it directly too: Cleo (support), Femi (testing), Jun (design)
 * and Rosa (the shop's words). Ash's Out has seven people's cards in "Waiting" and three people's
 * in "Done". The hub and the desks run in seed mode (SPOT_SEED=1, which tools/demo.mjs alone
 * sets): each call gives the time it happened (x-spot-at), spread over the two working days before
 * the demo in working hours, in an order that makes sense; the tasks that wait arrived this
 * morning. Each run of the scripted agent is started with pretend figures (how long it worked, its
 * tokens and cost), and its log lines and inputs take times spread between its start and its end.
 * The two runs that are still working (held) start now, so their clocks count from the demo's
 * start. None of it is real.
 *
 * How each run goes, and the texts given word for word (a question, a refusal, an error, a
 * summary, a file's name, a link), are given to the scripted agent as its model: marks such as
 * "[ask: …]" (apps/desk/src/agents/fake.ts), so every prompt reads as it was written. Nothing goes
 * outside 127.0.0.1: links are on the made-up hosts shop-web.example.test and git.example.test and
 * are never fetched, no example that runs asks for a pull request, and every file is made here.
 * Each state asked for is waited for (60 s at most); one that does not come throws, saying which.
 *
 * Its lines would come 350 ms apart: the seeding sets each desk's scripted agent to 20 ms (`PUT
 * /api/agents/fake/delay`), slower for a moment where something is said while a run works, and
 * gives the desks back their own pace when it ends.
 *
 * Unit S31: every file the examples name has a name with its extension, of several types (a
 * Markdown runbook, a CSV of figures, a PDF report, a build log, a PNG), and the scripted agent
 * writes each as its name says. A run whose agent hands back a file waits for its maker's own look
 * (needs-look) and is accepted, as a person would, a few minutes after it ends; one, on Ash's
 * desk, still waits. Ash's In has something in each group of New and two records in each list;
 * Ash's Out has two tasks its receivers passed on, one of them twice.
 *
 * Unit S36: one task of Ash's own was removed, so In's bin has something to restore.
 *
 * Unit S40: every example is made as the Create page makes a Spot (`spotBody`, tools/seed-lib.mjs:
 * the fields the page sends, each filled): a title, The Definition of Done, a prompt and at least
 * one kind of artifact it needs, so that any of them opened shows "Needs:" and its chips, whatever
 * its state. Across them, each of Spot's own kinds (File, Link, Email) and GitHub's two (Pull
 * request · open, Pull request · merged), several times each. A pull request is asked for only where
 * nothing has to check one: a Spot that waits, was sent back, passed on or withdrawn, or one done by
 * hand at the hub with its pull request's address; every example that runs asks for Spot's own
 * kinds, which the scripted agent's marks give. Eight have files attached (a log, a PDF, a CSV,
 * Markdown and pictures), each where a box shows them; eleven have Review before done: waiting,
 * running, handed back for its sender's sign-off (In's Review, on both desks) and signed off. One
 * Spot of Ash's is in Out's bin, withdrawn; one its receiver passed on is started by whoever has it
 * now.
 *
 * Unit S35: before the two working days, eight weeks of history (tools/history.mjs), for Prompt
 * metrics: Spots between the people, finished with their receipts, some sent back, some passed on,
 * some run with a changed prompt, each person asking in their own manner. Priya, Mo and the four
 * teammates join the hub before it.
 *
 * Gives the number of runs on each desk, and the hub tokens of everyone with no desk (the test reads
 * the tasks as each of them).
 */
import { join } from "node:path";
import { HISTORY_DAYS, pastOf, seedHistory } from "./history.mjs";
import { call, fileOf, LABELS, pdfOf, spotBody, until } from "./seed-lib.mjs";

const WAIT = 60_000;
/** The scripted agent's time between lines while the seeding runs its examples (ms). */
const QUICK = 20;
/** While something is said to a run as it works: time enough for it to be heard mid-turn. */
const WATCHABLE = 300;

const MINUTE = 60_000;

/**
 * The four teammates of unit S34, who join the hub directly and are only sent something: Cleo
 * (support), Femi (testing), Jun (design) and Rosa (the shop's words), with their faces' colours.
 */
export const TEAMMATES = [
  ["Cleo", "peach"],
  ["Femi", "mint"],
  ["Jun", "sky"],
  ["Rosa", "yellow"],
];
const DAY = 24 * 60 * MINUTE;

/**
 * The times of the history, in local time: `d1` and `d2` (hour, minute[, second]) are the two
 * working days before `now`, the second the day before the demo; `morning(k)` the k-th of the
 * slots of this morning, from 08:30 ten minutes apart, or, when the demo starts before those have
 * passed, spread over the hour before it.
 */
export function timesOf(now = new Date()) {
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const workingDayBefore = (date) => {
    let day = new Date(date.getTime() - DAY / 2);
    day = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    while (day.getDay() === 0 || day.getDay() === 6) {
      day = new Date(day.getTime() - DAY / 2);
      day = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    }
    return day;
  };
  const second = workingDayBefore(midnight);
  const first = workingDayBefore(second);
  const on =
    (day) =>
    (hour, minute, s = 0) =>
      new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, minute, s).toISOString();
  const SLOTS = 10;
  const start = new Date(midnight.getFullYear(), midnight.getMonth(), midnight.getDate(), 8, 30);
  const late = start.getTime() + SLOTS * 10 * MINUTE < now.getTime() - 5 * MINUTE;
  const morning = (k) =>
    late
      ? new Date(start.getTime() + k * 10 * MINUTE).toISOString()
      : new Date(now.getTime() - 63 * MINUTE + k * 6 * MINUTE).toISOString();
  return { d1: on(first), d2: on(second), morning, first };
}

/** `ms` after the time `at`. */
const after = (at, ms) => new Date(Date.parse(at) + ms).toISOString();

/** Pretend figures for a run that worked `workMs`: about 150 tokens in a second, 5% out. */
const figures = (workMs, tokensIn, tokensOut, costUsd) => ({
  workMs,
  tokensIn: tokensIn ?? Math.round((workMs * 0.148) / 100) * 100,
  tokensOut: tokensOut ?? Math.round((workMs * 0.0075) / 10) * 10,
  costUsd: costUsd ?? Math.max(0.01, Math.round(workMs * 0.000225) / 1000),
});

/** The twelve lines of upload-errors.log, the hour before `at`. */
function uploadLog(at) {
  const t = (minutes, seconds) => after(at, -(minutes * MINUTE) + seconds * 1000).slice(0, 19);
  return [
    `${t(58, 2)} INFO  upload start  id=img_4c1e listing=L-20877 size=1.8MB`,
    `${t(58, 3)} ERROR upload failed id=img_4c1e status=503 store=images-eu took=812ms`,
    `${t(58, 3)} WARN  photo dropped id=img_4c1e listing=L-20877 reason="upload failed"`,
    `${t(55, 19)} INFO  upload start  id=img_77a0 listing=L-20902 size=3.1MB`,
    `${t(55, 20)} INFO  upload done   id=img_77a0 took=1204ms`,
    `${t(46, 47)} INFO  upload start  id=img_9b12 listing=L-20931 size=0.9MB`,
    `${t(46, 48)} ERROR upload failed id=img_9b12 status=503 store=images-eu took=640ms`,
    `${t(46, 48)} WARN  photo dropped id=img_9b12 listing=L-20931 reason="upload failed"`,
    `${t(36, 5)} INFO  upload start  id=img_e5d8 listing=L-21004 size=2.2MB`,
    `${t(36, 6)} ERROR upload failed id=img_e5d8 status=503 store=images-eu took=731ms`,
    `${t(35, 41)} INFO  upload start  id=img_e5d8 listing=L-21004 size=2.2MB (seller tried again)`,
    `${t(35, 42)} INFO  upload done   id=img_e5d8 took=1015ms`,
    "",
  ].join("\n");
}

export async function seedExamples({ hubUrl, invite, ash, bob, work, now = new Date() }) {
  const desks = { Ash: ash, Bob: bob };
  /** Sets a desk's scripted agent's time between lines; null gives it back its own. */
  const pace = (url, ms) => call(url, "/api/agents/fake/delay", { method: "PUT", body: { ms } });
  for (const url of Object.values(desks)) await pace(url, QUICK);
  try {
    return await seedAll({
      hubUrl,
      invite,
      work,
      desks,
      pace,
      times: timesOf(now),
      past: pastOf(now),
    });
  } finally {
    for (const url of Object.values(desks)) await pace(url, null).catch(() => {});
  }
}

async function seedAll({ hubUrl, invite, work, desks, pace, times, past }) {
  const { d1, d2, morning } = times;
  const me = {};
  for (const [name, url] of Object.entries(desks)) {
    me[name] = (await call(url, "/api/state")).me;
    if (!me[name]) throw new Error(`${name}'s desk has not joined the hub.`);
  }

  // Priya and Mo have no desk: they join the hub, before the history (unit S35), and send through
  // it. So do the four teammates of unit S34, who are sent something and, in the history, act on it
  // at the hub.
  const direct = {};
  for (const [name, colour] of [["Priya", "pink"], ["Mo", "aqua"], ...TEAMMATES]) {
    const { token, person } = await call(hubUrl, "/join", {
      method: "POST",
      body: { invite, name, avatar: { seed: name, colour } },
      at: past(HISTORY_DAYS + 1, 8, 50),
    });
    direct[name] = { token, id: person.id };
  }
  const idOf = (name) => me[name]?.id ?? direct[name].id;

  const folder = (name) => join(work, name);
  const projects = ["shop-web", "billing", "feed-service"].map(folder);
  for (const url of Object.values(desks)) {
    await call(url, "/api/settings", { method: "PATCH", body: { folders: projects } });
  }

  /** A move on a task, by `who` (through their desk, or the hub for everyone else), at `at`. */
  const move = (who, task, action, body, at) =>
    desks[who]
      ? call(desks[who], `/api/tasks/${task.id}/${action}`, { method: "POST", body, at })
      : call(hubUrl, `/tasks/${task.id}/${action}`, {
          method: "POST",
          body,
          token: direct[who].token,
          at,
        });

  const inBox = (who, box, task, ok = () => true) =>
    until(
      `"${task.title}" on ${who}'s ${box}`,
      () => call(desks[who], `/api/tasks?box=${box}`),
      (tasks) => tasks.some((t) => t.id === task.id && ok(t)),
      WAIT,
    );

  /**
   * `from` sends `to` a Spot at `at`, as the Create page makes one (unit S40, `spotBody`): its
   * title, The Definition of Done (`done`) with the kinds it needs (`proofs`), its prompt, the files
   * attached (`fileIds`) and Review before done (`review`). Someone with no desk sends at the hub
   * each kind with its label, as a desk does (unit S27). It is waited for in the receiver's inbox.
   */
  async function send(from, to, at, spot) {
    const body = spotBody(idOf(to), spot, { labelled: !desks[from] });
    const task = desks[from]
      ? await call(desks[from], "/api/tasks", { method: "POST", body, at })
      : await call(hubUrl, "/tasks", { method: "POST", body, token: direct[from].token, at });
    if (desks[to]) await inBox(to, "inbox", task);
    return task;
  }

  /**
   * `who` uploads a file named `name` holding `lines` (its kind as its name says), through their
   * desk or at the hub, at `at`; gives its id, to attach or to hand back (units S31, S40).
   */
  async function upload(who, name, lines, at) {
    const { raw, type } = fileOf(name, lines);
    const query = `files?name=${encodeURIComponent(name)}`;
    const file = desks[who]
      ? await call(desks[who], `/api/${query}`, { method: "POST", raw, type, at })
      : await call(hubUrl, `/${query}`, {
          method: "POST",
          raw,
          type,
          token: direct[who].token,
          at,
        });
    return file.id;
  }

  const runs = { Ash: 0, Bob: 0 };
  /**
   * `who` runs the task with the scripted agent in `where`, at `at`, with pretend figures. `marks`
   * (given as the model) say how the run goes and give its words; none: it is done.
   */
  async function execute(who, task, { where, at, pretend, marks = null, permission, prompt }) {
    const run = await call(desks[who], `/api/tasks/${task.id}/execute`, {
      method: "POST",
      at,
      body: {
        prompt: prompt ?? task.prompt,
        folder: folder(where),
        agent: "fake",
        ...(marks ? { model: marks } : {}),
        permission: permission ?? "edits",
        ...(pretend ? { pretend } : {}),
      },
    });
    runs[who] += 1;
    return run;
  }

  const runOf = (who, run) => call(desks[who], `/api/runs/${run.id}`);
  const reach = (who, run, state) =>
    until(
      `"${run.title}" to be ${state} on ${who}'s desk`,
      () => runOf(who, run),
      (now) => now.state === state,
      WAIT,
    );
  const say = (who, run, text, at) =>
    call(desks[who], `/api/runs/${run.id}/say`, { method: "POST", body: { text }, at });
  /**
   * The agent handed back a file: the run waits for `who`'s own look (unit S31); `who` accepts it
   * at `at`, and it goes on as it would have at its end (done, or to its sender's review).
   */
  async function looked(who, run, at) {
    await reach(who, run, "needs-look");
    await call(desks[who], `/api/runs/${run.id}/done`, { method: "POST", body: {}, at });
    await reach(who, run, "done");
  }
  const hubHas = (who, task, status) =>
    until(
      `"${task.title}" to be ${status} at the hub`,
      () => call(desks[who], `/api/tasks/${task.id}`),
      (now) => now.status === status,
      WAIT,
    );

  /**
   * `start` sets a run going (and gives it); `who` says `text` to it as it works. The desk's agent
   * is slowed for the moment it takes, so the words arrive mid-turn (a message), not after the
   * turn has ended. Its time is its line's, among the turn's.
   */
  async function sayWhileItWorks(who, text, at, start) {
    await pace(desks[who], WATCHABLE);
    try {
      const before = (await call(desks[who], "/api/runs")).map((run) => run.id);
      const run = await start();
      // A few lines in, as a person would.
      const said = before.includes(run.id)
        ? (await call(desks[who], `/api/runs/${run.id}/log`)).length
        : 0;
      // Said just after a line that is not a tool's, so it never stands between a tool and what
      // the tool gave back (unit S25): looked at often, and said the moment such a line comes.
      const end = Date.now() + WAIT;
      let seen = said;
      for (;;) {
        const lines = await call(desks[who], `/api/runs/${run.id}/log`);
        const fresh = lines.length > seen;
        seen = lines.length;
        if (fresh && lines.length >= said + 3 && lines.at(-1)?.kind !== "tool") break;
        if (Date.now() > end)
          throw new Error(`Gave up waiting for "${run.title}" to say a few lines.`);
        await new Promise((done) => setTimeout(done, 20));
      }
      const now = await runOf(who, run);
      if (now.state !== "running") throw new Error(`"${run.title}" was ${now.state}, not running.`);
      await say(who, run, text, at);
      return run;
    } finally {
      await pace(desks[who], QUICK);
    }
  }

  /** A held run has said its first lines: it is working, and will be until stopped. */
  const working = (who, run) =>
    until(
      `"${run.title}" to begin on ${who}'s desk`,
      () => call(desks[who], `/api/runs/${run.id}/log`),
      (lines) => lines.length >= 2,
      WAIT,
    );

  // ── The weeks before (unit S35) ───────────────────────────────────────────

  await seedHistory({
    past,
    send,
    move,
    execute,
    reach,
    hubHas,
    upload,
    labelled: (who) => !desks[who],
    idOf,
  });

  // ── Two days before ───────────────────────────────────────────────────────

  // 15 Done, with the full trail: Ash added two sentences to the prompt, answered the agent's
  // question, said one thing while it worked and allowed the tool it was refused. It asked for a
  // file and an email (unit S26): the agent handed back both.
  const notes = await send("Mo", "Ash", d1(9, 10), {
    title: "Write the release notes for 3.1",
    done: "The release notes for 3.1 list every customer-facing change since 3.0 under Features and Fixes, and the support team has them by email.",
    proofs: ["file", "email"],
    prompt:
      "3.1 goes out on Friday. Write the release notes for feed-service from the pull requests merged since 3.0, grouped into Features and Fixes, in plain words for customers. Hand them back as a file, and email them to the support team so they can answer questions on Friday.",
  });
  const question =
    "Which pull requests count: everything merged into main since the 3.0 tag, or only those with the release-3.1 label?";
  const notesRun = await execute("Ash", notes, {
    where: "feed-service",
    at: d1(9, 40),
    pretend: figures(400_000, 61_200, 3_150, 0.09),
    marks: `[ask: ${question}] [deny: Bash git fetch --tags origin] [file: release-notes-3.1.md] [email: Support team <support@shop.example.test> | Release notes for 3.1] [summary: The notes for 3.1 list the 14 labelled pull requests under Features and Fixes, with the two breaking changes first, under Before you upgrade.]`,
    prompt: `${notes.prompt} Leave out anything that only touched tests or CI. Put the two breaking changes first, under Before you upgrade.`,
  });
  await reach("Ash", notesRun, "needs-input");
  await sayWhileItWorks(
    "Ash",
    "Put the pull request's number after each line, like (#512).",
    d1(10, 5),
    async () => {
      await say(
        "Ash",
        notesRun,
        "Only those with the release-3.1 label; the rest are internal.",
        d1(10, 5),
      );
      return notesRun;
    },
  );
  await reach("Ash", notesRun, "needs-permission");
  await call(desks.Ash, `/api/runs/${notesRun.id}/permit`, {
    method: "POST",
    body: { allow: true },
    at: d1(10, 30),
  });
  await looked("Ash", notesRun, d1(10, 50));
  await hubHas("Ash", notes, "done");
  await call(desks.Ash, `/api/tasks/${notes.id}/note`, {
    method: "PUT",
    body: { note: "Notes are in the file. The upgrade guide still needs a human." },
    at: d1(11, 2),
  });

  // 16 Done, straight through; Priya asked to see the migration first, and signed it off (unit S40).
  const index = await send("Priya", "Ash", d1(10, 20), {
    title: "Add an index on orders.created_at",
    done: "A migration adds an index on orders.created_at without locking the table, and runs up and down cleanly.",
    proofs: ["file"],
    review: true,
    prompt:
      "The orders report in billing filters on created_at and scans the whole table every night. Write a migration that adds an index on orders.created_at, built concurrently so it does not lock the table. Hand back the migration file.",
  });
  const indexRun = await execute("Ash", index, {
    where: "billing",
    at: d1(11, 15),
    pretend: figures(125_000, 18_400, 920, 0.03),
    marks:
      "[file: 2026_12_02_orders_created_at.sql] [summary: The migration builds the index concurrently and drops it on the way down; both ran cleanly on a copy of orders.]",
  });
  await looked("Ash", indexRun, d1(11, 25));
  await hubHas("Ash", index, "in-review");
  await move("Priya", index, "sign-off", {}, d1(11, 50));
  await hubHas("Ash", index, "done");

  // 19 Sent back by Ash.
  const flags = await send("Bob", "Ash", d1(11, 40), {
    title: "Clean up the old feature flags",
    done: "No flag that has been on for everyone for a month is left in billing or feed-service, and their tests pass.",
    proofs: ["github:pr-merged"],
    prompt:
      "Some feature flags have been on for everyone for months and only make the code harder to read. Take the dead ones out of billing and feed-service, and leave anything that is still being rolled out.",
  });
  await move(
    "Ash",
    flags,
    "reject",
    { reason: "Which ones? There's no list of the flags that are dead." },
    d1(13, 30),
  );
  await inBox("Bob", "sent", flags, (t) => t.status === "rejected");

  // 20 Forwarded by Ash to Priya: the database move is Priya's.
  const copy = await send("Mo", "Ash", d1(13, 50), {
    title: "Update the status page copy for Sunday's maintenance",
    done: "The status page's notice gives Sunday's window, start and end, and says in one sentence what customers will notice.",
    proofs: ["github:pr-merged"],
    prompt:
      "On Sunday from 06:00 to 08:00 we move the orders database, and checkout will be slow. Update the maintenance notice in feed-service (status/notices.yml) with the window and one plain sentence on what customers will notice.",
  });
  await move("Ash", copy, "pass", { to: idOf("Priya") }, d1(14, 10));

  // 24 Done on Bob's desk (Ash's Sent), after Ash's review: Ash signed it off (unit S40).
  const node = await send("Ash", "Bob", d1(14, 30), {
    title: "Bump the Node image to 24 in shop-web",
    done: "shop-web's Docker image is on node:24-slim, the build is green, and the build log is handed back.",
    proofs: ["file"],
    review: true,
    prompt:
      "shop-web's Dockerfile is still on node:20. Move it to node:24-slim, fix whatever the build complains about, and hand back the build log.",
  });
  const nodeRun = await execute("Bob", node, {
    where: "shop-web",
    at: d1(15, 5),
    pretend: figures(200_000),
    marks:
      "[file: build-node-24.log] [summary: The image is on node:24-slim; the build is green after one change to the lockfile.]",
  });
  await looked("Bob", nodeRun, d1(15, 20));
  await inBox("Ash", "sent", node, (t) => t.status === "in-review");
  await move("Ash", node, "sign-off", {}, d1(15, 28));
  await inBox("Ash", "sent", node, (t) => t.status === "done");

  // 17 Done after one return: Bob returned it, Ash sent that on to the agent, Bob signed off.
  const lastPage = await send("Bob", "Ash", d1(15, 30), {
    title: "Fix the empty last page in the product list",
    done: "GET /products never offers a last page that comes back empty, whatever the total, and a test covers it.",
    proofs: ["file"],
    review: true,
    prompt:
      "In feed-service, GET /products sometimes says there is one more page, and that page comes back empty. Fix how the page count is worked out and add a test for it. Write two lines on what was wrong in a file.",
  });
  const lastPageRun = await execute("Ash", lastPage, {
    where: "feed-service",
    at: d1(16, 0),
    pretend: figures(250_000),
    marks: "[file: empty-last-page.md]",
  });
  await looked("Ash", lastPageRun, d1(16, 15));
  await hubHas("Ash", lastPage, "in-review");
  const change = "The last page is still empty when the total is an exact multiple of 20.";
  await move("Bob", lastPage, "return", { reason: change }, d1(16, 45));
  await reach("Ash", lastPageRun, "needs-input");
  await say("Ash", lastPageRun, change, d1(17, 5));
  await looked("Ash", lastPageRun, d1(17, 20));
  await hubHas("Ash", lastPage, "in-review");
  await move("Bob", lastPage, "sign-off", {}, d1(17, 40));
  await hubHas("Ash", lastPage, "done");

  // ── The day before ────────────────────────────────────────────────────────

  // 9 Failed: Ash said one thing while it ran.
  const search = await send("Bob", "Ash", d2(9, 50), {
    title: "Make the product search endpoint twice as fast",
    done: "GET /search in feed-service is at least twice as fast at p95 on the search benchmark, the search tests pass, and the benchmark's figures before and after are handed back.",
    proofs: ["file"],
    prompt:
      "GET /search in feed-service takes about 900 ms at p95 on the search benchmark, most of it in the products query. Make it at least twice as fast without changing what it returns. Hand back the benchmark's figures before and after as search-benchmark.csv.",
  });
  const searchRun = await sayWhileItWorks(
    "Ash",
    "try the trigram index before touching the query",
    d2(11, 2),
    () =>
      execute("Ash", search, {
        where: "feed-service",
        at: d2(11, 0),
        pretend: figures(315_000),
        marks:
          "[fail: Could not finish: 2 of 14 search tests fail after the index change (search.sort.test.ts).] [file: search-benchmark.csv]",
      }),
  );
  await reach("Ash", searchRun, "failed");

  // 8 Waits for an artifact: the agent said it was done and handed nothing back.
  const runbook = await send("Mo", "Ash", d2(10, 45), {
    title: "Write the runbook for rotating the API keys",
    done: "The runbook lists every step to rotate the payment provider's API keys without downtime, and how to check nothing broke.",
    proofs: ["file"],
    prompt:
      "We rotate the payment provider's API keys every quarter, and each time someone has to remember how. Write it down as a runbook from what billing does: where the keys live, the order to change them in, and how to check nothing broke. Hand it back as runbook-api-keys.md.",
  });

  // 21 Waits with Priya; Ash will look at it before it counts as done (unit S40).
  await send("Ash", "Priya", d2(11, 0), {
    title: "Rewrite the CSV importer to read rows as a stream",
    done: "The importer in billing reads a 2 GB CSV in under 200 MB of memory, with the same output, and its tests pass.",
    proofs: ["github:pr-open"],
    review: true,
    prompt:
      "The CSV importer in billing reads the whole file into memory and fell over on last month's 2 GB export. Rewrite it to read the rows as a stream, with the same flags and the same output.",
  });

  // 14 In review: Ash's run ended; it waits for Bob (in Bob's inbox, under Review). Bob attached
  // what the load balancer expects (unit S40).
  const lbCheck = await upload(
    "Bob",
    "load-balancer-health-check.md",
    [
      "# What the new load balancer asks of a health check",
      "",
      "- Path: GET /health, every 10 seconds, from 10.0.4.0/24.",
      "- Healthy: 200 within 2 seconds, three times in a row.",
      "- Unhealthy: anything else, twice in a row; the host is taken out until it is healthy again.",
      "- The body is logged but not read: keep it small, JSON.",
    ],
    d2(11, 25),
  );
  const health = await send("Bob", "Ash", d2(11, 30), {
    title: "Add a health endpoint to feed-service",
    done: "GET /health in feed-service answers 200 with the version and whether the queue is reachable, and health.md says what each field means.",
    proofs: ["file"],
    review: true,
    fileIds: [lbCheck],
    prompt:
      "The new load balancer in front of feed-service needs a health check; what it asks of one is attached. Add GET /health next to /ready, answering 200 with the version and whether the queue is reachable. Write what each field means in health.md and hand it back.",
  });
  const healthRun = await execute("Ash", health, {
    where: "feed-service",
    at: d2(13, 20),
    pretend: figures(170_000),
    marks:
      "[file: health.md] [summary: GET /health answers 200 with the version and the queue's state; health.md explains both fields.]",
  });
  await looked("Ash", healthRun, d2(13, 35));
  await hubHas("Ash", health, "in-review");

  // 22 Failed on Bob's desk (in Bob's inbox under Failed; Waiting on Ash's Sent, with the failed
  // tile).
  const react = await send("Ash", "Bob", d2(13, 0), {
    title: "Move shop-web to React 19",
    done: "shop-web builds and its tests pass on React 19, the legacy pages still render, and the build log is handed back.",
    proofs: ["file"],
    prompt:
      "The rest of our front ends are on React 19 now. Move shop-web to it and fix what the build complains about; the pages under src/legacy/ must keep working. Hand back the build log.",
  });
  const reactRun = await execute("Bob", react, {
    where: "shop-web",
    at: d2(14, 0),
    pretend: figures(240_000),
    marks:
      "[fail: Could not finish: the build fails in three class components under src/legacy/.] [file: build-react-19.log]",
  });
  await reach("Bob", reactRun, "failed");

  // Bob's run that needs input: Priya's task on Bob's desk.
  const refund = await send("Priya", "Bob", d2(13, 40), {
    title: "Show the refund status on the order page",
    done: "An order with a refund shows the refund's status and amount on the order page, the order page tests pass, and there is a preview to look at.",
    proofs: ["link"],
    prompt:
      "Once an order is refunded, the order page in shop-web still only says Paid, and customers write to support to ask. Show the refund's status and amount under the payment line, from the refund field the orders API already returns. Send me the preview's link.",
  });
  const refundRun = await execute("Bob", refund, {
    where: "shop-web",
    at: d2(16, 20),
    pretend: figures(110_000),
    marks:
      "[ask: The orders API also returns partial refunds. Show those as Partly refunded with the amount, or only show full refunds?] [link: https://shop-web.example.test/preview/order-refund]",
  });
  await reach("Bob", refundRun, "needs-input");

  // 7 Needs a permission: run asking first; the agent was refused a tool.
  const backfill = await send("Priya", "Ash", d2(14, 0), {
    title: "Backfill the currency column on orders",
    done: "Every order on staging has its currency set from its shop's currency, and Priya has the count by email, showing none left without one.",
    proofs: ["email"],
    prompt:
      "The new currency column on orders is empty for every order before last week. Write a script in billing that fills it from each order's shop, run it against staging, and email me the count. Don't touch production.",
  });

  // 11 For Ash's review (Ash's inbox, Review): Bob's desk ran it to the end. Jun's drawing of the
  // cart is attached (unit S40).
  const drawing = await upload("Ash", "cart-arrives-by.png", [], d2(14, 25));
  const eta = await send("Ash", "Bob", d2(14, 30), {
    title: "Show the delivery estimate on the cart page",
    done: "The cart page shows the delivery estimate under the total when the shipping service gives one, and nothing when it does not.",
    proofs: ["link", "file"],
    review: true,
    fileIds: [drawing],
    prompt:
      "The shipping service now returns an estimated delivery date with each quote. In shop-web, show it on the cart page under the total, as 'Arrives by' and the date, as in Jun's drawing (attached), and show nothing when a quote has no estimate. Hand back a link to the preview and a picture of the cart, cart-estimate.png.",
  });
  const etaRun = await execute("Bob", eta, {
    where: "shop-web",
    at: d2(15, 0),
    pretend: figures(210_000),
    marks:
      "[summary: The cart shows 'Arrives by <date>' under the total, from the estimate the shipping service returns; hidden when there is none.] [link: https://shop-web.example.test/preview/cart-eta] [file: cart-estimate.png]",
  });
  await looked("Bob", etaRun, d2(15, 15));
  await inBox("Ash", "sent", eta, (t) => t.status === "in-review");

  // 6 Needs input.
  const rename = await send("Bob", "Ash", d2(15, 0), {
    title: "Rename the billing feature flags to the new scheme",
    done: "Every billing flag follows billing.<area>.<flag>, no old name is left in billing, and billing's tests pass.",
    proofs: ["link"],
    prompt:
      "In billing, rename the feature flags to the new scheme, billing.<area>.<flag>, as listed in docs/flags.md. Change the code, the defaults file and the tests together, and send me the link to the branch.",
  });

  // 12 Sent back by Bob. The buckets are attached (unit S40).
  const buckets = await upload(
    "Ash",
    "s3-buckets.csv",
    [
      "bucket,used_by,created",
      "shop-web-assets,product pictures,2023-04-11",
      "shop-web-uploads,sellers' photos,2023-04-11",
      "shop-web-exports,the admin's reports,2024-09-02",
      "shop-web-static,the docs site,2025-01-20",
      "shop-web-old-assets,nothing since the move,2022-06-30",
    ],
    d2(15, 25),
  );
  const audit = await send("Ash", "Bob", d2(15, 30), {
    title: "Audit the S3 bucket policies",
    done: "Every bucket policy is listed with who can read and who can write, and any that allows public access is marked.",
    proofs: ["file"],
    fileIds: [buckets],
    prompt:
      "List the S3 bucket policies behind shop-web's assets (the buckets are in the attached s3-buckets.csv) and say which of them let in more than they should. Nothing needs changing yet: hand back the list as a file.",
  });
  await move(
    "Bob",
    audit,
    "reject",
    { reason: "Which account? There are three (prod, staging, sandbox)." },
    d2(16, 10),
  );
  await inBox("Ash", "sent", audit, (t) => t.status === "rejected");

  // 8, 6 and 7 run on Ash's desk in the afternoon.
  const runbookRun = await execute("Ash", runbook, {
    where: "billing",
    at: d2(15, 40),
    pretend: figures(180_000),
    marks:
      "[noproof] [summary: The runbook is written: where the keys live, the order to change them in, and the checks after each step.]",
  });
  await reach("Ash", runbookRun, "needs-proof");
  const renameRun = await execute("Ash", rename, {
    where: "billing",
    at: d2(16, 30),
    pretend: figures(90_000),
    marks:
      "[ask: Two of the flags (billing.new_invoice and billing.tax_v2) are also read by shop-web. Rename them there too, or keep the old names as aliases?] [link: https://git.example.test/shop/billing/compare/flag-names]",
  });
  await reach("Ash", renameRun, "needs-input");
  const backfillRun = await execute("Ash", backfill, {
    where: "billing",
    at: d2(16, 45),
    pretend: figures(120_000),
    permission: "ask",
    marks: '[deny: Bash psql "$STAGING_URL" -f backfill.sql]',
  });
  await reach("Ash", backfillRun, "needs-permission");

  // 3 Mo sent it to Priya; Priya passes it on to Ash this morning. Mo attached what 4.2 changes.
  const changes = await upload(
    "Mo",
    "payments-sdk-4.2-changes.md",
    [
      "# Payments SDK 4.2: what changes for us",
      "",
      "- Retries: a 503 from the provider is retried with a growing wait (the bug we keep hitting).",
      "- Breaking: `charge()` takes the amount in cents, not as a decimal.",
      '- Breaking: `RefundError` is now `PaymentError` with `kind: "refund"`.',
      "- Node 20 or later.",
    ],
    d2(16, 48),
  );
  const sdk = await send("Mo", "Priya", d2(16, 50), {
    title: "Bump the payments SDK to 4.2 in billing",
    done: "billing builds on 4.2, its tests pass and the changelog has a line.",
    // GitHub's (unit S27): Mo, who has no desk, gives its label, as a desk would.
    proofs: ["github:pr-merged"],
    fileIds: [changes],
    prompt:
      "The payments SDK 4.2 is out and fixes the retry bug we keep hitting in billing. Bump it in billing, fix whatever the new version breaks (what changes is attached), and add a line to the changelog.",
  });

  // 10 Stopped by Ash after four minutes.
  const nightly = await send("Priya", "Ash", d2(16, 0), {
    title: "Move the nightly report job onto the queue",
    done: "The nightly revenue report runs from the jobs queue at 02:00, no cron entry for it is left, and Priya has the link to the change.",
    proofs: ["link"],
    prompt:
      "In billing, the nightly revenue report still runs from cron on the old box. Move it onto the jobs queue with the same 02:00 schedule, and take the cron entry out. Send me the link to the change.",
  });
  const nightlyRun = await execute("Ash", nightly, {
    where: "billing",
    at: d2(17, 0),
    pretend: figures(240_000),
    marks: "[hold] [link: https://git.example.test/shop/billing/compare/nightly-on-queue]",
  });
  await working("Ash", nightlyRun);
  await call(desks.Ash, `/api/runs/${nightlyRun.id}/stop`, { method: "POST", at: d2(17, 4) });
  await reach("Ash", nightlyRun, "stopped");

  // 18 Done by hand: a task of Ash's own.
  const hotfix = await send("Ash", "Ash", d2(9, 35), {
    title: "Merge the hotfix for the login redirect",
    done: "The hotfix is merged into shop-web, and signing in on staging brings you back to the page you came from.",
    proofs: ["link"],
    prompt:
      "Bob has reviewed the hotfix for the login redirect (shop-web, pull request 482). Merge it once its build is green, and check on staging that signing in brings you back to the page you came from.",
  });
  await move(
    "Ash",
    hotfix,
    "done-by-hand",
    {
      summary: "Merged after Bob's review; the login redirect goes back to the page you came from.",
      link: "https://git.example.test/shop-web/pull/482",
    },
    d2(10, 10),
  );

  // Unit S36: a task of Ash's own, removed later that day: In's bin has something to restore. The
  // notes are attached (unit S40).
  const rough = await upload(
    "Ash",
    "cache-rollout-notes.md",
    [
      "# Cache rollout, rough notes",
      "",
      "- 14:40 staging back, cache on for 10% of carts",
      "- 13:55 cache's disk full on staging, staging down",
      "- 11:20 cache on for staging only",
      "- 16:10 50% of carts, p95 on checkout 1,100 ms (was 1,840)",
      "- TODO: logs roll over daily now, check on Friday",
    ],
    d2(11, 12),
  );
  const rolloutNotes = await send("Ash", "Ash", d2(11, 15), {
    title: "Tidy my notes on the cache rollout",
    done: "The notes are one page, in the order things happened.",
    proofs: ["file"],
    fileIds: [rough],
    prompt:
      "My notes on the cache rollout are attached, in the order I wrote them down. Make them one page, in the order things happened, with the times, and hand it back as cache-rollout.md.",
  });
  await move("Ash", rolloutNotes, "withdraw", undefined, d2(16, 5));

  // Unit S31: two more of what Ash did not work on, for In's lists. Passed on by Ash to Mo.
  const german = await send("Bob", "Ash", d2(9, 20), {
    title: "Translate the onboarding emails to German",
    done: "The four onboarding emails read naturally in German, and the German shop sends them.",
    proofs: ["github:pr-open"],
    prompt:
      "We open the German shop next month. Translate the four onboarding emails in shop-web/emails into German and add them under de/, so German sign-ups get them.",
  });
  await move("Ash", german, "pass", { to: idOf("Mo") }, d2(9, 45));

  // Sent back by Ash.
  const vat = await send("Priya", "Ash", d2(10, 0), {
    title: "Check the VAT rounding on invoices",
    done: "Every invoice line rounds VAT the way the tax office asks, and a test covers the half-cent cases.",
    proofs: ["github:pr-open"],
    prompt:
      "A customer says the VAT on their invoice is a cent off. Check how billing rounds VAT on each line and on the total, and fix it if it is wrong.",
  });
  await move(
    "Ash",
    vat,
    "reject",
    { reason: "Which invoices? The rounding changed twice this year." },
    d2(10, 30),
  );

  // Done by hand, with a PDF: last week's report, which Ash had already.
  const report = await send("Priya", "Ash", d2(10, 35), {
    title: "Share last week's checkout load test report",
    done: "Priya has last week's checkout load test report, with p95 and the error rate.",
    proofs: ["file"],
    prompt:
      "The payments review is tomorrow and I need last week's checkout load test report. The PDF as it is. Only p95 and the error rate matter.",
  });
  const pdf = await call(desks.Ash, "/api/files?name=load-test-report.pdf", {
    method: "POST",
    raw: pdfOf([
      "Checkout load test, staging",
      "200 users for 10 minutes",
      "p95: 1,840 ms (was 910 ms the week before)",
      "Error rate: 0.4%",
    ]),
    type: "application/pdf",
    at: d2(10, 50),
  });
  await move(
    "Ash",
    report,
    "done-by-hand",
    { summary: "Last week's report, from the load test folder.", fileId: pdf.id },
    d2(10, 52),
  );

  // Two of Ash's that their receivers passed on, in Out's Waiting with their way (unit S40): Bob to
  // Mo, then Mo to Priya.
  const seeds = await send("Ash", "Bob", d2(11, 10), {
    title: "Tidy the staging database seeds",
    done: "The staging seeds load in under a minute, with no customer's real data in them.",
    proofs: ["github:pr-open"],
    prompt:
      "The staging seeds take ten minutes to load and still hold a few real addresses. Cut them down to what the tests need, and take out anything real.",
  });
  await move("Bob", seeds, "pass", { to: idOf("Mo") }, d2(11, 40));
  await move("Mo", seeds, "pass", { to: idOf("Priya") }, d2(12, 5));
  // Priya to Mo, who started it (unit S40): In progress beside its way.
  const limits = await send("Ash", "Priya", d2(12, 10), {
    title: "Add rate limits to the public API",
    done: "Every public API route answers 429 past 60 calls a minute from one key, with a Retry-After header.",
    proofs: ["github:pr-merged"],
    prompt:
      "Someone ran a scraper against the public API last night. Add a limit of 60 calls a minute per key to every public route, answering 429 with a Retry-After header past it.",
  });
  await move("Priya", limits, "pass", { to: idOf("Mo") }, d2(12, 40));
  await move("Mo", limits, "start", { runPrompt: limits.prompt }, d2(13, 20));

  // Out's rows of faces (unit S34): Ash's Waiting holds the cards of seven people (Bob's three,
  // Priya's, and one each for Mo, Cleo, Femi, Jun and Rosa), more than a narrow window shows, so its
  // row moves; Done holds three people's (Bob's, and Priya's and Mo's, each done by hand).
  /** A link handed back by hand at the hub, of the kind `kind` (Link, or a GitHub pull request). */
  const linkOf = (value, kind = "link") => ({
    kind,
    value,
    ok: true,
    ask: "link",
    label: LABELS[kind],
    checked: true,
  });
  const refunds = await send("Ash", "Priya", d1(16, 30), {
    title: "Export November's refund totals for the accountant",
    done: "The accountant has November's refunds, by day and by payment method, from the billing database.",
    proofs: ["link"],
    prompt:
      "The accountant asked for November's refund totals before the month is closed. Take them from billing's refunds table, by day and by payment method, and put them where the accountant can open them.",
  });
  await move(
    "Priya",
    refunds,
    "done-by-hand",
    {
      summary: "The report is in the admin's reports, with a row for each day and payment method.",
      artifact: linkOf("https://shop-web.example.test/admin/reports/refunds?month=2026-11"),
    },
    d2(9, 25),
  );
  const tls = await send("Ash", "Mo", d1(17, 25), {
    title: "Renew the staging TLS certificate",
    done: "staging.shop-web.example.test serves a certificate valid for at least 60 more days, and the renewal job's fix is merged.",
    proofs: ["github:pr-merged"],
    prompt:
      "The certificate on staging runs out on Friday and the renewal job failed last time. Renew it, and fix the job so it renews by itself next time.",
  });
  await move(
    "Mo",
    tls,
    "done-by-hand",
    {
      summary: "Renewed for 90 days; the renewal job had lost its DNS token, which is back.",
      artifact: linkOf("https://git.example.test/shop/infra/pull/214", "github:pr-merged"),
    },
    d2(8, 55),
  );
  await send("Ash", "Mo", d2(15, 50), {
    title: "Raise the disk alert on feed-service to 85%",
    done: "The disk alert for the feed-service hosts fires at 85% full, and a test alert reached the on-call channel.",
    proofs: ["github:pr-merged"],
    prompt:
      "The feed-service hosts alert at 70% full, which pages someone every night when the logs roll over. Raise it to 85%, and send a test alert to be sure it still reaches on-call.",
  });
  await send("Ash", "Cleo", d2(16, 5), {
    title: "Write the help page for the delivery estimate",
    done: "The help centre has a page saying how the cart's delivery estimate is worked out and what to do when it is wrong.",
    proofs: ["link"],
    prompt:
      "The cart page will show a delivery estimate from next week. Write the help centre's page for it: where the estimate comes from, why it can change, and who to ask when a parcel is late.",
  });
  const blank = await upload("Ash", "order-history-now.png", [], d2(16, 22));
  await send("Ash", "Jun", d2(16, 25), {
    title: "Draw the empty state for the order history page",
    done: "A picture of the order history page with no orders yet, in the light and the dark look, as order-history-empty.png.",
    proofs: ["file"],
    fileIds: [blank],
    prompt:
      "A new customer's order history page is a blank table (a picture of it now is attached). Draw what it should show instead: a line saying there are no orders yet, and a way back to the shop.",
  });
  // Unit S40: Out's bin has something to restore: Ash withdrew the gift card's refund when the whole
  // refund flow went to Femi in one Spot.
  const giftCard = await send("Ash", "Femi", d2(16, 30), {
    title: "Try a refund to a gift card on staging",
    done: "A refund to a gift card was tried on staging, and Ash has the card's balance before and after by email.",
    proofs: ["email"],
    prompt:
      "Refunds to gift cards were broken last month. Try one on staging with a test card, and email me the card's balance before and after.",
  });
  await move("Ash", giftCard, "withdraw", undefined, d2(16, 36));
  const refundTest = await send("Ash", "Femi", d2(16, 40), {
    title: "Test the refund flow on staging before Friday's release",
    done: "Every refund path on the release checklist was tried on staging, with what passed and what did not, in a file.",
    proofs: ["file"],
    review: true,
    prompt:
      "Friday's release changes how refunds are booked in billing. Go through the refund paths on the release checklist on staging (full, partial, to a gift card) and note what passed and what did not. Hand back your notes as a file.",
  });
  await move("Femi", refundTest, "start", { runPrompt: refundTest.prompt }, d2(17, 10));
  await send("Ash", "Rosa", d2(17, 15), {
    title: "Check the words of the new checkout error messages",
    done: "Each checkout error message says in plain words what went wrong and what to do next, and Ash has the new words by email.",
    proofs: ["email"],
    prompt:
      "Billing's checkout has six new error messages, written by developers. Read them as a customer would, and rewrite any that do not say what to do next. Email me the new words; I will put them in.",
  });

  // ── This morning ───────────────────────────────────────────────────────────

  // 1 Bob's upload log, then the task with it.
  const log = await call(desks.Bob, "/api/files?name=upload-errors.log", {
    method: "POST",
    raw: uploadLog(morning(0)),
    at: morning(0),
  });
  await send("Bob", "Ash", after(morning(0), MINUTE), {
    title: "Add a retry to the image upload",
    done: "A failed upload is retried up to three times with a growing wait, and the upload tests pass.",
    // GitHub's (unit S27): Bob's desk has it from the start (unit S40) and gives its label.
    proofs: ["github:pr-open"],
    review: true,
    prompt:
      "Uploads to the image store in feed-service fail now and then with a 503, and the seller's photo is lost; this morning's log is attached. Retry a failed upload up to three times, waiting longer each time, and leave every other error as it is.",
    fileIds: [log.id],
  });
  // 2 Priya's, brief. Ash's agent has done it and handed back its figures: it waits for Ash's own
  // look (unit S31).
  const p95 = await send("Priya", "Ash", morning(1), {
    title: "Find out why checkout p95 doubled on Tuesday",
    done: "A short write-up names the cause and includes the query or graph that shows it.",
    proofs: ["file"],
    prompt:
      "Checkout p95 doubled on Tuesday afternoon and stayed there. Find out why. Only the checkout path. Hand back the figures by hour.",
  });
  const p95Run = await execute("Ash", p95, {
    where: "feed-service",
    at: after(morning(1), 2 * MINUTE),
    pretend: figures(150_000),
    marks:
      "[file: checkout-p95.csv] [summary: p95 doubled at 14:00 on Tuesday, when the coupon check began to run one query per cart line; the figures by hour are in checkout-p95.csv.]",
  });
  await reach("Ash", p95Run, "needs-look");
  // 3 Passed on by Priya.
  await move("Priya", sdk, "pass", { to: idOf("Ash") }, morning(2));
  await inBox("Ash", "inbox", sdk);
  // 4 and 5 Ash's own; 4 asks for an email (unit S26).
  await send("Ash", "Ash", morning(3), {
    title: "Reply to Dana about the staging outage",
    done: "Dana has a reply saying what broke on staging, when it was fixed and what changed so it does not happen again.",
    proofs: ["email"],
    prompt:
      "Dana asked what happened to staging on Tuesday. Write her a short reply: the cache's disk filled up at 13:55, staging was back at 14:40, and the cache's logs now roll over daily so the disk does not fill again. A few lines, from the ops address.",
  });
  await send("Ash", "Ash", morning(4), {
    title: "Re-run the load test after the cache fix",
    done: "Today's load test report is handed back, with p95 and the error rate next to last week's.",
    proofs: ["file"],
    // Last week's report, attached (unit S40): the one Ash gave Priya.
    fileIds: [pdf.id],
    prompt:
      "The cache fix is merged in feed-service. Run the checkout load test in feed-service/load against staging again, 200 users for 10 minutes as last week, and hand back the new report with p95 and the error rate next to last week's load-test-report.pdf (attached).",
  });

  // 13 Running on Ash's desk: held, started now, so its clock counts from the demo's start.
  const proxy = await send("Bob", "Ash", morning(5), {
    title: "Cut the image proxy's cold start",
    done: "After a deploy, the image proxy in feed-service answers its first request in under 300 ms, and the times before and after are handed back.",
    proofs: ["file"],
    review: true,
    prompt:
      "After each deploy the image proxy in feed-service takes about 4 seconds to answer its first request, because it loads every resize preset up front. Make the first request fast, lazily or otherwise, and measure before and after. Hand back the times as proxy-cold-start.csv.",
  });
  // 23 Running on Bob's desk, held too.
  const feed = await send("Ash", "Bob", morning(6), {
    title: "Make every /feed route answer within 200 ms",
    done: "Every /feed route the shop-web home page calls answers within 200 ms at p95 on staging, as the staging dashboard shows.",
    proofs: ["link"],
    review: true,
    prompt:
      "The shop-web home page calls every /feed route on load, and some take over a second. Find the slow ones from the shop-web side first (caching, fewer calls) and get each to answer within 200 ms. Send me the link to the staging dashboard that shows it.",
  });
  // Bob's desk: one from Ash waiting in New, for Ash's review, and one of Bob's own.
  await send("Ash", "Bob", morning(7), {
    title: "Add a dark mode to the docs site",
    done: "Every page of the docs site follows the reader's dark setting, and code blocks stay readable in it.",
    proofs: ["github:pr-open"],
    review: true,
    prompt:
      "The docs site in shop-web/docs is white only, and people reading at night have asked for a dark mode. Follow the system setting, with no switch for now.",
  });
  await send("Bob", "Bob", morning(8), {
    title: "Ask Mo for the new staging URL",
    done: "Mo has been asked by email, and shop-web's staging settings and README have the new URL.",
    proofs: ["email"],
    prompt:
      "Staging moved last week and the old URL answers 404. Email Mo for the new one, then put it in shop-web's .env.staging and the README.",
  });

  const proxyRun = await execute("Ash", proxy, {
    where: "feed-service",
    marks: "[hold] [file: proxy-cold-start.csv]",
  });
  const feedRun = await execute("Bob", feed, {
    where: "shop-web",
    marks: "[hold] [link: https://shop-web.example.test/admin/metrics/feed]",
  });
  await working("Ash", proxyRun);
  await working("Bob", feedRun);
  await reach("Ash", proxyRun, "running");
  await reach("Bob", feedRun, "running");
  await inBox("Ash", "sent", feed, (t) => t.status === "running");

  return {
    ashRuns: runs.Ash,
    bobRuns: runs.Bob,
    tokens: Object.fromEntries(Object.entries(direct).map(([name, { token }]) => [name, token])),
  };
}
