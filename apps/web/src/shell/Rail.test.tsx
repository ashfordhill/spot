import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import dashboardIcon from "../icons/dashboard.svg?raw";
import { hollow } from "../icons/index.tsx";
import markIcon from "../icons/mark.svg?raw";
import spotIcon from "../icons/spot.svg?raw";
import spotInIcon from "../icons/spot-in.svg?raw";
import spotOutIcon from "../icons/spot-out.svg?raw";
import { pluginInfo } from "../testing.ts";
import { setTheme, THEME_KEY } from "../theme/theme.ts";
import { BEAT_MS, Rail, tiled } from "./Rail.tsx";

const signals = (inbox: number) => ({ inbox });
const link = (label: string) => screen.getByRole("link", { name: label });
const countOf = (label: string) => link(label).querySelector(".count");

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
const iconOf = (label: string) => drawing(link(label).querySelector(":scope > svg"));

describe("the rail", () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset.theme;
  });

  it("shows the one set of line icons in both themes, and the theme's mark: the spot in the dark", () => {
    setTheme("dark");
    const { container } = render(<Rail screen="inbox" signals={signals(1)} />);
    const brand = () => drawing(container.querySelector(".rail-brand svg"));
    expect(brand()).toEqual(file(spotIcon));
    expect(iconOf("Inbox")).toEqual(file(spotInIcon));
    expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));
    expect(iconOf("Sent")).toEqual(file(spotOutIcon));
    expect(container.querySelector(".mark")).toBeNull();

    act(() => setTheme("light"));
    expect(brand()).toEqual(file(markIcon));
    expect(iconOf("Inbox")).toEqual(file(spotInIcon));
    expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));
    expect(iconOf("Sent")).toEqual(file(spotOutIcon));
    expect(container.querySelector(".mark")).toBeNull();
  });

  it("draws the Inbox as the spot coming in, Sent as the spot going out, the Dashboard's top-left square in the spot's colour (unit S26)", () => {
    const shapes = (text: string) => new DOMParser().parseFromString(text, "image/svg+xml");
    const spotFill = (el: Element | null) => el?.getAttribute("style") ?? "";
    // The dot above the tray, and the dot below the tray: each the spot's colour.
    const inDot = shapes(spotInIcon).querySelector("circle");
    const outDot = shapes(spotOutIcon).querySelector("circle");
    expect(spotFill(inDot)).toContain("var(--spot");
    expect(spotFill(outDot)).toContain("var(--spot");
    expect(Number(inDot?.getAttribute("cy"))).toBeLessThan(10);
    expect(Number(outDot?.getAttribute("cy"))).toBeGreaterThan(10);
    // The Dashboard: the top-left square filled; the others empty outlines.
    const rects = [...shapes(dashboardIcon).querySelectorAll("rect")];
    expect(rects).toHaveLength(4);
    expect(spotFill(rects[0] ?? null)).toContain("var(--spot");
    for (const rect of rects.slice(1)) expect(rect.getAttribute("style")).toBeNull();
  });

  it("has Inbox, Dashboard and Sent, then Settings, and marks the screen you are on", () => {
    render(<Rail screen="sent" signals={signals(0)} />);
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
    expect(link("Sent").className).toContain("on");
    expect(link("Inbox").className).not.toContain("on");
    expect(link("Settings").className).toContain("quiet");
  });

  it("counts on the Inbox alone, in a chip at its right; nothing at zero (unit S26)", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    expect(countOf("Inbox")).toBeNull();
    expect(document.querySelectorAll(".rail .count")).toHaveLength(0);

    // The Inbox holds three, in both columns.
    rerender(<Rail screen="inbox" signals={signals(3)} />);
    const chip = countOf("Inbox");
    expect(chip?.textContent).toBe("3");
    expect(chip?.getAttribute("aria-label")).toBe("3 in the Inbox");
    expect(chip?.getAttribute("title")).toBe("3 in the Inbox");
    expect(link("Inbox").getAttribute("aria-describedby")).toBe(chip?.id);
    expect(link("Inbox").lastElementChild).toBe(chip);

    for (const on of ["dashboard", "sent", "run", "settings"] as const) {
      rerender(<Rail screen={on} signals={signals(3)} />);
      expect(document.querySelectorAll(".rail .count")).toHaveLength(1);
      expect(countOf("Inbox")?.textContent).toBe("3");
      expect(countOf("Dashboard")).toBeNull();
      expect(countOf("Sent")).toBeNull();
    }
  });

  it("draws the Inbox's dot hollow when it holds nothing, orange when it holds anything (unit S26)", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    expect(iconOf("Inbox")).toEqual(file(hollow(spotInIcon)));
    const ring = link("Inbox").querySelector(":scope > svg circle");
    expect(ring?.getAttribute("fill")).toBe("none");
    expect(ring?.getAttribute("stroke")).toBe("currentColor");
    expect(link("Inbox").querySelector(":scope > svg")?.getAttribute("class")).toBe(
      "inbox-icon empty",
    );

    rerender(<Rail screen="inbox" signals={signals(1)} />);
    expect(iconOf("Inbox")).toEqual(file(spotInIcon));
    expect(link("Inbox").querySelector(":scope > svg circle")?.getAttribute("style")).toContain(
      "var(--spot",
    );
  });

  it("changes nothing but the Inbox with its count: the Dashboard and Sent look the same at 0 and at 5", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    const before = [iconOf("Dashboard"), iconOf("Sent"), iconOf("Settings")];
    const classes = () => ["Dashboard", "Sent", "Settings"].map((name) => link(name).className);
    const classesBefore = classes();
    rerender(<Rail screen="inbox" signals={signals(5)} />);
    expect([iconOf("Dashboard"), iconOf("Sent"), iconOf("Settings")]).toEqual(before);
    expect(classes()).toEqual(classesBefore);
    expect(link("Dashboard").textContent).toBe("Dashboard");
    expect(link("Sent").textContent).toBe("Sent");
  });

  it("beats on the chip for ten seconds after the number goes up, and not for the number it starts with", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Rail screen="inbox" signals={signals(1)} />);
    expect(countOf("Inbox")?.className).toBe("count");

    rerender(<Rail screen="inbox" signals={signals(2)} />);
    expect(countOf("Inbox")?.className).toBe("count live");

    act(() => vi.advanceTimersByTime(BEAT_MS - 100));
    expect(countOf("Inbox")?.className).toBe("count live");
    act(() => vi.advanceTimersByTime(200));
    expect(countOf("Inbox")?.className).toBe("count");

    rerender(<Rail screen="inbox" signals={signals(1)} />);
    expect(countOf("Inbox")?.className).toBe("count");
  });

  it("has a tile for each plugin that is on and has a view, below Sent, its icon or the puzzle", () => {
    const plugins = tiled([
      pluginInfo("tally"),
      pluginInfo("plain", { icon: null }),
      pluginInfo("off", { enabled: false }),
      pluginInfo("broken", { error: "boom" }),
      pluginInfo("headless", { view: null }),
    ]);
    render(<Rail screen="plugin" plugin="plain" signals={signals(0)} plugins={plugins} />);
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
