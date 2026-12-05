import { randomBytes, randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  defaultAvatar,
  type FileRef,
  type JoinResult,
  type Person,
  type Receipt,
  type Task,
} from "@spot/core";
import type { FastifyInstance } from "fastify";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildHub, MAX_FILE_BYTES, readInvite } from "./app.ts";

const INVITE = "spot-test-invite";
let home: string;
let hub: FastifyInstance;

beforeEach(async () => {
  home = mkdtempSync(join(tmpdir(), "spot-hub-test-"));
  hub = await buildHub({ home, invite: INVITE });
});

afterEach(async () => {
  await hub.close();
  rmSync(home, { recursive: true, force: true });
});

type Method = "GET" | "POST" | "PATCH" | "PUT";
type Who = { token: string; person: Person };

async function joinHub(name: string): Promise<Who> {
  const res = await hub.inject({ method: "POST", url: "/join", payload: { invite: INVITE, name } });
  expect(res.statusCode).toBe(200);
  return res.json<JoinResult>();
}

function call(who: Who | null, method: Method, url: string, payload?: object) {
  const headers = who ? { authorization: `Bearer ${who.token}` } : {};
  return hub.inject({ method, url, headers, ...(payload ? { payload } : {}) });
}

async function upload(who: Who, name: string, bytes: Buffer, type = "application/octet-stream") {
  const res = await hub.inject({
    method: "POST",
    url: `/files?name=${encodeURIComponent(name)}`,
    headers: { authorization: `Bearer ${who.token}`, "content-type": type },
    payload: bytes,
  });
  expect(res.statusCode).toBe(200);
  return res.json<FileRef>();
}

const taskBody = (to: Who, more: object = {}) => ({
  to: to.person.id,
  title: "Add rate limits to the feed API",
  prompt: "Use the limiter in the gateway package.",
  done: {
    text: "Every /feed route answers 429 past 60 calls a minute.",
    proofs: ["github:pr-open"],
  },
  fileIds: [],
  ...more,
});

async function send(from: Who, to: Who, more: object = {}): Promise<Task> {
  const res = await call(from, "POST", "/tasks", taskBody(to, more));
  expect(res.statusCode).toBe(200);
  return res.json<Task>();
}

/** An artifact that holds (unit S22): a finish as done needs one. */
const LINK = { kind: "link", value: "https://shop.example.test/preview/1", ok: true } as const;

/** What a desk hands back by hand (unit S27): an artifact it checked, of its own kind. */
const linkOf = (value: string, ok = true) => ({
  kind: "link",
  value,
  ok,
  ask: "link" as const,
  label: "Link",
  checked: true,
});
const fileOf = (value: string) => ({
  kind: "file",
  value,
  ok: true,
  ask: "file" as const,
  label: "File",
  checked: true,
});

/** Expects `{ error: string }` with the status. */
function expectError(res: { statusCode: number; json: () => unknown }, status: number) {
  expect(res.statusCode).toBe(status);
  expect(res.json()).toEqual({ error: expect.any(String) });
}

describe("join", () => {
  it("lets a person in with the invite and gives a token", async () => {
    const res = await hub.inject({
      method: "POST",
      url: "/join",
      payload: { invite: INVITE, name: "  BobBobber  " },
    });
    expect(res.statusCode).toBe(200);
    const { token, person } = res.json<JoinResult>();
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(person).toMatchObject({ name: "BobBobber", avatar: defaultAvatar("BobBobber") });
    const me = await call({ token, person }, "GET", "/me");
    expect(me.json()).toEqual(person);
  });

  it("keeps the avatar a person chose", async () => {
    const avatar = { seed: "dice-42", colour: "mint" };
    const res = await hub.inject({
      method: "POST",
      url: "/join",
      payload: { invite: INVITE, name: "Lady Allady", avatar },
    });
    expect(res.json<JoinResult>().person.avatar).toEqual(avatar);
  });

  it("refuses a wrong invite with 403", async () => {
    const res = await hub.inject({
      method: "POST",
      url: "/join",
      payload: { invite: "not-it", name: "BobBobber" },
    });
    expectError(res, 403);
  });

  it("refuses a name that is taken in another case with 409", async () => {
    await joinHub("BobBobber");
    const res = await hub.inject({
      method: "POST",
      url: "/join",
      payload: { invite: INVITE, name: "bobBOBBER" },
    });
    expectError(res, 409);
  });

  it("refuses a name that is empty or longer than 24 with 400", async () => {
    for (const name of ["   ", "x".repeat(25)]) {
      const res = await hub.inject({
        method: "POST",
        url: "/join",
        payload: { invite: INVITE, name },
      });
      expectError(res, 400);
    }
  });

  it("lets a person change their name and face, but not to a name that is taken", async () => {
    const bob = await joinHub("BobBobber");
    await joinHub("Keymaster99");
    expectError(await call(bob, "PATCH", "/me", { name: "KEYMASTER99" }), 409);
    const res = await call(bob, "PATCH", "/me", {
      name: "bobbobber",
      avatar: { seed: "new", colour: "sky" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ name: "bobbobber", avatar: { seed: "new", colour: "sky" } });
    const people = (await call(bob, "GET", "/people")).json<Person[]>();
    expect(people.map((p) => p.name)).toEqual(["bobbobber", "Keymaster99"]);
  });

  it("keeps a face's kind, a robot ninja or a person, and refuses any other (unit S38)", async () => {
    const ash = await joinHub("Ash");
    // A face drawn for the name has no kind: it is a person.
    expect(ash.person.avatar).toEqual(defaultAvatar("Ash"));
    expect(ash.person.avatar.kind).toBeUndefined();
    const robot = { seed: "Ash", colour: "yellow", kind: "robot" };
    const res = await call(ash, "PATCH", "/me", { avatar: robot });
    expect(res.statusCode).toBe(200);
    expect(res.json<Person>().avatar).toEqual(robot);
    const people = (await call(ash, "GET", "/people")).json<Person[]>();
    expect(people.find((p) => p.id === ash.person.id)?.avatar).toEqual(robot);
    // Kept in the hub's store: a hub started again on the same home still has it.
    await hub.close();
    hub = await buildHub({ home, invite: INVITE });
    expect((await call(ash, "GET", "/me")).json<Person>().avatar).toEqual(robot);
    // Back to a person; a kind that is neither is refused, and the face stays as it was.
    const person = { ...robot, kind: "person" };
    expect((await call(ash, "PATCH", "/me", { avatar: person })).json<Person>().avatar).toEqual(
      person,
    );
    expectError(await call(ash, "PATCH", "/me", { avatar: { ...robot, kind: "ninja" } }), 400);
    expect((await call(ash, "GET", "/me")).json<Person>().avatar).toEqual(person);
    // A person may join as a robot.
    const joined = await hub.inject({
      method: "POST",
      url: "/join",
      payload: {
        invite: INVITE,
        name: "Bob",
        avatar: { seed: "b", colour: "lilac", kind: "robot" },
      },
    });
    expect(joined.json<JoinResult>().person.avatar.kind).toBe("robot");
    expectError(
      await hub.inject({
        method: "POST",
        url: "/join",
        payload: { invite: INVITE, name: "Mo", avatar: { seed: "m", colour: "mint", kind: "" } },
      }),
      400,
    );
  });
});

describe("tokens", () => {
  it("answers 401 without a token or with a wrong one", async () => {
    const bob = await joinHub("BobBobber");
    expectError(await call(null, "GET", "/me"), 401);
    expectError(await call(null, "GET", "/tasks"), 401);
    expectError(await call(null, "GET", "/events"), 401);
    expectError(await call({ ...bob, token: "0".repeat(64) }, "GET", "/me"), 401);
    const res = await hub.inject({
      method: "POST",
      url: "/files?name=a.txt",
      headers: { "content-type": "text/plain" },
      payload: "hello",
    });
    expectError(res, 401);
  });
});

describe("send", () => {
  let bob: Who;
  let lady: Who;
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
  });

  it("sends a task that both people can read", async () => {
    const task = await send(bob, lady);
    expect(task).toMatchObject({
      from: bob.person.id,
      to: lady.person.id,
      status: "waiting",
      needs: null,
      runPrompt: null,
      result: null,
      costUsd: null,
    });
    expect((await call(lady, "GET", `/tasks/${task.id}`)).json()).toEqual(task);
    expect((await call(lady, "GET", "/tasks")).json()).toEqual([task]);
    expect((await call(bob, "GET", "/tasks")).json()).toEqual([task]);
  });

  it("lists my tasks newest first, sent and received", async () => {
    const first = await send(bob, lady);
    const second = await send(lady, bob);
    const third = await send(bob, bob);
    const ids = (await call(bob, "GET", "/tasks")).json<Task[]>().map((t) => t.id);
    expect(ids).toEqual([third.id, second.id, first.id]);
  });

  it("answers 400 without a title", async () => {
    const { title: _, ...body } = taskBody(lady);
    expectError(await call(bob, "POST", "/tasks", body), 400);
    expectError(await call(bob, "POST", "/tasks", taskBody(lady, { title: "  " })), 400);
  });

  it("answers 400 for an empty Definition of Done", async () => {
    for (const text of ["", "   "]) {
      const body = taskBody(lady, { done: { text, proofs: [] } });
      expectError(await call(bob, "POST", "/tasks", body), 400);
    }
  });

  it("answers 400 for a receiver who is not on the hub", async () => {
    const body = { ...taskBody(lady), to: randomUUID() };
    expectError(await call(bob, "POST", "/tasks", body), 400);
  });

  it("answers 400 for a file the sender did not upload", async () => {
    const hers = await upload(lady, "hers.txt", Buffer.from("hers"));
    expectError(await call(bob, "POST", "/tasks", taskBody(lady, { fileIds: [hers.id] })), 400);
    const unknown = taskBody(lady, { fileIds: [randomUUID()] });
    expectError(await call(bob, "POST", "/tasks", unknown), 400);
    expect((await call(bob, "GET", "/tasks")).json()).toEqual([]);
  });
});

