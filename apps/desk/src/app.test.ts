import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { DeskState, FileRef, Person, Task } from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildDesk, type DeskOptions } from "./app.ts";
import { FIRST_EXTENSIONS } from "./extensions/first.ts";
import { readEvents } from "./hub-client.ts";

const INVITE = "spot-test-invite";
let root: string;
let hubHome: string;
let hub: FastifyInstance;
let hubUrl: string;
let desks: FastifyInstance[];
let made: number;

beforeEach(async () => {
  root = mkdtempSync(join(tmpdir(), "spot-desk-test-"));
  hubHome = join(root, "hub");
  hub = await startHub(0);
  hubUrl = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
  desks = [];
  made = 0;
});

afterEach(async () => {
  for (const desk of desks) await desk.close();
  await hub.close();
  rmSync(root, { recursive: true, force: true });
});

async function startHub(port: number): Promise<FastifyInstance> {
  const started = await buildHub({ home: hubHome, invite: INVITE });
  await started.listen({ port, host: "127.0.0.1" });
  return started;
}

/** A desk with a home of its own under the test's folder, and no screens. */
async function newDesk(more: Partial<DeskOptions> = {}): Promise<FastifyInstance> {
  made += 1;
  const desk = await buildDesk({
    home: join(root, `desk-${made}`),
    webDist: join(root, "no-screens"),
    hubRetryMs: 100,
    // No extension unless a test asks (unit S40: a new desk starts with GitHub, tested below).
    startWith: [],
    ...more,
  });
  desks.push(desk);
  return desk;
}

type Who = { desk: FastifyInstance; me: Person };

async function joined(name: string, more: Partial<DeskOptions> = {}): Promise<Who> {
  const desk = await newDesk(more);
  const res = await desk.inject({
    method: "POST",
    url: "/api/join",
    payload: { hubUrl, invite: INVITE, name },
  });
  expect(res.statusCode).toBe(200);
  const state = res.json<DeskState>();
  if (!state.me) throw new Error("not joined");
  return { desk, me: state.me };
}

type Method = "GET" | "POST" | "PATCH";

function call(desk: FastifyInstance, method: Method, url: string, payload?: object) {
  return desk.inject({ method, url, ...(payload ? { payload } : {}) });
}

const state = async (who: Who) => (await call(who.desk, "GET", "/api/state")).json<DeskState>();

async function box(who: Who, name: "inbox" | "sent"): Promise<Task[]> {
  const res = await call(who.desk, "GET", `/api/tasks?box=${name}`);
  expect(res.statusCode).toBe(200);
  return res.json<Task[]>();
}

const taskBody = (to: Who, more: object = {}) => ({
  to: to.me.id,
  title: "Add rate limits to the feed API",
  prompt: "Use the limiter in the gateway package.",
  done: { text: "Every /feed route answers 429 past 60 calls a minute.", proofs: ["pr-open"] },
  fileIds: [],
  ...more,
});

async function send(from: Who, to: Who, more: object = {}): Promise<Task> {
  const res = await call(from.desk, "POST", "/api/tasks", taskBody(to, more));
  expect(res.statusCode).toBe(200);
  return res.json<Task>();
}

