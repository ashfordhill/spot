import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "./store.ts";
import { ash, bob, deskState, lady, resetDesk, task } from "./testing.ts";

describe("the store", () => {
  beforeEach(() => resetDesk(ash));

  it("takes a state event in place of the state it had", () => {
    const next = deskState(ash, { signals: { inbox: 2, dashboard: 1, sent: 0 } });
    useDesk.getState().take("state", next);
    expect(useDesk.getState().state).toEqual(next);
  });

  it("puts a waiting task sent to me in the inbox, oldest first", () => {
    const first = task({ title: "First" });
    const second = task({ title: "Second", from: lady.id });
    useDesk.getState().take("task", second);
    useDesk.getState().take("task", first);
    expect(useDesk.getState().inbox.map((t) => t.title)).toEqual(["First", "Second"]);
    expect(useDesk.getState().sent).toEqual([]);
  });

  it("takes a task out of the inbox once it is no longer waiting", () => {
    const waiting = task();
    useDesk.getState().take("task", waiting);
    const running = {
      ...waiting,
      status: "running" as const,
      updatedAt: "2026-12-02T11:00:00.000Z",
    };
    useDesk.getState().take("task", running);
    expect(useDesk.getState().inbox).toEqual([]);
  });

  it("keeps my sent tasks newest first, with their latest status, and leaves withdrawn ones out", () => {
    const older = task({ from: ash.id, to: bob.id, title: "Older" });
    const newer = task({ from: ash.id, to: bob.id, title: "Newer" });
    useDesk.getState().take("task", older);
    useDesk.getState().take("task", newer);
    expect(useDesk.getState().sent.map((t) => t.title)).toEqual(["Newer", "Older"]);

    const later = "2026-12-02T12:00:00.000Z";
    useDesk.getState().take("task", { ...older, status: "rejected", updatedAt: later });
    expect(useDesk.getState().sent.map((t) => t.status)).toEqual(["waiting", "rejected"]);

    useDesk.getState().take("task", { ...newer, status: "withdrawn", updatedAt: later });
    expect(useDesk.getState().sent.map((t) => t.title)).toEqual(["Older"]);
  });

  it("puts a task I sent myself in both boxes", () => {
    const mine = task({ from: ash.id, to: ash.id });
    useDesk.getState().take("task", mine);
    expect(useDesk.getState().inbox).toEqual([mine]);
    expect(useDesk.getState().sent).toEqual([mine]);
  });

  it("ignores an older copy of a task that arrives late", () => {
    const waiting = task();
    const running = {
      ...waiting,
      status: "running" as const,
      updatedAt: "2026-12-02T11:00:00.000Z",
    };
    useDesk.getState().take("task", running);
    useDesk.getState().take("task", waiting);
    expect(useDesk.getState().inbox).toEqual([]);
  });
});
