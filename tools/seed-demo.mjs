#!/usr/bin/env node
/*
 * node tools/seed-demo.mjs [--home <folder>] [--ports <hub>,<desk>,<desk>] [--work <folder>]
 *
 * Fills a running `pnpm demo --fake --empty` with every state the screens can show (design section
 * 8), so each one can be looked at. Start the demo with no examples (it starts on fresh homes), with
 * a slow scripted agent so the running runs stay running while you look:
 *
 *   SPOT_FAKE_DELAY=1000 pnpm demo --fake --empty --home /tmp/spot-look
 *   node tools/seed-demo.mjs --home /tmp/spot-look
 *
 * It reads the invite from <home>/hub/hub.json and joins ten more people to the hub directly
 * (twelve in all, one with a name of 24 characters). Three of them send Ash tasks through the hub
 * and move the tasks Ash sends them. Through Ash's desk it runs tasks into each run state (the
 * scripted agent's marks), asks Ash's agent about one, sends tasks that end in each status, saves
 * folders, installs Tally (a new desk has GitHub alone, unit S40) and adds an extension that fails
 * to load (the pull requests asked for here are GitHub's kinds, github:pr-open and github:pr-merged).
 * Among them: a title of 120 characters, a task with 20 attachments, a prompt of 300 lines and a
 * run with 500 log lines.
 * Bob's desk is left with nothing at all. The folders the runs use are made under --work (default:
 * a new temporary folder), in projects/.
 */
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { call, until } from "./seed-lib.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));
const { values } = parseArgs({
  options: {
    home: { type: "string", default: ".spot-dev" },
    ports: { type: "string", default: "4500,4510,4511" },
    work: { type: "string" },
  },
});
const [hubPort, ashPort] = values.ports.split(",").map(Number);
const hubUrl = `http://127.0.0.1:${hubPort}`;
const ashUrl = `http://127.0.0.1:${ashPort}`;
const home = resolve(root, values.home);
const { invite } = JSON.parse(readFileSync(join(home, "hub", "hub.json"), "utf8"));

const ash = (path, init) => call(ashUrl, path, init);
const hub = (person, path, init) => call(hubUrl, path, { ...init, token: person.token });

const longTitle =
  "Make every route under /feed answer 429 past sixty calls a minute for one key, and show it in the tests for the gateways"; // 120
if (longTitle.length !== 120) throw new Error(`The long title is ${longTitle.length} long.`);

// ── people ──────────────────────────────────────────────────────────────────

const state = await ash("/api/state");
if (!state.me)
  throw new Error("Ash's desk has not joined: start it with pnpm demo --fake --empty.");
if (state.people.length > 2) {
  throw new Error("This hub is seeded already: start the demo with --empty.");
}
const me = state.me;

const names = [
  "Lady Allady",
  "Keymaster99",
  "Bartholomew Quillfeather", // 24 characters, the most a name may have
  "Mo",
  "Priya",
  "Dot Matrix",
  "Zed",
  "Ollie Ox",
  "Juniper",
  "Rafa",
];
const people = [];
for (const name of names) {
  const { token, person } = await call(hubUrl, "/join", {
    method: "POST",
    body: { invite, name },
  });
  people.push({ ...person, token });
}
const [lady, keymaster, bart] = people;

// ── folders and files ───────────────────────────────────────────────────────

const work = values.work ? resolve(values.work) : mkdtempSync(join(tmpdir(), "spot-seed-"));
const folder = (name) => {
  const path = join(work, "projects", name);
  mkdirSync(path, { recursive: true });
  return path;
};
const feed = folder("feed-service");
const shop = folder("shop-web");
const billing = folder("billing");
await ash("/api/settings", { method: "PATCH", body: { folders: [feed, shop] } });

async function upload(person, name, text) {
  return hub(person, `/files?name=${encodeURIComponent(name)}`, {
    method: "POST",
    raw: text,
  });
}

const fileNames = [
  "limits.md",
  "trace.png",
  "load.csv",
  "gateway-notes.txt",
  "routes.json",
  "keys.yaml",
  "flame.svg",
  "before.har",
  "after.har",
  "README.md",
  "429-sample.json",
  "dashboard-export-2026-11-30.csv",
  "nginx.conf",
  "limiter.test.ts",
  "bench.txt",
  "incident-311.md",
  "slo.md",
  "rate.png",
  "headers.txt",
  "plan.pdf",
];
const twenty = [];
for (const name of fileNames) twenty.push((await upload(lady, name, `${name}\n`)).id);

// ── what is sent to Ash: the inbox, and the runs on the dashboard ───────────

