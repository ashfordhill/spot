import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  type AgentInfo,
  avatarSvg,
  type DeskState,
  type PluginInfo,
  type Run,
  type Settings,
  type Task,
} from "@spot/core";
import { buildHub } from "@spot/hub";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { fakeAgent } from "../agents/fake.ts";
import { buildDesk } from "../app.ts";
import { DUPLICATE } from "./loader.ts";
import { clientFile, tokensFile } from "./page.ts";

/** The example plugin, in the repository. */
const TALLY = fileURLToPath(new URL("../../../../plugins/tally", import.meta.url));

/*
 * Plugins in the desk (design section 9): found, loaded, switched off and on, added and removed;
 * the `spot` object; a plugin's files and routes; /spot-client.js and /spot-tokens.css. Each test
 * writes its plugins into a temporary folder.
 */

const INVITE = "spot-test-invite";
let root: string;
let home: string;
let desks: FastifyInstance[];
let hubs: FastifyInstance[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "spot-plugins-test-"));
  home = join(root, "desk");
  desks = [];
  hubs = [];
});

afterEach(async () => {
  for (const desk of desks) await desk.close();
  for (const hub of hubs) await hub.close();
  rmSync(root, { recursive: true, force: true });
});

type Files = Record<string, string>;

/** Writes a plugin's files into `folder`; `manifest` becomes its spot-plugin.json. */
function plugin(folder: string, manifest: object | string, files: Files = {}): string {
  mkdirSync(folder, { recursive: true });
  const text = typeof manifest === "string" ? manifest : JSON.stringify(manifest);
  writeFileSync(join(folder, "spot-plugin.json"), text);
  for (const [name, content] of Object.entries(files)) {
    mkdirSync(join(folder, name, ".."), { recursive: true });
    writeFileSync(join(folder, name), content);
  }
  return folder;
}

/** A plugin in the desk's plugins folder. */
const inHome = (name: string, manifest: object | string, files: Files = {}) =>
  plugin(join(home, "plugins", name), manifest, files);

/** A plugin somewhere else, to be added by its path. */
const elsewhere = (name: string, manifest: object | string, files: Files = {}) =>
  plugin(join(root, "elsewhere", name), manifest, files);

const manifest = (id: string, more: object = {}) => ({
  id,
  name: id[0]?.toUpperCase() + id.slice(1),
  version: "0.1.0",
  ...more,
});

/** A main that adds GET hello/:name, and writes `deactivated` in its home when switched off. */
const HELLO = `
import { writeFileSync } from "node:fs";
import { join } from "node:path";
let home;
export function activate(spot) {
  home = spot.home;
  spot.route("GET", "hello/:name", (request) => ({ hello: request.params.name }));
  spot.route("POST", "/echo", (request) => request.body);
  spot.route("GET", "nothing", () => undefined);
  spot.route("GET", "refuse", () => { throw Object.assign(new Error("No."), { statusCode: 418 }); });
}
export function deactivate() {
  writeFileSync(join(home, "deactivated"), "yes");
}
`;

async function newDesk(at = home): Promise<FastifyInstance> {
  const desk = await buildDesk({
    home: at,
    webDist: join(root, "no-screens"),
    hubRetryMs: 100,
    agents: [fakeAgent({ delayMs: 1 })],
  });
  desks.push(desk);
  return desk;
}

const get = async <T>(desk: FastifyInstance, url: string): Promise<T> => {
  const res = await desk.inject({ method: "GET", url });
  expect(res.statusCode, `${url}: ${res.body}`).toBe(200);
  return res.json<T>();
};

const list = (desk: FastifyInstance) => get<PluginInfo[]>(desk, "/api/plugins");

const byId = async (desk: FastifyInstance, id: string) => {
  const found = (await list(desk)).filter((info) => info.id === id);
  expect(found).toHaveLength(1);
  return found[0] as PluginInfo;
};

