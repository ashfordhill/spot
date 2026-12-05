import { mkdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { type DeskEventName, ExtensionFile, type Settings } from "@spot/core";
import type { FastifyInstance, FastifyReply, FastifyRequest, InjectOptions } from "fastify";
import type { AgentRegistry } from "../agents/registry.ts";
import type { AgentAdapter, AgentSession, StartOptions } from "../agents/types.ts";
import type { Events } from "../events.ts";
import { inside } from "../static.ts";
import type { ArtifactKind, ArtifactKinds } from "./kinds.ts";

/*
 * The `spot` object an extension's `activate(spot)` is given (design section 9, docs/extensions.md),
 * and what the desk keeps of each extension that is on: its routes, its listeners, its agents, its
 * kinds of artifact (unit S27), all taken away when it is switched off or removed; and its count.
 */

/**
 * An extension's route. It gets Fastify's request and reply; what it returns is the answer (an object
 * as JSON, nothing as 204). An error it throws answers `{ error }` with the error's `statusCode`
 * (500 when it has none). `request.params` holds the `:name` parts of the route's path.
 */
export type ExtensionHandler = (request: FastifyRequest, reply: FastifyReply) => unknown;

/** `spot.agents.start`: the agent (default: the settings'), then the adapter's own options. */
export type ExtensionStartOptions = Partial<StartOptions> & {
  cwd: string;
  prompt: string;
  agent?: string;
};

export type Spot = {
  /** The desk API, called in-process: the same routes and the same answers as over HTTP. */
  api(method: string, path: string, body?: unknown): Promise<unknown>;
  /** The events the screens get (`state`, `task`, `run`, `log`, `ask`, `extensions`, …). */
  on(event: DeskEventName, fn: (data: unknown) => void): () => void;
  agents: {
    list(): AgentAdapter[];
    start(options: ExtensionStartOptions): AgentSession;
    register(adapter: AgentAdapter): void;
  };
  /** Kinds of artifact (unit S27): `<extension id>:<id>`. Returns a function that takes it away. */
  artifacts: {
    register(kind: ArtifactKind): () => void;
  };
  /** Adds a route at `/extensions/<id>/api/<path>`. */
  route(method: string, path: string, handler: ExtensionHandler): void;
  /** The count on the extension's menu item (unit S27); 0 takes it away. */
  badge(count: number): void;
  /** An event of its own, heard by its own page alone: `spot.on("<id>:<name>", fn)` there. */
  emit(name: string, data?: unknown): void;
  /** `<SPOT_HOME>/extension-data/<id>`: a folder of the extension's own for its data. */
  home: string;
  log(text: string): void;
};

/** What the extensions need of the desk. */
export type ExtensionHost = {
  home: string;
  app: FastifyInstance;
  events: Events;
  agents: AgentRegistry;
  kinds: ArtifactKinds;
  settings(): Settings;
  log(line: string): void;
  /** Something an extension shows changed (its count). */
  changed(): void;
  /** Sends an event of an extension's own to its own page. */
  emit(id: string, name: string, data: unknown): void;
};

/** An error from `spot.api`: the desk's `{ error }` and its status. */
export class SpotApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

type Route = { method: string; parts: string[]; handler: ExtensionHandler };

const split = (path: string): string[] => path.split("/").filter((part) => part !== "");

/** The desk API in-process, through the same route handlers as HTTP. */
export async function callDesk(
  app: FastifyInstance,
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const verb = String(method).toUpperCase();
  if (!METHODS.has(verb)) throw new SpotApiError(400, `spot.api: ${method} is not a method.`);
  if (typeof path !== "string" || !path.startsWith("/")) {
    throw new SpotApiError(400, "spot.api: the path begins with /, as /api/state does.");
  }
  if (/^\/api\/events(?:[?#]|$)/.test(path)) {
    throw new SpotApiError(400, "spot.api cannot follow /api/events: use spot.on.");
  }
  const bytes = body instanceof Uint8Array;
  const options: InjectOptions = {
    method: verb as InjectOptions["method"],
    url: path,
    headers: { host: "127.0.0.1" },
  };
  if (body !== undefined) {
    options.headers = {
      ...options.headers,
      "content-type": bytes ? "application/octet-stream" : "application/json",
    };
    options.payload = bytes ? Buffer.from(body) : JSON.stringify(body);
  }
  const res = await app.inject(options);
  const type = String(res.headers["content-type"] ?? "");
  if (res.statusCode >= 400) {
    let message = `The desk answered ${res.statusCode}.`;
    try {
      const answer = res.json<{ error?: unknown }>();
      if (typeof answer.error === "string") message = answer.error;
    } catch {
      // Not JSON: keep the status.
    }
    throw new SpotApiError(res.statusCode, message);
  }
  if (res.statusCode === 204 || res.rawPayload.length === 0) return undefined;
  return type.includes("json") ? res.json() : res.rawPayload;
}

/** An event's name: lowercase letters, digits and dashes. */
const EVENT_NAME = /^[a-z0-9-]+$/;

/** A file of the extension's folder that is there, or null. */
function fileIn(folder: string, file: string): string | null {
  if (!ExtensionFile.safeParse(file).success) return null;
  const full = resolve(folder, file);
  if (!inside(folder, full)) return null;
  try {
    return statSync(full).isFile() ? full : null;
  } catch {
    return null;
  }
}

/** A URL under `/extensions/<id>/` for one of the extension's files. */
export const fileUrl = (id: string, file: string): string =>
  `/extensions/${id}/${file.split("/").filter(Boolean).map(encodeURIComponent).join("/")}`;

/** One extension that is on: its `spot`, and everything it added to the desk. */
export class ExtensionRuntime {
  readonly spot: Spot;
  private readonly routes: Route[] = [];
  private readonly undo: Array<() => void> = [];
  /** The agent sessions it started whose events have not ended: stopped when it is switched off. */
  private readonly sessions = new Set<AgentSession>();
  private closed = false;
  private agentCount = 0;
  /** Its menu item's count. */
  count = 0;

  constructor(
    readonly id: string,
    host: ExtensionHost,
    /** Its folder, where its files (an artifact kind's icon) are. */
    readonly folder: string,
  ) {
    const open = (what: string) => {
      if (this.closed) throw new Error(`${what}: the extension ${id} is switched off.`);
    };
    // Spot's own kinds (apps/desk/src/spot-artifacts) are written as an extension's main, with no
    // data of their own.
    const home = join(host.home, "extension-data", id);
    if (id !== "spot") mkdirSync(home, { recursive: true });

    this.spot = {
      api: (method, path, body) => callDesk(host.app, method, path, body),

      on: (event, fn) => {
        open("spot.on");
        if (typeof fn !== "function") throw new Error("spot.on: fn is a function.");
        const off = host.events.on((heard) => {
          if (heard.event === event) fn(heard.data);
        });
        this.undo.push(off);
        return off;
      },

      agents: {
        list: () => host.agents.list(),

        start: (options) => {
          open("spot.agents.start");
          const { agent, ...rest } = options;
          const settings = host.settings();
          const id = agent ?? settings.agent;
          const adapter = host.agents.get(id);
          if (!adapter) throw new Error(`There is no agent called ${id}.`);
          return this.keep(
            adapter.start({
              extraDirs: [],
              permission: settings.permission,
              // The saved model belongs to the saved agent; another starts with its own default.
              model: id === settings.agent ? settings.model : null,
              resume: null,
              allow: [],
              ...rest,
            }),
          );
        },

        register: (adapter) => {
          open("spot.agents.register");
          const ok =
            adapter &&
            typeof adapter.id === "string" &&
            adapter.id !== "" &&
            typeof adapter.name === "string" &&
            typeof adapter.check === "function" &&
            typeof adapter.models === "function" &&
            typeof adapter.start === "function";
          if (!ok) {
            throw new Error("spot.agents.register: an agent has id, name, check, models, start.");
          }
          const off = host.agents.register(adapter);
          this.agentCount += 1;
          this.undo.push(() => {
            this.agentCount -= 1;
            off();
          });
        },
      },

      artifacts: {
        register: (kind) => {
          open("spot.artifacts.register");
          const off = host.kinds.register(id, kind, (file) =>
            fileIn(folder, file) ? fileUrl(id, file) : null,
          );
          this.undo.push(off);
          return off;
        },
      },

      route: (method, path, handler) => {
        open("spot.route");
        const verb = String(method).toUpperCase();
        if (!METHODS.has(verb)) throw new Error(`spot.route: ${method} is not a method.`);
        if (typeof path !== "string") throw new Error("spot.route: path is a string.");
        if (typeof handler !== "function") throw new Error("spot.route: handler is a function.");
        this.routes.push({ method: verb, parts: split(path), handler });
      },

      badge: (count) => {
        open("spot.badge");
        const n = Number(count);
        if (!Number.isFinite(n) || n < 0) throw new Error("spot.badge: a count is 0 or more.");
        const next = Math.floor(n);
        if (next === this.count) return;
        this.count = next;
        host.changed();
      },

      emit: (name, data) => {
        open("spot.emit");
        if (typeof name !== "string" || !EVENT_NAME.test(name)) {
          throw new Error("spot.emit: a name is lowercase letters, digits and dashes.");
        }
        host.emit(id, name, data ?? null);
      },

      home,

      log: (text) => host.log(`[${id}] ${String(text)}`),
    };
  }

  /** What it registered: its routes, its agents; its kinds are the registry's to count. */
  get adds(): { routes: number; agents: number } {
    return { routes: this.routes.length, agents: this.agentCount };
  }

  /** The route for `method` and `path` (what follows `/extensions/<id>/api/`), and its params. */
  match(
    method: string,
    path: string,
  ): { handler: ExtensionHandler; params: Record<string, string> } | null {
    const parts = split(path);
    for (const route of this.routes) {
      if (route.method !== method || route.parts.length !== parts.length) continue;
      const params: Record<string, string> = {};
      const fits = route.parts.every((part, i) => {
        const asked = parts[i] ?? "";
        if (part.startsWith(":") && part.length > 1) {
          params[part.slice(1)] = asked;
          return true;
        }
        return part === asked;
      });
      if (fits) return { handler: route.handler, params };
    }
    return null;
  }

  /** Takes away its routes, its listeners, its agents, its kinds and its count. */
  dispose(): void {
    this.closed = true;
    this.routes.length = 0;
    this.count = 0;
    for (const undo of this.undo.splice(0).reverse()) undo();
    for (const session of this.sessions) session.stop();
    this.sessions.clear();
  }

  /** The session, kept until its events end, so that switching the extension off can stop it. */
  private keep(session: AgentSession): AgentSession {
    const sessions = this.sessions;
    const kept: AgentSession = {
      events: session.events,
      send: (text) => session.send(text),
      stop: () => session.stop(),
    };
    kept.events = (async function* () {
      try {
        yield* session.events;
      } finally {
        sessions.delete(kept);
      }
    })();
    sessions.add(kept);
    return kept;
  }
}
