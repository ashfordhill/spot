import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import type { ArtifactKindInfo, ExtensionInfo, Settings } from "@spot/core";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildDesk, type DeskOptions } from "../app.ts";

/*
 * Extensions installed by choice (unit S27): what Spot ships is available and not installed; a
 * person installs it, switches it off and on, and removes it, and adds their own from a folder.
 * Each kind of artifact an extension registers comes and goes with it, beside Spot's own. A home
 * kept when extensions were plugins is carried over once. An extension's count, and its own events,
 * heard by its own page alone.
 */

/** The extensions Spot ships, in the repository. */
const SHIPPED = fileURLToPath(new URL("../../../../extensions", import.meta.url));

let root: string;
let home: string;
let desks: FastifyInstance[];

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "spot-install-test-"));
  home = join(root, "desk");
  desks = [];
});

afterEach(async () => {
  for (const desk of desks) await desk.close();
  rmSync(root, { recursive: true, force: true });
});

async function newDesk(more: Partial<DeskOptions> = {}): Promise<FastifyInstance> {
  const desk = await buildDesk({
    home,
    webDist: join(root, "no-screens"),
    hubRetryMs: 100,
    shipped: SHIPPED,
    // A desk with nothing installed, as every desk was before unit S40; a new desk's own start,
    // GitHub, is tested by itself below.
    startWith: [],
    ...more,
  });
  desks.push(desk);
  return desk;
}

async function closeDesk(desk: FastifyInstance): Promise<void> {
  await desk.close();
  desks = desks.filter((one) => one !== desk);
}

const get = async <T>(desk: FastifyInstance, url: string): Promise<T> => {
  const res = await desk.inject({ method: "GET", url });
  expect(res.statusCode, `${url}: ${res.body}`).toBe(200);
  return res.json<T>();
};

const list = (desk: FastifyInstance) => get<ExtensionInfo[]>(desk, "/api/extensions");
const kinds = (desk: FastifyInstance) => get<ArtifactKindInfo[]>(desk, "/api/artifact-kinds");
const kindIds = async (desk: FastifyInstance) => (await kinds(desk)).map((kind) => kind.id);
const brief = (info: ExtensionInfo) => `${info.id}:${info.installed ? "installed" : "available"}`;

const install = (desk: FastifyInstance, payload: object) =>
  desk.inject({ method: "POST", url: "/api/extensions", payload });
const switchTo = (desk: FastifyInstance, id: string, enabled: boolean) =>
  desk.inject({ method: "PATCH", url: `/api/extensions/${id}`, payload: { enabled } });
const remove = (desk: FastifyInstance, id: string) =>
  desk.inject({ method: "DELETE", url: `/api/extensions/${id}` });

/** Writes an extension into `folder`. */
function extension(folder: string, manifest: object, files: Record<string, string> = {}): string {
  mkdirSync(folder, { recursive: true });
  writeFileSync(join(folder, "spot-extension.json"), JSON.stringify(manifest));
  for (const [name, content] of Object.entries(files)) writeFileSync(join(folder, name), content);
  return folder;
}

const manifest = (id: string, more: object = {}) => ({
  id,
  name: id[0]?.toUpperCase() + id.slice(1),
  version: "0.1.0",
  main: "main.js",
  ...more,
});

/** A main that registers one kind of artifact, `deploy`, with an icon and a check. */
const DEPLOY = `
export function activate(spot) {
  spot.artifacts.register({
    id: "deploy",
    label: "Deploy",
    icon: "deploy.svg",
    ask: "link",
    hint: "The deploy's address",
    report: "This Spot asks for a deploy: give its address on a line DEPLOY: <its address>.",
    check: ({ value }) => ({ holds: value.includes("/deploys/") }),
  });
}
`;

