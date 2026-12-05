import { createHash, randomBytes, randomUUID, timingSafeEqual } from "node:crypto";
import { createReadStream, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  type Action,
  type ActionInput,
  ARTIFACT_MISSING,
  allowed,
  anyArtifact,
  apply,
  artifactHolds,
  askOf,
  defaultAvatar,
  doneRefusal,
  type FileRef,
  FinishBody,
  HubDoneByHandBody,
  handedBackIds,
  JoinBody,
  MetricsQuery,
  measure,
  moveRefusal,
  NoteBody,
  ownTask,
  PassBody,
  PatchMeBody,
  type Person,
  ProgressBody,
  type Proof,
  passRefusal,
  RejectBody,
  ReturnBody,
  ReviseBody,
  receiptOf,
  SEED_HEADER,
  SendBody,
  StartBody,
  seedTimeOf,
  type Task,
  UPLOADER_HEADER,
  UploadQuery,
} from "@spot/core";
import Fastify, { type FastifyError, type FastifyInstance, type FastifyRequest } from "fastify";
import type { z } from "zod";
import { Events } from "./events.ts";
import { Store } from "./store.ts";

/*
 * The hub (design section 5): the shared mailbox for people, tasks and files. It runs no agents.
 */

export const MAX_FILE_BYTES = 25 * 1024 * 1024;

export type HubOptions = {
  /** The home folder: `hub.db`, `hub.json` and `files/`. */
  home: string;
  /** The invite code. Without one, the code kept in `hub.json` is used (made on first start). */
  invite?: string;
  /**
   * Seed mode (unit S23; `SPOT_SEED=1`, which the demo sets, and since S35 the e2e tests' hub): a
   * request's `x-spot-at` header is "now" for what it stamps. Off, the header is ignored.
   */
  seed?: boolean;
};

declare module "fastify" {
  interface FastifyRequest {
    /** Whoever the bearer token belongs to; set on every route but the open ones. */
    me: Person;
    /** "Now" for what this request stamps: the time, or in seed mode its `x-spot-at` (unit S23). */
    now: string;
  }
  interface FastifyContextConfig {
    /** The route needs no token. */
    open?: boolean;
  }
}

/** An answer of `{ error }` with this status. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** The invite given, or the one kept in `<home>/hub.json`, made there on first start. */
export function readInvite(home: string, invite?: string): string {
  if (invite) return invite;
  mkdirSync(home, { recursive: true });
  const file = join(home, "hub.json");
  if (existsSync(file)) {
    const saved = JSON.parse(readFileSync(file, "utf8")) as { invite?: unknown };
    if (typeof saved.invite === "string" && saved.invite !== "") return saved.invite;
  }
  const made = randomBytes(8).toString("hex");
  writeFileSync(file, `${JSON.stringify({ invite: made }, null, 2)}\n`, { mode: 0o600 });
  return made;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest();
const sameText = (a: string, b: string) => timingSafeEqual(sha256(a), sha256(b));
const now = () => new Date().toISOString();

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) =>
    issue.path.length > 0 ? `${issue.path.join(".")}: ${issue.message}` : issue.message,
  );
  throw new HttpError(400, problems.join("; "));
}

type WithId = { Params: { id: string } };

