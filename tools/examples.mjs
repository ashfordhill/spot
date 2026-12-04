/*
 * seedExamples({ hubUrl, invite, ash, bob, work }): the examples `pnpm demo` starts with, so there
 * is something to look at without writing tasks first (the owner's feedback of 2026-12-03).
 *
 *   hubUrl, invite  the hub, and its invite code: Priya and Mo join it directly (no desk).
 *   ash, bob        the addresses of the two desks, joined already. Both have the scripted agent
 *                   (SPOT_SCRIPTED_AGENT=1); every example that runs, runs with it.
 *   work            a folder holding shop-web, billing and feed-service: the runs' folders.
 *
 * Each desk holds every state. Ash ends with 5 tasks waiting in the inbox (one, "Bump the SDK to
 * 4.2", Mo sent to Priya and Priya passed on to Ash; the last two Ash's own); 9 runs (needs input,
 * needs a permission, waiting for a proof, running, done, done with a file handed back and a note
 * to Mo on its receipt, done with the full trail, failed, stopped); and on Sent one task sent back,
 * two waiting, one running, two done and one failed. Bob
 * ends with 3 tasks waiting in the inbox (the last two Bob's own); 8 runs (needs input, needs a permission, waiting for a
 * proof, running, done, done with the full trail, failed, stopped); and on Sent one task sent back,
 * one waiting, two running (one needing Ash), two done, one failed and one stopped. Each desk's person has sent one task
 * back and passed one on (Ash "Clean up the old feature flags" and "Update the status page copy",
 * to Priya; Bob "Audit the S3 bucket rules" and "Find why the login page is slow", to Mo), so the
 * Dashboard's Done holds a "Sent back" and a "Forwarded to" card from the start (unit S16).
 *
 * Each person has given themselves three tasks (unit S19): "Reply to Dana about the staging outage"
 * (a title alone) and "Re-run the load test after the cache fix" (with a prompt) wait in the inbox,
 * with no Definition of Done; "Merge the hotfix branch" was done by hand, its artifact the link
 * https://git.example.test/shop-web/pull/482 (never fetched), and is a "Done" card on the
 * Dashboard, "by hand". Both
 * desks have the three work folders saved, so a task can be run there with the real agent in two
 * presses.
 *
 * Nothing goes outside 127.0.0.1: no example that runs asks for a pull request or a link. The mark
 * that tells the scripted agent how a run goes is given as the run's model, so every prompt reads
 * as it was written. Each state asked for is waited for (60 s at most); one that does not come
 * throws, saying which.
 *
 * The demo's scripted agent acts (unit S18: SPOT_SCRIPTED_ACTING=1), so the runs have logs and
 * receipts worth reading, made by really driving each desk's API (say, permit, stop). Each desk has
 * a done run that went straight through ("Add the health endpoint", "Bump the node image to 24"),
 * one whose receipt shows a full trail (Ash: Bob's "Add rate limits to the feed API"; Bob: Ash's
 * "Retry the failed webhooks"): the prompt run with two sentences added to it, a question answered,
 * a word said while it ran and a refused tool allowed; and each failed run was told one thing before
 * it failed. Its lines would come 350 ms apart: the seeding sets each desk's scripted agent to
 * 20 ms (`PUT /api/agents/fake/delay`) for its own runs, slower for a moment where something is
 * said while a run works, and gives the desks back their own pace when it ends.
 */
import { join } from "node:path";
import { call, until } from "./seed-lib.mjs";

const WAIT = 60_000;
/** The scripted agent's time between lines while the seeding runs its examples (ms). */
const QUICK = 20;
/** While something is said to a run as it works: time enough for it to be heard mid-turn. */
const WATCHABLE = 300;

/** The answer to each kind of question the scripted agent asks (acting.ts, `questionOf`). */
export function answerTo(question) {
  const branch = /a new branch called ([\w.-]+)\?/.exec(question ?? "")?.[1];
  if (branch) return `a new branch called ${branch}`;
  if (/behind a flag/.test(question ?? "")) return "no flag: replace it outright";
  if (/Which of the two/.test(question ?? "")) return "the first one; the other is no longer used";
  return "a changed test: it checks what we are replacing";
}

