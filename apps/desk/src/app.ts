import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AcceptBody,
  type ArtifactAsk,
  AskBody,
  actionCount,
  artifactFiles,
  type DefinitionOfDone,
  DelayBody,
  DeskJoinBody,
  type DeskState,
  DoneByHandBody,
  ExecuteBody,
  ExtensionAddBody,
  ExtensionPatchBody,
  type ExtensionSetting,
  inCount,
  kindLabel,
  MetricsQuery,
  NoteBody,
  PassBody,
  PatchMeBody,
  PermitBody,
  type Person,
  type Proof,
  RejectBody,
  ReturnBody,
  ReviseBody,
  SayBody,
  SEED_HEADER,
  SendBody,
  SettingsPatch,
  type Signals,
  seedTimeOf,
  type Task,
  todo,
  UploadQuery,
} from "@spot/core";
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from "fastify";
import type { FakeAgent } from "./agents/fake.ts";
import { AgentRegistry, builtInAgents } from "./agents/registry.ts";
import type { AgentAdapter } from "./agents/types.ts";
import { Asks } from "./ask.ts";
import { type Config, readConfig, writeConfig } from "./config.ts";
import { HttpError, parse } from "./errors.ts";
import { Events } from "./events.ts";
import { carryOver } from "./extensions/carry.ts";
import { firstExtensions, startWith } from "./extensions/first.ts";
import { ArtifactKinds } from "./extensions/kinds.ts";
import { Extensions } from "./extensions/loader.ts";
import { clientScript, tokensSheet } from "./extensions/page.ts";
import { checkFolders, listFolders } from "./folders.ts";
import { backWithMe, handledOf } from "./handled.ts";
import { HubClient, HubLink } from "./hub-client.ts";
import { Mirror } from "./mirror.ts";
import { givenProof } from "./proofs.ts";
import { type DeskContext, Runs } from "./runs.ts";
import { activate as spotArtifacts } from "./spot-artifacts/main.ts";
import { hasScreens, sendFileIn, sendStatic } from "./static.ts";
import { Store } from "./store.ts";

/*
 * The desk (design section 6): the person's own server on 127.0.0.1. It speaks to the hub for
 * them, keeps the hub's people and tasks in memory, keeps its settings in `desk.db`, runs their
 * agents and extensions, and serves the screens. Its HTTP API is also the extension API.
 */

/** The hub's limit on a file. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;

/** The scripted agent's own (an extension's agent may have taken its id). */
const isPaced = (adapter: AgentAdapter): adapter is FakeAgent =>
  typeof (adapter as Partial<FakeAgent>).pace === "function";

/** `apps/web/dist`, beside this package. */
export const defaultWebDist = fileURLToPath(new URL("../../web/dist", import.meta.url));

/** The extensions Spot ships (unit S27): the repository's `extensions/` folder. */
export const shippedExtensions = fileURLToPath(new URL("../../../extensions", import.meta.url));

/** Spot's own kinds of artifact, written as an extension's main (unit S27): their icons. */
const spotArtifactsFolder = fileURLToPath(new URL("./spot-artifacts", import.meta.url));