describe("the life of a task", () => {
  it("send, reject, revise, start, progress, finish done", async () => {
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const sent = await send(bob, lady);
    const url = `/tasks/${sent.id}`;

    const rejected = await call(lady, "POST", `${url}/reject`, { reason: " Wrong repository. " });
    expect(rejected.json()).toMatchObject({ status: "rejected" });

    const revised = await call(bob, "POST", `${url}/revise`, {
      title: "Add rate limits to the feed service",
      prompt: "In feed-service, not feed-api.",
      done: { text: "Every /feed route answers 429.", proofs: ["github:pr-open", "link"] },
      fileIds: [],
    });
    expect(revised.json()).toMatchObject({
      status: "waiting",
      title: "Add rate limits to the feed service",
      done: { proofs: ["github:pr-open", "link"] },
    });

    const started = await call(lady, "POST", `${url}/start`, { runPrompt: "Edited by Lady." });
    expect(started.json()).toMatchObject({ status: "running", runPrompt: "Edited by Lady." });

    const progressed = await call(lady, "POST", `${url}/progress`, {
      needs: "input",
      costUsd: 0.12,
    });
    expect(progressed.json()).toMatchObject({ status: "running", needs: "input", costUsd: 0.12 });
    // Waiting for its maker's own look at the files the agent made (unit S31): still running.
    const looking = await call(lady, "POST", `${url}/progress`, { needs: "look", costUsd: 0.12 });
    expect(looking.json()).toMatchObject({ status: "running", needs: "look" });

    const proofs = [
      { kind: "github:pr-open", value: "https://github.com/acme/feed/pull/12", ok: true },
      { kind: "link", value: "https://ci.example.com/9", ok: true },
    ];
    const usage = { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 };
    const finished = await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      summary: "Added the limiter and its tests.",
      proofs,
      costUsd: 0.84,
      model: "opus-5-5",
      usage,
      agent: "Claude Code",
      startedAt: "2026-12-03T13:51:00.000Z",
      endedAt: "2026-12-03T14:05:00.000Z",
    });
    expect(finished.statusCode).toBe(200);

    const task = (await call(bob, "GET", url)).json<Task>();
    expect(task).toEqual(finished.json());
    expect(task).toMatchObject({
      status: "done",
      needs: null,
      costUsd: 0.84,
      result: {
        summary: "Added the limiter and its tests.",
        proofs,
        costUsd: 0.84,
        model: "opus-5-5",
        usage,
        agent: "Claude Code",
        startedAt: "2026-12-03T13:51:00.000Z",
        endedAt: "2026-12-03T14:05:00.000Z",
        note: "",
      },
    });
    expect(task.events.map(({ kind, by, text }) => ({ kind, by, text }))).toEqual([
      { kind: "sent", by: bob.person.id, text: "" },
      { kind: "rejected", by: lady.person.id, text: "Wrong repository." },
      { kind: "revised", by: bob.person.id, text: "" },
      { kind: "started", by: lady.person.id, text: "" },
      { kind: "done", by: lady.person.id, text: "" },
    ]);
    for (const event of task.events) expect(Date.parse(event.at)).not.toBeNaN();
  });

  it("withdraw, and a failed run that is started again then stopped", async () => {
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const one = await send(bob, lady);
    expect((await call(bob, "POST", `/tasks/${one.id}/withdraw`)).json()).toMatchObject({
      status: "withdrawn",
    });

    const two = await send(bob, lady);
    const url = `/tasks/${two.id}`;
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    const failed = await call(lady, "POST", `${url}/finish`, {
      outcome: "failed",
      summary: "The tests would not run.",
      costUsd: 0.03,
      usage: { workMs: 9_000, turns: 1, tokensIn: 1200, tokensOut: 300 },
      agent: "Demo agent",
    });
    // A failed run has a result too: no summary (the reason is the event's), the numbers.
    expect(failed.json()).toMatchObject({
      status: "failed",
      result: {
        summary: "",
        proofs: [],
        costUsd: 0.03,
        usage: { workMs: 9_000, turns: 1, tokensIn: 1200, tokensOut: 300 },
        agent: "Demo agent",
        note: "",
      },
    });
    await call(lady, "POST", `${url}/start`, { runPrompt: "Try again." });
    const stopped = (
      await call(lady, "POST", `${url}/finish`, { outcome: "stopped" })
    ).json<Task>();
    expect(stopped.status).toBe("stopped");
    // Left out, the numbers are none and the times are the last start and the finish.
    const restarted = stopped.events.findLast((e) => e.kind === "started")?.at;
    expect(stopped.result).toEqual({
      summary: "",
      proofs: [],
      costUsd: null,
      model: null,
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      agent: "",
      startedAt: restarted,
      endedAt: stopped.updatedAt,
      note: "",
      inputs: [],
      inputsCut: false,
      byHand: false,
    });
    expect(stopped.events.map((e) => e.kind)).toEqual([
      "sent",
      "started",
      "failed",
      "started",
      "stopped",
    ]);
    expect(stopped.events[2]?.text).toBe("The tests would not run.");
  });
});

describe("forbidden moves", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  let task: Task;
  let url: string;
  const revision = {
    title: "Another title",
    prompt: "",
    done: { text: "Done.", proofs: [] },
    fileIds: [],
  };
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
    task = await send(bob, lady);
    url = `/tasks/${task.id}`;
  });

  it("the sender cannot make the receiver's moves", async () => {
    expectError(await call(bob, "POST", `${url}/start`, { runPrompt: "x" }), 403);
    expectError(await call(bob, "POST", `${url}/reject`, { reason: "no" }), 403);
    await call(lady, "POST", `${url}/start`, { runPrompt: "x" });
    expectError(await call(bob, "POST", `${url}/progress`, { needs: null, costUsd: null }), 403);
    expectError(await call(bob, "POST", `${url}/finish`, { outcome: "done", proofs: [LINK] }), 403);
  });

  it("the receiver cannot make the sender's moves", async () => {
    expectError(await call(lady, "POST", `${url}/revise`, revision), 403);
    expectError(await call(lady, "POST", `${url}/withdraw`), 403);
  });

  it("a move from the wrong status is refused", async () => {
    expectError(await call(lady, "POST", `${url}/progress`, { needs: "input", costUsd: 1 }), 403);
    expectError(
      await call(lady, "POST", `${url}/finish`, { outcome: "done", proofs: [LINK] }),
      403,
    );
    await call(lady, "POST", `${url}/start`, { runPrompt: "x" });
    expectError(await call(bob, "POST", `${url}/revise`, revision), 403);
    expectError(await call(bob, "POST", `${url}/withdraw`), 403);
    expectError(await call(lady, "POST", `${url}/reject`, { reason: "no" }), 403);
    expectError(await call(lady, "POST", `${url}/start`, { runPrompt: "x" }), 403);
    await call(lady, "POST", `${url}/finish`, { outcome: "done", proofs: [LINK] });
    expectError(await call(lady, "POST", `${url}/start`, { runPrompt: "x" }), 403);
    expectError(await call(lady, "POST", `${url}/reject`, { reason: "no" }), 403);
    expect((await call(bob, "GET", url)).json()).toMatchObject({ status: "done" });
  });

  it("a third person gets 404 on the task, whatever they try", async () => {
    expectError(await call(key, "GET", url), 404);
    expectError(await call(key, "POST", `${url}/start`, { runPrompt: "x" }), 404);
    expectError(await call(key, "POST", `${url}/reject`, { reason: "no" }), 404);
    expectError(await call(key, "POST", `${url}/revise`, revision), 404);
    expectError(await call(key, "POST", `${url}/withdraw`), 404);
    expect((await call(key, "GET", "/tasks")).json()).toEqual([]);
    expectError(await call(bob, "GET", `/tasks/${randomUUID()}`), 404);
  });

  it("a bad body for an allowed move answers 400 and changes nothing", async () => {
    expectError(await call(lady, "POST", `${url}/reject`, { reason: "  " }), 400);
    expectError(await call(lady, "POST", `${url}/start`, {}), 400);
    expectError(await call(bob, "POST", `${url}/revise`, { ...revision, title: "" }), 400);
    expect((await call(bob, "GET", url)).json()).toEqual(task);
  });
});

describe("restore (unit S36)", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
  });

  it("the sender takes a withdrawn Spot back to its receiver, waiting, as it was", async () => {
    const task = await send(bob, lady);
    const url = `/tasks/${task.id}`;
    const gone = (await call(bob, "POST", `${url}/withdraw`)).json<Task>();
    expect(gone.status).toBe("withdrawn");
    const res = await call(bob, "POST", `${url}/restore`);
    expect(res.statusCode).toBe(200);
    const back = res.json<Task>();
    expect(back).toMatchObject({ status: "waiting", to: lady.person.id, needs: null });
    const { status: _s, events: _e, updatedAt: _u, ...rest } = back;
    const { status: _s2, events: _e2, updatedAt: _u2, ...was } = task;
    expect(rest).toEqual(was);
    expect(back.events.map((e) => [e.kind, e.by])).toEqual([
      ["sent", bob.person.id],
      ["withdrawn", bob.person.id],
      ["restored", bob.person.id],
    ]);
    // The receiver has it again, and may run it.
    expect((await call(lady, "GET", url)).json()).toEqual(back);
    expect((await call(lady, "GET", "/tasks")).json<Task[]>().map((t) => t.id)).toEqual([task.id]);
    expect((await call(lady, "POST", `${url}/start`, { runPrompt: "Go." })).statusCode).toBe(200);
  });

  it("one that had been sent back to the sender goes back as sent back", async () => {
    const task = await send(bob, lady);
    const url = `/tasks/${task.id}`;
    await call(lady, "POST", `${url}/reject`, { reason: "Wrong repository." });
    await call(bob, "POST", `${url}/withdraw`);
    const back = (await call(bob, "POST", `${url}/restore`)).json<Task>();
    expect(back.status).toBe("rejected");
    // To change and send again.
    const revised = await call(bob, "POST", `${url}/revise`, {
      title: task.title,
      prompt: task.prompt,
      done: task.done,
      fileIds: [],
    });
    expect(revised.json<Task>().status).toBe("waiting");
  });

  it("may be withdrawn and restored again, each in its events", async () => {
    const task = await send(bob, lady);
    const url = `/tasks/${task.id}`;
    for (let round = 0; round < 2; round += 1) {
      await call(bob, "POST", `${url}/withdraw`);
      expect((await call(bob, "POST", `${url}/restore`)).statusCode).toBe(200);
    }
    const kinds = (await call(bob, "GET", url)).json<Task>().events.map((e) => e.kind);
    expect(kinds).toEqual(["sent", "withdrawn", "restored", "withdrawn", "restored"]);
  });

  it("a Spot of my own that I removed comes back to me", async () => {
    const own = await send(bob, bob, { done: { text: "", proofs: [] } });
    const url = `/tasks/${own.id}`;
    await call(bob, "POST", `${url}/withdraw`);
    const back = (await call(bob, "POST", `${url}/restore`)).json<Task>();
    expect(back).toMatchObject({ status: "waiting", from: bob.person.id, to: bob.person.id });
  });

  it("only the sender, only from withdrawn: 403; anyone else, 404", async () => {
    const task = await send(bob, lady);
    const url = `/tasks/${task.id}`;
    // Not withdrawn: refused in the screens' words.
    const waiting = await call(bob, "POST", `${url}/restore`);
    expectError(waiting, 403);
    expect(waiting.json()).toEqual({ error: "You cannot restore this Spot now: it is waiting." });
    await call(bob, "POST", `${url}/withdraw`);
    expectError(await call(lady, "POST", `${url}/restore`), 403);
    expectError(await call(key, "POST", `${url}/restore`), 404);
    expect((await call(bob, "GET", url)).json<Task>().status).toBe("withdrawn");
  });
});

