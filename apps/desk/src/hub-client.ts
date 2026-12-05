import {
  type FileRef,
  type FinishBody,
  type HubDoneByHandBody,
  type JoinBody,
  type JoinResult,
  Metrics,
  type NoteBody,
  type PassBody,
  type PatchMeBody,
  type Period,
  Person,
  type ProgressBody,
  Receipt,
  type RejectBody,
  type ReturnBody,
  type ReviseBody,
  SEED_HEADER,
  type SendBody,
  type StartBody,
  Task,
  UPLOADER_HEADER,
} from "@spot/core";
import { HttpError } from "./errors.ts";

/*
 * The desk's side of the hub (design section 5): each route over fetch, and `HubLink`, which
 * follows the hub's event stream, reloads people and tasks each time it connects, and connects
 * again 3 s after it is lost.
 *
 * Every failure is an `HttpError`: the hub's own status and words, or 502 when the hub cannot be
 * reached or does not answer in time.
 */

/** How long a call (not a file) may take before the hub counts as not answering. */
const CALL_MS = 15_000;

export class HubClient {
  /**
   * `at` (seed mode, unit S23): sent as the x-spot-at header with each call and file, the time
   * of what the hub stamps. The hub honours it only when started with SPOT_SEED=1.
   */
  constructor(
    readonly url: string,
    private readonly token: string,
    private readonly at: string | null = null,
  ) {}

  /** `POST /join` on the hub at `url`: the only call without a token. */
  static async join(url: string, body: JoinBody): Promise<JoinResult> {
    return answer(
      url,
      await reach(url, `${url}/join`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(CALL_MS),
      }),
    );
  }

  me = () => this.call<Person>("GET", "/me");
  patchMe = (body: PatchMeBody) => this.call<Person>("PATCH", "/me", body);
  people = () => this.call<Person[]>("GET", "/people");
  tasks = () => this.call<Task[]>("GET", "/tasks");
  task = (id: string) => this.call<Task>("GET", `/tasks/${encodeURIComponent(id)}`);
  send = (body: SendBody) => this.call<Task>("POST", "/tasks", body);
  revise = (id: string, body: ReviseBody) => this.move(id, "revise", body);
  withdraw = (id: string) => this.move(id, "withdraw");
  restore = (id: string) => this.move(id, "restore");
  reject = (id: string, body: RejectBody) => this.move(id, "reject", body);
  start = (id: string, body: StartBody) => this.move(id, "start", body);
  progress = (id: string, body: ProgressBody) => this.move(id, "progress", body);
  finish = (id: string, body: FinishBody) => this.move(id, "finish", body);
  pass = (id: string, body: PassBody) => this.move(id, "pass", body);
  doneByHand = (id: string, body: HubDoneByHandBody) => this.move(id, "done-by-hand", body);
  signOff = (id: string) => this.move(id, "sign-off", {});
  returnWork = (id: string, body: ReturnBody) => this.move(id, "return", body);
  note = (id: string, body: NoteBody) =>
    this.call<Task>("PUT", `/tasks/${encodeURIComponent(id)}/note`, body);
  /** Prompt metrics for a period (unit S35): everyone's numbers, and my own words. */
  metrics = async (period: Period): Promise<Metrics> =>
    Metrics.parse(await this.call<unknown>("GET", `/metrics?period=${period}`));
  /** The receipt as data, read as it is now (unit S30: one kept with follow-ups and turns, without). */
  receipt = async (id: string): Promise<Receipt> =>
    Receipt.parse(await this.call<unknown>("GET", `/tasks/${encodeURIComponent(id)}/receipt`));

  /** `POST /files?name=`: the bytes as they are, with their own content type. */
  async upload(name: string, bytes: Uint8Array, mime: string): Promise<FileRef> {
    const res = await reach(this.url, `${this.url}/files?name=${encodeURIComponent(name)}`, {
      method: "POST",
      headers: { ...this.auth(), "content-type": mime },
      body: bytes,
    });
    return answer(this.url, res);
  }

  /** `GET /files/:id`: the hub's answer, its body not yet read. Refusals are thrown. */
  async download(id: string): Promise<Response> {
    const res = await reach(this.url, `${this.url}/files/${encodeURIComponent(id)}`, {
      headers: this.auth(),
    });
    if (!res.ok) await answer(this.url, res);
    return res;
  }

  /**
   * The file as the hub keeps it, from `GET /files/:id`'s headers (its bytes are not read), and who
   * uploaded it (null from a hub that does not say): a file is at the hub when this answers.
   * Refusals are thrown (404: there is no such file).
   */
  async fileRef(id: string): Promise<{ file: FileRef; by: string | null }> {
    const res = await this.download(id);
    await res.body?.cancel();
    const disposition = res.headers.get("content-disposition") ?? "";
    const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition)?.[1];
    const file = {
      id,
      name: encoded ? decodeURIComponent(encoded) : id,
      size: Number(res.headers.get("content-length") ?? 0),
      mime: res.headers.get("content-type") ?? "application/octet-stream",
    };
    return { file, by: res.headers.get(UPLOADER_HEADER) };
  }

  /** `GET /events`: the open stream, its body not yet read. */
  async events(signal: AbortSignal): Promise<ReadableStream<Uint8Array>> {
    const res = await reach(this.url, `${this.url}/events`, { headers: this.auth(), signal });
    if (!res.ok) await answer(this.url, res);
    if (!res.body) throw new HttpError(502, "The hub's event stream has no body.");
    return res.body;
  }

  private auth(): Record<string, string> {
    return {
      authorization: `Bearer ${this.token}`,
      ...(this.at ? { [SEED_HEADER]: this.at } : {}),
    };
  }

  private move(id: string, action: string, body?: object): Promise<Task> {
    return this.call<Task>("POST", `/tasks/${encodeURIComponent(id)}/${action}`, body);
  }

  private async call<T>(method: string, path: string, body?: object): Promise<T> {
    const res = await reach(this.url, `${this.url}${path}`, {
      method,
      headers: {
        ...this.auth(),
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(CALL_MS),
    });
    return answer(this.url, res);
  }
}

