/*
 * seedExamples({ hubUrl, invite, ash, bob, work }): the examples `pnpm demo` starts with, so there
 * is something to look at without writing tasks first (the owner's feedback of 2026-12-03).
 *
 *   hubUrl, invite  the hub, and its invite code: Priya and Mo join it directly (no desk).
 *   ash, bob        the addresses of the two desks, joined already. Both have the scripted agent
 *                   (SPOT_SCRIPTED_AGENT=1); every example that runs, runs with it.
 *   work            a folder holding shop-web, billing and feed-service: the runs' folders.
 *
 * Each desk holds every state. Ash ends with 3 tasks waiting in the inbox (one, "Bump the SDK to
 * 4.2", Mo sent to Priya and Priya passed on to Ash); 8 runs (needs input,
 * needs a permission, waiting for a proof, running, done, done with a file handed back and a note
 * to Mo on its receipt, failed, stopped); and on Sent one task sent back, two waiting, one running, one done and one failed. Bob
 * ends with 1 task waiting in the inbox; 7 runs (needs input, needs a permission, waiting for a
 * proof, running, done, failed, stopped); and on Sent one task sent back, one waiting, two running
 * (one needing Ash), one done, one failed and one stopped. Each desk's person has sent one task
 * back and passed one on (Ash "Clean up the old feature flags" and "Update the status page copy",
 * to Priya; Bob "Audit the S3 bucket rules" and "Find why the login page is slow", to Mo), so the
 * Dashboard's Done holds a "Sent back" and a "Forwarded to" card from the start (unit S16). Both
 * desks have the three work folders saved, so a task can be run there with the real agent in two
 * presses.
 *
 * Nothing goes outside 127.0.0.1: no example that runs asks for a pull request or a link. The mark
 * that tells the scripted agent how a run goes is given as the run's model, so every prompt reads
 * as it was written. Each state asked for is waited for (60 s at most); one that does not come
 * throws, saying which.
 */
import { join } from "node:path";
import { call, until } from "./seed-lib.mjs";

const WAIT = 60_000;

export async function seedExamples({ hubUrl, invite, ash, bob, work }) {
  const desks = { Ash: ash, Bob: bob };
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
  const execute = (who, task, where, mark = null, permission = "edits") =>
    call(desks[who], `/api/tasks/${task.id}/execute`, {
      method: "POST",
      body: {
        prompt: task.prompt,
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
  const failed = await runOnAsh(
    "Bob",
    {
      title: "Make the search page twice as fast",
      done: "The search page loads in half the time it takes now.",
      prompt:
        "The search page takes about two seconds to load. Find out where the time goes and make it twice as fast.",
    },
    "shop-web",
    "fail",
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
  async function runOnBob(task, where, mark, status) {
    const sent = await send("Ash", "Bob", task);
    bobRuns.push(await execute("Bob", sent, where, mark));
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
  );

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

  return { ashRuns: ashRuns.length, bobRuns: bobRuns.length };
}