describe("the note", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  let task: Task;
  let url: string;
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
    task = await send(bob, lady);
    url = `/tasks/${task.id}`;
  });
  const note = (who: Who, text: string) => call(who, "PUT", `${url}/note`, { note: text });

  it("the receiver writes one line once the run has ended: done, failed or stopped", async () => {
    for (const outcome of ["done", "failed", "stopped"] as const) {
      const one = await send(bob, lady);
      await call(lady, "POST", `/tasks/${one.id}/start`, { runPrompt: "" });
      await call(lady, "POST", `/tasks/${one.id}/finish`, {
        outcome,
        summary: "Why.",
        proofs: [LINK],
      });
      const res = await call(lady, "PUT", `/tasks/${one.id}/note`, {
        note: "  Notes are in the file. The upgrade guide still needs a human.  ",
      });
      expect(res.statusCode).toBe(200);
      const read = (await call(bob, "GET", `/tasks/${one.id}`)).json<Task>();
      expect(read).toEqual(res.json());
      expect(read).toMatchObject({
        status: outcome,
        result: { note: "Notes are in the file. The upgrade guide still needs a human." },
      });
      // No event is added for it; the task has changed.
      expect(read.events.map((e) => e.kind)).toEqual(["sent", "started", outcome]);
    }
  });

  it("is written again, or taken away with an empty line", async () => {
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      summary: "Did it.",
      proofs: [LINK],
    });
    await note(lady, "First.");
    expect((await note(lady, "Second.")).json<Task>().result?.note).toBe("Second.");
    expect((await note(lady, "")).json<Task>().result?.note).toBe("");
  });

  it("is the receiver's alone: 403 for the sender, 404 for anyone else", async () => {
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      summary: "Did it.",
      proofs: [LINK],
    });
    expectError(await note(bob, "From the sender."), 403);
    expectError(await note(key, "From nobody."), 404);
    expect((await call(bob, "GET", url)).json<Task>().result?.note).toBe("");
  });

  it("is refused (409) while the task waits or runs, or is sent back", async () => {
    expectError(await note(lady, "Too soon."), 409);
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    expectError(await note(lady, "Still too soon."), 409);
    await call(lady, "POST", `${url}/finish`, { outcome: "failed", summary: "No." });
    await call(lady, "POST", `${url}/reject`, { reason: "Not mine after all." });
    expectError(await note(lady, "Sent back."), 409);
  });

  it("is one line of 200 characters at most (400)", async () => {
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      summary: "Did it.",
      proofs: [LINK],
    });
    expectError(await note(lady, "x".repeat(201)), 400);
    expectError(await note(lady, "one\ntwo"), 400);
    expectError(await call(lady, "PUT", `${url}/note`, {}), 400);
    expect((await note(lady, "x".repeat(200))).statusCode).toBe(200);
  });
});

describe("pass", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  let task: Task;
  let url: string;
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
    task = await send(bob, lady);
    url = `/tasks/${task.id}`;
  });
  const pass = (who: Who, to: string | object) =>
    call(who, "POST", `${url}/pass`, typeof to === "string" ? { to } : to);
  const ids = (list: Task[]) => list.map((t) => t.id);

  it("the receiver passes a waiting task on: who it is with changes, nothing else", async () => {
    const res = await pass(lady, key.person.id);
    expect(res.statusCode).toBe(200);
    const passed = res.json<Task>();
    expect(passed).toMatchObject({
      id: task.id,
      from: bob.person.id,
      to: key.person.id,
      status: "waiting",
      via: [lady.person.id],
      title: task.title,
      prompt: task.prompt,
    });
    expect(passed.events.at(-1)).toMatchObject({
      by: lady.person.id,
      kind: "passed",
      text: key.person.id,
    });
    // It leaves one list and lands in the other; the sender still has it, with whom it is with.
    expect(ids((await call(lady, "GET", "/tasks")).json<Task[]>())).not.toContain(task.id);
    expectError(await call(lady, "GET", url), 404);
    expect(ids((await call(key, "GET", "/tasks")).json<Task[]>())).toContain(task.id);
    expect((await call(key, "GET", url)).json<Task>()).toEqual(passed);
    expect((await call(bob, "GET", url)).json<Task>()).toEqual(passed);
    // The new receiver may run it.
    const started = await call(key, "POST", `${url}/start`, { runPrompt: "" });
    expect(started.json<Task>().status).toBe("running");
  });

  it("a pass that comes after a send-back says so in the screens' words (409, unit S25)", async () => {
    await call(lady, "POST", `${url}/reject`, { reason: "Which repository?" });
    const res = await pass(lady, key.person.id);
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: "You cannot pass this Spot on now: it has been sent back.",
    });
    const send = await call(lady, "POST", `${url}/reject`, { reason: "Again." });
    expect(send.json()).toEqual({
      error: "You cannot send this Spot back now: it has been sent back.",
    });
  });

  it("403 for the sender; 404 for anyone else, the one who passed it included", async () => {
    expectError(await pass(bob, key.person.id), 403);
    expectError(await pass(key, key.person.id), 404);
    await pass(lady, key.person.id);
    expectError(await pass(lady, bob.person.id), 404);
    expect((await call(bob, "GET", url)).json<Task>().to).toBe(key.person.id);
  });

  it("409 when the task is not waiting", async () => {
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    expectError(await pass(lady, key.person.id), 409);
    await call(lady, "POST", `${url}/finish`, { outcome: "failed", summary: "No." });
    expectError(await pass(lady, key.person.id), 409);
    await call(lady, "POST", `${url}/reject`, { reason: "Not mine." });
    expectError(await pass(lady, key.person.id), 409);
    expect((await call(bob, "GET", url)).json<Task>()).toMatchObject({
      to: lady.person.id,
      via: [],
    });
  });

  it("400 for a `to` the rules refuse: yourself, the sender, nobody on the hub, none", async () => {
    for (const to of [lady.person.id, bob.person.id, randomUUID(), ""]) {
      expectError(await pass(lady, to), 400);
    }
    expectError(await pass(lady, {}), 400);
    expectError(await call(lady, "POST", `${url}/pass`), 400);
    const read = (await call(bob, "GET", url)).json<Task>();
    expect(read).toEqual(task);
  });

  it("may go round: the same person may get it again later", async () => {
    await pass(lady, key.person.id);
    url = `/tasks/${task.id}`;
    expect((await pass(key, lady.person.id)).statusCode).toBe(200);
    const again = await pass(lady, key.person.id);
    expect(again.json<Task>()).toMatchObject({
      to: key.person.id,
      via: [lady.person.id, key.person.id, lady.person.id],
    });
  });

  it("a revise after a send-back leaves who it is with and who passed it", async () => {
    await pass(lady, key.person.id);
    await call(key, "POST", `${url}/reject`, { reason: "Not mine either." });
    const revised = await call(bob, "POST", `${url}/revise`, taskBody(key, { title: "Again" }));
    expect(revised.json<Task>()).toMatchObject({
      status: "waiting",
      to: key.person.id,
      via: [lady.person.id],
    });
  });

  it("files: the new receiver can read the attachments from then on, the old one no longer", async () => {
    const bytes = Buffer.from("sixty calls a minute");
    const file = await upload(bob, "limits.txt", bytes, "text/plain");
    const withFile = await send(bob, lady, { fileIds: [file.id] });
    const fileUrl = `/files/${file.id}`;
    expect((await call(lady, "GET", fileUrl)).statusCode).toBe(200);
    expectError(await call(key, "GET", fileUrl), 403);

    await call(lady, "POST", `/tasks/${withFile.id}/pass`, { to: key.person.id });
    const read = await call(key, "GET", fileUrl);
    expect(read.statusCode).toBe(200);
    expect(Buffer.compare(read.rawPayload, bytes)).toBe(0);
    expectError(await call(lady, "GET", fileUrl), 403);
    expect((await call(bob, "GET", fileUrl)).statusCode).toBe(200);
  });
});

describe("pass, after a run that went before", () => {
  it("the next person cannot read the earlier receiver's result, note, prompt or files", async () => {
    // Bob sends Lady a task; her run fails, handing back a file; she writes Bob a line and sends
    // it back; Bob revises it; Lady passes it on to Key.
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const key = await joinHub("Keymaster99");
    const task = await send(bob, lady);
    const url = `/tasks/${task.id}`;
    const mine = await upload(lady, "notes.txt", Buffer.from("Lady's notes"), "text/plain");
    await call(lady, "POST", `${url}/start`, { runPrompt: "Lady's own prompt." });
    await call(lady, "POST", `${url}/finish`, {
      outcome: "failed",
      summary: "No.",
      proofs: [{ kind: "file", value: mine.id, ok: true }],
      costUsd: 0.4,
    });
    await call(lady, "PUT", `${url}/note`, { note: "For Bob only." });
    expect((await call(bob, "GET", `/files/${mine.id}`)).statusCode).toBe(200);
    await call(lady, "POST", `${url}/reject`, { reason: "Not like this." });
    await call(bob, "POST", `${url}/revise`, taskBody(lady, { title: "Again" }));
    const passed = await call(lady, "POST", `${url}/pass`, { to: key.person.id });
    expect(passed.statusCode).toBe(200);

    const seen = (await call(key, "GET", url)).json<Task>();
    expect(seen).toMatchObject({ to: key.person.id, result: null, runPrompt: null, costUsd: null });
    expect(JSON.stringify(seen)).not.toContain("For Bob only.");
    expect(JSON.stringify(seen)).not.toContain("Lady's own prompt.");
    expectError(await call(key, "GET", `/files/${mine.id}`), 403);
    // The file stays Lady's, who uploaded it; the sender's copy of the task no longer lists it.
    expect((await call(lady, "GET", `/files/${mine.id}`)).statusCode).toBe(200);
    expect((await call(bob, "GET", url)).json<Task>()).toEqual(seen);
  });
});

