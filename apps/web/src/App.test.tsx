import { act, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App, parseRoute } from "./App.tsx";
import { useDesk } from "./store.ts";
import { FakeEventSource } from "./test-setup.ts";
import { ash, bob, deskState, fakeDesk, pluginInfo, task } from "./testing.ts";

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
      plugins: [],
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
    expect(screen.getByText("Nothing new, nothing to review, nothing sent back.")).toBeTruthy();

    const waiting = task({ title: "Fix the flaky checkout test", from: bob.id });
    act(() => {
      FakeEventSource.last?.emit("task", waiting);
      FakeEventSource.last?.emit("state", deskState(ash, { signals: { inbox: 1 } }));
    });
    expect(screen.getByRole("button", { name: /Fix the flaky checkout test/ })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Inbox" }).querySelector(".count")?.textContent).toBe(
      "1",
    );

    act(() => {
      FakeEventSource.last?.emit("task", {
        ...waiting,
        status: "running",
        updatedAt: "2026-12-02T12:00:00.000Z",
      });
    });
    expect(screen.queryByRole("button", { name: /Fix the flaky checkout test/ })).toBeNull();
    expect(screen.getByText("Nothing new, nothing to review, nothing sent back.")).toBeTruthy();
  });

  it("shows a plugin's view in a frame filling the main area; its tile follows the plugins event", async () => {
    const tally = pluginInfo("tally");
    fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/plugins": [tally],
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
    });
    window.location.hash = "#/plugin/tally";
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(document.querySelector("iframe")).not.toBeNull());
    const view = document.querySelector("iframe") as HTMLIFrameElement;
    expect(view.title).toBe("Tally");
    expect(view.getAttribute("src")).toBe("/plugins/tally/view/index.html");
    expect(view.parentElement?.className).toBe("plugin");
    expect(screen.getByRole("link", { name: "Tally" }).className).toContain("on");

    // Switched off (here, or in another window): its tile and its screen go.
    act(() => FakeEventSource.last?.emit("plugins", [{ ...tally, enabled: false }]));
    expect(screen.queryByRole("link", { name: "Tally" })).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("shows no plugin tiles before joining", async () => {
    fakeDesk({ "GET /api/state": deskState(null), "GET /api/plugins": [pluginInfo("tally")] });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(useDesk.getState().plugins).toHaveLength(1));
    expect(screen.queryByRole("link", { name: "Tally" })).toBeNull();
  });
});
