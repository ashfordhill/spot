import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App, parseRoute } from "./App.tsx";
import { useDesk } from "./store.ts";
import { FakeEventSource } from "./test-setup.ts";
import { ash, bob, deskState, fakeDesk, task } from "./testing.ts";

describe("the routes", () => {
  it("reads the hash routes of the design", () => {
    expect(parseRoute("#/inbox")).toEqual({ screen: "inbox" });
    expect(parseRoute("#/dashboard")).toEqual({ screen: "dashboard" });
    expect(parseRoute("#/sent")).toEqual({ screen: "sent" });
    expect(parseRoute("#/settings")).toEqual({ screen: "settings" });
    expect(parseRoute("#/run/r-1")).toEqual({ screen: "run", id: "r-1" });
    expect(parseRoute("#/plugin/tally")).toEqual({ screen: "plugin", id: "tally" });
    expect(parseRoute("")).toBeNull();
    expect(parseRoute("#/nowhere")).toBeNull();
  });
});

describe("the app", () => {
  beforeEach(() => {
    useDesk.setState({
      state: null,
      inbox: [],
      sent: [],
      tasks: {},
      seen: {},
      runs: [],
      logs: {},
      asks: {},
    });
    window.location.hash = "";
  });

  it("opens on Settings, with the join fields, while the desk has not joined", async () => {
    fakeDesk({ "GET /api/state": deskState(null) });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/settings"));
    expect(screen.getByLabelText("Address")).toBeTruthy();
    expect(screen.getByLabelText("Invite")).toBeTruthy();
    expect(screen.getByLabelText("Name")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Join" })).toBeTruthy();
  });

  it("opens on the inbox once joined, and keeps it current from the event stream", async () => {
    fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
    });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    expect(screen.getByRole("img", { name: "Nothing waiting" })).toBeTruthy();

    const waiting = task({ title: "Fix the flaky checkout test", from: bob.id });
    act(() => {
      FakeEventSource.last?.emit("task", waiting);
      FakeEventSource.last?.emit(
        "state",
        deskState(ash, { signals: { inbox: 1, dashboard: 0, sent: 0 } }),
      );
    });
    expect(screen.getByRole("button", { name: /Fix the flaky checkout test/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Inbox" }).querySelector(".dot")).not.toBeNull();

    act(() => {
      FakeEventSource.last?.emit("task", {
        ...waiting,
        status: "running",
        updatedAt: "2026-12-02T12:00:00.000Z",
      });
    });
    expect(screen.queryByRole("button", { name: /Fix the flaky checkout test/ })).toBeNull();
    expect(screen.getByRole("img", { name: "Nothing waiting" })).toBeTruthy();
  });
});