describe("the inputs and the receipt (unit S17)", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  let task: Task;
  let url: string;
  const at = (minute: number) => `2026-12-03T14:${String(minute).padStart(2, "0")}:00.000Z`;
  const inputs = () => [
    {
      at: at(2),
      by: lady.person.id,
      kind: "answer",
      text: "Use main.",
      about: "Which branch should I use?",
    },
    { at: at(3), by: lady.person.id, kind: "allow", text: "", about: "Bash git push" },
  ];
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
    task = await send(bob, lady, { prompt: "Push the release branch." });
    url = `/tasks/${task.id}`;
  });

  const finish = async (more: object = {}) => {
    await call(lady, "POST", `${url}/start`, {
      runPrompt: "Push the release branch, then tag it.",
    });
    const res = await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      summary: "Pushed and tagged.",
      inputs: inputs(),
      proofs: [LINK],
      ...more,
    });
    expect(res.statusCode).toBe(200);
    return res.json<Task>();
  };

  it("a finish carries the inputs to the result, for done, failed and stopped", async () => {
    for (const outcome of ["done", "failed", "stopped"] as const) {
      const one = await send(bob, lady);
      await call(lady, "POST", `/tasks/${one.id}/start`, { runPrompt: "" });
      await call(lady, "POST", `/tasks/${one.id}/finish`, {
        outcome,
        summary: "Why.",
        proofs: [LINK],
        inputs: inputs(),
        inputsCut: outcome === "stopped",
      });
      const read = (await call(bob, "GET", `/tasks/${one.id}`)).json<Task>();
      expect(read.result?.inputs).toEqual(inputs());
      expect(read.result?.inputsCut).toBe(outcome === "stopped");
    }
  });

  it("every input is the receiver's: one said to be anyone else's is kept as theirs", async () => {
    const said = [
      { ...inputs()[1], by: bob.person.id },
      { ...inputs()[0], by: key.person.id },
    ];
    const done = await finish({ inputs: said });
    expect(done.result?.inputs.map((input) => input.by)).toEqual([lady.person.id, lady.person.id]);
    const receipt = (await call(bob, "GET", `${url}/receipt`)).json<Receipt>();
    expect(receipt.inputs.map((input) => input.by)).toEqual([lady.person.id, lady.person.id]);
  });

  it("an input that is not one is refused (400), as are more than 500", async () => {
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    const bad = [{ ...inputs()[0], kind: "shout" }];
    expectError(await call(lady, "POST", `${url}/finish`, { outcome: "done", inputs: bad }), 400);
    const long = [{ ...inputs()[0], text: "x".repeat(20_001) }];
    expectError(await call(lady, "POST", `${url}/finish`, { outcome: "done", inputs: long }), 400);
    const many = Array.from({ length: 501 }, () => inputs()[1]);
    expectError(await call(lady, "POST", `${url}/finish`, { outcome: "done", inputs: many }), 400);
    // Times are ISO times: the run's, and each input's.
    const done = { outcome: "done", proofs: [LINK] };
    for (const body of [
      { ...done, startedAt: "garbage" },
      { ...done, endedAt: "yesterday" },
      { ...done, inputs: [{ ...inputs()[0], at: "soon" }] },
    ]) {
      expectError(await call(lady, "POST", `${url}/finish`, body), 400);
    }
    expect((await call(bob, "GET", url)).json<Task>().status).toBe("running");
  });

  it("the inputs are read by whoever reads the result: the sender and the receiver", async () => {
    await finish();
    for (const who of [bob, lady]) {
      expect((await call(who, "GET", url)).json<Task>().result?.inputs).toEqual(inputs());
    }
    expectError(await call(key, "GET", url), 404);
    expect((await call(key, "GET", "/tasks")).json<Task[]>()).toEqual([]);
  });

  it("the receipt: the task, both prompts, the inputs, the numbers and the files handed back", async () => {
    const notes = await upload(lady, "notes.md", Buffer.from("# Notes"), "text/markdown");
    const done = await finish({
      proofs: [{ kind: "file", value: notes.id, ok: true }],
      costUsd: 0.06,
      model: "haiku",
      agent: "Claude Code",
    });
    await call(lady, "PUT", `${url}/note`, { note: "Tagged as 2.8." });
    const res = await call(bob, "GET", `${url}/receipt`);
    expect(res.statusCode).toBe(200);
    const sent = done.events.find((event) => event.kind === "sent");
    const started = done.events.find((event) => event.kind === "started");
    expect(res.json()).toEqual({
      task: {
        id: task.id,
        title: task.title,
        from: bob.person.id,
        to: lady.person.id,
        via: [],
        done: task.done,
      },
      status: "done",
      startedAt: done.result?.startedAt,
      endedAt: done.result?.endedAt,
      prompts: {
        sent: { at: sent?.at, by: bob.person.id, text: "Push the release branch." },
        run: {
          at: started?.at,
          by: lady.person.id,
          text: "Push the release branch, then tag it.",
        },
      },
      inputs: inputs(),
      inputsCut: false,
      agent: "Claude Code",
      model: "haiku",
      // The time and the tokens; no turns (unit S30).
      usage: { workMs: 0, tokensIn: null, tokensOut: null },
      costUsd: 0.06,
      // Who handed it back, its size and when, from the hub's record of it (unit S31).
      proofs: [
        {
          kind: "file",
          value: notes.id,
          ok: true,
          name: "notes.md",
          ask: "file",
          checked: true,
          size: notes.size,
          by: lady.person.id,
          at: expect.any(String),
        },
      ],
      files: [notes],
      summary: "Pushed and tagged.",
      note: "Tagged as 2.8.",
      byHand: false,
      sentBack: 0,
      returned: 0,
    });
    // The receiver reads the same.
    expect((await call(lady, "GET", `${url}/receipt`)).json()).toEqual(res.json());
  });

  it("is refused to anyone else (403); 404 before any run has ended and for no task", async () => {
    expectError(await call(bob, "GET", `${url}/receipt`), 404);
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    expectError(await call(lady, "GET", `${url}/receipt`), 404);
    await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      inputs: inputs(),
      proofs: [LINK],
    });
    expectError(await call(key, "GET", `${url}/receipt`), 403);
    expectError(await call(bob, "GET", `/tasks/${randomUUID()}/receipt`), 404);
    expectError(await call(null, "GET", `${url}/receipt`), 401);
  });

  it("after a pass the run before is cleared, its inputs with it", async () => {
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    await call(lady, "POST", `${url}/finish`, {
      outcome: "failed",
      summary: "No.",
      inputs: inputs(),
    });
    expect((await call(bob, "GET", `${url}/receipt`)).statusCode).toBe(200);
    await call(lady, "POST", `${url}/reject`, { reason: "Not like this." });
    await call(bob, "POST", `${url}/revise`, taskBody(lady, { title: "Again" }));
    expect((await call(lady, "POST", `${url}/pass`, { to: key.person.id })).statusCode).toBe(200);

    const seen = (await call(key, "GET", url)).json<Task>();
    expect(seen.result).toBeNull();
    expect(JSON.stringify(seen)).not.toContain("Which branch should I use?");
    expectError(await call(key, "GET", `${url}/receipt`), 404);
    expectError(await call(bob, "GET", `${url}/receipt`), 404);
    // The one who passed it on is no longer one of its people.
    expectError(await call(lady, "GET", `${url}/receipt`), 403);
  });
});

describe("a task of my own (unit S19)", () => {
  let ash: Who;
  let bob: Who;
  let key: Who;
  beforeEach(async () => {
    ash = await joinHub("Ash");
    bob = await joinHub("BobBobber");
    key = await joinHub("Keymaster99");
  });

  /** A task of Ash's own, with a title and nothing else. */
  const mine = async (more: object = {}): Promise<Task> => {
    const res = await call(ash, "POST", "/tasks", {
      to: ash.person.id,
      title: "Reply to Dana about the staging outage",
      ...more,
    });
    expect(res.statusCode).toBe(200);
    return res.json<Task>();
  };
  const written = { text: "The load test passes at 500 requests a second.", proofs: [] };

  it("is sent with a title alone; The Definition of Done stays empty", async () => {
    const task = await mine();
    expect(task).toMatchObject({
      from: ash.person.id,
      to: ash.person.id,
      status: "waiting",
      prompt: "",
      done: { text: "", proofs: [] },
      via: [],
    });
    // In my list once.
    const listed = (await call(ash, "GET", "/tasks")).json<Task[]>();
    expect(listed.map((t) => t.id)).toEqual([task.id]);
  });

  it("a task for someone else still needs The Definition of Done (400)", async () => {
    const res = await call(ash, "POST", "/tasks", {
      to: bob.person.id,
      title: "Reply to Dana",
      done: { text: "  ", proofs: [] },
    });
    expectError(res, 400);
    expectError(await call(ash, "POST", "/tasks", { to: bob.person.id, title: "Reply" }), 400);
  });

  it("is not started or passed on while its Definition of Done is empty (409)", async () => {
    const task = await mine();
    const url = `/tasks/${task.id}`;
    expectError(await call(ash, "POST", `${url}/start`, { runPrompt: "" }), 409);
    expectError(await call(ash, "POST", `${url}/pass`, { to: bob.person.id }), 409);
    expect((await call(ash, "GET", url)).json<Task>().status).toBe("waiting");
    // Written by a revise, it may run.
    const revise = { title: task.title, prompt: "", done: written, fileIds: [] };
    expect((await call(ash, "POST", `${url}/revise`, revise)).statusCode).toBe(200);
    const started = await call(ash, "POST", `${url}/start`, { runPrompt: "Run it." });
    expect(started.statusCode).toBe(200);
    expect(started.json<Task>().status).toBe("running");
  });

  it("a revise may leave it empty; a task for someone else's may not", async () => {
    const task = await mine();
    const empty = { title: "Reply to Dana", prompt: "", done: { text: "", proofs: [] } };
    expect((await call(ash, "POST", `/tasks/${task.id}/revise`, empty)).statusCode).toBe(200);
    const theirs = await send(ash, bob);
    expectError(await call(ash, "POST", `/tasks/${theirs.id}/revise`, empty), 400);
  });

  it("has no send back (403); it is removed with withdraw", async () => {
    const task = await mine();
    const url = `/tasks/${task.id}`;
    expectError(await call(ash, "POST", `${url}/reject`, { reason: "Not now." }), 403);
    const removed = await call(ash, "POST", `${url}/withdraw`);
    expect(removed.json<Task>().status).toBe("withdrawn");
  });

  it("passed on, it is an ordinary task from me to them: via stays empty", async () => {
    const task = await mine({ done: written, prompt: "Use the k6 script." });
    const res = await call(ash, "POST", `/tasks/${task.id}/pass`, { to: bob.person.id });
    expect(res.statusCode).toBe(200);
    const passed = res.json<Task>();
    expect(passed).toMatchObject({ from: ash.person.id, to: bob.person.id, via: [] });
    // Bob has it from Ash, and may send it back as any task; Ash may revise and withdraw it.
    expect((await call(bob, "GET", `/tasks/${task.id}`)).json<Task>().from).toBe(ash.person.id);
    const back = await call(bob, "POST", `/tasks/${task.id}/reject`, { reason: "Not this week." });
    expect(back.json<Task>().status).toBe("rejected");
  });

  it("nobody else can read it, its receipt or its files", async () => {
    const file = await upload(ash, "notes.md", Buffer.from("# Notes"), "text/markdown");
    const task = await mine({ fileIds: [file.id] });
    expectError(await call(bob, "GET", `/tasks/${task.id}`), 404);
    expect((await call(bob, "GET", "/tasks")).json<Task[]>()).toEqual([]);
    expectError(await call(key, "GET", `/files/${file.id}`), 403);
    for (const move of ["withdraw", "revise", "done-by-hand", "pass"]) {
      expectError(await call(bob, "POST", `/tasks/${task.id}/${move}`, {}), 404);
    }
    await call(ash, "POST", `/tasks/${task.id}/done-by-hand`, {
      artifact: linkOf("https://example.test/1"),
    });
    expectError(await call(bob, "GET", `/tasks/${task.id}/receipt`), 403);
  });
});