export async function seedExamples({ hubUrl, invite, ash, bob, work }) {
  const desks = { Ash: ash, Bob: bob };
  /** Sets a desk's scripted agent's time between lines; null gives it back its own. */
  const pace = (url, ms) => call(url, "/api/agents/fake/delay", { method: "PUT", body: { ms } });
  for (const url of Object.values(desks)) await pace(url, QUICK);
  try {
    return await seedAll({ hubUrl, invite, ash, bob, work, desks, pace });
  } finally {
    for (const url of Object.values(desks)) await pace(url, null).catch(() => {});
  }
}

async function seedAll({ hubUrl, invite, ash, bob, work, desks, pace }) {
  const me = {};
  for (const [name, url] of Object.entries(desks)) {
    me[name] = (await call(url, "/api/state")).me;
    if (!me[name]) throw new Error(`${name}'s desk has not joined the hub.`);
  }

  // Priya and Mo have no desk: they join the hub and send through it.
  const direct = {};
  for (const [name, colour] of [
    ["Priya", "pink"],
    ["Mo", "aqua"],
  ]) {
    const { token, person } = await call(hubUrl, "/join", {
      method: "POST",
      body: { invite, name, avatar: { seed: name, colour } },
    });
    direct[name] = { token, id: person.id };
  }
  const idOf = (name) => me[name]?.id ?? direct[name].id;

  const folder = (name) => join(work, name);
  const projects = ["shop-web", "billing", "feed-service"].map(folder);
  for (const url of Object.values(desks)) {
    await call(url, "/api/settings", { method: "PATCH", body: { folders: projects } });
  }

  /** `from` sends `to` a task, and it is waited for in the receiver's inbox. */
  async function send(from, to, { title, done, proofs = [], prompt = "", fileIds = [] }) {
    const body = { to: idOf(to), title, prompt, done: { text: done, proofs }, fileIds };
    const task = desks[from]
      ? await call(desks[from], "/api/tasks", { method: "POST", body })
      : await call(hubUrl, "/tasks", { method: "POST", body, token: direct[from].token });
    if (desks[to]) {
      await until(
        `"${title}" to reach ${to}'s inbox`,
        () => call(desks[to], "/api/tasks?box=inbox"),
        (inbox) => inbox.some((t) => t.id === task.id),
        WAIT,
      );
    }
    return task;
  }

  /**
   * `who` runs the task with the scripted agent, in one of the work folders. The mark (ask, deny,
   * noproof, hold, fail; none: done) goes as the model, so the prompt stays as it was written.
   */
  const execute = (who, task, where, mark = null, permission = "edits", prompt = task.prompt) =>
    call(desks[who], `/api/tasks/${task.id}/execute`, {
      method: "POST",
      body: {
        prompt,
        folder: folder(where),
        agent: "fake",
        ...(mark ? { model: mark } : {}),
        permission,
      },
    });

  const runOf = (who, run) => call(desks[who], `/api/runs/${run.id}`);
  const reach = (who, run, state) =>
    until(
      `"${run.title}" to be ${state} on ${who}'s desk`,
      () => runOf(who, run),
      (now) => now.state === state,
      WAIT,
    );
  const say = (who, run, text) =>
    call(desks[who], `/api/runs/${run.id}/say`, { method: "POST", body: { text } });

  /**
   * `start` sets a run going (and gives it); `who` says `text` to it as it works. The desk's agent
   * is slowed for the moment it takes, so the words arrive mid-turn (a message), not after the
   * turn has ended.
   */
  async function sayWhileItWorks(who, text, start) {
    await pace(desks[who], WATCHABLE);
    try {
      const run = await start();
      const now = await runOf(who, run);
      if (now.state !== "running") throw new Error(`"${run.title}" was ${now.state}, not running.`);
      await say(who, run, text);
      return run;
    } finally {
      await pace(desks[who], QUICK);
    }
  }

  /**
   * The full trail (unit S18): the run asks (answered), works (told one thing meanwhile), is
   * refused a tool (allowed), and is done.
   */
  async function fullTrail(who, run, message) {
    const asked = await reach(who, run, "needs-input");
    await sayWhileItWorks(who, message, async () => {
      await say(who, run, answerTo(asked.question));
      return run;
    });
    await reach(who, run, "needs-permission");
    await call(desks[who], `/api/runs/${run.id}/permit`, {
      method: "POST",
      body: { allow: true },
    });
    await reach(who, run, "done");
  }

  /** A [hold] run has said its two lines: it is working, and will be until stopped. */
  const working = (who, run) =>
    until(
      `"${run.title}" to begin on ${who}'s desk`,
      () => call(desks[who], `/api/runs/${run.id}/log`),
      (lines) => lines.length >= 2,
      WAIT,
    );

  // ── Ash's inbox, oldest first: waiting, not run ─────────────────────────────

  const log = await call(bob, "/api/files?name=failing-run.log", {
    method: "POST",
    raw: [
      "checkout.test.ts › totals the cart",
      "  expected 42.50, received 0",
      "  at readTotal (checkout/cart.ts:88)",
      "1 failed, 211 passed (run 7 of 10)",
      "",
    ].join("\n"),
  });
  await send("Bob", "Ash", {
    title: "Fix the flaky checkout test",
    done: "The checkout test passes 50 runs in a row and a pull request is open.",
    proofs: ["pr-open"],
    prompt:
      "The checkout test fails about one run in ten on CI, always where it reads the cart total. The log of a failing run is attached. Find out why, and fix the test or the code, whichever is wrong.",
    fileIds: [log.id],
  });
  await send("Priya", "Ash", {
    title: "Write the migration for orders",
    done: "The migration runs up and down on a copy of production data.",
  });
  // Mo sent this one to Priya, and Priya passed it on to Ash: "via" shows from the start.
  const sdk = await send("Mo", "Priya", {
    title: "Bump the SDK to 4.2",
    done: "Everything builds and the changelog has a line.",
    proofs: ["pr-merged"],
    prompt:
      "The payments SDK 4.2 is out and fixes the retry bug we keep hitting. Bump it in every package that uses it and fix whatever the new version breaks.",
  });
  await call(hubUrl, `/tasks/${sdk.id}/pass`, {
    method: "POST",
    body: { to: idOf("Ash") },
    token: direct.Priya.token,
  });
  await until(
    `"${sdk.title}" to reach Ash's inbox`,
    () => call(ash, "/api/tasks?box=inbox"),
    (inbox) => inbox.some((t) => t.id === sdk.id),
    WAIT,
  );

  // ── Ash's runs: sent by each person, run on Ash's desk ──────────────────────

  const ashRuns = [];
  async function runOnAsh(from, task, where, mark, permission) {
    const sent = await send(from, "Ash", task);
    const run = await execute("Ash", sent, where, mark, permission);
    ashRuns.push(run);
    return run;
  }

  const input = await runOnAsh(
    "Bob",
    {
      title: "Rename the billing flags",
      done: "No billing flag has its old name, and the docs page lists the new names.",
      prompt:
        "The billing feature flags still carry the names from the old plan system. Rename them to the names in the new spec, and keep the old names working for one more release.",
    },
    "billing",
    "ask",
  );
  const permission = await runOnAsh(
    "Priya",
    {
      title: "Push the orders migration branch",
      done: "The orders migration branch is on the remote, ready for review.",
      prompt:
        "The orders migration is ready on a local branch. Push it to the remote so the team can review it before Thursday.",
    },
    "billing",
    "deny",
    "ask",
  );
  const proof = await runOnAsh(
    "Mo",
    {
      title: "Merge the docs for the export job",
      done: "The export job is described on one page, handed back as a file.",
      proofs: ["file"],
      prompt:
        "The export job is described in three places, and they disagree. Merge them into one page and hand it back to me.",
    },
    "feed-service",
    "noproof",
  );
  const running = await runOnAsh(
    "Bob",
    {
      title: "Speed up the image proxy",
      done: "A cached image comes back from the proxy in under 100 ms.",
      prompt:
        "The image proxy resizes every image again on each request. Cache the resized images, and measure how much faster it gets.",
    },
    "shop-web",
    "hold",
  );
  const done = await runOnAsh(
    "Bob",
    {
      title: "Add the health endpoint",
      done: "GET /health answers 200 with the version.",
      prompt:
        "Add GET /health to the API, next to /ready and in the same style. It should answer 200 with the version from package.json.",
    },
    "feed-service",
  );
  const handedBack = await runOnAsh(
    "Mo",
    {
      title: "Write the release notes for 3.1",
      done: "The release notes for 3.1 are handed back as a file.",
      proofs: ["file"],
      prompt:
        "Write the release notes for 3.1 from the pull requests merged since 3.0. Group them into features and fixes, and hand the notes back as a file.",
    },
    "shop-web",
  );
  // Told one thing as it worked, before it failed.
  const failed = await sayWhileItWorks(
    "Ash",
    "The slow part is probably the facet counts; look there first.",
    () =>
      runOnAsh(
        "Bob",
        {
          title: "Make the search page twice as fast",
          done: "The search page loads in half the time it takes now.",
          prompt:
            "The search page takes about two seconds to load. Find out where the time goes and make it twice as fast.",
        },
        "shop-web",
        "fail",
      ),
  );
  const stopped = await runOnAsh(
    "Bob",
    {
      title: "Move the cron jobs to the queue",
      done: "Every cron job runs from the jobs queue.",
      prompt:
        "Move every cron job to the jobs queue, not the mail queue. Keep each job's schedule as it is.",
    },
    "feed-service",
    "hold",
  );

  await reach("Ash", input, "needs-input");
  await reach("Ash", permission, "needs-permission");
  await reach("Ash", proof, "needs-proof");
  await working("Ash", running);
  await reach("Ash", running, "running");
  await reach("Ash", done, "done");
  await reach("Ash", handedBack, "done");
  // Ash writes Mo a line on the receipt of the one with a file, once the hub has it done.
  await until(
    `"${handedBack.title}" to be done on the hub`,
    () => call(ash, `/api/tasks/${handedBack.taskId}`),
    (task) => task.status === "done",
    WAIT,
  );
  await call(ash, `/api/tasks/${handedBack.taskId}/note`, {
    method: "PUT",
    body: { note: "Notes are in the file. The upgrade guide still needs a human." },
  });
  await reach("Ash", failed, "failed");
  await working("Ash", stopped);
  await call(ash, `/api/runs/${stopped.id}/stop`, { method: "POST" });
  await reach("Ash", stopped, "stopped");

  // The full trail (unit S18): Ash ran Bob's task with two sentences added to the prompt, answered
  // its question, said one thing while it worked and allowed the tool it was refused.
  const trail = await send("Bob", "Ash", {
    title: "Add rate limits to the feed API",
    done: "Every route under /feed answers 429 past 60 calls a minute for one key, and the tests show it.",
    prompt:
      "The feed API has no rate limits, and one client can starve the rest. Add a limit for each API key on every route under /feed.",
  });
  const trailRun = await execute(
    "Ash",
    trail,
    "feed-service",
    "ask,deny",
    "edits",
    `${trail.prompt} Keep the counters in the Redis client we already have. Put the limit in the config, not in the code.`,
  );
  ashRuns.push(trailRun);
  await fullTrail(
    "Ash",
    trailRun,
    "Log each key that gets a 429, so we can see who hits the limit.",
  );

  // ── What Ash sends: one of each on Ash's Sent; Bob's desk runs three ────────

  const seenByAsh = (task, status) =>
    until(
      `"${task.title}" to be ${status} on Ash's Sent`,
      () => call(ash, "/api/tasks?box=sent"),
      (sent) => sent.some((t) => t.id === task.id && t.status === status),
      WAIT,
    );

  const back = await send("Ash", "Bob", {
    title: "Audit the S3 bucket rules",
    done: "Every bucket rule is listed, with who can read and who can write.",
    prompt:
      "List the rules of the S3 bucket and say which of them let in more than they should. Nothing needs changing yet.",
  });
  await call(bob, `/api/tasks/${back.id}/reject`, {
    method: "POST",
    body: { reason: "Which bucket? There are three." },
  });
  await seenByAsh(back, "rejected");

  await send("Ash", "Priya", {
    title: "Rewrite the importer in Go",
    done: "The importer is written in Go and reads every file the old one read.",
    prompt:
      "The importer in tools/import is slow and hard to change. Rewrite it in Go with the same flags and the same output.",
  });

  const bobRuns = [];
  /** `said`: what Bob tells the run as it works. */
  async function runOnBob(task, where, mark, status, said = null) {
    const sent = await send("Ash", "Bob", task);
    const go = async () => {
      const run = await execute("Bob", sent, where, mark);
      bobRuns.push(run);
      return run;
    };
    if (said) await sayWhileItWorks("Bob", said, go);
    else await go();
    await seenByAsh(sent, status);
  }
  await runOnBob(
    {
      title: "Make every route under /feed answer in 200 ms",
      done: "Every route under /feed answers in 200 ms at the 95th percentile.",
      prompt:
        "Some routes under /feed take over a second to answer. Find the slow ones and make every route answer in 200 ms.",
    },
    "feed-service",
    "hold",
    "running",
  );
  await runOnBob(
    {
      title: "Bump the node image to 24",
      done: "The service's image is on node 24 and the build is green.",
      prompt:
        "Move the service's base image to node 24 and fix whatever the build complains about.",
    },
    "feed-service",
    null,
    "done",
  );
  await runOnBob(
    {
      title: "Speed up the search page",
      done: "The search page loads in under a second, even with a cold index.",
      prompt: "The search page is slow when the index is cold. Make it load in under a second.",
    },
    "shop-web",
    "fail",
    "failed",
    "Start with the cold index; the warm one is fine.",
  );

  // The full trail on Bob's desk: Ash's task, run with two sentences added, answered, told one
  // thing, allowed.
  const webhooks = await send("Ash", "Bob", {
    title: "Retry the failed webhooks",
    done: "A webhook that fails is sent again three times, a minute apart, and the tests show it.",
    prompt:
      "Webhooks that fail are dropped today, and customers miss their events. Send each one again when it fails.",
  });
  const webhooksRun = await execute(
    "Bob",
    webhooks,
    "feed-service",
    "ask,deny",
    "edits",
    `${webhooks.prompt} Keep the retries in the jobs queue, not in memory. Stop after the third try and log it.`,
  );
  bobRuns.push(webhooksRun);
  await fullTrail("Bob", webhooksRun, "Leave the old webhook sender in place until this ships.");
  await seenByAsh(webhooks, "done");

  await send("Ash", "Bob", {
    title: "Add a dark mode to the docs site",
    done: "Every page of the docs reads well in the dark.",
  });

  /** `who` passes a task sent to them on to `to` through the desk, so the desk keeps it (S16). */
  async function forward(who, task, to) {
    await call(desks[who], `/api/tasks/${task.id}/pass`, {
      method: "POST",
      body: { to: idOf(to) },
    });
  }

  // Mo sent Ash this one; it is Priya's work, so Ash passed it on: on Ash's Dashboard, in Done.
  const copy = await send("Mo", "Ash", {
    title: "Update the status page copy",
    done: "The status page says what each state means in one plain sentence.",
    prompt:
      "The status page still says 'degraded' and 'partial outage' with no word on what they mean. Write one plain sentence for each.",
  });
  await forward("Ash", copy, "Priya");

  // ── Bob's desk holds every state too ────────────────────────────────────────

  // Sent back to Bob by Ash, for Bob's Sent (and its spot).
  const flags = await send("Bob", "Ash", {
    title: "Clean up the old feature flags",
    done: "No flag that has been on for everyone for a month is left in the code.",
    prompt:
      "Some feature flags have been on for everyone for months. Take them out of the code, and leave the billing ones alone.",
  });
  await call(ash, `/api/tasks/${flags.id}/reject`, {
    method: "POST",
    body: { reason: "Which flags? There is no list of the ones that are always on." },
  });
  await until(
    `"${flags.title}" to be sent back on Bob's Sent`,
    () => call(bob, "/api/tasks?box=sent"),
    (sent) => sent.some((t) => t.id === flags.id && t.status === "rejected"),
    WAIT,
  );

  // Priya sent Bob this one; Mo knows the login code, so Bob passed it on: on Bob's Dashboard.
  const login = await send("Priya", "Bob", {
    title: "Find why the login page is slow",
    done: "The reason the login page takes four seconds is written down, with a fix to try.",
    prompt:
      "The login page takes about four seconds to show since last week. Find out why and say what would fix it.",
  });
  await forward("Bob", login, "Mo");

  // Runs on Bob's desk that need him, and one he stopped: from Priya and Mo, through the hub.
  async function runOnBobFrom(from, task, where, mark, permission) {
    const sent = await send(from, "Bob", task);
    const run = await execute("Bob", sent, where, mark, permission);
    bobRuns.push(run);
    return run;
  }
  const bobInput = await runOnBobFrom(
    "Mo",
    {
      title: "Tidy the docs sidebar",
      done: "The docs sidebar lists every page once, in the order of the guide.",
      prompt:
        "The docs sidebar lists some pages twice and leaves others out. Make it list every page once, in the order the guide uses.",
    },
    "feed-service",
    "ask",
  );
  const bobPermission = await runOnBobFrom(
    "Priya",
    {
      title: "Tag the 2.8 release",
      done: "The tag v2.8.0 is on the remote.",
      prompt:
        "Everything for 2.8 is merged. Tag the release and push the tag, so the build picks it up.",
    },
    "billing",
    "deny",
    "ask",
  );
  const bobProof = await runOnBobFrom(
    "Mo",
    {
      title: "Write the on-call notes",
      done: "The on-call notes for the feed service are handed back as a file.",
      proofs: ["file"],
      prompt:
        "Write down what the person on call needs to know about the feed service: the alarms, the dashboards, and what to restart. Hand the notes back to me.",
    },
    "feed-service",
    "noproof",
  );
  const bobStopped = await runOnBobFrom(
    "Priya",
    {
      title: "Rebuild the search index",
      done: "The search index is rebuilt and the search page reads from it.",
      prompt:
        "The search index has drifted from the database. Rebuild it from scratch, and switch the search page over once it is done.",
    },
    "shop-web",
    "hold",
  );
  await reach("Bob", bobInput, "needs-input");
  await reach("Bob", bobPermission, "needs-permission");
  await reach("Bob", bobProof, "needs-proof");
  await working("Bob", bobStopped);
  await call(bob, `/api/runs/${bobStopped.id}/stop`, { method: "POST" });
  await reach("Bob", bobStopped, "stopped");

  // ── Tasks of each person's own (unit S19): two waiting, one done by hand ─────

  for (const who of Object.keys(desks)) {
    const own = (title, prompt = "") => send(who, who, { title, done: "", prompt });
    await own("Reply to Dana about the staging outage");
    await own(
      "Re-run the load test after the cache fix",
      "The cache fix is merged. Run the checkout load test against staging again, 200 users for 10 minutes as last week, and compare p95 and the error rate with that run.",
    );
    // Its artifact is a link that is never fetched: nothing goes outside 127.0.0.1.
    const hotfix = await own("Merge the hotfix branch");
    await call(desks[who], `/api/tasks/${hotfix.id}/done-by-hand`, {
      method: "POST",
      body: {
        summary: "Merged it after the review; the deploy went out with it.",
        link: "https://git.example.test/shop-web/pull/482",
      },
    });
  }

  return { ashRuns: ashRuns.length, bobRuns: bobRuns.length };
}
