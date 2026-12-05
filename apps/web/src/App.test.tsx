import { avatarSvg } from "@spot/core";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App, parseRoute } from "./App.tsx";
import { EMPTY_DRAFT, useDesk } from "./store.ts";
import { FakeEventSource } from "./test-setup.ts";
import { ash, bob, deskState, extensionInfo, fakeDesk, run, SPOT_KINDS, task } from "./testing.ts";

/** A face as the page holds it: avatarSvg's drawing, read back from an <svg>. */
const drawn = (avatar: Parameters<typeof avatarSvg>[0]) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.innerHTML = avatarSvg(avatar);
  return svg.innerHTML;
};

describe("the routes", () => {
  it("reads the hash routes of the design", () => {
    expect(parseRoute("#/create")).toEqual({ screen: "create" });
    expect(parseRoute("#/inbox")).toEqual({ screen: "inbox" });
    expect(parseRoute("#/dashboard")).toEqual({ screen: "dashboard" });
    expect(parseRoute("#/sent")).toEqual({ screen: "sent" });
    expect(parseRoute("#/metrics")).toEqual({ screen: "metrics" });
    expect(parseRoute("#/artifacts")).toEqual({ screen: "artifacts" });
    expect(parseRoute("#/settings")).toEqual({ screen: "settings" });
    expect(parseRoute("#/run/r-1")).toEqual({ screen: "run", id: "r-1" });
    expect(parseRoute("#/extension/tally")).toEqual({ screen: "extension", id: "tally" });
    expect(parseRoute("#/plugin/tally")).toBeNull();
    expect(parseRoute("")).toBeNull();
    expect(parseRoute("#/nowhere")).toBeNull();
  });
});