describe("done by hand (unit S19)", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  let task: Task;
  let url: string;
  const link = "https://git.example.test/shop-web/pull/482";
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
    task = await send(bob, lady, { prompt: "Merge the hotfix branch." });
    url = `/tasks/${task.id}`;
  });

  it("the receiver finishes a waiting task: done, by hand, the link as held", async () => {
    const res = await call(lady, "POST", `${url}/done-by-hand`, {
      summary: " Merged it. ",
      artifact: linkOf(link),
    });
    expect(res.statusCode).toBe(200);
    const done = res.json<Task>();
    expect(done).toMatchObject({ status: "done", needs: null, costUsd: null, runPrompt: null });
    expect(done.result).toEqual({
      summary: "Merged it.",
      proofs: [linkOf(link)],
      costUsd: null,
      model: null,
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      agent: "",
      startedAt: done.updatedAt,
      endedAt: done.updatedAt,
      note: "",
      inputs: [],
      inputsCut: false,
      byHand: true,
    });
    expect(done.events.at(-1)).toMatchObject({ kind: "done", by: lady.person.id });
    // The sender reads the same.
    expect((await call(bob, "GET", url)).json<Task>().result?.byHand).toBe(true);
  });

  it("a file instead: one the receiver uploaded, named, and readable by the sender", async () => {
    const file = await upload(lady, "steps.md", Buffer.from("1. merged"), "text/markdown");
    const res = await call(lady, "POST", `${url}/done-by-hand`, { artifact: fileOf(file.id) });
    expect(res.statusCode).toBe(200);
    expect(res.json<Task>().result?.proofs).toEqual([
      {
        ...fileOf(file.id),
        name: "steps.md",
        size: file.size,
        by: lady.person.id,
        at: expect.any(String),
      },
    ]);
    expect((await call(bob, "GET", `/files/${file.id}`)).statusCode).toBe(200);
    expectError(await call(key, "GET", `/files/${file.id}`), 403);
  });

  it("a line of text instead (an email, unit S26): held as the desk says, not checked; refused when blank", async () => {
    const email = {
      kind: "email",
      value: "Dana <dana@shop.example.test> | The staging outage",
      ok: true,
      ask: "text" as const,
      label: "Email",
      checked: false,
    };
    expectError(
      await call(lady, "POST", `${url}/done-by-hand`, { artifact: { ...email, value: " " } }),
      422,
    );
    const res = await call(lady, "POST", `${url}/done-by-hand`, {
      summary: "Wrote to Dana.",
      artifact: email,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<Task>()).toMatchObject({
      status: "done",
      result: { byHand: true, proofs: [email] },
    });
  });

  it("an extension's kind it has never heard of (unit S27): as the desk checked it, refused with its note when it does not hold", async () => {
    const merged = {
      kind: "github:pr-merged",
      value: link,
      ok: false,
      ask: "link" as const,
      label: "Pull request · merged",
      checked: true,
      note: "It is open, not merged yet.",
    };
    const refused = await call(lady, "POST", `${url}/done-by-hand`, { artifact: merged });
    expect(refused.statusCode).toBe(422);
    expect(refused.json()).toEqual({
      error: "What was handed back does not hold: It is open, not merged yet.",
    });
    const { note: _note, ...held } = { ...merged, ok: true };
    const res = await call(lady, "POST", `${url}/done-by-hand`, { artifact: held });
    expect(res.statusCode).toBe(200);
    expect(res.json<Task>().result?.proofs).toEqual([held]);
  });

  it("is the receiver's alone: 403 for the sender, 404 for anyone else", async () => {
    const body = { artifact: linkOf(link) };
    expectError(await call(bob, "POST", `${url}/done-by-hand`, body), 403);
    expectError(await call(key, "POST", `${url}/done-by-hand`, body), 404);
    expect((await call(bob, "GET", url)).json<Task>().status).toBe("waiting");
  });

  it("only while the task waits (409)", async () => {
    const body = { artifact: linkOf(link) };
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    expectError(await call(lady, "POST", `${url}/done-by-hand`, body), 409);
    await call(lady, "POST", `${url}/finish`, { outcome: "failed", summary: "No." });
    expectError(await call(lady, "POST", `${url}/done-by-hand`, body), 409);
    await call(lady, "POST", `${url}/reject`, { reason: "Not mine." });
    expectError(await call(lady, "POST", `${url}/done-by-hand`, body), 409);
  });

  it("400 without one artifact, or with a file not mine; 422 for one that does not hold", async () => {
    const theirs = await upload(bob, "theirs.md", Buffer.from("x"));
    for (const body of [
      {},
      { summary: "Merged." },
      { link },
      { artifact: { kind: "link", ok: true } },
      { artifact: linkOf(link), summary: "x".repeat(2001) },
      { artifact: fileOf(theirs.id) },
      { artifact: fileOf(randomUUID()) },
    ]) {
      expectError(await call(lady, "POST", `${url}/done-by-hand`, body), 400);
    }
    for (const artifact of [
      linkOf("git.example.test/pull/1"),
      linkOf("ftp://git.example.test/pull/1"),
      linkOf(link, false),
    ]) {
      expectError(await call(lady, "POST", `${url}/done-by-hand`, { artifact }), 422);
    }
    expect((await call(lady, "GET", url)).json<Task>().status).toBe("waiting");
  });

  it("the receipt says done by hand, with no prompt as run; the counts are there", async () => {
    await call(lady, "POST", `${url}/reject`, { reason: "Which branch?" });
    await call(bob, "POST", `${url}/revise`, taskBody(lady, { prompt: "The hotfix branch." }));
    await call(lady, "POST", `${url}/reject`, { reason: "It has conflicts." });
    await call(bob, "POST", `${url}/revise`, taskBody(lady, { prompt: "Rebased it." }));
    await call(lady, "POST", `${url}/done-by-hand`, { artifact: linkOf(link), summary: "Merged." });
    const receipt = (await call(bob, "GET", `${url}/receipt`)).json<Receipt>();
    expect(receipt).toMatchObject({
      status: "done",
      byHand: true,
      agent: "",
      model: null,
      costUsd: null,
      summary: "Merged.",
      proofs: [linkOf(link)],
      sentBack: 2,
      inputs: [],
    });
    expect(receipt).not.toHaveProperty("followUps");
    expect(receipt.prompts.run).toBeNull();
    expect(receipt.prompts.sent.text).toBe("Rebased it.");
    expect((await call(lady, "GET", `${url}/receipt`)).json()).toEqual(receipt);
  });

  it("an old result read from the store says byHand false", async () => {
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      summary: "Done.",
      proofs: [LINK],
    });
    await hub.close();
    const db = new DatabaseSync(join(home, "hub.db"));
    const row = db.prepare("SELECT body FROM tasks WHERE id = ?").get(task.id) as { body: string };
    const body = JSON.parse(row.body) as Task;
    delete (body.result as Partial<NonNullable<Task["result"]>>).byHand;
    db.prepare("UPDATE tasks SET body = ? WHERE id = ?").run(JSON.stringify(body), task.id);
    db.close();
    hub = await buildHub({ home, invite: INVITE });
    const read = (await call(bob, "GET", url)).json<Task>();
    expect(read.result?.byHand).toBe(false);
    expect((await call(bob, "GET", `${url}/receipt`)).json<Receipt>().byHand).toBe(false);
  });
});

describe("the counts (unit S19)", () => {
  it("after two send-backs and four inputs: sentBack 2, every input in order, no follow-ups or turns (unit S30)", async () => {
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const task = await send(bob, lady);
    const url = `/tasks/${task.id}`;
    for (const reason of ["Which repository?", "Still unclear."]) {
      await call(lady, "POST", `${url}/reject`, { reason });
      await call(bob, "POST", `${url}/revise`, taskBody(lady));
    }
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    const by = lady.person.id;
    const at = "2026-12-03T14:00:00.000Z";
    await call(lady, "POST", `${url}/finish`, {
      outcome: "done",
      summary: "Done.",
      proofs: [LINK],
      inputs: [
        { at, by, kind: "answer", text: "main", about: "Which branch?" },
        { at, by, kind: "message", text: "Add a test.", about: null },
        { at, by, kind: "stop", text: "", about: null },
        { at, by, kind: "allow", text: "", about: "Bash git push" },
      ],
    });
    for (const who of [bob, lady]) {
      const receipt = (await call(who, "GET", `${url}/receipt`)).json<Receipt>();
      expect(receipt).toMatchObject({ sentBack: 2 });
      expect(receipt.inputs.map((input) => input.kind)).toEqual([
        "answer",
        "message",
        "stop",
        "allow",
      ]);
      expect(receipt).not.toHaveProperty("followUps");
      expect(receipt.usage).not.toHaveProperty("turns");
    }
  });
});