/** Runs `check` until it passes, for at most `ms`: for what arrives over an event stream. */
async function eventually(check: () => Promise<void> | void, ms = 2000): Promise<void> {
  const end = Date.now() + ms;
  for (;;) {
    try {
      await check();
      return;
    } catch (error) {
      if (Date.now() > end) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

/** A GET with the path exactly as given, as `curl --path-as-is` sends it. */
function rawGet(port: number, path: string): Promise<{ status: number; body: string }> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "127.0.0.1", port, path, method: "GET" }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

/** Expects `{ error: string }` with the status. */
function expectError(res: { statusCode: number; json: () => unknown }, status: number) {
  expect(res.statusCode).toBe(status);
  expect(res.json()).toEqual({ error: expect.any(String) });
}

const ids = (tasks: Task[]) => tasks.map((task) => task.id);

describe("joining", () => {
  it("joins a hub, keeps the token in config.json and tells the state", async () => {
    const ash = await joined("Ash");
    const now = await state(ash);
    expect(now).toEqual({
      me: ash.me,
      hub: { url: hubUrl, connected: true },
      people: [ash.me],
      signals: { inbox: 0, dashboard: 0 },
      handled: [],
    });
    const config = JSON.parse(readFileSync(join(root, "desk-1", "config.json"), "utf8"));
    expect(config).toEqual({ hubUrl, token: expect.stringMatching(/^[0-9a-f]{64}$/), me: ash.me });

    // Everyone on the hub is in the state, as they join.
    const bob = await joined("Bob");
    await eventually(async () => expect((await state(ash)).people).toEqual([ash.me, bob.me]));
  });

  it("refuses to join twice, a wrong invite, a bad address and a hub that is not there", async () => {
    const ash = await joined("Ash");
    expectError(
      await call(ash.desk, "POST", "/api/join", { hubUrl, invite: INVITE, name: "Ash2" }),
      409,
    );
    const desk = await newDesk();
    const join = (body: object) => call(desk, "POST", "/api/join", body);
    expectError(await join({ hubUrl, invite: "wrong", name: "Bob" }), 403);
    expectError(await join({ hubUrl: "ftp://x", invite: INVITE, name: "Bob" }), 400);
    expectError(await join({ hubUrl, invite: INVITE, name: "ash" }), 409);
    expectError(await join({ hubUrl: "http://127.0.0.1:9", invite: INVITE, name: "Bob" }), 502);
    expect((await call(desk, "GET", "/api/state")).json<DeskState>().me).toBeNull();
    // A trailing slash on the address is dropped.
    const res = await join({ hubUrl: `${hubUrl}/`, invite: INVITE, name: "Bob" });
    expect(res.json<DeskState>().hub.url).toBe(hubUrl);
  });

  it("knows who it is again when it starts on the same home", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = await send(bob, ash);
    await ash.desk.close();
    desks = desks.filter((desk) => desk !== ash.desk);

    const again = await newDesk({ home: join(root, "desk-1") });
    const ash2 = { desk: again, me: ash.me };
    await eventually(async () => {
      const now = await state(ash2);
      expect(now.me).toEqual(ash.me);
      expect(now.hub.connected).toBe(true);
      expect(now.signals.inbox).toBe(1);
    });
    expect(ids(await box(ash2, "inbox"))).toEqual([task.id]);
  });
});

describe("before joining", () => {
  it("has no me, and answers 409 on every route that needs a hub", async () => {
    const desk = await newDesk();
    expect((await call(desk, "GET", "/api/state")).json()).toEqual({
      me: null,
      hub: { url: null, connected: false },
      people: [],
      signals: { inbox: 0, dashboard: 0 },
      handled: [],
    });
    const routes: [Method, string, object?][] = [
      ["PATCH", "/api/me", { name: "Ash" }],
      ["GET", "/api/tasks"],
      ["GET", "/api/tasks?box=inbox"],
      ["GET", "/api/tasks?box=sent"],
      ["GET", "/api/tasks/some-id"],
      ["POST", "/api/tasks", { title: "x" }],
      ["POST", "/api/tasks/some-id/revise", { title: "x" }],
      ["POST", "/api/tasks/some-id/withdraw"],
      ["POST", "/api/tasks/some-id/restore"],
      ["POST", "/api/tasks/some-id/reject", { reason: "no" }],
      ["POST", "/api/files?name=a.txt", { a: 1 }],
      ["GET", "/api/files/some-id"],
    ];
    for (const [method, url, payload] of routes) {
      const res = await call(desk, method, url, payload);
      expect(res.statusCode, `${method} ${url}`).toBe(409);
      expect(res.json()).toEqual({ error: "not joined" });
    }
  });
});

describe("the life of a task, seen from two desks", () => {
  it("is sent, sent back, revised and withdrawn", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");

    // A sends to B: B's inbox shows it and B's inbox signal is 1.
    const task = await send(ash, bob);
    expect(task).toMatchObject({ from: ash.me.id, to: bob.me.id, status: "waiting" });
    await eventually(async () => {
      expect(ids(await box(bob, "inbox"))).toEqual([task.id]);
      expect((await state(bob)).signals).toEqual({ inbox: 1, dashboard: 0 });
    });
    expect(ids(await box(ash, "sent"))).toEqual([task.id]);
    expect(await box(ash, "inbox")).toEqual([]);
    expect(await box(bob, "sent")).toEqual([]);
    expect((await call(bob.desk, "GET", `/api/tasks/${task.id}`)).json()).toEqual(task);

    // B sends it back with a reason: A's sent box shows it rejected, with the reason.
    const reason = "Wrong repository: the feed lives in feed-service.";
    const rejected = await call(bob.desk, "POST", `/api/tasks/${task.id}/reject`, { reason });
    expect(rejected.statusCode).toBe(200);
    expect(await box(bob, "inbox")).toEqual([]);
    await eventually(async () => {
      const [sent] = await box(ash, "sent");
      expect(sent?.status).toBe("rejected");
      expect(sent?.events.at(-1)).toMatchObject({ kind: "rejected", by: bob.me.id, text: reason });
      // It is in A's todo set (unit S21): the rail's spot on Inbox counts it.
      expect((await state(ash)).signals).toEqual({ inbox: 1, dashboard: 0 });
    });
    expect((await state(bob)).signals.inbox).toBe(0);

    // A revises: it is back in B's inbox.
    const revised = await call(ash.desk, "POST", `/api/tasks/${task.id}/revise`, {
      ...taskBody(bob),
      title: "Add rate limits to feed-service",
    });
    expect(revised.json()).toMatchObject({
      status: "waiting",
      title: "Add rate limits to feed-service",
    });
    expect((await state(ash)).signals).toEqual({ inbox: 0, dashboard: 0 });
    await eventually(async () => {
      const inbox = await box(bob, "inbox");
      expect(ids(inbox)).toEqual([task.id]);
      expect(inbox[0]?.title).toBe("Add rate limits to feed-service");
      expect((await state(bob)).signals.inbox).toBe(1);
    });

    // A withdraws: gone from both boxes.
    const withdrawn = await call(ash.desk, "POST", `/api/tasks/${task.id}/withdraw`);
    expect(withdrawn.json()).toMatchObject({ status: "withdrawn" });
    expect(await box(ash, "sent")).toEqual([]);
    await eventually(async () => {
      expect(await box(bob, "inbox")).toEqual([]);
      expect((await state(bob)).signals.inbox).toBe(0);
    });
    // Every task, withdrawn or not, without a box.
    const all = (await call(ash.desk, "GET", "/api/tasks")).json<Task[]>();
    expect(all.map((t) => [t.id, t.status])).toEqual([[task.id, "withdrawn"]]);
  });

  it("orders the inbox oldest first and sent newest first", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const first = await send(ash, bob, { title: "First" });
    const second = await send(ash, bob, { title: "Second" });
    await eventually(async () => {
      expect(ids(await box(bob, "inbox"))).toEqual([first.id, second.id]);
    });
    expect(ids(await box(ash, "sent"))).toEqual([second.id, first.id]);
  });

  it("passes on the hub's refusals", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = await send(ash, bob);
    // Only the receiver sends back; only the sender withdraws.
    expectError(await call(ash.desk, "POST", `/api/tasks/${task.id}/reject`, { reason: "x" }), 403);
    expectError(await call(bob.desk, "POST", `/api/tasks/${task.id}/withdraw`), 403);
    expectError(await call(bob.desk, "POST", `/api/tasks/${task.id}/reject`, { reason: " " }), 400);
    expectError(await call(ash.desk, "POST", "/api/tasks", { ...taskBody(bob), title: "" }), 400);
    expectError(await call(ash.desk, "GET", "/api/tasks/no-such-task"), 404);
    expectError(await call(ash.desk, "GET", "/api/tasks?box=dashboard"), 400);
  });

  it("changes my name and face, and the other desk sees it", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const avatar = { seed: "dice-9", colour: "aqua" };
    const res = await call(ash.desk, "PATCH", "/api/me", { name: "Ash Ford", avatar });
    expect(res.json()).toEqual({ ...ash.me, name: "Ash Ford", avatar });
    expect((await state(ash)).me).toEqual({ ...ash.me, name: "Ash Ford", avatar });
    await eventually(async () => {
      const people = (await state(bob)).people;
      expect(people.find((p) => p.id === ash.me.id)?.name).toBe("Ash Ford");
    });
    expectError(await call(bob.desk, "PATCH", "/api/me", { name: "ASH FORD" }), 409);
  });

  it("keeps my face's kind and the other desk sees it; refuses a kind that is neither (unit S38)", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const robot = { seed: "Ash", colour: "yellow", kind: "robot" };
    const res = await call(ash.desk, "PATCH", "/api/me", { avatar: robot });
    expect(res.json()).toEqual({ ...ash.me, avatar: robot });
    expect((await state(ash)).me?.avatar).toEqual(robot);
    await eventually(async () => {
      const people = (await state(bob)).people;
      expect(people.find((p) => p.id === ash.me.id)?.avatar).toEqual(robot);
    });
    const wrong = { avatar: { ...robot, kind: "cyborg" } };
    expectError(await call(ash.desk, "PATCH", "/api/me", wrong), 400);
    expect((await state(ash)).me?.avatar).toEqual(robot);
  });
});