/** Prompt metrics with nothing in the period (unit S35). */
const nothingYet = {
  period: "30d",
  since: "2026-11-05T12:00:00.000Z",
  until: "2026-12-05T12:00:00.000Z",
  me: ash.id,
  people: [],
  words: [],
};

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
      extensions: [],
      kinds: [],
      outChosen: {},
      period: "30d",
      draft: EMPTY_DRAFT,
      filesFolded: [],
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

  it("opens on In once joined, and keeps it and the menu's counts current from the event stream (unit S31)", async () => {
    fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
    });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("In");
    expect(screen.getByText("Nothing new.")).toBeTruthy();

    const waiting = task({ title: "Fix the flaky checkout test", from: bob.id });
    act(() => {
      FakeEventSource.last?.emit("task", waiting);
      FakeEventSource.last?.emit("state", deskState(ash, { signals: { inbox: 1, dashboard: 2 } }));
    });
    expect(screen.getByRole("button", { name: /Fix the flaky checkout test/ })).toBeTruthy();
    const count = (name: string) =>
      screen.getByRole("link", { name }).querySelector(".count")?.textContent;
    expect(count("In")).toBe("1");
    expect(count("Dashboard")).toBe("2");
    expect(screen.getByRole("link", { name: "Out" }).querySelector(".count")).toBeNull();

    act(() => {
      FakeEventSource.last?.emit("task", {
        ...waiting,
        status: "running",
        updatedAt: "2026-12-02T12:00:00.000Z",
      });
    });
    expect(screen.queryByRole("button", { name: /Fix the flaky checkout test/ })).toBeNull();
    expect(screen.getByText("Nothing new.")).toBeTruthy();
  });

  it("shows an extension's view in a frame filling the main area; its tile follows the extensions event", async () => {
    const tally = extensionInfo("tally");
    fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/extensions": [tally],
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
    });
    window.location.hash = "#/extension/tally";
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(document.querySelector("iframe")).not.toBeNull());
    const view = document.querySelector("iframe") as HTMLIFrameElement;
    expect(view.title).toBe("Tally");
    expect(view.getAttribute("src")).toBe("/extensions/tally/view/index.html");
    expect(view.parentElement?.className).toBe("extension");
    expect(screen.getByRole("link", { name: "Tally" }).classList.contains("on")).toBe(true);

    // Switched off (here, or in another window): its tile and its screen go.
    act(() => FakeEventSource.last?.emit("extensions", [{ ...tally, enabled: false }]));
    expect(screen.queryByRole("link", { name: "Tally" })).toBeNull();
    expect(document.querySelector("iframe")).toBeNull();
  });

  it("shows no extension tiles before joining", async () => {
    fakeDesk({
      "GET /api/state": deskState(null),
      "GET /api/extensions": [extensionInfo("tally")],
    });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(useDesk.getState().extensions).toHaveLength(1));
    expect(screen.queryByRole("link", { name: "Tally" })).toBeNull();
  });

  it("reads the desk's kinds of artifact, and follows the artifact-kinds event (unit S27)", async () => {
    fakeDesk({
      "GET /api/state": deskState(null),
      "GET /api/extensions": [],
      "GET /api/artifact-kinds": SPOT_KINDS,
    });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(useDesk.getState().kinds).toEqual(SPOT_KINDS));
    const merged = {
      id: "github:pr-merged",
      label: "Pull request · merged",
      icon: "/extensions/github/github.svg",
      ask: "link" as const,
      hint: "The pull request's address",
      from: "github",
    };
    act(() => FakeEventSource.last?.emit("artifact-kinds", [...SPOT_KINDS, merged]));
    expect(useDesk.getState().kinds.map((kind) => kind.id)).toEqual([
      "file",
      "link",
      "email",
      "github:pr-merged",
    ]);
  });

  it("has Create first in the menu on every screen, then the Dashboard, In and Out: a link to the Create page, marked on there (unit S39; the box Send a Spot opened, S30 to S38)", async () => {
    const tally = extensionInfo("tally");
    const shown = run({ id: "r-1", taskId: "t-1", title: "Fix the flaky checkout test" });
    fakeDesk({
      "GET /api/state": deskState(ash, { people: [ash, bob] }),
      "GET /api/extensions": [tally],
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/tasks": [],
      "GET /api/runs": [shown],
      "GET /api/runs/r-1/log?after=0": [],
      "GET /api/tasks/t-1": task({ id: "t-1", title: shown.title }),
      "GET /api/artifacts": [],
      "GET /api/metrics?period=30d": nothingYet,
    });
    window.location.hash = "#/inbox";
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(screen.getByRole("link", { name: "Tally" })).toBeTruthy());

    const screens = [
      ["#/create", "Create a Spot"],
      ["#/inbox", "In"],
      ["#/dashboard", "Dashboard"],
      ["#/sent", "Out"],
      ["#/metrics", "Prompt metrics"],
      ["#/artifacts", "Artifacts"],
      ["#/settings", "Settings"],
      ["#/run/r-1", "Dashboard"],
      ["#/extension/tally", "Tally"],
    ] as const;
    const marked = () =>
      [...document.querySelectorAll(".rail .tile")]
        .filter((tile) => tile.classList.contains("on"))
        .map((tile) => tile.getAttribute("aria-label"));
    for (const [hash, on] of screens) {
      act(() => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      const create = screen.getByRole("link", { name: "Create a Spot" });
      // The first thing in the menu, above the Dashboard: no banner over it (unit S32); the dot
      // with its sparkle and the word "Create".
      const tiles = [...document.querySelectorAll(".rail .tile")];
      expect(document.querySelector(".rail-brand")).toBeNull();
      expect(document.querySelector(".rail")?.firstElementChild).toBe(create);
      expect(tiles.slice(0, 4).map((tile) => tile.getAttribute("aria-label"))).toEqual([
        "Create a Spot",
        "Dashboard",
        "In",
        "Out",
      ]);
      expect(create.textContent).toBe("Create");
      expect(create.getAttribute("href")).toBe("#/create");
      expect(create.querySelector("svg.spot-new")).not.toBeNull();
      expect(marked()).toEqual([on]);
    }

    // The page itself: its bar, no box over a screen.
    act(() => {
      window.location.hash = "#/create";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create");
    expect(screen.getByRole("region", { name: "Create a Spot" })).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps what is typed on Create while the app is open; after Send the page is empty and the app is where the Spot went (unit S39)", async () => {
    fakeDesk({
      "GET /api/state": deskState(ash, { people: [ash, bob] }),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/tasks": [],
      "GET /api/runs": [],
    });
    window.location.hash = "#/create";
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    const go = (hash: string) =>
      act(() => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
    const title = () => screen.getByLabelText("Title") as HTMLInputElement;
    await waitFor(() => expect(title()).toBeTruthy());

    // Typed, then away to Out and the Dashboard, then back: as it was left.
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    fireEvent.change(title(), { target: { value: "Rotate the keys" } });
    fireEvent.change(screen.getByLabelText("The Definition of Done"), {
      target: { value: "Every key is new." },
    });
    go("#/sent");
    expect(screen.queryByLabelText("Title")).toBeNull();
    go("#/dashboard");
    go("#/create");
    expect(title().value).toBe("Rotate the keys");
    expect(screen.getByRole("radio", { name: "Bob" }).getAttribute("aria-checked")).toBe("true");

    // Sent to Bob: the app goes to Out, where it waits; the page is empty when I come back.
    const toBob = task({ id: "t-bob", from: ash.id, to: bob.id, title: "Rotate the keys" });
    fakeDesk({ "POST /api/tasks": toBob });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(window.location.hash).toBe("#/sent"));
    act(() => window.dispatchEvent(new HashChangeEvent("hashchange")));
    await waitFor(() => expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Out"));
    expect(screen.getByRole("button", { name: /Rotate the keys/ })).toBeTruthy();
    go("#/create");
    expect(title().value).toBe("");
    expect(screen.getByRole("radio", { name: "Bob" }).getAttribute("aria-checked")).toBe("false");

    // A Spot to "You": it lands in my In, and the app goes there.
    const mine = task({ id: "t-mine", from: ash.id, to: ash.id, title: "Water the plants" });
    fakeDesk({ "POST /api/tasks": mine });
    fireEvent.click(screen.getByRole("radio", { name: "You" }));
    fireEvent.change(title(), { target: { value: "Water the plants" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    act(() => window.dispatchEvent(new HashChangeEvent("hashchange")));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Water the plants/ }).closest(".page.inbox"),
      ).not.toBeNull(),
    );
  });

  it("opens Artifacts from the menu: the screen at #/artifacts, its item on (unit S31)", async () => {
    fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
      "GET /api/artifacts": [],
    });
    window.location.hash = "#/artifacts";
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() =>
      expect(
        screen.getByText("No files yet. A file handed back as an artifact shows here."),
      ).toBeTruthy(),
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Artifacts");
    expect(screen.getByRole("link", { name: "Artifacts" }).classList.contains("on")).toBe(true);
    expect(screen.getByRole("link", { name: "Artifacts" }).getAttribute("href")).toBe(
      "#/artifacts",
    );
  });

  it("opens Prompt metrics from the menu: the screen at #/metrics, its item on, at the last 30 days (unit S35)", async () => {
    const calls = fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
      "GET /api/metrics?period=30d": nothingYet,
    });
    window.location.hash = "#/inbox";
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    const item = await screen.findByRole("link", { name: "Prompt metrics" });
    expect(item.getAttribute("href")).toBe("#/metrics");
    act(() => {
      window.location.hash = "#/metrics";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    await waitFor(() =>
      expect(screen.getByText("Nothing to count in this period yet.")).toBeTruthy(),
    );
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Prompt metrics");
    expect(screen.getByRole("link", { name: "Prompt metrics" }).classList.contains("on")).toBe(
      true,
    );
    expect(calls.map((call) => call.path)).toContain("/api/metrics?period=30d");
  });

  it("keeps Create in the menu before joining, off: nobody to send to yet, no page (unit S32; unit S39)", async () => {
    fakeDesk({ "GET /api/state": deskState(null) });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/settings"));
    const create = screen.getByRole("link", { name: "Create a Spot" });
    expect(create.textContent).toBe("Create");
    expect(create.getAttribute("href")).toBeNull();
    expect(create.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(create);
    expect(window.location.hash).toBe("#/settings");
    // Its address alone does not open it either: there is nobody to send to.
    act(() => {
      window.location.hash = "#/create";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(screen.queryByRole("region", { name: "Create a Spot" })).toBeNull();
  });

  it("has my face on the menu's Settings once joined, and changes it at once with the dice (unit S40)", async () => {
    const rolled = { ...ash.avatar, seed: "rolled" };
    fakeDesk({
      "GET /api/state": deskState(ash),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/runs": [],
      "PATCH /api/me": () => ({ ...ash, avatar: rolled }),
    });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    const faceOnSettings = () =>
      screen.getByRole("link", { name: "Settings" }).querySelector(".tile-face svg")?.innerHTML;
    expect(faceOnSettings()).toBe(drawn(ash.avatar));
    act(() => {
      window.location.hash = "#/settings";
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    fireEvent.click(await screen.findByRole("button", { name: "New face" }));
    await waitFor(() => expect(faceOnSettings()).toBe(drawn(rolled)));
    expect(drawn(rolled)).not.toBe(drawn(ash.avatar));
  });

  it("has no face on the menu's Settings before joining (unit S40)", async () => {
    fakeDesk({ "GET /api/state": deskState(null) });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/settings"));
    expect(screen.getByRole("link", { name: "Settings" }).querySelector(".tile-face")).toBeNull();
  });

  it("moves the menu's Dashboard icon while a run of mine is running, as the lane fills and empties, with no reload (unit S32)", async () => {
    const going = run({ id: "r-going", taskId: "t-going", from: bob.id, state: "running" });
    fakeDesk({
      "GET /api/state": deskState(ash, { people: [ash, bob] }),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": [],
      "GET /api/tasks": [],
      "GET /api/runs": [],
    });
    window.location.hash = "#/inbox";
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    const icon = () =>
      screen
        .getByRole("link", { name: "Dashboard" })
        .querySelector(":scope > svg")
        ?.getAttribute("class");
    expect(icon()).toBe("dash");

    // A run of mine starts: the Dashboard's Running holds a card, and its icon moves.
    act(() => FakeEventSource.last?.emit("run", going));
    expect(icon()).toBe("dash go");
    // It waits for me: Running is empty again; the icon is still, and the count is the desk's.
    act(() => {
      FakeEventSource.last?.emit("run", { ...going, state: "needs-input", question: "Which?" });
      FakeEventSource.last?.emit("state", deskState(ash, { signals: { inbox: 0, dashboard: 1 } }));
    });
    expect(icon()).toBe("dash");
    expect(
      screen.getByRole("link", { name: "Dashboard" }).querySelector(".count")?.textContent,
    ).toBe("1");
    // Going again, then done.
    act(() => FakeEventSource.last?.emit("run", { ...going, state: "running" }));
    expect(icon()).toBe("dash go");
    act(() => FakeEventSource.last?.emit("run", { ...going, state: "done" }));
    expect(icon()).toBe("dash");
  });
});