describe("an artifact always (unit S22)", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  let url: string;

  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
    const task = await send(bob, lady, { done: { text: "It is done.", proofs: [] } });
    url = `/tasks/${task.id}`;
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
  });

  const finish = (proofs: object[]) =>
    call(lady, "POST", `${url}/finish`, { outcome: "done", summary: "Did it.", proofs });

  it("refuses a finish as done with no artifact that holds (422), whoever sends it", async () => {
    expectError(await finish([]), 422);
    expectError(
      await finish([{ kind: "link", value: "https://shop.example.test/a", ok: false }]),
      422,
    );
    expectError(await finish([{ kind: "link", value: "not a link", ok: true }]), 422);
    expectError(await finish([{ kind: "github:pr-merged", value: "", ok: true }]), 422);
    // A pull request is held at an http or https address, as a link is.
    for (const value of ["#12", "none", "javascript:alert(1)", "http://"]) {
      expectError(await finish([{ kind: "github:pr-open", value, ok: true }]), 422);
    }
    expectError(await finish([{ kind: "file", value: "", ok: true }]), 422);
    // Nothing changed.
    expect((await call(bob, "GET", url)).json<Task>()).toMatchObject({ status: "running" });
    // A file must be one at the hub, uploaded by the receiver (400), as before.
    const theirs = await upload(key, "x.md", Buffer.from("x"));
    expectError(await finish([{ kind: "file", value: theirs.id, ok: true }]), 400);
  });

  it("takes a link of the right form, never fetched; a file at the hub; a pull request as checked", async () => {
    const link = {
      kind: "link",
      value: "https://shop-web.example.test/preview/cart-eta",
      ok: true,
    };
    expect((await finish([link])).statusCode).toBe(200);

    const two = await send(bob, lady, {
      done: { text: "It is done.", proofs: ["github:pr-merged"] },
    });
    await call(lady, "POST", `/tasks/${two.id}/start`, { runPrompt: "" });
    const notes = await upload(lady, "notes.md", Buffer.from("# Notes"));
    // A named kind that did not hold, beside another that holds: done (accepted by hand).
    const done = await call(lady, "POST", `/tasks/${two.id}/finish`, {
      outcome: "done",
      proofs: [
        { kind: "github:pr-merged", value: "https://github.com/a/b/pull/1", ok: false },
        { kind: "file", value: notes.id, ok: true },
      ],
    });
    expect(done.statusCode).toBe(200);
    expect(done.json<Task>().status).toBe("done");

    const three = await send(bob, lady);
    await call(lady, "POST", `/tasks/${three.id}/start`, { runPrompt: "" });
    const pr = { kind: "github:pr-open", value: "https://github.com/a/b/pull/2", ok: true };
    const ok = await call(lady, "POST", `/tasks/${three.id}/finish`, {
      outcome: "done",
      proofs: [pr],
    });
    expect(ok.statusCode).toBe(200);
  });

  it("keeps no artifact as held that does not hold, beside one that does", async () => {
    const res = await finish([
      LINK,
      { kind: "link", value: "javascript:alert(1)", ok: true },
      { kind: "github:pr-merged", value: "none", ok: true },
    ]);
    expect(res.statusCode).toBe(200);
    // The hub knows no kind (unit S27): an artifact without what it was reads as a link, checked.
    const read = { ask: "link", checked: true };
    expect(res.json<Task>().result?.proofs).toEqual([
      { ...LINK, ...read },
      { kind: "link", value: "javascript:alert(1)", ok: false, ...read },
      { kind: "github:pr-merged", value: "none", ok: false, ...read },
    ]);
  });

  it("takes a line of text as it takes the others (an email, unit S26): held when there is one, as the desk said", async () => {
    const two = await send(bob, lady, { done: { text: "Dana knows.", proofs: ["email"] } });
    await call(lady, "POST", `/tasks/${two.id}/start`, { runPrompt: "" });
    const email = {
      kind: "email",
      value: "Dana <dana@shop.example.test> | The staging outage",
      ok: true,
      ask: "text",
      label: "Email",
      checked: false,
    };
    const res = await call(lady, "POST", `/tasks/${two.id}/finish`, {
      outcome: "done",
      summary: "Told Dana.",
      proofs: [email],
    });
    expect(res.statusCode).toBe(200);
    expect(res.json<Task>()).toMatchObject({ status: "done", result: { proofs: [email] } });
    expect((await call(bob, "GET", `/tasks/${two.id}/receipt`)).json<Receipt>().proofs).toEqual([
      email,
    ]);
    // A line of text that is blank, or on two lines, does not hold.
    expectError(await finish([{ ...email, value: "" }]), 422);
    expectError(await finish([{ ...email, value: "Dana\nMo" }]), 422);
  });

  it("a failed or stopped run needs none", async () => {
    const failed = await call(lady, "POST", `${url}/finish`, { outcome: "failed", summary: "No." });
    expect(failed.statusCode).toBe(200);
  });

  it("a task already done in an old store stays done", async () => {
    const task = await send(bob, lady);
    const store = new DatabaseSync(join(home, "hub.db"));
    const body = JSON.parse(
      String(store.prepare("SELECT body FROM tasks WHERE id = ?").get(task.id)?.body),
    ) as Record<string, unknown>;
    const { review: _left, ...old } = {
      ...body,
      status: "done",
      result: {
        summary: "Done long ago.",
        proofs: [],
        costUsd: null,
        model: null,
        startedAt: "2026-12-01T10:00:00.000Z",
        endedAt: "2026-12-01T11:00:00.000Z",
      },
    } as Record<string, unknown>;
    store
      .prepare("UPDATE tasks SET body = ?, status = 'done' WHERE id = ?")
      .run(JSON.stringify(old), task.id);
    store.close();
    const read = (await call(bob, "GET", `/tasks/${task.id}`)).json<Task>();
    expect(read).toMatchObject({ status: "done", review: false, result: { proofs: [] } });
  });
});

describe("review before done (unit S22)", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;

  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
  });

  const LINK_DONE = { outcome: "done", summary: "The cart shows the date.", proofs: [LINK] };

  /** Bob sends Lady a task with review before done; Lady runs it to the end. */
  async function inReview(): Promise<string> {
    const task = await send(bob, lady, { review: true });
    expect(task.review).toBe(true);
    const url = `/tasks/${task.id}`;
    await call(lady, "POST", `${url}/start`, { runPrompt: "" });
    const res = await call(lady, "POST", `${url}/finish`, LINK_DONE);
    expect(res.json<Task>()).toMatchObject({
      status: "in-review",
      result: { summary: "The cart shows the date." },
    });
    return url;
  }

  it("is kept from the send (false when left out, and on a task to myself); a revise keeps it or changes it", async () => {
    expect((await send(bob, lady)).review).toBe(false);
    expect((await send(bob, bob, { review: true })).review).toBe(false);
    const task = await send(bob, lady, { review: true });
    const url = `/tasks/${task.id}`;
    await call(lady, "POST", `${url}/reject`, { reason: "Which page?" });
    const kept = await call(bob, "POST", `${url}/revise`, taskBody(lady));
    expect(kept.json<Task>().review).toBe(true);
    await call(lady, "POST", `${url}/reject`, { reason: "Still which page?" });
    const off = await call(bob, "POST", `${url}/revise`, taskBody(lady, { review: false }));
    expect(off.json<Task>().review).toBe(false);
  });

  it("sign-off: the sender, only while in review; the task is done", async () => {
    const url = await inReview();
    expectError(await call(lady, "POST", `${url}/sign-off`), 403);
    expectError(await call(key, "POST", `${url}/sign-off`), 404);
    const done = await call(bob, "POST", `${url}/sign-off`);
    expect(done.statusCode).toBe(200);
    expect(done.json<Task>()).toMatchObject({ status: "done" });
    expect(done.json<Task>().events.at(-1)).toMatchObject({
      kind: "signed-off",
      by: bob.person.id,
    });
    expectError(await call(bob, "POST", `${url}/sign-off`), 403);
    // The receipt says so: done, returned 0.
    expect((await call(lady, "GET", `${url}/receipt`)).json<Receipt>()).toMatchObject({
      status: "done",
      returned: 0,
    });
  });

  it("return: the sender, with what should change (400 without); a run goes on waiting for its receiver", async () => {
    const url = await inReview();
    expectError(await call(lady, "POST", `${url}/return`, { reason: "No." }), 403);
    expectError(await call(bob, "POST", `${url}/return`, { reason: "  " }), 400);
    expectError(await call(bob, "POST", `${url}/return`, { reason: "x".repeat(2001) }), 400);
    const back = await call(bob, "POST", `${url}/return`, {
      reason: "Hide it when there is none.",
    });
    expect(back.json<Task>()).toMatchObject({ status: "running", needs: "input" });
    expect(back.json<Task>().events.at(-1)).toMatchObject({
      kind: "returned",
      by: bob.person.id,
      text: "Hide it when there is none.",
    });
    // The run carries on and ends again with its artifact: in review again, then signed off.
    const again = await call(lady, "POST", `${url}/finish`, LINK_DONE);
    expect(again.json<Task>().status).toBe("in-review");
    await call(bob, "POST", `${url}/return`, { reason: "And the date's format." });
    await call(lady, "POST", `${url}/finish`, LINK_DONE);
    await call(bob, "POST", `${url}/sign-off`);
    const receipt = (await call(bob, "GET", `${url}/receipt`)).json<Receipt>();
    expect(receipt).toMatchObject({ status: "done", returned: 2 });
  });

  it("return: work finished by hand waits in its receiver's inbox again", async () => {
    const task = await send(bob, lady, { review: true });
    const url = `/tasks/${task.id}`;
    const byHand = await call(lady, "POST", `${url}/done-by-hand`, {
      summary: "Merged it.",
      artifact: linkOf("https://git.example.test/shop-web/pull/482"),
    });
    expect(byHand.json<Task>().status).toBe("in-review");
    const back = await call(bob, "POST", `${url}/return`, { reason: "Not merged yet." });
    expect(back.json<Task>()).toMatchObject({ status: "waiting", needs: null });
    const inbox = (await call(lady, "GET", "/tasks")).json<Task[]>();
    expect(inbox.find((t) => t.id === task.id)?.status).toBe("waiting");
  });

  it("nothing else can be done to a task in review: no pass, no withdraw, no send-back, no note", async () => {
    const url = await inReview();
    expectError(await call(lady, "POST", `${url}/pass`, { to: key.person.id }), 409);
    expectError(await call(bob, "POST", `${url}/withdraw`), 403);
    expectError(await call(lady, "POST", `${url}/reject`, { reason: "No." }), 403);
    expectError(await call(lady, "POST", `${url}/start`, { runPrompt: "" }), 403);
    expectError(await call(lady, "PUT", `${url}/note`, { note: "A line." }), 409);
    expectError(await call(lady, "POST", `${url}/finish`, LINK_DONE), 403);
    expect((await call(bob, "GET", url)).json<Task>().status).toBe("in-review");
  });
});

