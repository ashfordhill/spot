import { mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { fileURLToPath } from "node:url";
import {
  DeskJoinBody,
  type DeskState,
  PatchMeBody,
  type Person,
  RejectBody,
  ReviseBody,
  SendBody,
  SettingsPatch,
  type Task,
  UploadQuery,
} from "@spot/core";
import Fastify, { type FastifyError, type FastifyInstance } from "fastify";
import { type Config, readConfig, writeConfig } from "./config.ts";
import { HttpError, parse } from "./errors.ts";
import { Events } from "./events.ts";
import { checkFolders, listFolders } from "./folders.ts";
import { HubClient, HubLink } from "./hub-client.ts";
import { Mirror } from "./mirror.ts";
import { hasScreens, sendStatic } from "./static.ts";
import { Store } from "./store.ts";

/*
 * The desk (design section 6): the person's own server on 127.0.0.1. It speaks to the hub for
 * them, keeps the hub's people and tasks in memory, keeps its settings in `desk.db`, and serves
 * the screens. Its HTTP API is also the plugin API.
 */

/** The hub's limit on a file. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** `apps/web/dist`, beside this package. */
export const defaultWebDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

export type DeskOptions = {
  /** The home folder: `config.json`, `desk.db`, `tasks/`, `plugins/`. */
  home: string;
  /** The built screens, served at `/` when the folder exists. Default: `apps/web/dist`. */
  webDist?: string;
  /** How long to wait before following the hub again after the link is lost; 3 s (tests: less). */
  hubRetryMs?: number;
  /** Where the desk says what happens to its link with the hub. Default: nowhere. */
  log?: (line: string) => void;
};

/** The desk answers only to pages of its own machine: this stops a page elsewhere reaching it. */
const LOCAL_HOST = /^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d{1,5})?$/i;
const localOrigin = (origin: string): boolean => {
  try {
    const url = new URL(origin);
    return (url.protocol === "http:" || url.protocol === "https:") && LOCAL_HOST.test(url.host);
  } catch {
    return false;
  }
};

const NOT_JOINED = "not joined";

type WithId = { Params: { id: string } };