describe("where a new desk starts (unit S40: GitHub there from the start, Tally by choice)", () => {
  /** A desk as `pnpm desk` makes it: no `startWith`, so the desk's own. */
  const asMade = () => newDesk({ startWith: undefined });

  it("a home made for the first time has GitHub installed and on, and nothing else", async () => {
    const desk = await asMade();
    expect((await list(desk)).map(brief)).toEqual(["github:installed", "tally:available"]);
    expect((await list(desk))[0]).toMatchObject({
      id: "github",
      installed: true,
      enabled: true,
      error: null,
      view: "/extensions/github/view/index.html",
    });
    expect((await get<Settings>(desk, "/api/settings")).extensions).toEqual([
      { id: "github", enabled: true },
    ]);
    // Its kinds are there beside Spot's own, its page is served.
    expect(await kindIds(desk)).toEqual([
      "file",
      "link",
      "email",
      "github:pr-open",
      "github:pr-merged",
    ]);
    expect((await desk.inject({ url: "/extensions/github/github.svg" })).statusCode).toBe(200);
    expect((await desk.inject({ url: "/extensions/tally/view/index.html" })).statusCode).toBe(404);
  });

  it("is the same after a restart, and Tally is installed by choice", async () => {
    await closeDesk(await asMade());
    const again = await asMade();
    expect((await list(again)).map(brief)).toEqual(["github:installed", "tally:available"]);
    expect((await install(again, { id: "tally" })).statusCode).toBe(200);
    await closeDesk(again);
    const third = await asMade();
    expect((await list(third)).map(brief)).toEqual(["github:installed", "tally:installed"]);
  });

  it("GitHub removed stays removed, and switched off stays off, across restarts", async () => {
    const desk = await asMade();
    expect((await remove(desk, "github")).statusCode).toBe(204);
    await closeDesk(desk);
    const again = await asMade();
    expect((await list(again)).map(brief)).toEqual(["github:available", "tally:available"]);
    expect(await kindIds(again)).toEqual(["file", "link", "email"]);
    // Installed again and switched off: off it stays.
    expect((await install(again, { id: "github" })).statusCode).toBe(200);
    expect((await switchTo(again, "github", false)).statusCode).toBe(200);
    await closeDesk(again);
    const third = await asMade();
    expect((await list(third))[0]).toMatchObject({ id: "github", installed: true, enabled: false });
  });

  it("a desk that exists already keeps what it has: nothing is added to it", async () => {
    // A desk of an earlier unit, with nothing installed.
    await closeDesk(await newDesk());
    const again = await asMade();
    expect((await list(again)).map(brief)).toEqual(["github:available", "tally:available"]);
  });

  it("starts with those Spot ships whose manifest says onByDefault, and no other: Spot names none itself", async () => {
    const ships = join(root, "own-shipped");
    for (const [id, on] of [
      ["alpha", true],
      ["beta", false],
      ["gamma", undefined],
    ] as const) {
      mkdirSync(join(ships, id), { recursive: true });
      const manifest = {
        id,
        name: id,
        version: "1.0.0",
        ...(on === undefined ? {} : { onByDefault: on }),
      };
      writeFileSync(join(ships, id, "spot-extension.json"), JSON.stringify(manifest));
    }
    const desk = await newDesk({ startWith: undefined, shipped: ships });
    expect((await list(desk)).map(brief)).toEqual([
      "alpha:installed",
      "beta:available",
      "gamma:available",
    ]);
    expect((await get<Settings>(desk, "/api/settings")).extensions).toEqual([
      { id: "alpha", enabled: true },
    ]);
    // The repository's own: GitHub says it of itself, Tally does not.
    const github = JSON.parse(readFileSync(join(SHIPPED, "github", "spot-extension.json"), "utf8"));
    const tally = JSON.parse(readFileSync(join(SHIPPED, "tally", "spot-extension.json"), "utf8"));
    expect([github.onByDefault, tally.onByDefault]).toEqual([true, undefined]);
  });

  it("starts with none of those Spot does not ship in its folder", async () => {
    const empty = join(root, "nothing-shipped");
    mkdirSync(empty);
    const desk = await newDesk({ startWith: undefined, shipped: empty });
    expect(await list(desk)).toEqual([]);
    expect((await get<Settings>(desk, "/api/settings")).extensions).toEqual([]);
  });
});

