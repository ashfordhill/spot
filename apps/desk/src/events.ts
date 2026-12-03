import type { ServerResponse } from "node:http";
import type { DeskEventName } from "@spot/core";

/*
 * The desk's own event stream (`GET /api/events`): server-sent events to the screens, and the same
 * events to listeners in the desk's own process (plugins, from unit S6 on). A comment line every
 * 25 s keeps each stream open.
 */

export type DeskEvent = { event: DeskEventName; data: unknown };
export type DeskListener = (event: DeskEvent) => void;

export class Events {
  private readonly streams = new Set<ServerResponse>();
  private readonly listeners = new Set<DeskListener>();
  private readonly timer: NodeJS.Timeout;

  constructor(heartbeatMs = 25_000) {
    this.timer = setInterval(() => this.write(": ping\n\n"), heartbeatMs);
    this.timer.unref();
  }

  /** Starts a stream on `out`. It ends when the client goes. */
  add(out: ServerResponse): void {
    out.writeHead(200, {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    });
    out.write(": connected\n\n");
    this.streams.add(out);
    out.on("close", () => this.streams.delete(out));
  }

  /** Calls `listener` with every event from now on. Returns a function that stops it. */
  on(listener: DeskListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  emit(event: DeskEventName, data: unknown): void {
    this.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    for (const listener of this.listeners) {
      try {
        listener({ event, data });
      } catch (error) {
        console.error(error);
      }
    }
  }

  /** Ends every stream, so the server can close. */
  close(): void {
    clearInterval(this.timer);
    for (const out of this.streams) out.end();
    this.streams.clear();
    this.listeners.clear();
  }

  private write(text: string): void {
    for (const out of this.streams) if (!out.writableEnded) out.write(text);
  }
}