/** fetch, with a failure to reach the hub as a 502. */
async function reach(hubUrl: string, url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (error) {
    if (init.signal?.aborted && init.signal.reason?.name !== "TimeoutError") throw error;
    const why = init.signal?.aborted ? "did not answer in time" : "cannot be reached";
    throw new HttpError(502, `The hub at ${hubUrl} ${why}.`);
  }
}

/** The answer's JSON, or the hub's `{ error }` thrown with its status. */
async function answer<T>(hubUrl: string, res: Response): Promise<T> {
  let body: unknown;
  try {
    body = await res.json();
  } catch {
    if (res.ok)
      throw new HttpError(502, `The hub at ${hubUrl} answered something that is not JSON.`);
  }
  if (res.ok) return body as T;
  const error = (body as { error?: unknown } | undefined)?.error;
  throw new HttpError(
    res.status,
    typeof error === "string" ? error : `The hub at ${hubUrl} answered ${res.status}.`,
  );
}

// ── following the hub ──────────────────────────────────────────────────────

export type LinkHandlers = {
  /** The stream is open and people and tasks were loaded again. */
  connected(people: Person[], tasks: Task[]): void;
  task(task: Task): void;
  person(person: Person): void;
  /** The stream could not be opened, or was lost. Called once for each failed attempt. */
  disconnected(reason: string): void;
};

export type LinkOptions = {
  /** How long to wait before trying again; 3 s. */
  retryMs?: number;
  /** A stream with nothing on it for this long (the hub pings every 25 s) counts as lost; 60 s. */
  idleMs?: number;
};

export class HubLink {
  private readonly stopping = new AbortController();
  private readonly first = settled();
  private loop: Promise<void> | null = null;
  private readonly retryMs: number;
  private readonly idleMs: number;

  constructor(
    private readonly client: HubClient,
    private readonly handlers: LinkHandlers,
    options: LinkOptions = {},
  ) {
    this.retryMs = options.retryMs ?? 3000;
    this.idleMs = options.idleMs ?? 60_000;
  }

  /** Starts following. The promise is kept after the first attempt, whether it worked or not. */
  start(): Promise<void> {
    this.loop ??= this.run();
    return this.first.promise;
  }

  /** Stops following and waits until it has stopped. */
  async stop(): Promise<void> {
    this.stopping.abort();
    this.first.resolve();
    await this.loop;
  }

  private async run(): Promise<void> {
    const stop = this.stopping.signal;
    while (!stop.aborted) {
      const reason = await this.once();
      this.first.resolve();
      if (stop.aborted) return;
      this.handlers.disconnected(reason);
      await sleep(this.retryMs, stop);
    }
  }

  /** One connection, from opening the stream until it ends. Returns why it ended. */
  private async once(): Promise<string> {
    const attempt = new AbortController();
    const abort = () => attempt.abort();
    this.stopping.signal.addEventListener("abort", abort, { once: true });
    try {
      const body = await this.client.events(attempt.signal);
      // Opened first, so nothing that happens while loading is missed: it waits on the stream.
      const [people, tasks] = await Promise.all([this.client.people(), this.client.tasks()]);
      if (attempt.signal.aborted) return "stopped";
      this.handlers.connected(people, tasks);
      this.first.resolve();
      await readEvents(body, this.idleMs, abort, (event, data) => {
        if (event === "task") {
          const task = Task.safeParse(data);
          if (task.success) this.handlers.task(task.data);
        } else if (event === "person") {
          const person = Person.safeParse(data);
          if (person.success) this.handlers.person(person.data);
        }
      });
      return "The hub closed the event stream.";
    } catch (error) {
      if (attempt.signal.aborted && !this.stopping.signal.aborted) {
        return "The hub's event stream went quiet.";
      }
      return error instanceof Error ? error.message : String(error);
    } finally {
      this.stopping.signal.removeEventListener("abort", abort);
      attempt.abort();
    }
  }
}

/**
 * Reads server-sent events until the stream ends, calling `on` with each event's name and data
 * (parsed as JSON). Comment lines are skipped. Nothing for `idleMs` calls `quiet`.
 */
export async function readEvents(
  body: ReadableStream<Uint8Array>,
  idleMs: number,
  quiet: () => void,
  on: (event: string, data: unknown) => void,
): Promise<void> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const idle = setTimeout(quiet, idleMs);
  idle.unref();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      idle.refresh();
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n?/g, "\n");
      for (let at = buffer.indexOf("\n\n"); at >= 0; at = buffer.indexOf("\n\n")) {
        const block = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        let event = "message";
        const data: string[] = [];
        for (const line of block.split("\n")) {
          if (line.startsWith("event:")) event = line.slice(6).trim();
          else if (line.startsWith("data:")) data.push(line.slice(5).replace(/^ /, ""));
        }
        if (data.length === 0) continue; // a comment, or an event with no data
        let parsed: unknown;
        try {
          parsed = JSON.parse(data.join("\n"));
        } catch {
          continue;
        }
        on(event, parsed);
      }
    }
  } finally {
    clearTimeout(idle);
    reader.releaseLock();
  }
}

/** A promise and the function that keeps it. */
function settled(): { promise: Promise<void>; resolve: () => void } {
  let resolve = () => {};
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

/** Waits `ms`, or less if `signal` aborts. */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener("abort", done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener("abort", done, { once: true });
  });
}
