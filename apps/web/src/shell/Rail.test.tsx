import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { pluginInfo } from "../testing.ts";
import { BEAT_MS, Rail, tiled } from "./Rail.tsx";

const signals = (inbox: number, dashboard: number, sent: number) => ({ inbox, dashboard, sent });
const spotOn = (label: string) => screen.getByRole("link", { name: label }).querySelector(".dot");

describe("the rail", () => {
  afterEach(() => vi.useRealTimers());

  it("has Inbox, Dashboard and Sent, then Settings, and marks the screen you are on", () => {
    render(<Rail screen="sent" signals={signals(0, 0, 0)} />);
    const tiles = screen.getAllByRole("link");
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "Inbox",
      "Dashboard",
      "Sent",
      "Settings",
    ]);
    expect(tiles.map((tile) => tile.getAttribute("href"))).toEqual([
      "#/inbox",
      "#/dashboard",
      "#/sent",
      "#/settings",
    ]);
    expect(screen.getByRole("link", { name: "Sent" }).className).toContain("on");
    expect(screen.getByRole("link", { name: "Inbox" }).className).not.toContain("on");
    expect(screen.getByRole("link", { name: "Settings" }).className).toContain("quiet");
  });

  it("shows the spot on each tile whose signal is above zero", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0, 0, 0)} />);
    expect(spotOn("Inbox")).toBeNull();
    expect(spotOn("Dashboard")).toBeNull();
    expect(spotOn("Sent")).toBeNull();

    rerender(<Rail screen="inbox" signals={signals(2, 0, 1)} />);
    expect(spotOn("Inbox")).not.toBeNull();
    expect(spotOn("Dashboard")).toBeNull();
    expect(spotOn("Sent")).not.toBeNull();

    rerender(<Rail screen="inbox" signals={signals(0, 3, 0)} />);
    expect(spotOn("Inbox")).toBeNull();
    expect(spotOn("Dashboard")).not.toBeNull();
    expect(spotOn("Sent")).toBeNull();
  });

  it("puts the inbox's spot in the gap of its icon, the others' on the corner", () => {
    render(<Rail screen="inbox" signals={signals(1, 1, 1)} />);
    expect(screen.getByRole("link", { name: "Inbox" }).className).toContain("inbox");
    expect(screen.getByRole("link", { name: "Sent" }).className).not.toContain("inbox");
  });

  it("beats for ten seconds after its number goes up, and not for the number it starts with", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Rail screen="inbox" signals={signals(1, 0, 0)} />);
    expect(spotOn("Inbox")?.className).toBe("dot");

    rerender(<Rail screen="inbox" signals={signals(2, 0, 0)} />);
    expect(spotOn("Inbox")?.className).toBe("dot live");

    act(() => vi.advanceTimersByTime(BEAT_MS - 100));
    expect(spotOn("Inbox")?.className).toBe("dot live");
    act(() => vi.advanceTimersByTime(200));
    expect(spotOn("Inbox")?.className).toBe("dot");

    rerender(<Rail screen="inbox" signals={signals(1, 0, 0)} />);
    expect(spotOn("Inbox")?.className).toBe("dot");
  });

  it("has a tile for each plugin that is on and has a view, below Sent, its icon or the puzzle", () => {
    const plugins = tiled([
      pluginInfo("tally"),
      pluginInfo("plain", { icon: null }),
      pluginInfo("off", { enabled: false }),
      pluginInfo("broken", { error: "boom" }),
      pluginInfo("headless", { view: null }),
    ]);
    render(<Rail screen="plugin" plugin="plain" signals={signals(0, 0, 0)} plugins={plugins} />);
    const tiles = screen.getAllByRole("link");
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "Inbox",
      "Dashboard",
      "Sent",
      "Tally",
      "Plain",
      "Settings",
    ]);
    const tally = screen.getByRole("link", { name: "Tally" });
    expect(tally.getAttribute("href")).toBe("#/plugin/tally");
    expect(tally.getAttribute("title")).toBe("Tally");
    expect(tally.querySelector("img")?.getAttribute("src")).toBe("/plugins/tally/icon.svg");
    expect(tally.className).not.toContain("on");
    const plain = screen.getByRole("link", { name: "Plain" });
    expect(plain.querySelector("img")).toBeNull();
    expect(plain.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-puzzle");
    expect(plain.className).toContain("on");
  });
});
