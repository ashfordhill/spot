import type { ServerResponse } from "node:http";
import type { Person, Task } from "@spot/core";

/*
 * The event stream fan-out (`GET /events`): `task` goes to the task's two people (and, on a pass,
 * to the one who passed it on), `person` to everyone, and a comment line keeps every stream open.
 */

type Listener = { personId: string; out: ServerResponse };

export class Events {
  private readonly listeners = new Set<Listener>();
  private readonly timer: NodeJS.Timeout;

  constructor(heartbeatMs = 25_000) {
    this.timer = setInterval(() => this.write(() => true, ": ping\n\n"), heartbeatMs);
    this.timer.unref();
  }

  /** Starts a stream for the person on `out`. It ends when the client goes. */
  add(personId: string, out: ServerResponse): void {
    out.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    out.write(": connected\n\n");
    const listener = { personId, out };
    this.listeners.add(listener);
    out.on("close", () => this.listeners.delete(listener));
  }

  /** To the task's two people, and to `also` (one who has just passed it on), each once. */
  task(task: Task, also?: string): void {
    const text = frame("task", task);
    this.write(
      ({ personId }) => personId === task.from || personId === task.to || personId === also,
      text,
    );
  }

  person(person: Person): void {
    this.write(() => true, frame("person", person));
  }

  /** Ends every stream, so the server can close. */
  close(): void {
    clearInterval(this.timer);
    for (const { out } of this.listeners) out.end();
    this.listeners.clear();
  }

  private write(to: (listener: Listener) => boolean, text: string): void {
    for (const listener of this.listeners) {
      if (to(listener) && !listener.out.writableEnded) listener.out.write(text);
    }
  }
}

const frame = (event: string, data: unknown): string =>
  `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