describe("what Spot ships, installed by choice", () => {
  it("a desk with none installed: Spot's own three kinds, and what Spot ships available", async () => {
    const desk = await newDesk();
    expect((await list(desk)).map(brief)).toEqual(["github:available", "tally:available"]);
    const github = (await list(desk))[0];
    expect(github).toMatchObject({
      name: "GitHub",
      description: expect.stringContaining("Pull requests"),
      shipped: true,
      installed: false,
      enabled: false,
      icon: null,
      view: null,
      error: null,
      adds: { kinds: 0, agents: 0, routes: 0 },
    });
    // Nothing of one not installed is served.
    expect((await desk.inject({ url: "/extensions/github/github.svg" })).statusCode).toBe(404);
    expect(await kinds(desk)).toEqual([
      {
        id: "file",
        label: "File",
        icon: "/extensions/spot/file.svg",
        hue: 262,
        ask: "file",
        hint: "A file that shows the work",
        from: "spot",
      },
      {
        id: "link",
        label: "Link",
        icon: "/extensions/spot/link.svg",
        hue: 195,
        ask: "link",
        hint: "A link that shows the work",
        from: "spot",
      },
      {
        id: "email",
        label: "Email",
        icon: "/extensions/spot/email.svg",
        hue: 75,
        ask: "text",
        hint: "Sent to",
        from: "spot",
      },
    ]);
    const icon = await desk.inject({ url: "/extensions/spot/file.svg" });
    expect(icon.statusCode).toBe(200);
    expect(icon.headers["content-type"]).toBe("image/svg+xml");
    // Spot's own part is no extension a person installs.
    expect((await install(desk, { id: "spot" })).statusCode).toBe(404);
  });

  it("installing loads it at once: GitHub's two kinds, its page and its routes; again is 409, one Spot does not ship 404", async () => {
    const desk = await newDesk();
    const res = await install(desk, { id: "github" });
    expect(res.statusCode, res.body).toBe(200);
    // Its page and the routes the page uses (units S28; S29: reply, resolve, mentionable).
    expect(res.json<ExtensionInfo>()).toMatchObject({
      id: "github",
      shipped: true,
      installed: true,
      enabled: true,
      icon: "/extensions/github/github.svg",
      view: "/extensions/github/view/index.html",
      error: null,
      adds: { kinds: 2, agents: 0, routes: 17 },
    });
    expect((await kinds(desk)).slice(3)).toEqual([
      {
        id: "github:pr-open",
        label: "Pull request · open",
        icon: "/extensions/github/github.svg",
        hue: 150,
        ask: "link",
        hint: "The pull request's address",
        from: "github",
      },
      {
        id: "github:pr-merged",
        label: "Pull request · merged",
        icon: "/extensions/github/github.svg",
        hue: 310,
        ask: "link",
        hint: "The pull request's address",
        from: "github",
      },
    ]);
    expect((await list(desk)).map(brief)).toEqual(["github:installed", "tally:available"]);
    expect((await get<Settings>(desk, "/api/settings")).extensions).toEqual([
      { id: "github", enabled: true },
    ]);
    expect((await install(desk, { id: "github" })).statusCode).toBe(409);
    expect((await install(desk, { id: "gitlab" })).statusCode).toBe(404);
    expect((await install(desk, {})).statusCode).toBe(400);
    expect((await install(desk, { id: "github", path: "/x" })).statusCode).toBe(400);
  });

  it("switched off its kinds go, on again they are back; it stays as it was when the desk starts again", async () => {
    let desk = await newDesk();
    await install(desk, { id: "github" });
    expect((await switchTo(desk, "github", false)).json<ExtensionInfo>()).toMatchObject({
      installed: true,
      enabled: false,
      adds: { kinds: 0 },
      // What it added while on, kept so Settings can say it while it is off (unit S37).
      wouldAdd: { kinds: 2, agents: 0, routes: 17 },
    });
    expect(await kindIds(desk)).toEqual(["file", "link", "email"]);
    await switchTo(desk, "github", true);
    expect(await kindIds(desk)).toEqual([
      "file",
      "link",
      "email",
      "github:pr-open",
      "github:pr-merged",
    ]);
    await closeDesk(desk);
    desk = await newDesk();
    expect((await list(desk)).map(brief)).toEqual(["github:installed", "tally:available"]);
    expect(await kindIds(desk)).toContain("github:pr-merged");
    // Off when the desk starts: it is not started to learn what it would add (unit S37).
    await switchTo(desk, "github", false);
    await closeDesk(desk);
    desk = await newDesk();
    const [github] = await list(desk);
    expect(github).toMatchObject({ enabled: false, adds: { kinds: 0 }, wouldAdd: null });
    expect(await kindIds(desk)).toEqual(["file", "link", "email"]);
    await closeDesk(desk);
  });

  it("removing one Spot ships puts it back under Available and keeps its data folder", async () => {
    const desk = await newDesk();
    await install(desk, { id: "github" });
    const data = join(home, "extension-data", "github");
    writeFileSync(join(data, "kept"), "yes");
    expect((await remove(desk, "github")).statusCode).toBe(204);
    expect((await list(desk)).map(brief)).toEqual(["github:available", "tally:available"]);
    expect(await kindIds(desk)).toEqual(["file", "link", "email"]);
    expect(readFileSync(join(data, "kept"), "utf8")).toBe("yes");
    expect((await get<Settings>(desk, "/api/settings")).extensions).toEqual([]);
    expect((await remove(desk, "github")).statusCode).toBe(404);
    // Installed again, it finds its data where it left it.
    await install(desk, { id: "github" });
    expect(existsSync(join(data, "kept"))).toBe(true);
  });

  it("one added from a folder: its kinds named <id>:<kind>; removed, it is gone, not available", async () => {
    const folder = extension(join(root, "mine", "deploys"), manifest("deploys"), {
      "main.js": DEPLOY,
      "deploy.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
    });
    const desk = await newDesk();
    const added = await install(desk, { path: folder });
    expect(added.statusCode, added.body).toBe(200);
    expect(added.json<ExtensionInfo>()).toMatchObject({
      id: "deploys",
      shipped: false,
      installed: true,
      adds: { kinds: 1 },
    });
    expect((await kinds(desk)).at(-1)).toEqual({
      id: "deploys:deploy",
      label: "Deploy",
      icon: "/extensions/deploys/deploy.svg",
      hue: null,
      ask: "link",
      hint: "The deploy's address",
      from: "deploys",
    });
    expect((await install(desk, { path: folder })).statusCode).toBe(409);
    expect((await install(desk, { path: "deploys" })).statusCode).toBe(400);
    await remove(desk, "deploys");
    expect((await list(desk)).map(brief)).toEqual(["github:available", "tally:available"]);
    expect(await kindIds(desk)).toEqual(["file", "link", "email"]);
  });

  it("follows Settings.extensions patched with an id", async () => {
    const desk = await newDesk();
    const patched = await desk.inject({
      method: "PATCH",
      url: "/api/settings",
      payload: { extensions: [{ id: "tally", enabled: true }] },
    });
    expect(patched.statusCode, patched.body).toBe(200);
    expect((await list(desk)).map(brief)).toEqual(["tally:installed", "github:available"]);
  });
});