describe("restore: out of the bin, back to where it was (unit S36)", () => {
  it("a withdrawn Spot goes back to its receiver's In, without a reload, and to my Out", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    await bob.desk.listen({ port: 0, host: "127.0.0.1" });
    const port = (bob.desk.server.address() as AddressInfo).port;
    const task = await send(ash, bob);
    await eventually(async () => expect(ids(await box(bob, "inbox"))).toEqual([task.id]));

    // Ash withdraws it: Bob's desk lets it go.
    await call(ash.desk, "POST", `/api/tasks/${task.id}/withdraw`);
    await eventually(async () => {
      expect(await box(bob, "inbox")).toEqual([]);
      expect((await state(bob)).signals.inbox).toBe(0);
    });

    // Bob's screens are open on the desk's stream; nothing reloads.
    const stop = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { signal: stop.signal });
    if (!res.body) throw new Error("no body");
    const seen: { event: string; data: unknown }[] = [];
    const read = readEvents(
      res.body,
      2000,
      () => stop.abort(),
      (event, data) => {
        seen.push({ event, data });
      },
    ).catch(() => {});

    const restored = await call(ash.desk, "POST", `/api/tasks/${task.id}/restore`);
    expect(restored.statusCode).toBe(200);
    expect(restored.json<Task>()).toMatchObject({ id: task.id, status: "waiting", to: bob.me.id });
    // Mine: in Out's Waiting again (the sent box), at once.
    expect(ids(await box(ash, "sent"))).toEqual([task.id]);
    // Bob's: in his In again, its count up, and his screens are told of both.
    await eventually(async () => {
      expect(ids(await box(bob, "inbox"))).toEqual([task.id]);
      expect((await state(bob)).signals.inbox).toBe(1);
      const told = seen.filter((s) => s.event === "task").map((s) => (s.data as Task).status);
      expect(told).toEqual(["waiting"]);
      expect(seen.some((s) => s.event === "state")).toBe(true);
    });
    stop.abort();
    await read;
    const last = seen.findLast((s) => s.event === "state")?.data as DeskState;
    expect(last.signals.inbox).toBe(1);
    // It waits with him, as it did before it was withdrawn.
    expect((await call(bob.desk, "GET", `/api/tasks/${task.id}`)).json<Task>().status).toBe(
      "waiting",
    );
  });

  it("one that had been sent back to me is in my In again, sent back; mine of my own too", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = await send(ash, bob);
    await call(bob.desk, "POST", `/api/tasks/${task.id}/reject`, { reason: "Not mine." });
    await eventually(async () => expect((await state(ash)).signals.inbox).toBe(1));
    await call(ash.desk, "POST", `/api/tasks/${task.id}/withdraw`);
    expect((await state(ash)).signals.inbox).toBe(0);
    const back = await call(ash.desk, "POST", `/api/tasks/${task.id}/restore`);
    expect(back.json<Task>().status).toBe("rejected");
    // "Sent back to you" again: In's count has it.
    expect((await state(ash)).signals.inbox).toBe(1);

    const own = await send(ash, ash, { done: { text: "", proofs: [] } });
    await call(ash.desk, "POST", `/api/tasks/${own.id}/withdraw`);
    expect(ids(await box(ash, "inbox"))).toEqual([]);
    const mine = await call(ash.desk, "POST", `/api/tasks/${own.id}/restore`);
    expect(mine.json<Task>()).toMatchObject({ status: "waiting", to: ash.me.id });
    expect(ids(await box(ash, "inbox"))).toEqual([own.id]);
    expect((await state(ash)).signals.inbox).toBe(2);
  });

  it("passes on the hub's refusals, and says when the hub cannot be reached", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = await send(ash, bob);
    // Not in the bin.
    const waiting = await call(ash.desk, "POST", `/api/tasks/${task.id}/restore`);
    expectError(waiting, 403);
    expect(waiting.json()).toEqual({ error: "You cannot restore this Spot now: it is waiting." });
    await call(ash.desk, "POST", `/api/tasks/${task.id}/withdraw`);
    // Not the receiver's to restore.
    expectError(await call(bob.desk, "POST", `/api/tasks/${task.id}/restore`), 403);

    await hub.close();
    const away = await call(ash.desk, "POST", `/api/tasks/${task.id}/restore`);
    expectError(away, 502);
    expect(away.json<{ error: string }>().error).toMatch(/cannot be reached/);
    // Nothing moved: it is still in the bin.
    const kept = (await call(ash.desk, "GET", "/api/tasks")).json<Task[]>();
    expect(kept.map((t) => [t.id, t.status])).toEqual([[task.id, "withdrawn"]]);
    hub = await startHub(0);
  });
});