describe("seed mode (unit S23)", () => {
  const at = (iso: string) => ({ "x-spot-at": iso });
  const seededCall = (who: Who, method: Method, url: string, when: string, payload?: object) =>
    hub.inject({
      method,
      url,
      headers: { authorization: `Bearer ${who.token}`, ...at(when) },
      ...(payload ? { payload } : {}),
    });

  it("is off unless asked for: x-spot-at is ignored, and the hub stamps its own time", async () => {
    const ash = await joinHub("Ash");
    const bob = await joinHub("Bob");
    const before = new Date().toISOString();
    const res = await seededCall(ash, "POST", "/tasks", "2026-12-02T09:30:00.000Z", taskBody(bob));
    expect(res.statusCode).toBe(200);
    const task = res.json<Task>();
    expect(task.createdAt >= before).toBe(true);
    expect(task.events[0]?.at).toBe(task.createdAt);
    // Not even a header that is not a time is looked at.
    const bad = await seededCall(ash, "POST", "/tasks", "yesterday", taskBody(bob));
    expect(bad.statusCode).toBe(200);
  });

  it("on (SPOT_SEED=1): what a request stamps takes the time x-spot-at gives", async () => {
    await hub.close();
    hub = await buildHub({ home, invite: INVITE, seed: true });
    const ash = await joinHub("Ash");
    const bob = await joinHub("Bob");
    const sentAt = "2026-12-02T09:30:00.000Z";
    const sent = (await seededCall(ash, "POST", "/tasks", sentAt, taskBody(bob))).json<Task>();
    expect([sent.createdAt, sent.updatedAt, sent.events[0]?.at]).toEqual([sentAt, sentAt, sentAt]);

    const startedAt = "2026-12-02T10:05:00.000Z";
    const started = (
      await seededCall(bob, "POST", `/tasks/${sent.id}/start`, startedAt, { runPrompt: "" })
    ).json<Task>();
    expect(started.events.at(-1)).toMatchObject({ kind: "started", at: startedAt });

    const endedAt = "2026-12-02T10:12:40.000Z";
    const finished = await seededCall(bob, "POST", `/tasks/${sent.id}/finish`, endedAt, {
      outcome: "done",
      summary: "Done.",
      proofs: [LINK],
      startedAt,
      endedAt,
    });
    expect(finished.statusCode).toBe(200);
    expect(finished.json<Task>().events.at(-1)).toMatchObject({ kind: "done", at: endedAt });
    expect(finished.json<Task>().updatedAt).toBe(endedAt);

    // A request without the header is stamped now, as ever.
    const before = new Date().toISOString();
    const noted = (await call(bob, "PUT", `/tasks/${sent.id}/note`, { note: "Hi." })).json<Task>();
    expect(noted.updatedAt >= before).toBe(true);
    // One that is not a time is refused.
    const bad = await seededCall(ash, "POST", "/tasks", "yesterday", taskBody(bob));
    expectError(bad, 400);
  });
});

describe("tasks kept before unit S12", () => {
  it("an old done task still loads: no usage, agent or note; the times of its events", async () => {
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const at = (minute: number) => `2026-12-02T10:${String(minute).padStart(2, "0")}:00.000Z`;
    const old = {
      id: randomUUID(),
      from: bob.person.id,
      to: lady.person.id,
      title: "Add the health endpoint",
      prompt: "",
      done: { text: "GET /health answers 200.", proofs: ["file"] },
      files: [],
      status: "done",
      needs: null,
      runPrompt: "",
      result: {
        summary: "Added it.",
        proofs: [{ kind: "file", value: randomUUID(), ok: true }],
        costUsd: 0.06,
        model: "opus",
      },
      costUsd: 0.06,
      events: [
        { at: at(0), by: bob.person.id, kind: "sent", text: "" },
        { at: at(1), by: lady.person.id, kind: "started", text: "" },
        { at: at(15), by: lady.person.id, kind: "done", text: "" },
      ],
      createdAt: at(0),
      updatedAt: at(15),
    };
    // Written into hub.db as the hub of an earlier unit kept it.
    const db = new DatabaseSync(join(home, "hub.db"));
    db.prepare(
      "INSERT INTO tasks (id, from_id, to_id, status, body, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
    ).run(old.id, old.from, old.to, old.status, JSON.stringify(old), old.updatedAt);
    db.close();

    const read = (await call(bob, "GET", `/tasks/${old.id}`)).json<Task>();
    expect(read.result).toEqual({
      ...old.result,
      // An artifact kept before unit S27 says what was handed back, and that it was checked.
      proofs: old.result.proofs.map((proof) => ({ ...proof, ask: "file", checked: true })),
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      agent: "",
      startedAt: at(1),
      endedAt: at(15),
      note: "",
      // Kept before inputs were (unit S17): none.
      inputs: [],
      inputsCut: false,
      // Kept before unit S19: not done by hand.
      byHand: false,
    });
    expect((await call(lady, "GET", "/tasks")).json<Task[]>()[0]?.result?.agent).toBe("");
    // Its receipt reads too.
    const receipt = await call(bob, "GET", `/tasks/${old.id}/receipt`);
    expect(receipt.statusCode).toBe(200);
    expect(receipt.json()).toMatchObject({ status: "done", inputs: [], inputsCut: false });
    // Kept before passing existed (unit S13): nobody passed it on.
    expect(read.via).toEqual([]);
    // And a note can be written on it.
    const noted = await call(lady, "PUT", `/tasks/${old.id}/note`, { note: "Old but done." });
    expect(noted.json<Task>().result?.note).toBe("Old but done.");
  });
});

describe("files", () => {
  let bob: Who;
  let lady: Who;
  let key: Who;
  beforeEach(async () => {
    bob = await joinHub("BobBobber");
    lady = await joinHub("Lady Allady");
    key = await joinHub("Keymaster99");
  });

  it("gives back the same bytes that were uploaded", async () => {
    const bytes = randomBytes(70_000);
    const file = await upload(bob, "trace.bin", bytes);
    expect(file).toEqual({
      id: expect.any(String),
      name: "trace.bin",
      size: 70_000,
      mime: "application/octet-stream",
    });
    expect(existsSync(join(home, "files", file.id))).toBe(true);
    const res = await call(bob, "GET", `/files/${file.id}`);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("application/octet-stream");
    expect(Buffer.compare(res.rawPayload, bytes)).toBe(0);
  });

  it("keeps JSON and text as bytes, with their type", async () => {
    const json = await upload(
      bob,
      "limits.json",
      Buffer.from('{"perMinute":60}'),
      "application/json",
    );
    expect(json.mime).toBe("application/json");
    expect((await call(bob, "GET", `/files/${json.id}`)).body).toBe('{"perMinute":60}');
    const empty = await upload(bob, "empty.txt", Buffer.alloc(0), "text/plain");
    expect(empty.size).toBe(0);
    expect((await call(bob, "GET", `/files/${empty.id}`)).body).toBe("");
  });

  it("refuses an upload without a proper name", async () => {
    for (const query of ["", "?name=", "?name=..%2Fhub.db"]) {
      const res = await hub.inject({
        method: "POST",
        url: `/files${query}`,
        headers: { authorization: `Bearer ${bob.token}`, "content-type": "text/plain" },
        payload: "hello",
      });
      expectError(res, 400);
    }
  });

  it("lets the receiver read a file once a task to them lists it; never a third person", async () => {
    const bytes = Buffer.from("the load test numbers");
    const file = await upload(bob, "load.csv", bytes, "text/csv");
    const fileUrl = `/files/${file.id}`;
    expectError(await call(lady, "GET", fileUrl), 403);
    expectError(await call(key, "GET", fileUrl), 403);

    const task = await send(bob, lady, { fileIds: [file.id] });
    expect(task.files).toEqual([file]);
    const res = await call(lady, "GET", fileUrl);
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toBe("text/csv");
    expect(Buffer.compare(res.rawPayload, bytes)).toBe(0);
    expectError(await call(key, "GET", fileUrl), 403);
    expectError(await call(key, "GET", `/files/${randomUUID()}`), 404);
  });

  it("lets the sender read a file the receiver hands back as proof", async () => {
    const task = await send(bob, lady, {
      done: { text: "The report is written.", proofs: ["file"] },
    });
    const out = await upload(lady, "report.md", Buffer.from("# Report"), "text/markdown");
    expectError(await call(bob, "GET", `/files/${out.id}`), 403);

    await call(lady, "POST", `/tasks/${task.id}/start`, { runPrompt: "" });
    const stolen = await upload(key, "theirs.txt", Buffer.from("not hers"));
    const bad = await call(lady, "POST", `/tasks/${task.id}/finish`, {
      outcome: "done",
      proofs: [{ kind: "file", value: stolen.id, ok: true }],
    });
    expectError(bad, 400);

    const done = await call(lady, "POST", `/tasks/${task.id}/finish`, {
      outcome: "done",
      summary: "Wrote it.",
      proofs: [{ kind: "file", value: out.id, ok: true, name: "something-else.md" }],
    });
    expect(done.statusCode).toBe(200);
    // The file's name, its size and who handed it back are the hub's own record of it (unit S31);
    // when, the time it came here, as the desk said none.
    const [proof] = done.json<Task>().result?.proofs ?? [];
    expect(proof).toEqual({
      kind: "file",
      value: out.id,
      ok: true,
      name: "report.md",
      ask: "file",
      checked: true,
      size: 8,
      by: lady.person.id,
      at: expect.any(String),
    });
    // When the desk says when it was handed back, that is kept.
    const given = "2026-12-04T09:00:00.000Z";
    const again = await send(bob, lady, { done: { text: "Again.", proofs: ["file"] } });
    const next = await upload(lady, "again.md", Buffer.from("# Again"), "text/markdown");
    await call(lady, "POST", `/tasks/${again.id}/start`, { runPrompt: "" });
    const kept = await call(lady, "POST", `/tasks/${again.id}/finish`, {
      outcome: "done",
      summary: "Wrote it again.",
      proofs: [{ kind: "file", value: next.id, ok: true, at: given, by: bob.person.id }],
    });
    expect(kept.json<Task>().result?.proofs[0]).toMatchObject({ at: given, by: lady.person.id });
    expect((await call(bob, "GET", `/files/${out.id}`)).body).toBe("# Report");
    expectError(await call(key, "GET", `/files/${out.id}`), 403);
  });

  it("says who uploaded a file, to whoever may read it", async () => {
    const file = await upload(bob, "spec.md", Buffer.from("# Spec"), "text/markdown");
    await send(bob, lady, { fileIds: [file.id] });
    for (const who of [bob, lady]) {
      const res = await call(who, "GET", `/files/${file.id}`);
      expect(res.statusCode).toBe(200);
      expect(res.headers["x-spot-by"]).toBe(bob.person.id);
    }
  });

  it("answers 413 for a body over 25 MB", async () => {
    const res = await hub.inject({
      method: "POST",
      url: "/files?name=big.bin",
      headers: { authorization: `Bearer ${bob.token}`, "content-type": "application/octet-stream" },
      payload: Buffer.alloc(MAX_FILE_BYTES + 1),
    });
    expectError(res, 413);
    const exact = await upload(bob, "max.bin", Buffer.alloc(MAX_FILE_BYTES));
    expect(exact.size).toBe(MAX_FILE_BYTES);
  });
});