describe("the registry, through extensions (unit S27)", () => {
  it("an extension that registers a kind already there fails, and adds nothing; its remover takes one away", async () => {
    const twice = `export function activate(spot) {
      const kind = { id: "same", label: "Same", ask: "text", hint: "", report: "Say SAME: <words>." };
      spot.artifacts.register(kind);
      spot.artifacts.register(kind);
    }`;
    const gone = `export function activate(spot) {
      const off = spot.artifacts.register({ id: "brief", label: "Brief", ask: "text", hint: "", report: "Say BRIEF: <words>." });
      off();
      spot.artifacts.register({ id: "kept", label: "Kept", ask: "text", hint: "", report: "Say KEPT: <words>." });
    }`;
    extension(join(root, "x", "twice"), manifest("twice"), { "main.js": twice });
    extension(join(root, "x", "gone"), manifest("gone"), { "main.js": gone });
    const desk = await newDesk();
    expect((await install(desk, { path: join(root, "x", "twice") })).json()).toMatchObject({
      error: "spot.artifacts.register: twice:same is registered already.",
      adds: { kinds: 0 },
    });
    await install(desk, { path: join(root, "x", "gone") });
    expect(await kindIds(desk)).toEqual(["file", "link", "email", "gone:kept"]);
  });

  it("a kind that is not one is refused, saying why", async () => {
    const bad = `export function activate(spot) {
      spot.artifacts.register({ id: "Bad Id", label: "Bad", ask: "link", hint: "", report: "x" });
    }`;
    extension(join(root, "x", "bad"), manifest("bad"), { "main.js": bad });
    const desk = await newDesk();
    expect((await install(desk, { path: join(root, "x", "bad") })).json()).toMatchObject({
      error: "spot.artifacts.register: id is lowercase letters, digits and dashes.",
    });
  });

  it("a kind's hue (unit S38) is in the list and the event, null when left out; a colour by hex is refused", async () => {
    const watcher = `const seen = [];
      export function activate(spot) {
        spot.on("artifact-kinds", (list) => seen.push(list.map((kind) => [kind.id, kind.hue])));
        spot.route("GET", "seen", () => seen);
      }`;
    const hued = `export function activate(spot) {
      spot.artifacts.register({ id: "warm", label: "Warm", hue: 40, ask: "text", hint: "", report: "Say WARM: <words>." });
      spot.artifacts.register({ id: "plain", label: "Plain", ask: "text", hint: "", report: "Say PLAIN: <words>." });
    }`;
    const hex = `export function activate(spot) {
      spot.artifacts.register({ id: "lime", label: "Lime", hue: "#9f0", ask: "text", hint: "", report: "Say LIME: <words>." });
    }`;
    extension(join(root, "x", "watcher"), manifest("watcher"), { "main.js": watcher });
    extension(join(root, "x", "hued"), manifest("hued"), { "main.js": hued });
    extension(join(root, "x", "hex"), manifest("hex"), { "main.js": hex });
    const desk = await newDesk();
    await install(desk, { path: join(root, "x", "watcher") });
    await install(desk, { path: join(root, "x", "hued") });
    expect((await install(desk, { path: join(root, "x", "hex") })).json()).toMatchObject({
      error: "spot.artifacts.register: hue is a number from 0 to 360, or left out.",
      adds: { kinds: 0 },
    });
    const listed = await kinds(desk);
    expect(listed.map((kind) => [kind.id, kind.hue])).toEqual([
      ["file", 262],
      ["link", 195],
      ["email", 75],
      ["hued:warm", 40],
      ["hued:plain", null],
    ]);
    const seen = await get<[string, number | null][][]>(desk, "/extensions/watcher/api/seen");
    expect(seen.at(-1)).toEqual(listed.map((kind) => [kind.id, kind.hue]));
  });

  it("the desk tells the screens when the kinds change", async () => {
    const watcher = `const seen = [];
      export function activate(spot) {
        spot.on("artifact-kinds", (list) => seen.push(list.map((kind) => kind.id).join(",")));
        spot.route("GET", "seen", () => seen);
      }`;
    extension(join(root, "x", "watcher"), manifest("watcher"), { "main.js": watcher });
    const desk = await newDesk();
    await install(desk, { path: join(root, "x", "watcher") });
    await install(desk, { id: "github" });
    await switchTo(desk, "github", false);
    expect(await get(desk, "/extensions/watcher/api/seen")).toEqual([
      "file,link,email,github:pr-open",
      "file,link,email,github:pr-open,github:pr-merged",
      "file,link,email,github:pr-open",
      "file,link,email",
    ]);
  });
});

