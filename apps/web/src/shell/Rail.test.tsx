import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import darkInbox from "../icons/dark/inbox.svg?raw";
import darkSpot from "../icons/dark/spot.svg?raw";
import lightInbox from "../icons/light/inbox.svg?raw";
import lightSpot from "../icons/light/spot.svg?raw";
import { pluginInfo } from "../testing.ts";
import { setTheme, THEME_KEY } from "../theme/theme.ts";
import { BEAT_MS, Rail, tiled } from "./Rail.tsx";

const signals = (inbox: number, dashboard: number, sent: number) => ({ inbox, dashboard, sent });
const spotOn = (label: string) => screen.getByRole("link", { name: label }).querySelector(".dot");

/** What an <svg> draws: its view box and each shape with its attributes. */
const drawing = (svg: Element | null | undefined) =>
  svg
    ? [
        svg.getAttribute("viewBox"),
        ...[...svg.querySelectorAll("*")].map((shape) =>
          [
            shape.tagName.toLowerCase(),
            ...[...shape.attributes].map((a) => `${a.name}=${a.value}`),
          ].join(" "),
        ),
      ]
    : null;
const file = (text: string) =>
  drawing(new DOMParser().parseFromString(text, "image/svg+xml").documentElement);

describe("the rail", () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset.theme;
  });

  it("shows the icons of the theme: dark, the owner's on their tiles with the spot on them; light, the line icons", () => {
    setTheme("dark");
    const { container } = render(<Rail screen="inbox" signals={signals(1, 0, 0)} />);
    const brand = () => drawing(container.querySelector(".rail-brand svg"));
    const inbox = () => screen.getByRole("link", { name: "Inbox" });
    expect(brand()).toEqual(file(darkSpot));
    expect(drawing(inbox().querySelector(".mark svg"))).toEqual(file(darkInbox));
    expect(inbox().querySelector(".mark .dot")).not.toBeNull();
    expect(screen.getAllByRole("link").every((link) => link.querySelector(".mark"))).toBe(true);

    act(() => setTheme("light"));
    expect(brand()).toEqual(file(lightSpot));
    expect(inbox().querySelector(".mark")).toBeNull();
    expect(drawing(inbox().querySelector(":scope > svg"))).toEqual(file(lightInbox));
    expect(inbox().querySelector(":scope > .dot")).not.toBeNull();
  });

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