export type DeskOptions = {
  /**
   * The home folder: `config.json`, `desk.db`, `tasks/`, `extensions/`, `extension-data/`; with
   * the scripted agent, `scripted-sessions.json` (unit S25).
   */
  home: string;
  /** The built screens, served at `/` when the folder exists. Default: `apps/web/dist`. */
  webDist?: string;
  /** How long to wait before following the hub again after the link is lost; 3 s (tests: less). */
  hubRetryMs?: number;
  /** Where the desk says what happens to its link with the hub and its extensions. Default: nowhere. */
  log?: (line: string) => void;
  /**
   * More agents, added to Claude Code, Codex and (when SPOT_SCRIPTED_AGENT=1 or SPOT_FAKE_AGENT=1)
   * the scripted agent. One with the id of another takes its place.
   */
  agents?: AgentAdapter[];
  /** The extensions Spot ships, available to install (unit S27). Default: `extensions/`. */
  shipped?: string;
  /**
   * The extensions Spot ships that a home made for the first time starts with, installed and on
   * (unit S40): by default those whose manifest says `onByDefault` (`firstExtensions`). A desk on a
   * home that has a `desk.db` keeps what it has. A test that wants a desk with none gives [].
   */
  startWith?: readonly string[];
  /** How long a kind of artifact's check may take (unit S27): 10 s (tests: less). */
  checkMs?: number;
  /**
   * Seed mode (unit S23; SPOT_SEED=1, set by the demo alone): a request's x-spot-at header is the
   * time of what it does, passed on to the hub, and a run of the scripted agent may be started
   * with pretend figures. Without it the header is ignored and pretend figures are refused.
   */
  seed?: boolean;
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
  // A home made for the first time (unit S40): no desk.db until the store makes it.
  const fresh = !existsSync(join(home, "desk.db"));
  const store = new Store(home);
  const events = new Events();
  const mirror = new Mirror();
  let link: HubLink | null = null;
  let joining = false;
  const agents = new AgentRegistry([
    ...builtInAgents(process.env, home),
    ...(options.agents ?? []),
  ]);
  const shipped = options.shipped ?? shippedExtensions;
  // The kinds of artifact (unit S27): Spot's own and each extension's, in one registry.
  const kinds = new ArtifactKinds(
    () => events.emit("artifact-kinds", kinds.info()),
    options.checkMs,
  );

  // ── what the screens are told ─────────────────────────────────────────────

  /**
   * The todo set (unit S21) counted for the menu (unit S31): In's "New" and "Review" together
   * (unit S39), and the Dashboard's "Needs action". Out holds nothing that needs me.
   */
  const signalsOf = (me: string): Signals => {
    if (!config) return { inbox: 0, dashboard: 0 };
    const set = todo({
      me,
      tasks: mirror.tasks(),
      runs: runs.list(),
      handled: store.handled().map((record) => record.taskId),
      complete: mirror.connected,
    });
    return { inbox: inCount(set), dashboard: actionCount(set) };
  };

  const state = (): DeskState => {
    const me = config?.me.id ?? "";
    return {
      me: config?.me ?? null,
      hub: { url: config?.hubUrl ?? null, connected: mirror.connected },
      people: mirror.people(),
      signals: signalsOf(me),
      handled: config ? store.handled() : [],
    };
  };

  /** Sends `state` when it is not what was sent last. Set once the runs are known (below). */
  let lastState = "";
  const publish = (): void => {
    const now = state();
    const text = JSON.stringify(now);
    if (text === lastState) return;
    lastState = text;
    events.emit("state", now);
  };

  /**
   * Keeps a task that came from the hub; the screens hear of it when it changed. One I passed on
   * is no longer mine: it is let go, and the screens hear of it once more, so it leaves the inbox.
   */
  const took = (task: Task): Task => {
    const me = config?.me.id;
    const mine = !me || task.from === me || task.to === me;
    const changed = mine ? mirror.putTask(task) : mirror.dropTask(task.id);
    // One I sent back or passed on that is back in my inbox is live with me again: its record goes.
    const back = me !== undefined && backWithMe(task, me) && store.dropHandled(task.id);
    // Work returned to me for changes reopens my run of it (unit S22).
    if (me !== undefined && task.to === me) runs.returned(task);
    if (changed) events.emit("task", task);
    if (changed || back) publish();
    return task;
  };

  /**
   * Keeps the record of my send-back or pass (unit S16), or of a task I finished by hand (unit
   * S19), from the hub's answer, then the task: the screens hear of the task leaving my inbox and
   * of its card on my Dashboard together.
   */
  const handledNow = (task: Task): Task => {
    const record = config ? handledOf(task, config.me.id) : null;
    if (record) store.putHandled(record);
    took(task);
    publish();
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

  const seed = options.seed === true;
  /** The hub's client; `at` is passed on as the time of what it stamps (seed mode). */
  const hub = (at: string | null = null): HubClient => {
    if (!config) throw new HttpError(409, NOT_JOINED);
    return new HubClient(config.hubUrl, config.token, seed ? at : null);
  };
  /** A request's own time (seed mode, unit S23): its x-spot-at header; else null, now. */
  const atOf = (request: FastifyRequest): string | null => {
    if (!seed) return null;
    try {
      return seedTimeOf(request.headers[SEED_HEADER]);
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : String(error));
    }
  };

  // ── runs and asking ───────────────────────────────────────────────────────

  const context: DeskContext = {
    home,
    store,
    events,
    agents,
    kinds,
    me() {
      if (!config) throw new HttpError(409, NOT_JOINED);
      return config.me.id;
    },
    hub,
    seed,
    task: async (id) => mirror.task(id) ?? took(await hub().task(id)),
    took,
    personName: (id) =>
      mirror.person(id)?.name ?? (config?.me.id === id ? config.me.name : "someone"),
    settings: () => store.settings(),
    publish: () => publish(),
  };
  const runs = new Runs(context);
  const asks = new Asks(context);

  /**
   * The Definition of Done with a label for each kind it asks for (unit S27): the registry's, else
   * the one the screens sent, else the one it had: a desk without the kind still draws its chip.
   */
  const labelled = (done: DefinitionOfDone, before?: DefinitionOfDone): DefinitionOfDone => ({
    ...done,
    labels: Object.fromEntries(
      done.proofs.map((kind) => [
        kind,
        kindLabel(kind, kinds.get(kind)?.label, done.labels?.[kind], before?.labels?.[kind]),
      ]),
    ),
  });

  /**
   * What a person finishing by hand hands back (unit S19, S27): a link, a file of theirs at the
   * hub, or a line of text, as an artifact of the first kind of this desk it holds for.
   */
  const handedBack = async (body: DoneByHandBody, task: Task): Promise<Proof> => {
    const kindOf = async (ask: ArtifactAsk, value: string, name?: string) => {
      const given = name === undefined ? { value } : { value, name };
      const proof = await givenProof(ask, given, task.done.proofs, [], kinds, {
        task,
        folder: null,
      });
      if (!proof) throw new HttpError(400, "This desk has no kind of artifact handed back so.");
      return proof;
    };
    if (body.link !== undefined) return kindOf("link", body.link);
    if (body.text !== undefined) return kindOf("text", body.text);
    let found: Awaited<ReturnType<HubClient["fileRef"]>>;
    try {
      found = await hub().fileRef(body.fileId ?? "");
    } catch (error) {
      if (error instanceof HttpError && (error.status === 404 || error.status === 403)) {
        throw new HttpError(400, "That file is not one you uploaded to the hub.");
      }
      throw error;
    }
    if (found.by !== null && found.by !== config?.me.id) {
      throw new HttpError(400, "That file is not one you uploaded to the hub.");
    }
    return kindOf("file", found.file.id, found.file.name);
  };
  lastState = JSON.stringify(state());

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
          // One passed on from me while the link was down is no longer listed: let it go.
          mirror.keepTasks(tasks.map((task) => task.id));
          // One I sent back or passed on that came back to me meanwhile is live with me again.
          const me = config?.me.id;
          for (const task of tasks) if (me && backWithMe(task, me)) store.dropHandled(task.id);
          // Work returned to me for changes while the desk was closed reopens my run of it now.
          for (const task of tasks) if (me && task.to === me) runs.returned(task);
          publish();
          // Runs the hub missed while the link was down are told now.
          runs.resync();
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

  // A home kept before unit S27 is carried over once: plugins are extensions now.
  carryOver(home, store, shipped, log);
  // A new desk starts with the extensions Spot ships that say `onByDefault` (unit S40); the others
  // are installed by choice.
  startWith(store, shipped, options.startWith ?? firstExtensions(shipped), fresh, log);
  const extensions = new Extensions(
    { home, app, events, agents, kinds, settings: () => store.settings(), log },
    (list) => store.patchSettings({ extensions: list }),
    (list) => events.emit("extensions", list),
    shipped,
  );
  // Spot's own kinds of artifact, registered as an extension's main registers its own.
  extensions.startSpot(spotArtifactsFolder, spotArtifacts);

  // Extensions are switched off while the desk can still answer them.
  app.addHook("preClose", async () => {
    await extensions.close();
    events.close();
  });
  app.addHook("onClose", async () => {
    await Promise.all([runs.close(), asks.close()]);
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
    const ours = /^\/(?:api|extensions)(?:[/?#]|$)/.test(path);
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

  // The tasks I sent back or passed on, newest first (unit S16); also in the state.
  app.get("/api/handled", async () => (config ? store.handled() : []));

  // The Artifacts screen (unit S31): every file handed back as an artifact in a task I can read,
  // as its sender or as one who worked on it, newest first.
  app.get("/api/artifacts", async () => {
    if (!config) return [];
    return artifactFiles({
      me: config.me.id,
      tasks: mirror.tasks(),
      runs: runs.list(),
      agentName: (id) => agents.get(id)?.name ?? id,
    });
  });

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

    // Prompt metrics (unit S35): the hub counts, since it holds every Spot between its people; the
    // desk knows only its own and passes the question on.
    joined.get("/api/metrics", async (request) => {
      const { period } = parse(MetricsQuery, request.query ?? {});
      return hub().metrics(period);
    });

    joined.get<WithId>("/api/tasks/:id", async (request) => {
      // One the stream has not brought yet is asked of the hub.
      return mirror.task(request.params.id) ?? took(await hub().task(request.params.id));
    });

    joined.post("/api/tasks", async (request) => {
      const body = parse(SendBody, request.body);
      return took(await hub(atOf(request)).send({ ...body, done: labelled(body.done) }));
    });

    joined.post<WithId>("/api/tasks/:id/revise", async (request) => {
      const body = parse(ReviseBody, request.body);
      const before = mirror.task(request.params.id)?.done;
      return took(
        await hub(atOf(request)).revise(request.params.id, {
          ...body,
          done: labelled(body.done, before),
        }),
      );
    });

    joined.post<WithId>("/api/tasks/:id/withdraw", async (request) =>
      took(await hub(atOf(request)).withdraw(request.params.id)),
    );

    // Out of the bin, back to where it was (unit S36): passed on to the hub.
    joined.post<WithId>("/api/tasks/:id/restore", async (request) =>
      took(await hub(atOf(request)).restore(request.params.id)),
    );

    // Sent back: the desk keeps its own record of it (unit S16), for my Dashboard.
    joined.post<WithId>("/api/tasks/:id/reject", async (request) =>
      handledNow(
        await hub(atOf(request)).reject(request.params.id, parse(RejectBody, request.body)),
      ),
    );

    // The receiver hands a waiting task to someone else: passed on to the hub. The desk keeps its
    // own record of it (unit S16): the hub no longer lets me read it.
    joined.post<WithId>("/api/tasks/:id/pass", async (request) =>
      handledNow(await hub(atOf(request)).pass(request.params.id, parse(PassBody, request.body))),
    );

    // The receiver finishes a waiting task by hand (unit S19), with a link or a file: passed on to
    // the hub. The desk keeps its own record of it, for my Dashboard: the task has no run.
    joined.post<WithId>("/api/tasks/:id/done-by-hand", async (request) => {
      const body = parse(DoneByHandBody, request.body);
      const id = request.params.id;
      const task = mirror.task(id) ?? took(await hub().task(id));
      const artifact = await handedBack(body, task);
      return handledNow(
        await hub(atOf(request)).doneByHand(id, {
          summary: body.summary,
          artifact,
        }),
      );
    });

    // Review before done (unit S22): the sender signs the work off, or returns it with what should
    // change; passed on to the hub.
    joined.post<WithId>("/api/tasks/:id/sign-off", async (request) =>
      took(await hub(atOf(request)).signOff(request.params.id)),
    );

    joined.post<WithId>("/api/tasks/:id/return", async (request) =>
      took(await hub(atOf(request)).returnWork(request.params.id, parse(ReturnBody, request.body))),
    );

    // The receiver's one line to the sender once the run has ended: passed on to the hub.
    joined.put<WithId>("/api/tasks/:id/note", async (request) =>
      took(await hub(atOf(request)).note(request.params.id, parse(NoteBody, request.body))),
    );

    // The receipt as data (unit S17): passed on to the hub, once the hub has been told how this
    // desk's run of the task ended. The receiver's desk answers from its own run when the hub
    // cannot be reached.
    joined.get<WithId>("/api/tasks/:id/receipt", async (request) => {
      const id = request.params.id;
      await runs.settled(id);
      try {
        return await hub().receipt(id);
      } catch (error) {
        if (!(error instanceof HttpError) || error.status !== 502) throw error;
        const task = mirror.task(id);
        const own = task ? runs.ownReceipt(task) : null;
        if (!own) throw error;
        return own;
      }
    });

    joined.post<WithId>("/api/tasks/:id/execute", async (request) =>
      runs.execute(request.params.id, parse(ExecuteBody, request.body), atOf(request)),
    );

    joined.get<WithId>("/api/tasks/:id/ask", async (request) => asks.lines(request.params.id));

    joined.post<WithId>("/api/tasks/:id/ask", async (request, reply) => {
      await asks.ask(request.params.id, parse(AskBody, request.body));
      return reply.code(204).send();
    });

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
        return hub(atOf(request)).upload(name, bytes, mime);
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
      // however slowly the page (or an extension) reads the answer.
      return reply.send(Buffer.from(await res.arrayBuffer()));
    });
  });

  // ── runs ──────────────────────────────────────────────────────────────────

  app.get("/api/runs", async () => runs.list());

  app.get<WithId>("/api/runs/:id", async (request) => runs.get(request.params.id));

  app.get<WithId & { Querystring: { after?: unknown } }>("/api/runs/:id/log", async (request) => {
    const after = request.query.after === undefined ? 0 : Number(request.query.after);
    if (!Number.isInteger(after) || after < 0)
      throw new HttpError(400, "after is a seq: 0 or more.");
    return runs.log(request.params.id, after);
  });

  app.post<WithId>("/api/runs/:id/say", async (request, reply) => {
    await runs.say(request.params.id, parse(SayBody, request.body).text, atOf(request));
    return reply.code(204).send();
  });

  app.post<WithId>("/api/runs/:id/stop", async (request) =>
    runs.stop(request.params.id, atOf(request)),
  );

  app.post<WithId>("/api/runs/:id/permit", async (request) =>
    runs.permit(request.params.id, parse(PermitBody, request.body).allow, atOf(request)),
  );

  app.post<WithId>("/api/runs/:id/check", async (request) =>
    runs.check(request.params.id, atOf(request)),
  );

  // Accepted by hand (unit S22), with a link or a file of the person's own when one is given.
  app.post<WithId>("/api/runs/:id/done", async (request) =>
    runs.done(request.params.id, parse(AcceptBody, request.body ?? {}), atOf(request)),
  );

  app.get("/api/agents", async () => agents.info());

  // The scripted agent's time between its lines (unit S18): the demo's seeding runs its examples
  // quickly, then gives the desk back its pace. 404 when the desk has no scripted agent.
  app.put("/api/agents/fake/delay", async (request, reply) => {
    const { ms } = parse(DelayBody, request.body);
    const scripted = agents.get("fake");
    if (!scripted || !isPaced(scripted)) {
      throw new HttpError(404, "This desk has no scripted agent.");
    }
    scripted.pace(ms);
    return reply.code(204).send();
  });

  // ── settings and folders ──────────────────────────────────────────────────

  app.get("/api/settings", async () => store.settings());

  app.patch("/api/settings", async (request) => {
    const patch = parse(SettingsPatch, request.body ?? {});
    if (patch.folders) patch.folders = checkFolders(patch.folders);
    if (patch.extensions) {
      const seen = new Set<string>();
      patch.extensions = patch.extensions.flatMap(({ id, path, enabled }): ExtensionSetting[] => {
        if (id !== undefined) {
          if (seen.has(`id:${id}`)) return [];
          seen.add(`id:${id}`);
          return [{ id, enabled }];
        }
        if (!path || !isAbsolute(path))
          throw new HttpError(400, `extensions: ${path} is not an absolute path.`);
        const full = resolve(path);
        if (seen.has(full)) return [];
        seen.add(full);
        return [{ path: full, enabled }];
      });
    }
    store.patchSettings(patch);
    if (patch.extensions) await extensions.sync();
    return store.settings();
  });

  app.get<{ Querystring: { under?: unknown } }>("/api/folders", async (request) => {
    const under = request.query.under;
    if (under !== undefined && typeof under !== "string") {
      throw new HttpError(400, "under is one path.");
    }
    return listFolders(under || homedir(), homedir());
  });

  // ── extensions (design section 9, unit S27) ──────────────────────────────

  app.get("/api/extensions", async () => extensions.list());

  app.post("/api/extensions", async (request) => {
    const body = parse(ExtensionAddBody, request.body);
    return body.id !== undefined ? extensions.install(body.id) : extensions.add(body.path ?? "");
  });

  app.patch<WithId>("/api/extensions/:id", async (request) =>
    extensions.setEnabled(request.params.id, parse(ExtensionPatchBody, request.body).enabled),
  );

  app.delete<WithId>("/api/extensions/:id", async (request, reply) => {
    await extensions.remove(request.params.id);
    return reply.code(204).send();
  });

  // The kinds of artifact this desk has (unit S27): every chip, picker and field is drawn from it.
  app.get("/api/artifact-kinds", async () => kinds.info());

  type ExtensionPath = { Params: { id: string; "*": string } };

  // An extension's own routes, while it is on.
  app.all<ExtensionPath>("/extensions/:id/api/*", async (request, reply) => {
    const found = extensions.route(request.params.id, request.method, request.params["*"]);
    if (!found) throw new HttpError(404, "Not found.");
    (request as { params: unknown }).params = found.params;
    let answer: unknown;
    try {
      answer = await found.handler(request, reply);
    } catch (error) {
      // An error with its own status answers with it and its words, a 5xx too (an extension's
      // "did not answer" from a far service is 502); one without a status stays the desk's 500.
      const status = (error as { statusCode?: unknown }).statusCode;
      if (typeof status === "number" && status >= 400 && status < 600 && error instanceof Error) {
        throw new HttpError(status, error.message);
      }
      throw error;
    }
    if (reply.sent) return reply;
    if (answer === undefined) return reply.code(204).send();
    return answer;
  });

  // An extension's own events (`spot.emit`, unit S27), for its own page alone: the page asking is
  // one served under `/extensions/<id>/`.
  app.get<WithId>("/extensions/:id/events", async (request, reply) => {
    const id = request.params.id;
    let page = "";
    try {
      page = new URL(request.headers.referer ?? "").pathname;
    } catch {
      page = "";
    }
    if (!page.startsWith(`/extensions/${id}/`)) {
      throw new HttpError(403, `Only ${id}'s own page hears its events.`);
    }
    reply.hijack();
    if (!extensions.stream(id, reply.raw)) {
      reply.raw.writeHead(404, { "content-type": "application/json" });
      reply.raw.end(JSON.stringify({ error: "Not found." }));
    }
  });

  // An extension's own files.
  app.get<ExtensionPath>("/extensions/:id/*", async (request, reply) => {
    const folder = extensions.files(request.params.id);
    if (!folder) throw new HttpError(404, "Not found.");
    return sendFileIn(folder, request.params["*"], reply);
  });

  app.get("/spot-client.js", async (_request, reply) =>
    reply
      .header("content-type", "text/javascript; charset=utf-8")
      .header("cache-control", "no-cache")
      .send(clientScript()),
  );

  app.get("/spot-tokens.css", async (_request, reply) =>
    reply
      .header("content-type", "text/css; charset=utf-8")
      .header("cache-control", "no-cache")
      .send(tokensSheet()),
  );

  // ── the event stream ──────────────────────────────────────────────────────

  app.get("/api/events", async (_request, reply) => {
    reply.hijack();
    events.add(reply.raw);
  });

  // Last, once every route is there: an extension's activate may call the desk API at once.
  await extensions.start();

  return app;
}
