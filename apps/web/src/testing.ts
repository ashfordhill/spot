import {
  type ArtifactKindInfo,
  type DeskState,
  type ExtensionInfo,
  noUsage,
  type Person,
  type Receipt,
  type Run,
  type Task,
  type TaskResult,
} from "@spot/core";
import { vi } from "vitest";
import { EMPTY_DRAFT, useDesk } from "./store.ts";

/* What the unit tests share: people, tasks, a desk state, and a stand-in for the desk's HTTP API. */

export const person = (name: string, id = name.toLowerCase()): Person => ({
  id,
  name,
  avatar: { seed: name, colour: "lilac" },
  joinedAt: "2026-12-02T10:00:00.000Z",
});

export const ash = person("Ash");
export const bob = person("Bob");
export const lady = person("Lady Allady", "lady");

export const deskState = (me: Person | null, more: Partial<DeskState> = {}): DeskState => ({
  me,
  hub: { url: me ? "http://127.0.0.1:4500" : null, connected: Boolean(me) },
  people: me ? [bob, ash, lady] : [],
  signals: { inbox: 0, dashboard: 0 },
  handled: [],
  ...more,
});

let made = 0;
export const task = (more: Partial<Task> = {}): Task => {
  made += 1;
  const at = new Date(Date.UTC(2026, 11, 2, 10, 0, made)).toISOString();
  return {
    id: `task-${made}`,
    from: bob.id,
    to: ash.id,
    title: `Task ${made}`,
    prompt: "Do the thing.",
    done: { text: "The thing is done.", proofs: [] },
    files: [],
    status: "waiting",
    needs: null,
    runPrompt: null,
    result: null,
    costUsd: null,
    events: [],
    via: [],
    review: false,
    createdAt: at,
    updatedAt: at,
    ...more,
  };
};

let runsMade = 0;
/** A run of mine, for a task Bob sent me. */
export const run = (more: Partial<Run> = {}): Run => {
  runsMade += 1;
  const at = new Date(Date.UTC(2026, 11, 2, 11, 0, runsMade)).toISOString();
  return {
    id: `run-${runsMade}`,
    taskId: `task-of-run-${runsMade}`,
    title: `Run ${runsMade}`,
    from: bob.id,
    folder: "/home/ash/projects/feed-service",
    agent: "fake",
    model: "demo-1",
    permission: "edits",
    state: "running",
    question: null,
    denied: [],
    proofs: [],
    summary: null,
    error: null,
    costUsd: null,
    usage: noUsage(),
    inputs: [],
    startedAt: at,
    endedAt: null,
    since: more.endedAt ?? more.startedAt ?? at,
    ...more,
  };
};

/** A task's result: done in 14 minutes, 1 min 12 s of it worked, by Claude Code. */
export const result = (more: Partial<TaskResult> = {}): TaskResult => ({
  summary: "Added GET /health.",
  proofs: [],
  costUsd: 0.06,
  model: "haiku",
  usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
  agent: "Claude Code",
  startedAt: "2026-12-03T13:51:00.000Z",
  endedAt: "2026-12-03T14:05:00.000Z",
  note: "",
  inputs: [],
  inputsCut: false,
  byHand: false,
  ...more,
});

/** Puts the store back as a desk that has just answered, as `me`. */
export function resetDesk(me: Person | null = ash): void {
  useDesk.setState({
    state: deskState(me),
    inbox: [],
    sent: [],
    tasks: {},
    seen: {},
    runs: [],
    logs: {},
    asks: {},
    extensions: [],
    kinds: SPOT_KINDS,
    outChosen: {},
    period: "30d",
    draft: EMPTY_DRAFT,
    filesFolded: [],
  });
}

/** Spot's own kinds of artifact, as a new desk lists them (unit S27), each with its hue (S38). */
export const SPOT_KINDS: ArtifactKindInfo[] = [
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
];

/** An extension as the desk lists it: installed, on, with an icon and a page. */
export const extensionInfo = (id: string, more: Partial<ExtensionInfo> = {}): ExtensionInfo => ({
  id,
  name: id[0]?.toUpperCase() + id.slice(1),
  version: "0.1.0",
  description: "",
  path: `/home/ash/extensions/${id}`,
  shipped: false,
  installed: true,
  enabled: true,
  icon: `/extensions/${id}/icon.svg`,
  view: `/extensions/${id}/view/index.html`,
  error: null,
  adds: { kinds: 0, agents: 0, routes: 0 },
  wouldAdd: null,
  badge: 0,
  ...more,
});

export type Call = { method: string; path: string; body: unknown };
type Answer = unknown | ((body: unknown) => unknown);

/**
 * Answers fetch as the desk would, from `answers` (keyed "METHOD /path"); anything else is a 404.
 * Returns the calls made, in order.
 */
export function fakeDesk(answers: Record<string, Answer>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = String(input);
      const method = init?.method ?? "GET";
      const body = typeof init?.body === "string" ? JSON.parse(init.body) : init?.body;
      calls.push({ method, path, body });
      const key = `${method} ${path}`;
      if (!(key in answers)) {
        return Response.json({ error: `nothing for ${key}` }, { status: 404 });
      }
      const answer = answers[key];
      return Response.json(typeof answer === "function" ? answer(body) : answer);
    }),
  );
  return calls;
}

/** A receipt as the desk gives it (unit S17): a done run of Bob's task, by Claude Code. */
export const receipt = (more: Partial<Receipt> = {}): Receipt => ({
  task: {
    id: "t-run",
    title: "Fix the flaky checkout test",
    from: bob.id,
    to: ash.id,
    via: [],
    done: { text: "It passes 50 runs in a row.", proofs: [] },
  },
  status: "done",
  startedAt: "2026-12-03T13:51:00.000Z",
  endedAt: "2026-12-03T14:05:00.000Z",
  prompts: {
    sent: { at: "2026-12-03T13:40:00.000Z", by: bob.id, text: "It fails one run in ten." },
    run: {
      at: "2026-12-03T13:51:00.000Z",
      by: ash.id,
      text: "It fails one run in ten. Look at the clock.",
    },
  },
  inputs: [],
  inputsCut: false,
  agent: "Claude Code",
  model: "haiku",
  usage: { workMs: 72_000, tokensIn: 48_210, tokensOut: 2_115 },
  costUsd: 0.06,
  proofs: [],
  files: [],
  summary: "Fixed.",
  note: "",
  byHand: false,
  sentBack: 0,
  returned: 0,
  ...more,
});