export async function buildHub(options: HubOptions): Promise<FastifyInstance> {
  const invite = readInvite(options.home, options.invite);
  const store = new Store(options.home);
  const events = new Events();
  // Closing ends every connection, even one still answering: otherwise a connection whose answer
  // ends just after `close` began is kept alive (72 s) and holds the close up.
  const app = Fastify({ logger: false, forceCloseConnections: true });

  app.addHook("preClose", async () => events.close());
  app.addHook("onClose", async () => store.close());

  app.setErrorHandler<FastifyError | HttpError>((error, _request, reply) => {
    if (error instanceof HttpError) return reply.code(error.status).send({ error: error.message });
    const status = typeof error.statusCode === "number" ? error.statusCode : 500;
    if (status < 500) return reply.code(status).send({ error: error.message });
    console.error(error);
    return reply.code(500).send({ error: "Something went wrong on the hub." });
  });
  app.setNotFoundHandler((_request, reply) => reply.code(404).send({ error: "Not found." }));

  // JSON, where an empty body counts as no body (so `POST /tasks/:id/withdraw` needs none).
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

  app.decorateRequest("me", null as unknown as Person);
  app.decorateRequest("now", "");
  // Every request stamps one "now"; in seed mode, the time its x-spot-at header gives (unit S23).
  app.addHook("onRequest", async (request) => {
    request.now = now();
    if (!options.seed) return;
    try {
      request.now = seedTimeOf(request.headers[SEED_HEADER]) ?? request.now;
    } catch (error) {
      throw new HttpError(400, error instanceof Error ? error.message : String(error));
    }
  });
  app.addHook("onRequest", async (request) => {
    if (request.routeOptions.config.open) return;
    const token = /^Bearer\s+(\S+)\s*$/i.exec(request.headers.authorization ?? "")?.[1];
    const person = token ? store.personByTokenHash(sha256(token).toString("hex")) : null;
    if (!person) throw new HttpError(401, "This needs a token: Authorization: Bearer <token>.");
    request.me = person;
  });

  // ── people ────────────────────────────────────────────────────────────────

  app.post("/join", { config: { open: true } }, async (request) => {
    const body = parse(JoinBody, request.body);
    if (!sameText(body.invite, invite)) throw new HttpError(403, "That is not this hub's invite.");
    if (store.nameHolder(body.name)) throw new HttpError(409, `The name ${body.name} is taken.`);
    const person: Person = {
      id: randomUUID(),
      name: body.name,
      avatar: body.avatar ?? defaultAvatar(body.name),
      joinedAt: request.now,
    };
    const token = randomBytes(32).toString("hex");
    store.addPerson(person, sha256(token).toString("hex"));
    events.person(person);
    return { token, person };
  });

  app.get("/me", async (request) => request.me);

  app.patch("/me", async (request) => {
    const body = parse(PatchMeBody, request.body ?? {});
    const me = request.me;
    if (body.name !== undefined) {
      const holder = store.nameHolder(body.name);
      if (holder !== null && holder !== me.id) {
        throw new HttpError(409, `The name ${body.name} is taken.`);
      }
    }
    const next: Person = { ...me, name: body.name ?? me.name, avatar: body.avatar ?? me.avatar };
    store.updatePerson(next);
    events.person(next);
    return next;
  });

  app.get("/people", async () => store.people());

  // ── tasks ─────────────────────────────────────────────────────────────────

  /** The task, if the person sent or received it; anyone else is told it does not exist. */
  const taskOf = (request: FastifyRequest, id: string): Task => {
    const task = store.task(id);
    if (!task || (task.from !== request.me.id && task.to !== request.me.id)) {
      throw new HttpError(404, "There is no such Spot.");
    }
    return task;
  };

  /** The files, each of which the person must have uploaded. */
  const uploadedBy = (personId: string, ids: string[]): FileRef[] =>
    [...new Set(ids)].map((id) => {
      const found = store.file(id);
      if (!found || found.byId !== personId) {
        throw new HttpError(400, `${id} is not a file you uploaded.`);
      }
      return found.file;
    });

  /**
   * A file handed back as an artifact, as the hub keeps it (unit S31): its name, its size and who
   * handed it back, from the hub's record of the file; when, as the desk says, else when it came.
   */
  const handedFile = (proof: Proof): Proof => {
    const found = store.file(proof.value);
    if (!found) return proof;
    const { file, byId, at } = found;
    // When it was handed back: as the desk says (it knows the moment), else when it came here.
    return { ...proof, name: file.name, size: file.size, by: byId, at: proof.at ?? at };
  };

  /** Keeps the task and tells its two people, and `also` (one who has just passed it on). */
  const save = (task: Task, also?: string): Task => {
    store.saveTask(task);
    events.task(task, also);
    return task;
  };

  app.post("/tasks", async (request) => {
    const body = parse(SendBody, request.body);
    const me = request.me;
    if (!store.person(body.to)) throw new HttpError(400, "There is nobody with that id here.");
    // The Definition of Done may be left empty only on a task to myself (unit S19).
    const refused = doneRefusal(body, "send", me.id, body.to);
    if (refused) throw new HttpError(400, refused);
    const files = uploadedBy(me.id, body.fileIds);
    const input = { id: randomUUID(), ...body, files };
    return save(apply(null, me.id, "send", input, request.now));
  });

  app.get("/tasks", async (request) => store.tasksOf(request.me.id));

  app.get<WithId>("/tasks/:id", async (request) => taskOf(request, request.params.id));

  /** A route for one move of the table: 404, then 403, then the body (400), then the move. */
  const move =
    <A extends Exclude<Action, "send">>(
      action: A,
      read: (request: FastifyRequest<WithId>, task: Task) => ActionInput[A],
    ) =>
    async (request: FastifyRequest<WithId>): Promise<Task> => {
      const task = taskOf(request, request.params.id);
      if (action === "reject" && ownTask(task)) {
        throw new HttpError(403, "A Spot of your own is not sent back: remove it instead.");
      }
      if (!allowed(task, request.me.id, action)) {
        throw new HttpError(403, moveRefusal(action, task.status));
      }
      return save(apply(task, request.me.id, action, read(request, task), request.now));
    };

  app.post<WithId>(
    "/tasks/:id/revise",
    move("revise", (request, task) => {
      const { fileIds, ...body } = parse(ReviseBody, request.body);
      // A task for someone else keeps its Definition of Done; one of my own may leave it empty.
      const refused = doneRefusal(body, "revise", task.from, task.to);
      if (refused) throw new HttpError(400, refused);
      return { ...body, files: uploadedBy(request.me.id, fileIds) };
    }),
  );
  app.post<WithId>(
    "/tasks/:id/withdraw",
    move("withdraw", () => ({})),
  );
  // Unit S36: the sender takes a withdrawn task out of the bin, back to where it was; its receiver
  // hears of it as of any move and has it again.
  app.post<WithId>(
    "/tasks/:id/restore",
    move("restore", () => ({})),
  );
  app.post<WithId>(
    "/tasks/:id/reject",
    move("reject", (request) => parse(RejectBody, request.body)),
  );
  app.post<WithId>(
    "/tasks/:id/start",
    move("start", (request, task) => {
      // A task of my own is run only once its Definition of Done is written (unit S19).
      const refused = doneRefusal(task, "start", task.from, task.to);
      if (refused) throw new HttpError(409, refused);
      return parse(StartBody, request.body);
    }),
  );
  app.post<WithId>(
    "/tasks/:id/progress",
    move("progress", (request) => parse(ProgressBody, request.body)),
  );
  app.post<WithId>(
    "/tasks/:id/finish",
    move("finish", (request) => {
      const body = parse(FinishBody, request.body);
      // A file handed back as proof is one the receiver uploaded; its name is the hub's record.
      // One said to hold that does not have the form its kind asks (a link of no address, say) is
      // kept as not held. The hub knows no kind (unit S27): the desk checked each, and says.
      const proofs = body.proofs.map((given) => {
        const proof = { ...given, ok: artifactHolds(given) };
        if (askOf(proof) !== "file" || proof.value === "") return proof;
        uploadedBy(request.me.id, [proof.value]);
        return handedFile(proof);
      });
      // An artifact always (unit S22): nothing is done, or goes to review, without one that holds:
      // one of the right form, a file at the hub (above), that the desk's check of its kind held.
      if (body.outcome === "done" && !anyArtifact(proofs)) {
        throw new HttpError(422, ARTIFACT_MISSING);
      }
      // What was given the agent was given by the receiver: the one finishing the run.
      const inputs = body.inputs.map((input) => ({ ...input, by: request.me.id }));
      return { ...body, proofs, inputs };
    }),
  );

  // Review before done (unit S22): the sender signs the work off, or returns it with what should
  // change; only while it is in review.
  app.post<WithId>(
    "/tasks/:id/sign-off",
    move("sign-off", () => ({})),
  );
  app.post<WithId>(
    "/tasks/:id/return",
    move("return", (request) => parse(ReturnBody, request.body)),
  );

  // The receipt as data (unit S17): for the sender and the person the task is with, as the task's
  // result is; anyone else is refused. 404 while the task has no result.
  app.get<WithId>("/tasks/:id/receipt", async (request) => {
    const task = store.task(request.params.id);
    if (!task) throw new HttpError(404, "There is no such Spot.");
    const me = request.me.id;
    if (task.from !== me && task.to !== me) {
      throw new HttpError(403, "Only the sender and the person the Spot is with read its receipt.");
    }
    if (!task.result)
      throw new HttpError(404, "The Spot has no receipt yet: no run of it has ended.");
    const files = handedBackIds(task.result.proofs).flatMap((id) => {
      const found = store.file(id);
      return found ? [found.file] : [];
    });
    return receiptOf(task, task.result, files);
  });

  // The receiver's one line to the sender, once the run has ended (design section 5).
  app.put<WithId>("/tasks/:id/note", async (request) => {
    const task = taskOf(request, request.params.id);
    if (task.to !== request.me.id) {
      throw new HttpError(403, "Only the person the Spot was sent to writes its note.");
    }
    if (!allowed(task, request.me.id, "note")) {
      throw new HttpError(409, moveRefusal("note", task.status));
    }
    const { note } = parse(NoteBody, request.body);
    return save(apply(task, request.me.id, "note", { note }, request.now));
  });

  // The receiver hands a waiting task to someone else (design section 5). The one who passed it is
  // told too, so it leaves their inbox; from then on it is not theirs to read.
  app.post<WithId>("/tasks/:id/pass", async (request) => {
    const task = taskOf(request, request.params.id);
    const me = request.me.id;
    if (task.to !== me) {
      throw new HttpError(403, "Only the person the Spot is with passes it on.");
    }
    if (!allowed(task, me, "pass")) {
      throw new HttpError(409, moveRefusal("pass", task.status));
    }
    const missing = doneRefusal(task, "pass", task.from, task.to);
    if (missing) throw new HttpError(409, missing);
    const { to } = parse(PassBody, request.body);
    const refused = passRefusal(task, me, to);
    if (refused) throw new HttpError(400, refused);
    if (!store.person(to)) throw new HttpError(400, "There is nobody with that id here.");
    return save(apply(task, me, "pass", { to }, request.now), me);
  });

  // The receiver finishes a waiting task by hand (unit S19): a merge, a reply, a test by hand. No
  // run: the result says so, with the artifact given (a link, or a file they uploaded) as held.
  app.post<WithId>("/tasks/:id/done-by-hand", async (request) => {
    const task = taskOf(request, request.params.id);
    const me = request.me.id;
    if (task.to !== me) {
      throw new HttpError(403, "Only the person the Spot is with finishes it by hand.");
    }
    if (!allowed(task, me, "done-by-hand")) {
      throw new HttpError(409, moveRefusal("done-by-hand", task.status));
    }
    const missing = doneRefusal(task, "done-by-hand", task.from, task.to);
    if (missing) throw new HttpError(409, missing);
    const body = parse(HubDoneByHandBody, request.body);
    // What was handed back, as the desk checked it (unit S27: the hub knows no kind). A file is one
    // the person uploaded; its name is the hub's record.
    let artifact: Proof = { ...body.artifact, ok: artifactHolds(body.artifact) };
    if (askOf(artifact) === "file") {
      const [file] = uploadedBy(me, [artifact.value]);
      if (!file) throw new HttpError(400, "That file is not one you uploaded to the hub.");
      artifact = handedFile(artifact);
    }
    if (!artifact.ok) {
      const why = artifact.note ? `: ${artifact.note}` : ".";
      throw new HttpError(422, `What was handed back does not hold${why}`);
    }
    return save(apply(task, me, "done-by-hand", { summary: body.summary, artifact }, request.now));
  });

  // ── Prompt metrics (unit S35) ─────────────────────────────────────────────

  // For a period, every person's numbers, and the asker's own most used words; nobody is given
  // another's words, and no prompt or other text is in the answer. Everyone on the hub may read
  // everyone's numbers, their own included (the owner: "everyone can see everyone for now").
  app.get("/metrics", async (request) => {
    const { period } = parse(MetricsQuery, request.query ?? {});
    return measure(store.allTasks(), store.people(), request.me.id, period, request.now);
  });

  // ── files ─────────────────────────────────────────────────────────────────

  await app.register(async (files) => {
    // Raw bytes of any type, JSON included.
    files.removeAllContentTypeParsers();
    files.addContentTypeParser(
      "*",
      { parseAs: "buffer", bodyLimit: MAX_FILE_BYTES },
      (_request, body, done) => done(null, body),
    );
    files.post("/files", { bodyLimit: MAX_FILE_BYTES }, async (request) => {
      const { name } = parse(UploadQuery, request.query);
      const bytes = Buffer.isBuffer(request.body) ? request.body : Buffer.alloc(0);
      const mime = request.headers["content-type"]?.trim() || "application/octet-stream";
      const file: FileRef = { id: randomUUID(), name, size: bytes.length, mime };
      store.addFile(file, bytes, request.me.id, request.now);
      return file;
    });
  });

  app.get<WithId>("/files/:id", async (request, reply) => {
    const found = store.file(request.params.id);
    if (!found) throw new HttpError(404, "There is no such file.");
    if (!store.canRead(found.file.id, request.me.id)) {
      throw new HttpError(403, "That file is not yours to read.");
    }
    return (
      reply
        .header("content-type", found.file.mime)
        .header("content-length", found.file.size)
        .header(
          "content-disposition",
          `inline; filename*=UTF-8''${encodeURIComponent(found.file.name)}`,
        )
        .header("x-content-type-options", "nosniff")
        .header("content-security-policy", "sandbox")
        // Who uploaded it: a receiver's desk hands back only a file of its own (unit S25).
        .header(UPLOADER_HEADER, found.byId)
        .send(createReadStream(store.filePath(found.file.id)))
    );
  });

  // ── events ────────────────────────────────────────────────────────────────

  app.get("/events", async (request, reply) => {
    reply.hijack();
    events.add(request.me.id, reply.raw);
  });

  return app;
}