export async function buildDesk(options: DeskOptions): Promise<FastifyInstance> {
  const { home } = options;
  const webDist = options.webDist ?? defaultWebDist;
  const log = options.log ?? (() => {});
  mkdirSync(home, { recursive: true });

  let config: Config | null = readConfig(home);
  const store = new Store(home);
  const events = new Events();
  const mirror = new Mirror();
  let link: HubLink | null = null;
  let joining = false;

  // ── what the screens are told ─────────────────────────────────────────────

  const state = (): DeskState => {
    const me = config?.me.id ?? "";
    return {
      me: config?.me ?? null,
      hub: { url: config?.hubUrl ?? null, connected: mirror.connected },
      people: mirror.people(),
      signals: {
        inbox: config ? mirror.inbox(me).length : 0,
        // Unit S3: my runs in needs-input, needs-permission, needs-proof or failed.
        dashboard: 0,
        sent: config ? mirror.sent(me).filter((task) => task.status === "rejected").length : 0,
      },
    };
  };

  /** Sends `state` when it is not what was sent last. */
  let lastState = JSON.stringify(state());
  const publish = (): void => {
    const now = state();
    const text = JSON.stringify(now);
    if (text === lastState) return;
    lastState = text;
    events.emit("state", now);
  };

  /** Keeps a task that came from the hub; the screens hear of it when it changed. */
  const took = (task: Task): Task => {
    if (mirror.putTask(task)) {
      events.emit("task", task);
      publish();
    }
    return task;
  };

  /** Keeps a person; when it is me, the config keeps the new name and face too. */
  const tookPerson = (person: Person): void => {
    mirror.putPerson(person);
    if (
      config &&
      person.id === config.me.id &&
      JSON.stringify(person) !== JSON.stringify(config.me)
    ) {
      config = { ...config, me: person };
      writeConfig(home, config);
    }
  };

  // ── the link with the hub ─────────────────────────────────────────────────

  const hub = (): HubClient => {
    if (!config) throw new HttpError(409, NOT_JOINED);
    return new HubClient(config.hubUrl, config.token);
  };

  /** What was last said of the link, so each change is said once. */
  let told: "connected" | "lost" | null = null;

  const follow = (): Promise<void> => {
    link = new HubLink(
      hub(),
      {
        connected(people, tasks) {
          if (told !== "connected") log(`Connected to the hub at ${config?.hubUrl}.`);
          told = "connected";
          mirror.connected = true;
          mirror.setPeople(people);
          for (const person of people) tookPerson(person);
          // Each new or changed task is told; the state once, after them all.
          for (const task of tasks) if (mirror.putTask(task)) events.emit("task", task);
          publish();
        },
        task: (task) => took(task),
        person(person) {
          tookPerson(person);
          publish();
        },
        disconnected(reason) {
          if (told !== "lost") {
            log(`No link with the hub at ${config?.hubUrl}: ${reason} Trying again every 3 s.`);
          }
          told = "lost";
          mirror.connected = false;
          publish();
        },
      },
      { retryMs: options.hubRetryMs ?? 3000 },
    );
    return link.start();
  };

  if (config) void follow();

  // ── the server ────────────────────────────────────────────────────────────

  // Closing ends every connection, even one still answering: otherwise a connection whose answer
  // ends just after `close` began is kept alive (72 s) and holds the close up.
  const app = Fastify({ logger: false, forceCloseConnections: true });

  app.addHook("preClose", async () => events.close());
  app.addHook("onClose", async () => {
    await link?.stop();
    store.close();
  });

  app.setErrorHandler<FastifyError | HttpError>((error, _request, reply) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ error: error.message });
    const status = typeof error.statusCode === "number" ? error.statusCode : 500;
    if (status < 500) return reply.code(status).send({ error: error.message });
    console.error(error);
    return reply.code(500).send({ error: "Something went wrong on the desk." });
  });

  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split(/[?#]/, 1)[0] ?? "/";
    const ours = /^\/(?:api|plugins)(?:[/?#]|$)/.test(path);
    if (!ours && (request.method === "GET" || request.method === "HEAD") && hasScreens(webDist)) {
      return sendStatic(webDist, request.url, reply);
    }
    return reply.code(404).send({ error: "Not found." });
  });

  // JSON, where an empty body counts as no body (so `withdraw` needs none).
  app.removeContentTypeParser("application/json");
  app.addContentTypeParser("application/json", { parseAs: "string" }, (_request, body, done) => {
    const text = String(body);
    if (text.trim() === "") return done(null, undefined);
    try {
      done(null, JSON.parse(text));
    } catch {
      done(new HttpError(400, "The body is not JSON."), undefined);
    }
  });

  app.addHook("onRequest", async (request) => {
    const origin = request.headers.origin;
    if (!LOCAL_HOST.test(request.headers.host ?? "") || (origin && !localOrigin(origin))) {
      throw new HttpError(403, "The desk answers pages on this machine only.");
    }
  });

  // ── state, joining ────────────────────────────────────────────────────────

  app.get("/api/state", async () => state());

  app.post("/api/join", async (request) => {
    if (config || joining) throw new HttpError(409, "already joined");
    const { hubUrl, ...body } = parse(DeskJoinBody, request.body);
    const url = new URL(hubUrl);
    const base = `${url.origin}${url.pathname}`.replace(/\/+$/, "");
    joining = true;
    try {
      const { token, person } = await HubClient.join(base, body);
      config = { hubUrl: base, token, me: person };
      writeConfig(home, config);
    } finally {
      joining = false;
    }
    await follow();
    publish();
    return state();
  });

  // ── what needs a hub: me, tasks, files ────────────────────────────────────

  await app.register(async (joined) => {
    joined.addHook("onRequest", async () => {
      if (!config) throw new HttpError(409, NOT_JOINED);
    });

    joined.patch("/api/me", async (request) => {
      const person = await hub().patchMe(parse(PatchMeBody, request.body ?? {}));
      tookPerson(person);
      publish();
      return person;
    });

    joined.get<{ Querystring: { box?: unknown } }>("/api/tasks", async (request) => {
      const me = config?.me.id ?? "";
      const box = request.query.box;
      if (box === undefined) return mirror.tasks();
      if (box === "inbox") return mirror.inbox(me);
      if (box === "sent") return mirror.sent(me);
      throw new HttpError(400, "box is inbox or sent.");
    });

    joined.get<WithId>("/api/tasks/:id", async (request) => {
      // One the stream has not brought yet is asked of the hub.
      return mirror.task(request.params.id) ?? took(await hub().task(request.params.id));
    });

    joined.post("/api/tasks", async (request) =>
      took(await hub().send(parse(SendBody, request.body))),
    );

    joined.post<WithId>("/api/tasks/:id/revise", async (request) =>
      took(await hub().revise(request.params.id, parse(ReviseBody, request.body))),
    );

    joined.post<WithId>("/api/tasks/:id/withdraw", async (request) =>
      took(await hub().withdraw(request.params.id)),
    );

    joined.post<WithId>("/api/tasks/:id/reject", async (request) =>
      took(await hub().reject(request.params.id, parse(RejectBody, request.body))),
    );

    await joined.register(async (files) => {
      // Raw bytes of any type, JSON included, passed on to the hub as they are.
      files.removeAllContentTypeParsers();
      files.addContentTypeParser(
        "*",
        { parseAs: "buffer", bodyLimit: MAX_FILE_BYTES },
        (_request, body, done) => done(null, body),
      );
      files.post("/api/files", { bodyLimit: MAX_FILE_BYTES }, async (request) => {
        const { name } = parse(UploadQuery, request.query);
        const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
        const mime = request.headers["content-type"]?.trim() || "application/octet-stream";
        return hub().upload(name, bytes, mime);
      });
    });

    joined.get<WithId>("/api/files/:id", async (request, reply) => {
      const res = await hub().download(request.params.id);
      for (const header of [
        "content-type",
        "content-length",
        "content-disposition",
        "x-content-type-options",
        "content-security-policy",
      ]) {
        const value = res.headers.get(header);
        if (value !== null) reply.header(header, value);
      }
      // Read whole (25 MB at most) before answering: the hub's connection is let go at once,
      // however slowly the page (or a plugin) reads the answer.
      return reply.send(Buffer.from(await res.arrayBuffer()));
    });
  });

  // ── settings and folders ──────────────────────────────────────────────────

  app.get("/api/settings", async () => store.settings());

  app.patch("/api/settings", async (request) => {
    const patch = parse(SettingsPatch, request.body ?? {});
    if (patch.folders) patch.folders = checkFolders(patch.folders);
    return store.patchSettings(patch);
  });

  app.get<{ Querystring: { under?: unknown } }>("/api/folders", async (request) => {
    const under = request.query.under;
    if (under !== undefined && typeof under !== "string") {
      throw new HttpError(400, "under is one path.");
    }
    return listFolders(under || homedir(), homedir());
  });

  // ── the event stream ──────────────────────────────────────────────────────

  app.get("/api/events", async (_request, reply) => {
    reply.hijack();
    events.add(reply.raw);
  });

  return app;
}
