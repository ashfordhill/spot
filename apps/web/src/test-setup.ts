import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

/* jsdom has no event stream: a stand-in that tests can speak through (`FakeEventSource.last`). */

export class FakeEventSource {
  static last: FakeEventSource | null = null;
  onopen: (() => void) | null = null;
  closed = false;
  private readonly listeners = new Map<string, Array<(event: MessageEvent<string>) => void>>();

  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }

  addEventListener(name: string, listener: (event: MessageEvent<string>) => void) {
    this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
  }

  close() {
    this.closed = true;
  }

  /** Sends one event, as the desk would. */
  emit(name: string, data: unknown) {
    const event = new MessageEvent<string>(name, { data: JSON.stringify(data) });
    for (const listener of this.listeners.get(name) ?? []) listener(event);
  }
}

Object.assign(globalThis, { EventSource: FakeEventSource });

afterEach(() => cleanup());