describe("files", () => {
  it("uploads through one desk and downloads through the other with the same bytes", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const bytes = Buffer.from([0, 1, 2, 250, 251, 252, 10, 13, 0x7b]);
    const up = await ash.desk.inject({
      method: "POST",
      url: "/api/files?name=load.csv",
      headers: { "content-type": "text/csv" },
      payload: bytes,
    });
    expect(up.statusCode).toBe(200);
    const file = up.json<FileRef>();
    expect(file).toMatchObject({ name: "load.csv", size: bytes.length, mime: "text/csv" });

    // Bob cannot read it before a task lists it.
    expectError(await call(bob.desk, "GET", `/api/files/${file.id}`), 403);

    const task = await send(ash, bob, { fileIds: [file.id] });
    expect(task.files).toEqual([file]);
    await eventually(async () => expect((await box(bob, "inbox"))[0]?.files).toEqual([file]));

    const down = await call(bob.desk, "GET", `/api/files/${file.id}`);
    expect(down.statusCode).toBe(200);
    expect(down.rawPayload.equals(bytes)).toBe(true);
    expect(down.headers["content-type"]).toBe("text/csv");
    expect(down.headers["content-disposition"]).toContain("load.csv");
    expect(down.headers["content-security-policy"]).toBe("sandbox");
    expectError(await call(bob.desk, "GET", "/api/files/no-such-file"), 404);
  });

  it("passes JSON on as bytes, and refuses a name with a slash", async () => {
    const ash = await joined("Ash");
    const json = '{"a": 1}';
    const up = await ash.desk.inject({
      method: "POST",
      url: "/api/files?name=a.json",
      headers: { "content-type": "application/json" },
      payload: json,
    });
    const file = up.json<FileRef>();
    expect(file.size).toBe(json.length);
    expect((await call(ash.desk, "GET", `/api/files/${file.id}`)).payload).toBe(json);
    expectError(await call(ash.desk, "POST", "/api/files?name=a%2Fb.txt", { a: 1 }), 400);
  });
});

describe("settings", () => {
  it("starts with the defaults, keeps a good patch and refuses unknown keys and missing folders", async () => {
    const home = join(root, "settings-home");
    // A new desk, as it starts (unit S40): GitHub installed and on, nothing else.
    const desk = await newDesk({ home, startWith: FIRST_EXTENSIONS });
    const defaults = {
      agent: "claude-code",
      model: null,
      permission: "edits",
      folders: [],
      extensions: [{ id: "github", enabled: true }],
    };
    expect((await call(desk, "GET", "/api/settings")).json()).toEqual(defaults);

    const work = join(root, "work");
    mkdirSync(work);
    const patch = { model: "opus", permission: "full", folders: [work, `${work}/`] };
    const good = await call(desk, "PATCH", "/api/settings", patch);
    expect(good.statusCode).toBe(200);
    const saved = { ...defaults, model: "opus", permission: "full", folders: [work] };
    expect(good.json()).toEqual(saved);

    // Unknown keys, and folders that are not folders.
    writeFileSync(join(root, "a-file.txt"), "not a folder");
    for (const bad of [
      { theme: "dark" },
      { permission: "full", colour: "mint" },
      { folders: [join(root, "missing")] },
      { folders: [join(root, "a-file.txt")] },
      { folders: ["work"] },
      { permission: "sometimes" },
      { agent: "" },
    ]) {
      expectError(await call(desk, "PATCH", "/api/settings", bad), 400);
    }
    expect((await call(desk, "GET", "/api/settings")).json()).toEqual(saved);

    // The settings outlive the desk; the model goes back to the default with null.
    await desk.close();
    desks = desks.filter((one) => one !== desk);
    const again = await newDesk({ home });
    expect((await call(again, "GET", "/api/settings")).json()).toEqual(saved);
    const cleared = await call(again, "PATCH", "/api/settings", { model: null, agent: "codex" });
    expect(cleared.json()).toEqual({ ...saved, model: null, agent: "codex" });
  });
});

describe("folders", () => {
  it("lists the folders inside a folder: no files, no hidden ones, sorted by name", async () => {
    const tree = join(root, "tree");
    for (const folder of ["b", "a/nested/deeper", "Cats", ".hidden/inside", "a/.git"]) {
      mkdirSync(join(tree, folder), { recursive: true });
    }
    writeFileSync(join(tree, "file.txt"), "x");
    writeFileSync(join(tree, "a", "readme.md"), "x");
    symlinkSync(join(tree, "b"), join(tree, "link-to-b"));
    symlinkSync(join(tree, "file.txt"), join(tree, "link-to-file"));
    const desk = await newDesk();
    const list = async (under: string) =>
      (await call(desk, "GET", `/api/folders?under=${encodeURIComponent(under)}`)).json();

    expect(await list(tree)).toEqual({
      path: tree,
      parent: root,
      folders: ["a", "b", "Cats", "link-to-b"],
    });
    expect(await list(join(tree, "a"))).toEqual({
      path: join(tree, "a"),
      parent: tree,
      folders: ["nested"],
    });
    expect(await list(join(tree, "a", "nested", "deeper"))).toEqual({
      path: join(tree, "a", "nested", "deeper"),
      parent: join(tree, "a", "nested"),
      folders: [],
    });
    expect(await list(`${tree}/a/../b`)).toMatchObject({ path: join(tree, "b") });
    expect((await list("/")).parent).toBeNull();

    // The home folder by default.
    const home = (await call(desk, "GET", "/api/folders")).json<{ path: string; parent: string }>();
    expect(home.path).toBe(homedir());
    expect(home.parent).toBe(dirname(homedir()));

    for (const bad of [join(tree, "file.txt"), join(tree, "missing")]) {
      expectError(await call(desk, "GET", `/api/folders?under=${encodeURIComponent(bad)}`), 400);
    }
  });
});