describe("a home kept when extensions were plugins", () => {
  it("is carried over once: the two folders, and Settings.plugins as Settings.extensions", async () => {
    // A desk of an earlier unit: its database, its plugins folder and its plugins' data.
    await closeDesk(await newDesk());
    extension(join(home, "plugins", "hello"), manifest("hello", { main: undefined }));
    mkdirSync(join(home, "plugin-data", "hello"), { recursive: true });
    writeFileSync(join(home, "plugin-data", "hello", "notes"), "kept");
    const mine = extension(join(root, "mine", "deploys"), manifest("deploys"), {
      "main.js": DEPLOY,
    });
    const old = [
      { path: join(home, "plugins", "hello"), enabled: false },
      // The repository's old plugins/tally, which is gone: Spot ships Tally now.
      { path: join(root, "repo", "plugins", "tally"), enabled: true },
      { path: mine, enabled: true },
      { path: join(root, "nowhere", "lost"), enabled: true },
    ];
    const db = new DatabaseSync(join(home, "desk.db"));
    db.prepare("INSERT INTO settings (key, value) VALUES ('plugins', ?)").run(JSON.stringify(old));
    db.close();

    const lines: string[] = [];
    let desk = await newDesk({ log: (line) => lines.push(line) });
    expect(existsSync(join(home, "plugins"))).toBe(false);
    expect(existsSync(join(home, "plugin-data"))).toBe(false);
    expect(readFileSync(join(home, "extension-data", "hello", "notes"), "utf8")).toBe("kept");
    expect((await get<Settings>(desk, "/api/settings")).extensions).toEqual([
      { path: join(home, "extensions", "hello"), enabled: false },
      { id: "tally", enabled: true },
      { path: mine, enabled: true },
      { path: join(root, "nowhere", "lost"), enabled: true },
    ]);
    const listed = await list(desk);
    expect(listed.map((info) => [info.id, info.installed, info.enabled])).toEqual([
      ["hello", true, false],
      ["tally", true, true],
      ["deploys", true, true],
      ["lost", true, true],
      ["github", false, false],
    ]);
    expect(lines.filter((line) => line.startsWith("Carried"))).toHaveLength(3);

    // Once: the old names are not looked at again.
    await closeDesk(desk);
    mkdirSync(join(home, "plugins", "again"), { recursive: true });
    lines.length = 0;
    desk = await newDesk({ log: (line) => lines.push(line) });
    expect(existsSync(join(home, "plugins", "again"))).toBe(true);
    expect(lines.filter((line) => line.startsWith("Carried"))).toEqual([]);
    expect((await list(desk)).map((info) => info.id)).not.toContain("again");
  });
});

