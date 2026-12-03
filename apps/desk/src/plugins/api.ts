import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { DeskEventName, Settings } from "@spot/core";
import type { FastifyInstance, FastifyReply, FastifyRequest, InjectOptions } from "fastify";
import type { AgentRegistry } from "../agents/registry.ts";
import type { AgentAdapter, AgentSession, StartOptions } from "../agents/types.ts";
import type { Events } from "../events.ts";

/*
 * The `spot` object a plugin's `activate(spot)` is given (design section 9), and what the desk
 * keeps of each plugin that is on: its routes, its listeners and its agents, all taken away when
 * it is switched off.
 */

/**
 * A plugin's route. It gets Fastify's request and reply; what it returns is the answer (an object
 * as JSON, nothing as 204). An error it throws answers `{ error }` with the error's `statusCode`
 * (500 when it has none). `request.params` holds the `:name` parts of the route's path.
 */
export type PluginHandler = (request: FastifyRequest, reply: FastifyReply) => unknown;

/** `spot.agents.start`: the agent (default: the settings'), then the adapter's own options. */
export type PluginStartOptions = Partial<StartOptions> & {
  cwd: string;
  prompt: string;
  agent?: string;
};

export type Spot = {
  /** The desk API, called in-process: the same routes and the same answers as over HTTP. */
  api(method: string, path: string, body?: unknown): Promise<unknown>;
  /** The events the screens get (`state`, `task`, `run`, `log`, `ask`, `plugins`). */
  on(event: DeskEventName, fn: (data: unknown) => void): () => void;
  agents: {
    list(): AgentAdapter[];
    start(options: PluginStartOptions): AgentSession;
    register(adapter: AgentAdapter): void;
  };
  /** Adds a route at `/plugins/<id>/api/<path>`. */
  route(method: string, path: string, handler: PluginHandler): void;
  /** `<SPOT_HOME>/plugin-data/<id>`: a folder of the plugin's own for its data. */
  home: string;
  log(text: string): void;
};

/** What the plugins need of the desk. */
export type PluginHost = {
  home: string;
  app: FastifyInstance;
  events: Events;
  agents: AgentRegistry;
  settings(): Settings;
  log(line: string): void;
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

type Route = { method: string; parts: string[]; handler: PluginHandler };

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

/** One plugin that is on: its `spot`, and everything it added to the desk. */
export class PluginRuntime {
  readonly spot: Spot;
  private readonly routes: Route[] = [];
  private readonly undo: Array<() => void> = [];
  /** The agent sessions it started whose events have not ended: stopped when it is switched off. */
  private readonly sessions = new Set<AgentSession>();
  private closed = false;

  constructor(
    readonly id: string,
    host: PluginHost,
  ) {
    const open = (what: string) => {
      if (this.closed) throw new Error(`${what}: the plugin ${id} is switched off.`);
    };
    const home = join(host.home, "plugin-data", id);
    mkdirSync(home, { recursive: true });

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
          this.undo.push(host.agents.register(adapter));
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

      home,

      log: (text) => host.log(`[${id}] ${String(text)}`),
    };
  }

  /** The route for `method` and `path` (what follows `/plugins/<id>/api/`), and its params. */
  match(
    method: string,
    path: string,
  ): { handler: PluginHandler; params: Record<string, string> } | null {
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

  /** Takes away its routes, its listeners and its agents. */
  dispose(): void {
    this.closed = true;
    this.routes.length = 0;
    for (const undo of this.undo.splice(0).reverse()) undo();
    for (const session of this.sessions) session.stop();
    this.sessions.clear();
  }

  /** The session, kept until its events end, so that switching the plugin off can stop it. */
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