describe("passing a task on", () => {
  it("leaves the one who passed it, lands with the new receiver, and the sender sees who has it", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const cleo = await joined("Cleo");
    const task = await send(cleo, ash);
    await eventually(async () => expect(ids(await box(ash, "inbox"))).toEqual([task.id]));

    const res = await call(ash.desk, "POST", `/api/tasks/${task.id}/pass`, { to: bob.me.id });
    expect(res.statusCode).toBe(200);
    const passed = res.json<Task>();
    expect(passed).toMatchObject({
      id: task.id,
      from: cleo.me.id,
      to: bob.me.id,
      status: "waiting",
      via: [ash.me.id],
    });
    expect(passed.events.at(-1)).toMatchObject({ kind: "passed", by: ash.me.id, text: bob.me.id });

    // Gone from Ash's desk at once: not in the inbox, not among her tasks, not hers to read.
    expect(await box(ash, "inbox")).toEqual([]);
    expect((await state(ash)).signals.inbox).toBe(0);
    expect(ids((await call(ash.desk, "GET", "/api/tasks")).json<Task[]>())).not.toContain(task.id);
    expectError(await call(ash.desk, "GET", `/api/tasks/${task.id}`), 404);
    // In Bob's inbox, his spot lit; Cleo's Sent shows it with Bob, in the same place.
    await eventually(async () => {
      expect(ids(await box(bob, "inbox"))).toEqual([task.id]);
      expect((await state(bob)).signals.inbox).toBe(1);
      const sent = await box(cleo, "sent");
      expect(sent.map((t) => [t.id, t.to, t.status, t.via])).toEqual([
        [task.id, bob.me.id, "waiting", [ash.me.id]],
      ]);
    });
    // Bob may pass it back to Ash: a task may go round.
    const back = await call(bob.desk, "POST", `/api/tasks/${task.id}/pass`, { to: ash.me.id });
    expect(back.json<Task>().via).toEqual([ash.me.id, bob.me.id]);
    expect(await box(bob, "inbox")).toEqual([]);
    await eventually(async () => {
      const [again] = await box(ash, "inbox");
      expect(again).toMatchObject({ id: task.id, via: [ash.me.id, bob.me.id] });
      expect((await state(ash)).signals.inbox).toBe(1);
    });
  });

  it("passes on the hub's refusals", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const cleo = await joined("Cleo");
    const task = await send(cleo, ash);
    await eventually(async () => expect(ids(await box(ash, "inbox"))).toEqual([task.id]));
    const pass = (who: Who, to: string | null) =>
      call(who.desk, "POST", `/api/tasks/${task.id}/pass`, to === null ? {} : { to });
    expectError(await pass(cleo, bob.me.id), 403);
    expectError(await pass(ash, ash.me.id), 400);
    expectError(await pass(ash, cleo.me.id), 400);
    expectError(await pass(ash, "nobody-here"), 400);
    expectError(await pass(ash, null), 400);
    await call(ash.desk, "POST", `/api/tasks/${task.id}/reject`, { reason: "Not now." });
    expectError(await pass(ash, bob.me.id), 409);
  });

  it("tells the screens of the one who passed it: the task, then the state", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const cleo = await joined("Cleo");
    const task = await send(cleo, ash);
    await eventually(async () => expect((await state(ash)).signals.inbox).toBe(1));
    await ash.desk.listen({ port: 0, host: "127.0.0.1" });
    const port = (ash.desk.server.address() as AddressInfo).port;
    const stop = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { signal: stop.signal });
    if (!res.body) throw new Error("no body");
    const seen: { event: string; data: unknown }[] = [];
    const read = readEvents(
      res.body,
      2000,
      () => stop.abort(),
      (event, data) => {
        seen.push({ event, data });
      },
    ).catch(() => {});
    await call(ash.desk, "POST", `/api/tasks/${task.id}/pass`, { to: bob.me.id });
    const told = (s: { data: unknown }) =>
      (s.data as DeskState).handled?.some((h) => h.taskId === task.id) ?? false;
    await eventually(() => expect(seen.some(told)).toBe(true));
    // Whichever comes first, the hub's own word of it or its answer, nothing more is told after.
    await new Promise((resolve) => setTimeout(resolve, 200));
    stop.abort();
    await read;
    // The task first; then the state, once or (when the hub's word came before its answer) twice,
    // the last with the record of the pass (unit S16).
    const names = seen.map((s) => s.event);
    expect(names[0]).toBe("task");
    expect(names.slice(1).every((name) => name === "state")).toBe(true);
    expect(names.length === 2 || names.length === 3).toBe(true);
    expect(seen[0]?.data).toMatchObject({ id: task.id, to: bob.me.id });
    expect(seen.at(-1)?.data).toMatchObject({
      signals: { inbox: 0, dashboard: 0 },
      handled: [{ taskId: task.id, what: "forwarded", to: bob.me.id }],
    });
  });
});