describe("the event stream", () => {
  type Seen = { event: string; data: { id: string } & Record<string, unknown> };

  /** Reads server-sent events until `until` matches one; returns all seen, in order. */
  async function readUntil(
    body: ReadableStream<Uint8Array>,
    until: (seen: Seen) => boolean,
  ): Promise<Seen[]> {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    const seen: Seen[] = [];
    let buffer = "";
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) throw new Error(`The stream ended; seen: ${JSON.stringify(seen)}`);
        buffer += decoder.decode(value, { stream: true });
        for (let at = buffer.indexOf("\n\n"); at >= 0; at = buffer.indexOf("\n\n")) {
          const block = buffer.slice(0, at);
          buffer = buffer.slice(at + 2);
          const event = /^event: (.+)$/m.exec(block)?.[1];
          const data = /^data: (.+)$/m.exec(block)?.[1];
          if (!event || !data) continue; // a comment line
          const one = { event, data: JSON.parse(data) };
          seen.push(one);
          if (until(one)) return seen;
        }
      }
    } finally {
      reader.releaseLock();
    }
  }

  it("sends a task to its two people only, and a person to everyone", async () => {
    await hub.listen({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const key = await joinHub("Keymaster99");

    const stop = new AbortController();
    const open = async (who: Who) => {
      const res = await fetch(`${base}/events`, {
        headers: { authorization: `Bearer ${who.token}` },
        signal: stop.signal,
      });
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/event-stream");
      if (!res.body) throw new Error("no body");
      return res.body;
    };
    const [bobStream, ladyStream, keyStream] = await Promise.all([
      open(bob),
      open(lady),
      open(key),
    ]);

    const task = await send(bob, lady);
    // Keymaster changes their face after the task went out: everyone hears of it.
    await call(key, "PATCH", "/me", { avatar: { seed: "dice-7", colour: "aqua" } });

    const isPerson = (seen: Seen) => seen.event === "person";
    const [bobSaw, ladySaw, keySaw] = await Promise.all([
      readUntil(bobStream, isPerson),
      readUntil(ladyStream, isPerson),
      readUntil(keyStream, isPerson),
    ]);
    for (const saw of [bobSaw, ladySaw]) {
      expect(saw.map((s) => s.event)).toEqual(["task", "person"]);
      expect(saw[0]?.data).toEqual(task);
      expect(saw[1]?.data).toMatchObject({ id: key.person.id, avatar: { seed: "dice-7" } });
    }
    expect(keySaw.map((s) => s.event)).toEqual(["person"]);

    // A move is heard too.
    await call(lady, "POST", `/tasks/${task.id}/reject`, { reason: "Not mine." });
    const [moved] = await readUntil(bobStream, (s) => s.event === "task");
    expect(moved?.data).toMatchObject({ id: task.id, status: "rejected" });

    // So is a note, by both people.
    const other = await send(bob, lady);
    await call(lady, "POST", `/tasks/${other.id}/start`, { runPrompt: "" });
    await call(lady, "POST", `/tasks/${other.id}/finish`, { outcome: "done", proofs: [LINK] });
    await call(lady, "PUT", `/tasks/${other.id}/note`, { note: "All yours." });
    const noted = (s: Seen) => s.event === "task" && (s.data as Task).result?.note === "All yours.";
    const [bobHeard, ladyHeard] = await Promise.all([
      readUntil(bobStream, noted),
      readUntil(ladyStream, noted),
    ]);
    expect(bobHeard.at(-1)?.data).toMatchObject({ id: other.id });
    expect(ladyHeard.at(-1)?.data).toMatchObject({ id: other.id });
    stop.abort();
  });

  it("a pass is told to the sender, the one who passed it and the new receiver; nobody else", async () => {
    await hub.listen({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const key = await joinHub("Keymaster99");
    const mo = await joinHub("Mo");
    const stop = new AbortController();
    const open = async (who: Who) => {
      const res = await fetch(`${base}/events`, {
        headers: { authorization: `Bearer ${who.token}` },
        signal: stop.signal,
      });
      if (!res.body) throw new Error("no body");
      return res.body;
    };
    const [bobStream, ladyStream, keyStream, moStream] = await Promise.all([
      open(bob),
      open(lady),
      open(key),
      open(mo),
    ]);
    const task = await send(bob, lady);
    await call(lady, "POST", `/tasks/${task.id}/pass`, { to: key.person.id });
    // Mo changes his name after: everyone hears of it, so each stream has an end to read to.
    await call(mo, "PATCH", "/me", { name: "Mo Mo" });

    const isPerson = (seen: Seen) => seen.event === "person";
    const [bobSaw, ladySaw, keySaw, moSaw] = await Promise.all([
      readUntil(bobStream, isPerson),
      readUntil(ladyStream, isPerson),
      readUntil(keyStream, isPerson),
      readUntil(moStream, isPerson),
    ]);
    const passed = { id: task.id, to: key.person.id, via: [lady.person.id] };
    for (const saw of [bobSaw, ladySaw]) {
      expect(saw.map((s) => s.event)).toEqual(["task", "task", "person"]);
      expect(saw[1]?.data).toMatchObject(passed);
    }
    expect(keySaw.map((s) => s.event)).toEqual(["task", "person"]);
    expect(keySaw[0]?.data).toMatchObject(passed);
    expect(moSaw.map((s) => s.event)).toEqual(["person"]);
    stop.abort();
  });

  it("the receiver is told of the withdraw and of the restore, and is given the Spot again", async () => {
    await hub.listen({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
    const bob = await joinHub("BobBobber");
    const lady = await joinHub("Lady Allady");
    const key = await joinHub("Keymaster99");
    const stop = new AbortController();
    const open = async (who: Who) => {
      const res = await fetch(`${base}/events`, {
        headers: { authorization: `Bearer ${who.token}` },
        signal: stop.signal,
      });
      if (!res.body) throw new Error("no body");
      return res.body;
    };
    const [ladyStream, keyStream] = await Promise.all([open(lady), open(key)]);
    const task = await send(bob, lady);
    await call(bob, "POST", `/tasks/${task.id}/withdraw`);
    const back = (await call(bob, "POST", `/tasks/${task.id}/restore`)).json<Task>();
    await call(key, "PATCH", "/me", { name: "Key" });
    const isPerson = (seen: Seen) => seen.event === "person";
    const [ladySaw, keySaw] = await Promise.all([
      readUntil(ladyStream, isPerson),
      readUntil(keyStream, isPerson),
    ]);
    expect(ladySaw.map((s) => [s.event, (s.data as Task).status])).toEqual([
      ["task", "waiting"],
      ["task", "withdrawn"],
      ["task", "waiting"],
      ["person", undefined],
    ]);
    expect(ladySaw[2]?.data).toEqual(back);
    expect(keySaw.map((s) => s.event)).toEqual(["person"]);
    stop.abort();
  });
});

describe("closing", () => {
  it("does not wait for a connection that is still answering", async () => {
    await hub.listen({ port: 0, host: "127.0.0.1" });
    const base = `http://127.0.0.1:${(hub.server.address() as AddressInfo).port}`;
    const bob = await joinHub("BobBobber");
    const file = await upload(bob, "big.bin", Buffer.alloc(MAX_FILE_BYTES));
    // A download nobody reads: its answer cannot finish, so the connection stays busy.
    const res = await fetch(`${base}/files/${file.id}`, {
      headers: { authorization: `Bearer ${bob.token}` },
    });
    expect(res.status).toBe(200);
    const closed = await Promise.race([
      hub.close().then(() => "closed"),
      new Promise((resolve) => setTimeout(() => resolve("still open"), 3000)),
    ]);
    expect(closed).toBe("closed");
    await res.body?.cancel().catch(() => {});
    // afterEach closes it again, which is harmless.
  });
});

describe("the invite", () => {
  it("is made on first start, kept in hub.json and used again", () => {
    const fresh = mkdtempSync(join(tmpdir(), "spot-hub-invite-"));
    try {
      const made = readInvite(fresh);
      expect(made).toMatch(/^[0-9a-f]{16}$/);
      expect(JSON.parse(readFileSync(join(fresh, "hub.json"), "utf8"))).toEqual({ invite: made });
      expect(readInvite(fresh)).toBe(made);
      expect(readInvite(fresh, "given")).toBe("given");
    } finally {
      rmSync(fresh, { recursive: true, force: true });
    }
  });
});