/** Runs `check` until it passes, for at most `ms`. */
async function eventually(check: () => Promise<void> | void, ms = 3000): Promise<void> {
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

/** A hub, and the desk joined to it as Ash. */
async function joinedDesk(): Promise<{
  desk: FastifyInstance;
  state: DeskState;
  hubUrl: string;
}> {
  const hub = await buildHub({ home: join(root, "hub"), invite: INVITE });
  hubs.push(hub);
  await hub.listen({ port: 0, host: "127.0.0.1" });
  const hubUrl = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
  return { ...(await joinHub(await newDesk(), hubUrl, "Ash")), hubUrl };
}

async function joinHub(desk: FastifyInstance, hubUrl: string, name: string) {
  const res = await desk.inject({
    method: "POST",
    url: "/api/join",
    payload: { hubUrl, invite: INVITE, name },
  });
  expect(res.statusCode).toBe(200);
  return { desk, state: res.json<DeskState>() };
}

/** Ash sends herself a task (from === to is allowed), or `desk` sends one to `to`. */
async function sendToSelf(
  desk: FastifyInstance,
  to: string,
  title = "Echo the task",
): Promise<Task> {
  const res = await desk.inject({
    method: "POST",
    url: "/api/tasks",
    payload: {
      to,
      title,
      prompt: "Say it back.",
      done: { text: "It was said back.", proofs: [] },
      fileIds: [],
    },
  });
  expect(res.statusCode).toBe(200);
  return res.json<Task>();
}

describe("loading", () => {
  it("loads a good plugin from the plugins folder: listed, its route answers, its files served", async () => {
    inHome(
      "hello",
      manifest("hello", { icon: "icon.svg", view: "view/index.html", main: "main.js" }),
      {
        "main.js": HELLO,
        "icon.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
        "view/index.html": "<!doctype html><title>Hello</title>",
      },
    );
    const desk = await newDesk();

    expect(await list(desk)).toEqual([
      {
        id: "hello",
        name: "Hello",
        version: "0.1.0",
        path: join(home, "plugins", "hello"),
        enabled: true,
        icon: "/plugins/hello/icon.svg",
        view: "/plugins/hello/view/index.html",
        error: null,
      },
    ]);
    expect(await get(desk, "/plugins/hello/api/hello/ash")).toEqual({ hello: "ash" });
    const echo = await desk.inject({
      method: "POST",
      url: "/plugins/hello/api/echo",
      payload: { said: 1 },
    });
    expect(echo.json()).toEqual({ said: 1 });
    expect((await desk.inject({ url: "/plugins/hello/api/nothing" })).statusCode).toBe(204);
    const refused = await desk.inject({ url: "/plugins/hello/api/refuse" });
    expect(refused.statusCode).toBe(418);
    expect(refused.json()).toEqual({ error: "No." });
    expect((await desk.inject({ url: "/plugins/hello/api/nowhere" })).statusCode).toBe(404);
    expect((await desk.inject({ url: "/plugins/other/api/hello/ash" })).statusCode).toBe(404);

    const view = await desk.inject({ url: "/plugins/hello/view/index.html" });
    expect(view.statusCode).toBe(200);
    expect(view.headers["content-type"]).toContain("text/html");
    expect(view.body).toContain("<title>Hello</title>");
    expect((await desk.inject({ url: "/plugins/hello/icon.svg" })).headers["content-type"]).toBe(
      "image/svg+xml",
    );
    expect((await desk.inject({ url: "/plugins/hello/missing.png" })).statusCode).toBe(404);
    expect(existsSync(join(home, "plugin-data", "hello"))).toBe(true);
  });

  it("lists a bad manifest and a throwing activate with their errors, and the desk still starts", async () => {
    inHome("broken", "{ not json");
    inHome("bad-id", manifest("Bad Id"));
    inHome("no-manifest", "{}");
    rmSync(join(home, "plugins", "no-manifest", "spot-plugin.json"));
    inHome("missing-main", manifest("missing-main", { main: "main.js" }));
    inHome("leaves", manifest("leaves", { view: "../broken/spot-plugin.json" }));
    inHome("thrower", manifest("thrower", { main: "main.js" }), {
      "main.js": `export function activate(spot) {
        spot.route("GET", "half", () => "half");
        throw new Error("boom");
      }`,
    });
    inHome("no-activate", manifest("no-activate", { main: "main.js" }), {
      "main.js": "export const nothing = 1;",
    });
    const desk = await newDesk();

    expect((await desk.inject({ url: "/api/state" })).statusCode).toBe(200);
    const errors = Object.fromEntries((await list(desk)).map((info) => [info.id, info.error]));
    expect(errors).toEqual({
      "bad-id": expect.stringMatching(/^spot-plugin\.json: id: id is lowercase letters/),
      broken: "spot-plugin.json is not JSON.",
      leaves: expect.stringMatching(/^spot-plugin\.json: view: .*no way out of it\.$/),
      "missing-main": "main: main.js is not in the folder.",
      "no-activate": "main.js does not export activate(spot).",
      "no-manifest": "The folder has no spot-plugin.json.",
      thrower: "boom",
    });
    // What the thrower added before it threw is gone.
    expect((await desk.inject({ url: "/plugins/thrower/api/half" })).statusCode).toBe(404);
    const thrower = await byId(desk, "thrower");
    expect(thrower.enabled).toBe(true);
  });

  it("lists a second plugin with the same id with the error, and loads only the first", async () => {
    inHome("a-first", manifest("twin", { main: "main.js" }), {
      "main.js": `export function activate(spot) { spot.route("GET", "who", () => ({ who: "first" })); }`,
    });
    inHome("b-second", manifest("twin", { main: "main.js", view: "index.html" }), {
      "main.js": `export function activate(spot) { spot.route("GET", "who", () => ({ who: "second" })); }`,
      "index.html": "second",
    });
    const desk = await newDesk();

    const twins = (await list(desk)).filter((info) => info.id === "twin");
    expect(twins.map((info) => [info.path.endsWith("a-first"), info.error])).toEqual([
      [true, null],
      [false, DUPLICATE],
    ]);
    expect(twins[1]?.view).toBeNull();
    expect(await get(desk, "/plugins/twin/api/who")).toEqual({ who: "first" });
    expect((await desk.inject({ url: "/plugins/twin/index.html" })).statusCode).toBe(404);
  });
});

describe("switching, adding and removing", () => {
  it("switching off calls deactivate and removes the route; on again brings it back", async () => {
    inHome("hello", manifest("hello", { main: "main.js" }), { "main.js": HELLO });
    inHome("watcher", manifest("watcher", { main: "main.js" }), {
      "main.js": `const seen = [];
      export function activate(spot) {
        spot.on("plugins", (list) => seen.push(list.map((p) => p.id + ":" + p.enabled).join(",")));
        spot.route("GET", "seen", () => seen);
      }`,
    });
    const desk = await newDesk();
    const deactivated = join(home, "plugin-data", "hello", "deactivated");
    expect(await get(desk, "/plugins/hello/api/hello/bob")).toEqual({ hello: "bob" });

    const off = await desk.inject({
      method: "PATCH",
      url: "/api/plugins/hello",
      payload: { enabled: false },
    });
    expect(off.statusCode).toBe(200);
    expect(off.json<PluginInfo>()).toMatchObject({ id: "hello", enabled: false, error: null });
    expect(readFileSync(deactivated, "utf8")).toBe("yes");
    expect((await desk.inject({ url: "/plugins/hello/api/hello/bob" })).statusCode).toBe(404);
    expect((await get<Settings>(desk, "/api/settings")).plugins).toEqual([
      { path: join(home, "plugins", "hello"), enabled: false },
    ]);

    rmSync(deactivated);
    const on = await desk.inject({
      method: "PATCH",
      url: "/api/plugins/hello",
      payload: { enabled: true },
    });
    expect(on.json<PluginInfo>().enabled).toBe(true);
    expect(await get(desk, "/plugins/hello/api/hello/bob")).toEqual({ hello: "bob" });
    expect(existsSync(deactivated)).toBe(false);

    // A plugins event each time the list changed: when the desk had loaded them, then twice.
    expect(await get(desk, "/plugins/watcher/api/seen")).toEqual([
      "hello:true,watcher:true",
      "hello:false,watcher:true",
      "hello:true,watcher:true",
    ]);
    expect(
      (
        await desk.inject({
          method: "PATCH",
          url: "/api/plugins/nobody",
          payload: { enabled: true },
        })
      ).statusCode,
    ).toBe(404);
  });

  it("switched off stays off when the desk starts again", async () => {
    inHome("hello", manifest("hello", { main: "main.js" }), { "main.js": HELLO });
    const first = await newDesk();
    await first.inject({ method: "PATCH", url: "/api/plugins/hello", payload: { enabled: false } });
    await first.close();
    desks = [];

    const again = await newDesk();
    expect((await byId(again, "hello")).enabled).toBe(false);
    expect((await again.inject({ url: "/plugins/hello/api/hello/x" })).statusCode).toBe(404);
  });

  it("adds a plugin by its path and removes it; one in the plugins folder can only be switched off", async () => {
    inHome("homely", manifest("homely"));
    const path = elsewhere("hello", manifest("hello", { main: "main.js" }), { "main.js": HELLO });
    const desk = await newDesk();

    const added = await desk.inject({ method: "POST", url: "/api/plugins", payload: { path } });
    expect(added.statusCode).toBe(200);
    expect(added.json<PluginInfo>()).toMatchObject({
      id: "hello",
      path,
      enabled: true,
      error: null,
    });
    expect((await list(desk)).map((info) => info.id)).toEqual(["homely", "hello"]);
    expect((await get<Settings>(desk, "/api/settings")).plugins).toEqual([{ path, enabled: true }]);
    expect(await get(desk, "/plugins/hello/api/hello/ash")).toEqual({ hello: "ash" });

    const again = await desk.inject({ method: "POST", url: "/api/plugins", payload: { path } });
    expect(again.statusCode).toBe(409);
    for (const bad of ["relative/path", join(root, "nowhere"), join(path, "main.js")]) {
      const res = await desk.inject({
        method: "POST",
        url: "/api/plugins",
        payload: { path: bad },
      });
      expect(res.statusCode, bad).toBe(400);
    }

    const gone = await desk.inject({ method: "DELETE", url: "/api/plugins/hello" });
    expect(gone.statusCode).toBe(204);
    expect((await list(desk)).map((info) => info.id)).toEqual(["homely"]);
    expect((await get<Settings>(desk, "/api/settings")).plugins).toEqual([]);
    expect((await desk.inject({ url: "/plugins/hello/api/hello/ash" })).statusCode).toBe(404);
    expect(existsSync(join(home, "plugin-data", "hello", "deactivated"))).toBe(true);

    expect((await desk.inject({ method: "DELETE", url: "/api/plugins/homely" })).statusCode).toBe(
      403,
    );
    expect((await desk.inject({ method: "DELETE", url: "/api/plugins/hello" })).statusCode).toBe(
      404,
    );
    expect((await list(desk)).map((info) => info.id)).toEqual(["homely"]);
  });

  it("removes the second of two with one id first", async () => {
    const one = elsewhere("one", manifest("twin"));
    const two = elsewhere("two", manifest("twin"));
    const desk = await newDesk();
    await desk.inject({ method: "POST", url: "/api/plugins", payload: { path: one } });
    const second = await desk.inject({
      method: "POST",
      url: "/api/plugins",
      payload: { path: two },
    });
    expect(second.json<PluginInfo>().error).toBe(DUPLICATE);

    await desk.inject({ method: "DELETE", url: "/api/plugins/twin" });
    expect(await list(desk)).toEqual([expect.objectContaining({ path: one, error: null })]);
  });

  it("follows Settings.plugins when they are patched", async () => {
    const path = elsewhere("hello", manifest("hello", { main: "main.js" }), { "main.js": HELLO });
    const desk = await newDesk();
    const patch = (plugins: object[]) =>
      desk.inject({ method: "PATCH", url: "/api/settings", payload: { plugins } });

    expect((await patch([{ path, enabled: true }])).statusCode).toBe(200);
    expect(await get(desk, "/plugins/hello/api/hello/x")).toEqual({ hello: "x" });
    await patch([{ path, enabled: false }]);
    expect((await desk.inject({ url: "/plugins/hello/api/hello/x" })).statusCode).toBe(404);
    await patch([]);
    expect(await list(desk)).toEqual([]);
    expect((await patch([{ path: "not/absolute", enabled: true }])).statusCode).toBe(400);
  });
});

describe("the spot object", () => {
  it("spot.api answers as HTTP does, and throws the desk's error", async () => {
    inHome("asker", manifest("asker", { main: "main.js" }), {
      "main.js": `let spot;
      export function activate(s) {
        spot = s;
        s.route("GET", "state", () => s.api("GET", "/api/state"));
        s.route("GET", "refused", async () => {
          try { await s.api("GET", "/api/tasks?box=inbox"); return "no error"; }
          catch (error) { return { status: error.status, message: error.message }; }
        });
        s.route("GET", "events", async () => {
          try { await s.api("GET", "/api/events"); return "no error"; }
          catch (error) { return { message: error.message }; }
        });
        s.route("GET", "settings", async () =>
          s.api("PATCH", "/api/settings", { permission: "ask" }));
      }`,
    });
    const desk = await newDesk();
    await desk.listen({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${(desk.server.address() as AddressInfo).port}`;

    const overHttp = await (await fetch(`${base}/api/state`)).json();
    const throughPlugin = await (await fetch(`${base}/plugins/asker/api/state`)).json();
    expect(throughPlugin).toEqual(overHttp);
    expect(throughPlugin).toMatchObject({ me: null, hub: { url: null, connected: false } });

    expect(await get(desk, "/plugins/asker/api/refused")).toEqual({
      status: 409,
      message: "not joined",
    });
    expect(await get(desk, "/plugins/asker/api/events")).toEqual({
      message: "spot.api cannot follow /api/events: use spot.on.",
    });
    expect(await get(desk, "/plugins/asker/api/settings")).toMatchObject({ permission: "ask" });
    expect((await get<Settings>(desk, "/api/settings")).permission).toBe("ask");
  });

  it("spot.api passes a task on, as the screens do", async () => {
    inHome("passer", manifest("passer", { main: "main.js" }), {
      "main.js": `export function activate(spot) {
        spot.route("POST", "pass/:id/:to", (request) =>
          spot.api("POST", "/api/tasks/" + request.params.id + "/pass", { to: request.params.to }));
      }`,
    });
    const { desk: ash, state, hubUrl } = await joinedDesk();
    const { desk: bob, state: bobState } = await joinHub(
      await newDesk(join(root, "bob")),
      hubUrl,
      "Bob",
    );
    const { desk: cleo } = await joinHub(await newDesk(join(root, "cleo")), hubUrl, "Cleo");
    const me = state.me?.id ?? "";
    const toBob = bobState.me?.id ?? "";
    const task = await sendToSelf(cleo, me, "Pass this one");
    await eventually(async () =>
      expect((await get<Task[]>(ash, "/api/tasks?box=inbox")).map((t) => t.id)).toEqual([task.id]),
    );
    const res = await ash.inject({
      method: "POST",
      url: `/plugins/passer/api/pass/${task.id}/${toBob}`,
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.json<Task>()).toMatchObject({ id: task.id, to: toBob, via: [me] });
    expect(await get<Task[]>(ash, "/api/tasks?box=inbox")).toEqual([]);
    await eventually(async () =>
      expect((await get<Task[]>(bob, "/api/tasks?box=inbox")).map((t) => t.id)).toEqual([task.id]),
    );
  });

  it("spot.on receives a task event; spot.home and spot.log", async () => {
    const said: string[] = [];
    inHome("listener", manifest("listener", { main: "main.js" }), {
      "main.js": `const tasks = [];
      export function activate(spot) {
        spot.log("listening in " + spot.home);
        spot.on("task", (task) => tasks.push(task.title));
        spot.route("GET", "tasks", () => tasks);
      }`,
    });
    const hub = await buildHub({ home: join(root, "hub"), invite: INVITE });
    hubs.push(hub);
    await hub.listen({ port: 0, host: "127.0.0.1" });
    const hubUrl = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
    const desk = await buildDesk({
      home,
      webDist: join(root, "no-screens"),
      hubRetryMs: 100,
      log: (line) => said.push(line),
    });
    desks.push(desk);
    expect(said).toContain(`[listener] listening in ${join(home, "plugin-data", "listener")}`);
    const joined = await desk.inject({
      method: "POST",
      url: "/api/join",
      payload: { hubUrl, invite: INVITE, name: "Ash" },
    });
    const me = joined.json<DeskState>().me?.id ?? "";

    await sendToSelf(desk, me);
    await eventually(async () =>
      expect(await get(desk, "/plugins/listener/api/tasks")).toEqual(["Echo the task"]),
    );
  });

  it("an agent a plugin registers shows in GET /api/agents and runs a task", async () => {
    inHome("echo", manifest("echo", { main: "main.js" }), {
      "main.js": `export function activate(spot) {
        spot.agents.register({
          id: "echo",
          name: "Echo",
          check: async () => ({ ok: true, version: "1.0", reason: null }),
          models: () => ["echo-1"],
          start(options) {
            async function* events() {
              yield { type: "session", id: "echo-session", model: "echo-1" };
              yield { type: "text", text: "Said back." };
              yield {
                type: "turn-end",
                finalText: "Said back.\\nSPOT: done\\nSUMMARY: Echoed it.\\nLINK: https://example.com/echo",
                denied: [],
                costUsd: 0.25,
                error: null,
              };
            }
            return { events: events(), send() {}, stop() {} };
          },
        });
        spot.route("GET", "agents", () => spot.agents.list().map((agent) => agent.id));
      }`,
    });
    const { desk, state } = await joinedDesk();
    const work = join(root, "work");
    mkdirSync(work);

    const agents = await get<AgentInfo[]>(desk, "/api/agents");
    expect(agents.find((agent) => agent.id === "echo")).toEqual({
      id: "echo",
      name: "Echo",
      ok: true,
      version: "1.0",
      reason: null,
      models: ["echo-1"],
    });
    expect(await get(desk, "/plugins/echo/api/agents")).toContain("echo");

    const task = await sendToSelf(desk, state.me?.id ?? "");
    const started = await desk.inject({
      method: "POST",
      url: `/api/tasks/${task.id}/execute`,
      payload: { prompt: task.prompt, folder: work, agent: "echo" },
    });
    expect(started.statusCode, started.body).toBe(200);
    const run = started.json<Run>();
    await eventually(async () =>
      expect(await get<Run>(desk, `/api/runs/${run.id}`)).toMatchObject({
        state: "done",
        agent: "echo",
        summary: "Echoed it.",
        costUsd: 0.25,
      }),
    );

    // Switched off, its agent is gone.
    await desk.inject({ method: "PATCH", url: "/api/plugins/echo", payload: { enabled: false } });
    const after = await get<AgentInfo[]>(desk, "/api/agents");
    expect(after.map((agent) => agent.id)).not.toContain("echo");
  });
});

describe("the example, plugins/tally", () => {
  it("counts the tasks each person sent me and what my runs for them cost", async () => {
    const { desk: ash, state, hubUrl } = await joinedDesk();
    const { desk: bob } = await joinHub(await newDesk(join(root, "bob")), hubUrl, "Bob");
    const me = state.me?.id ?? "";
    const work = join(root, "work");
    mkdirSync(work);

    const added = await ash.inject({
      method: "POST",
      url: "/api/plugins",
      payload: { path: TALLY },
    });
    expect(added.json<PluginInfo>()).toEqual({
      id: "tally",
      name: "Tally",
      version: "0.1.0",
      path: TALLY,
      enabled: true,
      icon: "/plugins/tally/icon.svg",
      view: "/plugins/tally/view/index.html",
      error: null,
    });
    const view = await ash.inject({ url: "/plugins/tally/view/index.html" });
    expect(view.body).toContain('<link rel="stylesheet" href="/spot-tokens.css">');

    const run = await sendToSelf(bob, me, "Run this one");
    const withdrawn = await sendToSelf(bob, me, "Take this one back");
    await bob.inject({ method: "POST", url: `/api/tasks/${withdrawn.id}/withdraw` });
    await eventually(async () =>
      expect((await get<Task>(ash, `/api/tasks/${run.id}`)).id).toBe(run.id),
    );
    const started = await ash.inject({
      method: "POST",
      url: `/api/tasks/${run.id}/execute`,
      payload: { prompt: run.prompt, folder: work, agent: "fake" },
    });
    expect(started.statusCode, started.body).toBe(200);

    type Row = { person: { name: string }; tasks: number; costUsd: number };
    await eventually(async () => {
      const rows = await get<Row[]>(ash, "/plugins/tally/api/totals");
      expect(rows.map((row) => [row.person.name, row.tasks, row.costUsd])).toEqual([
        ["Bob", 1, 0.01],
      ]);
    });
  });
});

describe("a plugin's files", () => {
  it("refuses any path that leaves the plugin's folder", async () => {
    inHome("hello", manifest("hello", { view: "index.html" }), { "index.html": "hello" });
    writeFileSync(join(root, "secret.txt"), "secret");
    symlinkSync(join(root, "secret.txt"), join(home, "plugins", "hello", "link.txt"));
    symlinkSync(root, join(home, "plugins", "hello", "outside"));
    const desk = await newDesk();
    await desk.listen({ port: 0, host: "127.0.0.1" });
    const port = (desk.server.address() as AddressInfo).port;

    expect(await rawGet(port, "/plugins/hello/index.html")).toEqual({ status: 200, body: "hello" });
    for (const path of [
      "/plugins/hello/../../../secret.txt",
      "/plugins/hello/%2e%2e/%2e%2e/%2e%2e/secret.txt",
      "/plugins/hello/..%2f..%2f..%2fsecret.txt",
      "/plugins/hello/link.txt",
      "/plugins/hello/outside/secret.txt",
    ]) {
      const res = await rawGet(port, path);
      expect(res.status, path).toBe(403);
      expect(res.body, path).not.toContain("secret");
    }
  });
});

describe("for a plugin's page", () => {
  it("serves /spot-client.js and the shared design stylesheet, with the dark theme's fonts", async () => {
    const desk = await newDesk();
    const client = await desk.inject({ url: "/spot-client.js" });
    expect(client.statusCode).toBe(200);
    expect(client.headers["content-type"]).toContain("text/javascript");
    expect(client.body).toContain("export const spot");

    const tokens = await desk.inject({ url: "/spot-tokens.css" });
    expect(tokens.statusCode).toBe(200);
    expect(tokens.headers["content-type"]).toContain("text/css");
    expect(tokens.body.endsWith(readFileSync(tokensFile, "utf8"))).toBe(true);
    expect(tokens.body).toContain('font-family: "Space Grotesk Variable";');
    expect(tokens.body).toContain('font-family: "IBM Plex Sans";');
    for (const weight of ["400", "500", "600"]) {
      expect(tokens.body).toContain(
        `font-family: "IBM Plex Sans";\n  font-style: normal;\n  font-display: swap;\n  font-weight: ${weight};`,
      );
    }
    expect(tokens.body).not.toMatch(/Lilita|Nunito/);
    expect(tokens.body).toContain("data:font/woff2;base64,");
  });

  it("the client puts the person's theme on the page, and follows a change", async () => {
    // A page of the desk's own: the theme is in its localStorage (shared with the screens).
    const stored = new Map<string, string>();
    const heard: Array<(event: { key: string | null }) => void> = [];
    const root = { dataset: {} as Record<string, string> };
    const page: Record<string, unknown> = {
      document: { documentElement: root },
      localStorage: { getItem: (key: string) => stored.get(key) ?? null },
      addEventListener: (name: string, fn: (event: { key: string | null }) => void) => {
        if (name === "storage") heard.push(fn);
      },
    };
    const before = Object.fromEntries(
      Object.keys(page).map((name) => [name, Object.getOwnPropertyDescriptor(globalThis, name)]),
    );
    for (const [name, value] of Object.entries(page)) {
      Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
    }
    const change = (theme: string) => {
      stored.set("spot.theme", theme);
      for (const fn of heard) fn({ key: "spot.theme" });
    };
    try {
      await import(`${pathToFileURL(clientFile).href}?theme`);
      expect(root.dataset.theme).toBe("dark");
      change("light");
      expect(root.dataset.theme).toBe("light");
      change("sepia");
      expect(root.dataset.theme).toBe("dark");
    } finally {
      for (const [name, descriptor] of Object.entries(before)) {
        if (descriptor) Object.defineProperty(globalThis, name, descriptor);
        else delete (globalThis as Record<string, unknown>)[name];
      }
    }
  });

  it("the client's methods, its event stream and its faces", async () => {
    const { spot } = (await import(clientFile)) as {
      spot: {
        get(path: string): Promise<unknown>;
        post(path: string, body: unknown): Promise<unknown>;
        on(event: string, fn: (data: unknown) => void): () => void;
        tokens: string;
        face(avatar: { seed: string; colour: string }): string;
      };
    };
    expect(spot.tokens.endsWith("/spot-tokens.css")).toBe(true);

    // The same face as the screens draw, for any seed.
    for (let i = 0; i < 400; i++) {
      const avatar = { seed: `seed ${i} ${"x".repeat(i % 7)}`, colour: "mint" as const };
      expect(spot.face(avatar)).toBe(avatarSvg(avatar));
    }

    const calls: { url: string; method: string; body: unknown }[] = [];
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (url: URL, init: RequestInit) => {
      calls.push({ url: String(url), method: init.method ?? "GET", body: init.body });
      if (String(url).endsWith("/refused")) {
        return Response.json({ error: "No." }, { status: 403 });
      }
      return Response.json({ ok: true });
    }) as typeof fetch;
    try {
      expect(await spot.get("/api/state")).toEqual({ ok: true });
      expect(await spot.post("/api/tasks", { title: "x" })).toEqual({ ok: true });
      await expect(spot.get("/refused")).rejects.toMatchObject({ message: "No.", status: 403 });
      expect(calls.map((call) => [call.method, new URL(call.url).pathname, call.body])).toEqual([
        ["GET", "/api/state", undefined],
        ["POST", "/api/tasks", '{"title":"x"}'],
        ["GET", "/refused", undefined],
      ]);
    } finally {
      globalThis.fetch = realFetch;
    }

    class Stream {
      static made: Stream[] = [];
      closed = false;
      listeners = new Map<string, (event: { data: string }) => void>();
      constructor(readonly url: URL) {
        Stream.made.push(this);
      }
      addEventListener(name: string, fn: (event: { data: string }) => void) {
        this.listeners.set(name, fn);
      }
      close() {
        this.closed = true;
      }
    }
    const realSource = (globalThis as { EventSource?: unknown }).EventSource;
    Object.assign(globalThis, { EventSource: Stream });
    try {
      const heard: unknown[] = [];
      const stop = spot.on("task", (task) => heard.push(task));
      const stream = Stream.made[0];
      expect(stream?.url.pathname).toBe("/api/events");
      stream?.listeners.get("task")?.({ data: '{"id":"t1"}' });
      expect(heard).toEqual([{ id: "t1" }]);
      stop();
      expect(stream?.closed).toBe(true);
    } finally {
      Object.assign(globalThis, { EventSource: realSource });
    }
  });
});

describe("a plugin's own agent sessions", () => {
  // Added in the review (unit S7): a session a plugin started went on after it was switched off.
  const starter = (work: string) =>
    inHome("starter", manifest("starter", { main: "main.js" }), {
      "main.js": `export function activate(spot) {
        const session = spot.agents.start({ agent: "fake", cwd: ${JSON.stringify(work)}, prompt: "Go. [slow]" });
        (async () => { for await (const event of session.events) {} })();
      }`,
    });

  it("are stopped when the plugin is switched off, and when the desk closes", async () => {
    const work = join(root, "work");
    mkdirSync(work, { recursive: true });
    starter(work);
    // Slow enough that its [slow] turn (about 100 s) cannot end on its own during the test.
    const fake = fakeAgent({ delayMs: 50 });
    const build = async () => {
      const desk = await buildDesk({
        home,
        webDist: join(root, "no-screens"),
        hubRetryMs: 100,
        agents: [fake],
      });
      desks.push(desk);
      return desk;
    };

    const desk = await build();
    await eventually(() => expect(fake.running()).toBe(1));
    const off = await desk.inject({
      method: "PATCH",
      url: "/api/plugins/starter",
      payload: { enabled: false },
    });
    expect(off.statusCode).toBe(200);
    await eventually(() => expect(fake.running()).toBe(0));

    await desk.inject({ method: "PATCH", url: "/api/plugins/starter", payload: { enabled: true } });
    await eventually(() => expect(fake.running()).toBe(1));
    await desk.close();
    desks = desks.filter((one) => one !== desk);
    await eventually(() => expect(fake.running()).toBe(0));
  });
});