describe("handled: the tasks I sent back or passed on (unit S16)", () => {
  const handled = async (who: Who) =>
    (await call(who.desk, "GET", "/api/handled")).json<DeskState["handled"]>();

  it("keeps a send-back, with my reason, until the task is revised and back with me", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = await send(bob, ash);
    await eventually(async () => expect(ids(await box(ash, "inbox"))).toEqual([task.id]));
    expect(await handled(ash)).toEqual([]);

    const res = await call(ash.desk, "POST", `/api/tasks/${task.id}/reject`, {
      reason: "Which routes? Name them.",
    });
    expect(res.statusCode).toBe(200);
    const at = res.json<Task>().events.at(-1)?.at;
    const record = {
      taskId: task.id,
      title: task.title,
      from: bob.me.id,
      what: "sent-back",
      to: null,
      via: [],
      reason: "Which routes? Name them.",
      summary: null,
      artifact: null,
      at,
    };
    expect(await handled(ash)).toEqual([record]);
    expect((await state(ash)).handled).toEqual([record]);
    // Bob's desk keeps nothing: he did not handle it.
    expect(await handled(bob)).toEqual([]);

    // Revised and sent again: back in Ash's inbox, so live with her again.
    const revised = await call(bob.desk, "POST", `/api/tasks/${task.id}/revise`, {
      ...taskBody(ash, { title: "Rate limits on /feed and /feed/new" }),
    });
    expect(revised.statusCode).toBe(200);
    await eventually(async () => {
      expect(ids(await box(ash, "inbox"))).toEqual([task.id]);
      expect(await handled(ash)).toEqual([]);
      expect((await state(ash)).handled).toEqual([]);
    });
  });

  it("keeps a pass, with who it went to, until the task is passed back to me", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const cleo = await joined("Cleo");
    const task = await send(cleo, ash);
    await eventually(async () => expect(ids(await box(ash, "inbox"))).toEqual([task.id]));

    const res = await call(ash.desk, "POST", `/api/tasks/${task.id}/pass`, { to: bob.me.id });
    const at = res.json<Task>().events.at(-1)?.at;
    expect(await handled(ash)).toEqual([
      {
        taskId: task.id,
        title: task.title,
        from: cleo.me.id,
        what: "forwarded",
        to: bob.me.id,
        via: [],
        reason: null,
        summary: null,
        artifact: null,
        at,
      },
    ]);
    // The hub no longer lets Ash read it; her desk's record is all she has.
    expectError(await call(ash.desk, "GET", `/api/tasks/${task.id}`), 404);

    // Bob passes it back: live with Ash again.
    await eventually(async () => expect(ids(await box(bob, "inbox"))).toEqual([task.id]));
    await call(bob.desk, "POST", `/api/tasks/${task.id}/pass`, { to: ash.me.id });
    // Bob's record says Ash passed it to him first (unit S31: the way In shows it).
    expect((await handled(bob)).map((h) => [h.what, h.to, h.via])).toEqual([
      ["forwarded", ash.me.id, [ash.me.id]],
    ]);
    await eventually(async () => {
      expect(ids(await box(ash, "inbox"))).toEqual([task.id]);
      expect(await handled(ash)).toEqual([]);
    });
  });

  it("are kept across a restart of the desk, newest first", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const cleo = await joined("Cleo");
    const first = await send(cleo, ash, { title: "First" });
    const second = await send(cleo, ash, { title: "Second" });
    await eventually(async () => expect((await box(ash, "inbox")).length).toBe(2));
    await call(ash.desk, "POST", `/api/tasks/${first.id}/reject`, { reason: "Not mine." });
    await call(ash.desk, "POST", `/api/tasks/${second.id}/pass`, { to: bob.me.id });
    const before = await handled(ash);
    expect(before.map((h) => h.title)).toEqual(["Second", "First"]);

    const home = join(root, "desk-1");
    await ash.desk.close();
    desks.splice(desks.indexOf(ash.desk), 1);
    const again = await buildDesk({ home, webDist: join(root, "no-screens"), hubRetryMs: 100 });
    desks.push(again);
    expect((await call(again, "GET", "/api/handled")).json()).toEqual(before);
    await eventually(async () => {
      const now = (await call(again, "GET", "/api/state")).json<DeskState>();
      expect(now.hub.connected).toBe(true);
      expect(now.handled).toEqual(before);
    });
  });

  it("are none before joining", async () => {
    const desk = await newDesk();
    expect((await call(desk, "GET", "/api/handled")).json()).toEqual([]);
    expect((await call(desk, "GET", "/api/state")).json<DeskState>().handled).toEqual([]);
  });
});