describe("an extension's count and its own events (unit S27)", () => {
  const TALKER = `
export function activate(spot) {
  spot.route("POST", "say", (request) => {
    spot.emit("said", request.body);
    return {};
  });
  spot.route("POST", "count", (request) => {
    spot.badge(request.body.n);
    return {};
  });
}
`;

  it("spot.badge sets its count; 0 takes it away; one that is not a count is refused", async () => {
    extension(join(root, "x", "talker"), manifest("talker"), { "main.js": TALKER });
    const desk = await newDesk();
    await install(desk, { path: join(root, "x", "talker") });
    const count = (n: unknown) =>
      desk.inject({ method: "POST", url: "/extensions/talker/api/count", payload: { n } });
    const badge = async () => (await list(desk)).find((info) => info.id === "talker")?.badge;
    expect(await badge()).toBe(0);
    await count(4);
    expect(await badge()).toBe(4);
    await count(0);
    expect(await badge()).toBe(0);
    expect((await count(-1)).statusCode).toBe(500);
    await count(2);
    await switchTo(desk, "talker", false);
    expect(await badge()).toBe(0);
  });

  it("spot.emit is heard by its own page alone: not by another's, nor on the desk's stream", async () => {
    extension(join(root, "x", "talker"), manifest("talker"), { "main.js": TALKER });
    extension(join(root, "x", "other"), manifest("other", { main: undefined }));
    const desk = await newDesk();
    await install(desk, { path: join(root, "x", "talker") });
    await install(desk, { path: join(root, "x", "other") });
    await desk.listen({ port: 0, host: "127.0.0.1" });
    const port = (desk.server.address() as AddressInfo).port;
    const page = (id: string) => `http://127.0.0.1:${port}/extensions/${id}/view/index.html`;

    expect((await stream(port, "/extensions/talker/events", page("other"))).status).toBe(403);
    expect((await stream(port, "/extensions/talker/events", null)).status).toBe(403);
    expect((await stream(port, "/extensions/nobody/events", page("nobody"))).status).toBe(404);

    const own = await stream(port, "/extensions/talker/events", page("talker"));
    const desks = await stream(port, "/api/events", null);
    expect(own.status).toBe(200);
    await desk.inject({ method: "POST", url: "/extensions/talker/api/say", payload: { hi: 1 } });
    await until(() => own.body().includes("event: talker:said"));
    expect(own.body()).toContain('event: talker:said\ndata: {"hi":1}');
    expect(desks.body()).not.toContain("talker:said");
    own.close();
    desks.close();
  });
});

/** Opens an event stream with this referer; its status, what it has said so far, and a close. */
function stream(
  port: number,
  path: string,
  referer: string | null,
): Promise<{ status: number; body: () => string; close: () => void }> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = referer ? { referer } : {};
    const req = request({ host: "127.0.0.1", port, path, method: "GET", headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        body += chunk;
      });
      res.on("error", () => {});
      resolve({ status: res.statusCode ?? 0, body: () => body, close: () => req.destroy() });
    });
    req.on("error", reject);
    req.end();
  });
}

async function until(done: () => boolean, ms = 3000): Promise<void> {
  const end = Date.now() + ms;
  while (!done()) {
    if (Date.now() > end) throw new Error("It did not happen in time.");
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