// GitHub's kinds are carried with their labels (unit S27), as a desk sends them.
const LABELS = {
  "github:pr-open": "Pull request · open",
  "github:pr-merged": "Pull request · merged",
};
const done = (text, proofs = []) => {
  const labels = Object.fromEntries(
    proofs.filter((kind) => LABELS[kind]).map((kind) => [kind, LABELS[kind]]),
  );
  return { text, proofs, ...(Object.keys(labels).length > 0 ? { labels } : {}) };
};
const longPrompt = Array.from(
  { length: 300 },
  (_, i) => `${i + 1}. Check the limiter for route ${i + 1} and note what it answers.`,
).join("\n");

async function sendToAsh(from, title, { prompt = "", proofs = [], fileIds = [], text } = {}) {
  return hub(from, "/tasks", {
    method: "POST",
    body: {
      to: me.id,
      title,
      prompt,
      done: done(text ?? "The tests pass and a pull request is open.", proofs),
      fileIds,
    },
  });
}

// The inbox, oldest first.
await sendToAsh(lady, "Fix the flaky checkout test", {
  prompt:
    "The checkout test fails about one run in ten on CI. Find why and fix the test or the code, whichever is wrong.",
  proofs: ["github:pr-open"],
  fileIds: twenty,
});
const askAbout = await sendToAsh(keymaster, longTitle, {
  prompt: longPrompt,
  proofs: ["github:pr-merged", "link"],
});
await sendToAsh(bart, "Write the migration for orders", {
  prompt: "Add the status column to the orders table and back-fill it.",
  proofs: ["file"],
  text: "The migration runs up and down on a copy of production.",
});
await sendToAsh(lady, "Bump the SDK to 4.2", { proofs: ["github:pr-open"] });

// One question to Ash's agent about a waiting task, for the ask panel.
await ash(`/api/tasks/${askAbout.id}/ask`, {
  method: "POST",
  body: { text: "Which limiter does the gateway use now?", folder: feed },
});
await until(
  "the answer",
  () => ash(`/api/tasks/${askAbout.id}/ask`),
  (lines) => lines.some((line) => line.who === "agent" && !line.open),
);

/** Sends Ash a task and runs it with the scripted agent; `mark` decides how its turn ends. */
async function runOnAsh(
  from,
  title,
  mark,
  { proofs = ["github:pr-open"], where = feed, prompt } = {},
) {
  const task = await sendToAsh(from, title, {
    // The scripted agent hands back the pull request the mark names.
    prompt:
      prompt ?? `Do it carefully. [pr: https://github.com/example/shop/pull/7] ${mark}`.trim(),
    proofs,
  });
  return ash(`/api/tasks/${task.id}/execute`, {
    method: "POST",
    body: { prompt: task.prompt, folder: where, agent: "fake", permission: "edits" },
  });
}
const runState = (run) => ash(`/api/runs/${run.id}`);
const reach = (run, wanted) =>
  until(
    `${run.title} to be ${wanted}`,
    () => runState(run),
    (r) => r.state === wanted,
  );

const runs = {
  done: await runOnAsh(lady, "Rename the billing flags", "", {
    where: billing,
    proofs: ["github:pr-open", "file"],
  }),
  doneLong: await runOnAsh(keymaster, longTitle, "", { where: shop }),
  input: await runOnAsh(lady, "Fix the coupon test as well", "[ask]", { where: shop }),
  permission: await runOnAsh(bart, "Push the orders migration branch", "[deny]", {
    where: billing,
  }),
  proof: await runOnAsh(keymaster, "Merge the docs for the export job", "", {
    proofs: ["github:pr-merged", "link"],
  }),
  failed: await runOnAsh(bart, "Make the search page twice as fast", "[fail]", {
    where: shop,
  }),
  stopped: await runOnAsh(lady, "Move the cron jobs to the queue", "[slow]"),
  running: await runOnAsh(keymaster, "Audit the S3 bucket rules", "[slow]"),
  busy: await runOnAsh(bart, "Speed up the image proxy", "[slow]", { where: shop }),
};

await reach(runs.done, "done");
await reach(runs.doneLong, "done");
await reach(runs.input, "needs-input");
await reach(runs.permission, "needs-permission");
await reach(runs.proof, "needs-proof");
await reach(runs.failed, "failed");

// Stopped once it has begun.
await until(
  "the slow run to begin",
  () => ash(`/api/runs/${runs.stopped.id}/log`),
  (l) => l.length > 1,
);
await ash(`/api/runs/${runs.stopped.id}/stop`, { method: "POST" });
await reach(runs.stopped, "stopped");