describe("a task of my own, and done by hand (unit S19)", () => {
  const handled = async (who: Who) =>
    (await call(who.desk, "GET", "/api/handled")).json<DeskState["handled"]>();
  const link = "https://git.example.test/shop-web/pull/482";

  it("is in my inbox, not in my Sent, and lights neither Sent's spot nor anyone else's", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const res = await call(ash.desk, "POST", "/api/tasks", {
      to: ash.me.id,
      title: "Reply to Dana about the staging outage",
    });
    expect(res.statusCode).toBe(200);
    const task = res.json<Task>();
    expect(task).toMatchObject({ from: ash.me.id, to: ash.me.id, done: { text: "" } });
    expect(ids(await box(ash, "inbox"))).toEqual([task.id]);
    expect(await box(ash, "sent")).toEqual([]);
    await eventually(async () =>
      expect((await state(ash)).signals).toEqual({ inbox: 1, dashboard: 0 }),
    );
    // Bob's desk never hears of it.
    expectError(await call(bob.desk, "GET", `/api/tasks/${task.id}`), 404);
    expect(await box(bob, "inbox")).toEqual([]);
  });

  it("is not run while its Definition of Done is empty (409); the hub's refusals are passed on", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = (
      await call(ash.desk, "POST", "/api/tasks", { to: ash.me.id, title: "Re-run the load test" })
    ).json<Task>();
    const url = `/api/tasks/${task.id}`;
    expectError(await call(ash.desk, "POST", `${url}/execute`, { prompt: "", folder: root }), 409);
    expectError(await call(ash.desk, "POST", `${url}/pass`, { to: bob.me.id }), 409);
    expectError(await call(ash.desk, "POST", `${url}/reject`, { reason: "No." }), 403);
    // Removed: withdrawn, out of the inbox.
    const removed = await call(ash.desk, "POST", `${url}/withdraw`);
    expect(removed.json<Task>().status).toBe("withdrawn");
    expect(await box(ash, "inbox")).toEqual([]);
    expect(await handled(ash)).toEqual([]);
  });

  it("passed on to Bob, it is in Bob's inbox from me and on my Sent; no record of it", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = (
      await call(ash.desk, "POST", "/api/tasks", {
        to: ash.me.id,
        title: "Re-run the load test after the cache fix",
        done: { text: "The load test passes at 500 requests a second.", proofs: [] },
      })
    ).json<Task>();
    const res = await call(ash.desk, "POST", `/api/tasks/${task.id}/pass`, { to: bob.me.id });
    expect(res.statusCode).toBe(200);
    expect(res.json<Task>()).toMatchObject({ from: ash.me.id, to: bob.me.id, via: [] });
    await eventually(async () => {
      const [got] = await box(bob, "inbox");
      expect(got).toMatchObject({ id: task.id, from: ash.me.id, via: [] });
    });
    expect(ids(await box(ash, "sent"))).toEqual([task.id]);
    expect(await box(ash, "inbox")).toEqual([]);
    expect(await handled(ash)).toEqual([]);
  });

  it("done by hand: the task is done, the desk keeps what I did, and the sender sees it done", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = await send(bob, ash, { title: "Merge the hotfix branch" });
    await eventually(async () => expect(ids(await box(ash, "inbox"))).toEqual([task.id]));
    const res = await call(ash.desk, "POST", `/api/tasks/${task.id}/done-by-hand`, {
      summary: "Merged after the checks passed.",
      link,
    });
    expect(res.statusCode).toBe(200);
    const done = res.json<Task>();
    expect(done).toMatchObject({ status: "done", result: { byHand: true, agent: "" } });
    expect(await box(ash, "inbox")).toEqual([]);
    const record = {
      taskId: task.id,
      title: "Merge the hotfix branch",
      from: bob.me.id,
      what: "by-hand",
      to: null,
      via: [],
      reason: null,
      summary: "Merged after the checks passed.",
      // A link holds by its form, as Spot's own Link kind checks it (unit S27).
      artifact: { kind: "link", value: link, ok: true, ask: "link", label: "Link", checked: true },
      at: done.events.at(-1)?.at,
    };
    expect(await handled(ash)).toEqual([record]);
    expect((await state(ash)).handled).toEqual([record]);
    await eventually(async () => {
      const [seen] = await box(bob, "sent");
      expect(seen).toMatchObject({ id: task.id, status: "done", result: { byHand: true } });
    });
    // Bob's receipt says so, through his desk.
    const receipt = await call(bob.desk, "GET", `/api/tasks/${task.id}/receipt`);
    expect(receipt.json()).toMatchObject({ byHand: true, sentBack: 0, inputs: [] });
    expect(receipt.json()).not.toHaveProperty("followUps");
  });

  it("done by hand: the hub's refusals are passed on and nothing is kept", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    const task = await send(bob, ash);
    await eventually(async () => expect(ids(await box(ash, "inbox"))).toEqual([task.id]));
    const url = `/api/tasks/${task.id}/done-by-hand`;
    expectError(await call(ash.desk, "POST", url, { summary: "Did it." }), 400);
    expectError(await call(ash.desk, "POST", url, { link: "not a link" }), 400);
    expectError(await call(bob.desk, "POST", url, { link }), 403);
    expect(await handled(ash)).toEqual([]);
    expect(ids(await box(ash, "inbox"))).toEqual([task.id]);
  });
});

