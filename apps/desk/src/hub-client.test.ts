import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import type { Receipt } from "@spot/core";
import { afterEach, describe, expect, it } from "vitest";
import { HubClient } from "./hub-client.ts";

/*
 * The desk reads the hub's receipt as the receipt is now (unit S30): one kept with "follow-ups" and
 * a run's turns, as a hub before S30 wrote it, is read without them.
 */

const OLD = {
  task: {
    id: "task-1",
    title: "Tag the release",
    from: "person-ash",
    to: "person-bob",
    via: [],
    done: { text: "The tag is pushed.", proofs: [] },
  },
  status: "done",
  startedAt: "2026-12-03T14:00:00.000Z",
  endedAt: "2026-12-03T14:04:00.000Z",
  prompts: {
    sent: { at: "2026-12-03T13:00:00.000Z", by: "person-ash", text: "Tag it." },
    run: { at: "2026-12-03T14:00:00.000Z", by: "person-bob", text: "Tag it, from main." },
  },
  inputs: [
    {
      at: "2026-12-03T14:02:00.000Z",
      by: "person-bob",
      kind: "answer",
      text: "Use main.",
      about: "Which branch?",
    },
  ],
  inputsCut: false,
  agent: "Claude Code",
  model: "haiku",
  usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
  costUsd: 0.06,
  proofs: [],
  files: [],
  summary: "Tagged.",
  note: "",
  byHand: false,
  sentBack: 0,
  returned: 0,
  followUps: 1,
};

let server: Server | null = null;

afterEach(async () => {
  await new Promise((done) => server?.close(done) ?? done(undefined));
  server = null;
});

describe("the hub's receipt, through the desk's client (unit S30)", () => {
  it("an old receipt with follow-ups and turns is read without them", async () => {
    server = createServer((request, response) => {
      expect(request.url).toBe("/tasks/task-1/receipt");
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify(OLD));
    });
    await new Promise<void>((done) => server?.listen(0, "127.0.0.1", done));
    const { port } = server.address() as AddressInfo;
    const read: Receipt = await new HubClient(`http://127.0.0.1:${port}`, "token").receipt(
      "task-1",
    );
    expect(read).not.toHaveProperty("followUps");
    expect(read.usage).toEqual({ workMs: 72_000, tokensIn: 48_210, tokensOut: 2_115 });
    const { followUps: _gone, usage: _usage, ...rest } = OLD;
    expect(read).toMatchObject(rest);
  });
});