// 500 log lines: each thing said is a line, and the agent's "Heard:" another.
for (let i = 1; i <= 250; i++) {
  await ash(`/api/runs/${runs.busy.id}/say`, {
    method: "POST",
    body: { text: `Note ${i}: the proxy resizes every image again on each request.` },
  });
}
await until(
  "500 log lines",
  () => ash(`/api/runs/${runs.busy.id}/log`),
  (lines) => lines.length >= 500,
  180_000,
);

// ── what Ash sends: Sent ────────────────────────────────────────────────────

async function fromAsh(to, title, { prompt = "", proofs = ["github:pr-open"], fileIds = [] } = {}) {
  return ash("/api/tasks", {
    method: "POST",
    body: {
      to: to.id,
      title,
      prompt,
      done: done("It works, and the tests show it.", proofs),
      fileIds,
    },
  });
}
const ashFiles = [];
for (const name of ["queues.md", "cron.txt", "jobs.json"]) {
  const res = await fetch(`${ashUrl}/api/files?name=${name}`, { method: "POST", body: name });
  ashFiles.push((await res.json()).id);
}

const withdrawn = await fromAsh(lady, "Clean up the old feature flags");
await ash(`/api/tasks/${withdrawn.id}/withdraw`, { method: "POST" });

const finished = await fromAsh(lady, "Add the health endpoint", {
  prompt: "Add GET /health to the API.",
});
await hub(lady, `/tasks/${finished.id}/start`, {
  method: "POST",
  body: { runPrompt: "Add GET /health to the API. Put it next to /ready." },
});
await hub(lady, `/tasks/${finished.id}/finish`, {
  method: "POST",
  body: {
    outcome: "done",
    summary: "Added GET /health next to /ready; it answers 200 with the version.",
    proofs: [
      {
        kind: "github:pr-open",
        value: "https://github.com/example/api/pull/12",
        ok: true,
        ask: "link",
        label: "Pull request · open",
        checked: true,
      },
    ],
    costUsd: 0.42,
    model: "opus-5-5",
  },
});

const failed = await fromAsh(bart, "Bump the node image to 24");
await hub(bart, `/tasks/${failed.id}/start`, { method: "POST", body: { runPrompt: "" } });
await hub(bart, `/tasks/${failed.id}/finish`, {
  method: "POST",
  body: { outcome: "failed", summary: "The base image is not published yet." },
});

const stopped = await fromAsh(keymaster, "Rewrite the importer in Go");
await hub(keymaster, `/tasks/${stopped.id}/start`, { method: "POST", body: { runPrompt: "" } });
await hub(keymaster, `/tasks/${stopped.id}/finish`, {
  method: "POST",
  body: { outcome: "stopped" },
});

const going = await fromAsh(lady, "Speed up the search page");
await hub(lady, `/tasks/${going.id}/start`, { method: "POST", body: { runPrompt: "" } });

const needs = await fromAsh(keymaster, "Write the release notes for 3.1");
await hub(keymaster, `/tasks/${needs.id}/start`, { method: "POST", body: { runPrompt: "" } });
await hub(keymaster, `/tasks/${needs.id}/progress`, {
  method: "POST",
  body: { needs: "input", costUsd: 0.12 },
});

await fromAsh(bart, longTitle, { prompt: longPrompt });
await fromAsh(lady, "Audit the S3 bucket rules", { proofs: ["link"] });

const back = await fromAsh(keymaster, "Move the cron jobs to the queue", {
  prompt: "Move every cron job to the queue.",
  fileIds: ashFiles,
});
await hub(keymaster, `/tasks/${back.id}/reject`, {
  method: "POST",
  body: { reason: "Which queue? We have two: the jobs queue and the mail queue." },
});

// ── extensions: Tally, by choice (unit S40: GitHub is there from the start), and one that fails ─

const broken = join(work, "standup");
mkdirSync(broken, { recursive: true });
writeFileSync(
  join(broken, "spot-extension.json"),
  JSON.stringify({
    id: "standup",
    name: "Standup",
    version: "0.2.0",
    description: "A page with what each person did since yesterday.",
    main: "main.js",
  }),
);
writeFileSync(
  join(broken, "main.js"),
  'export function activate() { throw new Error("standup.json is missing."); }\n',
);
const listed = await ash("/api/extensions");
for (const id of ["tally", "github"]) {
  if (!listed.some((one) => one.id === id && one.installed)) {
    await ash("/api/extensions", { method: "POST", body: { id } });
  }
}
await ash("/api/extensions", { method: "POST", body: { path: broken } });

const after = await ash("/api/state");
console.log(`Seeded: ${after.people.length} people; signals ${JSON.stringify(after.signals)}.`);
console.log(
  `Runs: ${Object.entries(runs)
    .map(([k, r]) => `${k} ${r.id}`)
    .join(", ")}`,
);
console.log(`Folders: ${work}`);