describe("the desk's event stream", () => {
  it("gives task and state events when a task arrives", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    await bob.desk.listen({ port: 0, host: "127.0.0.1" });
    const port = (bob.desk.server.address() as AddressInfo).port;
    const stop = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/events`, { signal: stop.signal });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    if (!res.body) throw new Error("no body");

    const task = await send(ash, bob);
    const seen: { event: string; data: unknown }[] = [];
    const read = readEvents(
      res.body,
      2000,
      () => stop.abort(),
      (event, data) => {
        seen.push({ event, data });
        if (seen.some((s) => s.event === "state")) stop.abort();
      },
    ).catch(() => {});
    await eventually(() => expect(seen.map((s) => s.event)).toEqual(["task", "state"]));
    stop.abort();
    await read;
    expect(seen[0]?.data).toEqual(task);
    expect(seen[1]?.data).toMatchObject({ me: bob.me, signals: { inbox: 1 } });
  });
});

describe("the hub goes away", () => {
  it("shows the hub lost, and when it is back loads what was sent meanwhile", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob", { hubRetryMs: 400 });
    const port = (hub.server.address() as AddressInfo).port;
    const before = await send(ash, bob);
    await eventually(async () => expect(ids(await box(bob, "inbox"))).toEqual([before.id]));

    await hub.close();
    await eventually(async () => {
      expect((await state(bob)).hub.connected).toBe(false);
      expect((await state(ash)).hub.connected).toBe(false);
    });
    // What the desk knows stays while the hub is away; moves are refused with 502.
    expect(ids(await box(bob, "inbox"))).toEqual([before.id]);
    expectError(await call(ash.desk, "POST", "/api/tasks", taskBody(bob)), 502);

    // Back on the same port. Ash sends at once, before Bob's desk has tried again.
    hub = await startHub(port);
    const meanwhile = await send(ash, bob, { title: "Sent while Bob was away" });
    await eventually(async () => {
      const now = await state(bob);
      expect(now.hub.connected).toBe(true);
      expect(now.signals.inbox).toBe(2);
      expect(ids(await box(bob, "inbox"))).toEqual([before.id, meanwhile.id]);
    }, 3000);
    await eventually(async () => expect((await state(ash)).hub.connected).toBe(true));
  });
});

describe("the screens", () => {
  it("serves the built screens, index.html for other paths, and nothing outside", async () => {
    const webDist = join(root, "web");
    mkdirSync(join(webDist, "assets"), { recursive: true });
    writeFileSync(join(webDist, "index.html"), "<!doctype html><title>Spot</title>");
    writeFileSync(join(webDist, "assets", "app.js"), "console.log('spot')");
    writeFileSync(join(root, "config.json"), '{"token":"secret"}');
    symlinkSync(join(root, "config.json"), join(webDist, "leak.json"));
    const desk = await newDesk({ webDist });

    for (const url of ["/", "/inbox-like-path", "/run/123?x=1", "/assets/missing.js"]) {
      const res = await call(desk, "GET", url);
      expect(res.statusCode, url).toBe(200);
      expect(res.headers["content-type"]).toBe("text/html; charset=utf-8");
      expect(res.payload).toBe("<!doctype html><title>Spot</title>");
    }
    const js = await call(desk, "GET", "/assets/app.js");
    expect(js.headers["content-type"]).toBe("text/javascript; charset=utf-8");
    expect(js.payload).toBe("console.log('spot')");

    // The API's own paths are never the screens.
    expectError(await call(desk, "GET", "/api/nothing"), 404);
    expectError(await call(desk, "GET", "/extensions/tally/view"), 404);
    expectError(await call(desk, "POST", "/somewhere"), 404);

    // Paths that leave the folder, sent as they are (a browser or inject would tidy them first).
    await desk.listen({ port: 0, host: "127.0.0.1" });
    const port = (desk.server.address() as AddressInfo).port;
    for (const path of [
      "/../config.json",
      "/assets/../../config.json",
      "/%2e%2e/config.json",
      "/..%2fconfig.json",
      "/assets/..%2f..%2fconfig.json",
      "/leak.json",
    ]) {
      const res = await rawGet(port, path);
      expect(res.status, path).toBe(403);
      expect(res.body).not.toContain("secret");
    }
  });

  it("answers 404 at / when the screens are not built", async () => {
    const desk = await newDesk({ webDist: join(root, "missing") });
    expectError(await call(desk, "GET", "/"), 404);
  });
});

describe("pages from elsewhere", () => {
  it("are refused, whatever the route", async () => {
    const desk = await newDesk();
    const asked = (headers: Record<string, string>) =>
      desk.inject({ method: "GET", url: "/api/settings", headers });
    expect((await asked({ host: "127.0.0.1:4510" })).statusCode).toBe(200);
    expect(
      (await asked({ host: "localhost:4520", origin: "http://localhost:4520" })).statusCode,
    ).toBe(200);
    expectError(await asked({ host: "spot.example.com" }), 403);
    expectError(await asked({ host: "127.0.0.1:4510", origin: "https://spot.example.com" }), 403);
    expectError(await asked({ host: "127.0.0.1:4510", origin: "null" }), 403);
  });
});

describe("reading server-sent events", () => {
  it("reads names and data, joins data lines, skips comments, and copes with CRLF and split chunks", async () => {
    const text =
      ': connected\r\n\r\nevent: task\r\ndata: {"id":"1"}\r\n\r\n: ping\n\nevent: person\ndata: {"a":\ndata: 2}\n\ndata: [3]\n\n';
    const bytes = new TextEncoder().encode(text);
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let at = 0; at < bytes.length; at += 7) controller.enqueue(bytes.slice(at, at + 7));
        controller.close();
      },
    });
    const seen: unknown[] = [];
    await readEvents(
      body,
      1000,
      () => {},
      (event, data) => seen.push([event, data]),
    );
    expect(seen).toEqual([
      ["task", { id: "1" }],
      ["person", { a: 2 }],
      ["message", [3]],
    ]);
  });
});

describe("prompt metrics (unit S35)", () => {
  type Answer = {
    period: string;
    me: string;
    people: { id: string; name: string; sent: number; done: number }[];
    words: { text: string; count: number }[];
  };
  const metrics = async (who: Who, query = "") => {
    const res = await call(who.desk, "GET", `/api/metrics${query}`);
    expect(res.statusCode, res.body).toBe(200);
    return res.json<Answer>();
  };

  it("passes the question on to the hub, which counts: everyone's numbers, my own words", async () => {
    const ash = await joined("Ash");
    const bob = await joined("Bob");
    for (const word of ["first", "second", "third"]) {
      await send(bob, ash, { prompt: `Please tidy the ${word} list.` });
    }
    const asAsh = await metrics(ash, "?period=7d");
    expect(asAsh.period).toBe("7d");
    expect(asAsh.me).toBe(ash.me.id);
    expect(asAsh.people.map((person) => [person.name, person.sent])).toEqual([
      ["Ash", 0],
      ["Bob", 3],
    ]);
    // Bob's prompts are Bob's words alone.
    expect(asAsh.words).toEqual([]);
    const asBob = await metrics(bob);
    expect(asBob.period).toBe("30d");
    // "please tidy" always together: one phrase.
    expect(asBob.words).toEqual([
      { text: "list", count: 3 },
      { text: "please tidy", count: 3 },
    ]);
  });

  it("refuses a period it does not know, and answers 502 while the hub is away", async () => {
    const ash = await joined("Ash");
    expectError(await call(ash.desk, "GET", "/api/metrics?period=year"), 400);
    await hub.close();
    expectError(await call(ash.desk, "GET", "/api/metrics"), 502);
  });

  it("needs a hub joined", async () => {
    const desk = await newDesk();
    expectError(await call(desk, "GET", "/api/metrics"), 409);
  });
});
