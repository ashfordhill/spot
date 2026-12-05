import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import artifactsIcon from "../icons/artifacts.svg?raw";
import dashboardIcon from "../icons/dashboard.svg?raw";
import { hollow } from "../icons/index.tsx";
import markIcon from "../icons/mark.svg?raw";
import spotIcon from "../icons/spot.svg?raw";
import spotInIcon from "../icons/spot-in.svg?raw";
import spotNewIcon from "../icons/spot-new.svg?raw";
import spotOutIcon from "../icons/spot-out.svg?raw";
import { extensionInfo } from "../testing.ts";
import { setTheme, THEME_KEY } from "../theme/theme.ts";
import { BEAT_MS, Rail, tiled } from "./Rail.tsx";

/** In's count ("New") and the Dashboard's ("Needs action"), as the desk tells them (unit S31). */
const signals = (inbox: number, dashboard = 0) => ({ inbox, dashboard });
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
    expect(iconOf("In")).toEqual(file(spotInIcon));
    expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));
    expect(iconOf("Out")).toEqual(file(spotOutIcon));
    expect(iconOf("Artifacts")).toEqual(file(artifactsIcon));
    expect(container.querySelector(".mark")).toBeNull();

    act(() => setTheme("light"));
    expect(brand()).toEqual(file(markIcon));
    expect(iconOf("In")).toEqual(file(spotInIcon));
    expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));
    expect(iconOf("Out")).toEqual(file(spotOutIcon));
    expect(iconOf("Artifacts")).toEqual(file(artifactsIcon));
    expect(container.querySelector(".mark")).toBeNull();
  });

  it("draws In as the spot coming in, Out as the spot going out, the Dashboard's top-left square in the spot's colour (unit S26)", () => {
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
    // Artifacts (unit S31): two sheets, one over the other, in the menu's line, no colour.
    const files = shapes(artifactsIcon).documentElement;
    expect(files.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(files.getAttribute("stroke-width")).toBe("1.6");
    expect(files.querySelectorAll("path")).toHaveLength(3);
    expect(artifactsIcon).not.toContain("--spot");
  });

  it("has In, Dashboard and Out, then Artifacts and Settings at its foot, and marks the screen you are on (unit S31)", () => {
    const { rerender } = render(<Rail screen="sent" signals={signals(0)} />);
    const tiles = screen.getAllByRole("link");
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "In",
      "Dashboard",
      "Out",
      "Artifacts",
      "Settings",
    ]);
    expect(tiles.map((tile) => tile.getAttribute("title"))).toEqual([
      "In",
      "Dashboard",
      "Out",
      "Artifacts",
      "Settings",
    ]);
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "In",
      "Dashboard",
      "Out",
      "Artifacts",
      "Settings",
    ]);
    // The addresses keep the code's names.
    expect(tiles.map((tile) => tile.getAttribute("href"))).toEqual([
      "#/inbox",
      "#/dashboard",
      "#/sent",
      "#/artifacts",
      "#/settings",
    ]);
    expect(link("Out").className).toContain("on");
    expect(link("In").className).not.toContain("on");
    // Artifacts just above Settings, the two together at the foot.
    expect(link("Artifacts").className).toContain("quiet");
    expect(link("Settings").className).toContain("quiet");
    expect(link("Artifacts").nextElementSibling).toBe(link("Settings"));
    rerender(<Rail screen="artifacts" signals={signals(0)} />);
    expect(link("Artifacts").className).toContain("on");
    expect(link("Artifacts").getAttribute("aria-current")).toBe("page");
    expect(link("Out").className).not.toContain("on");
    // A run is the Dashboard's.
    rerender(<Rail screen="run" signals={signals(0)} />);
    expect(link("Dashboard").className).toContain("on");
  });

  it("counts New on In, in a chip at its right; nothing at zero (unit S26; New alone, unit S31)", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    expect(countOf("In")).toBeNull();
    expect(document.querySelectorAll(".rail .count")).toHaveLength(0);

    // New holds three.
    rerender(<Rail screen="inbox" signals={signals(3)} />);
    const chip = countOf("In");
    expect(chip?.textContent).toBe("3");
    expect(chip?.getAttribute("aria-label")).toBe("3 new under In");
    expect(chip?.getAttribute("title")).toBe("3 new under In");
    expect(link("In").getAttribute("aria-describedby")).toBe(chip?.id);
    expect(link("In").lastElementChild).toBe(chip);

    for (const on of ["dashboard", "sent", "run", "artifacts", "settings"] as const) {
      rerender(<Rail screen={on} signals={signals(3)} />);
      expect(document.querySelectorAll(".rail .count")).toHaveLength(1);
      expect(countOf("In")?.textContent).toBe("3");
      expect(countOf("Dashboard")).toBeNull();
      expect(countOf("Out")).toBeNull();
      expect(countOf("Artifacts")).toBeNull();
    }
  });

  it("counts on the Dashboard the runs that need action, drawn as In's count; nothing at zero; Out and Artifacts never count (unit S31)", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0, 0)} />);
    expect(countOf("Dashboard")).toBeNull();

    rerender(<Rail screen="inbox" signals={signals(0, 2)} />);
    const chip = countOf("Dashboard");
    expect(chip?.textContent).toBe("2");
    expect(chip?.getAttribute("aria-label")).toBe("2 on the Dashboard need action");
    expect(chip?.getAttribute("title")).toBe("2 on the Dashboard need action");
    expect(link("Dashboard").getAttribute("aria-describedby")).toBe(chip?.id);
    expect(link("Dashboard").lastElementChild).toBe(chip);
    // Not quiet: drawn as In's is.
    expect(chip?.className).toBe("count live");
    expect(countOf("In")).toBeNull();
    // The Dashboard's count leaves In's dot hollow.
    expect(link("In").querySelector(":scope > svg")?.getAttribute("class")).toBe(
      "inbox-icon empty",
    );

    rerender(<Rail screen="dashboard" signals={signals(4, 1)} />);
    expect([countOf("In")?.textContent, countOf("Dashboard")?.textContent]).toEqual(["4", "1"]);
    expect(countOf("Out")).toBeNull();
    expect(countOf("Artifacts")).toBeNull();
    expect(countOf("Settings")).toBeNull();

    rerender(<Rail screen="dashboard" signals={signals(4, 0)} />);
    expect(countOf("Dashboard")).toBeNull();
    expect(link("Dashboard").getAttribute("aria-describedby")).toBeNull();
  });

  it("draws In's dot hollow when New holds nothing, orange when it holds anything (unit S26)", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    expect(iconOf("In")).toEqual(file(hollow(spotInIcon)));
    const ring = link("In").querySelector(":scope > svg circle");
    expect(ring?.getAttribute("fill")).toBe("none");
    expect(ring?.getAttribute("stroke")).toBe("currentColor");
    expect(link("In").querySelector(":scope > svg")?.getAttribute("class")).toBe(
      "inbox-icon empty",
    );

    rerender(<Rail screen="inbox" signals={signals(1)} />);
    expect(iconOf("In")).toEqual(file(spotInIcon));
    expect(link("In").querySelector(":scope > svg circle")?.getAttribute("style")).toContain(
      "var(--spot",
    );
  });

  it("changes nothing but the items with counts: the Dashboard's icon, Out, Artifacts and Settings look the same at 0 and at 5", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    const names = ["Dashboard", "Out", "Artifacts", "Settings"];
    const before = names.map(iconOf);
    const classes = () => names.map((name) => link(name).className);
    const classesBefore = classes();
    rerender(<Rail screen="inbox" signals={signals(5)} />);
    expect(names.map(iconOf)).toEqual(before);
    expect(classes()).toEqual(classesBefore);
    expect(link("Dashboard").textContent).toBe("Dashboard");
    expect(link("Out").textContent).toBe("Out");
    rerender(<Rail screen="inbox" signals={signals(5, 5)} />);
    expect(names.map(iconOf)).toEqual(before);
    expect(link("Out").textContent).toBe("Out");
  });

  it("beats on a chip for ten seconds after its number goes up, and not for the number it starts with", () => {
    vi.useFakeTimers();
    const { rerender } = render(<Rail screen="inbox" signals={signals(1, 1)} />);
    expect(countOf("In")?.className).toBe("count");
    expect(countOf("Dashboard")?.className).toBe("count");

    rerender(<Rail screen="inbox" signals={signals(2, 1)} />);
    expect(countOf("In")?.className).toBe("count live");
    expect(countOf("Dashboard")?.className).toBe("count");

    act(() => vi.advanceTimersByTime(BEAT_MS - 100));
    expect(countOf("In")?.className).toBe("count live");
    act(() => vi.advanceTimersByTime(200));
    expect(countOf("In")?.className).toBe("count");

    rerender(<Rail screen="inbox" signals={signals(1, 1)} />);
    expect(countOf("In")?.className).toBe("count");

    // The Dashboard's beats the same way when it rises; not when it falls.
    rerender(<Rail screen="inbox" signals={signals(1, 3)} />);
    expect(countOf("Dashboard")?.className).toBe("count live");
    act(() => vi.advanceTimersByTime(BEAT_MS + 100));
    expect(countOf("Dashboard")?.className).toBe("count");
    rerender(<Rail screen="inbox" signals={signals(1, 2)} />);
    expect(countOf("Dashboard")?.className).toBe("count");
  });

  it("has a tile for each extension that is on and has a view, below Out, its icon or the puzzle", () => {
    const extensions = tiled([
      extensionInfo("tally"),
      extensionInfo("plain", { icon: null }),
      extensionInfo("off", { enabled: false }),
      extensionInfo("broken", { error: "boom" }),
      extensionInfo("headless", { view: null }),
      extensionInfo("github", { shipped: true, installed: false }),
    ]);
    render(
      <Rail screen="extension" extension="plain" signals={signals(0)} extensions={extensions} />,
    );
    const tiles = screen.getAllByRole("link");
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "In",
      "Dashboard",
      "Out",
      "Tally",
      "Plain",
      "Artifacts",
      "Settings",
    ]);
    const tally = screen.getByRole("link", { name: "Tally" });
    expect(tally.getAttribute("href")).toBe("#/extension/tally");
    expect(tally.getAttribute("title")).toBe("Tally");
    expect(tally.querySelector("img")?.getAttribute("src")).toBe("/extensions/tally/icon.svg");
    expect(tally.classList.contains("on")).toBe(false);
    const plain = screen.getByRole("link", { name: "Plain" });
    expect(plain.querySelector("img")).toBeNull();
    expect(plain.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-puzzle");
    expect(plain.classList.contains("on")).toBe(true);
  });

  it("draws a thin line before the extensions' items, only when an extension has an item (unit S27)", () => {
    const { container, rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    expect(container.querySelector("hr.rail-line")).toBeNull();

    // Extensions without an item draw no line either.
    const none = tiled([
      extensionInfo("off", { enabled: false }),
      extensionInfo("x", { view: null }),
    ]);
    rerender(<Rail screen="inbox" signals={signals(0)} extensions={none} />);
    expect(none).toEqual([]);
    expect(container.querySelector("hr.rail-line")).toBeNull();

    rerender(
      <Rail screen="inbox" signals={signals(0)} extensions={tiled([extensionInfo("tally")])} />,
    );
    const line = container.querySelectorAll("hr.rail-line");
    expect(line).toHaveLength(1);
    // Between Out and the first extension's item.
    expect(line[0]?.previousElementSibling).toBe(link("Out"));
    expect(line[0]?.nextElementSibling).toBe(link("Tally"));
  });

  it("shows an extension's own count from its badge, quiet and never beating; nothing at 0 (unit S27)", () => {
    vi.useFakeTimers();
    const tally = (badge: number) => [extensionInfo("tally", { badge })];
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} extensions={tally(0)} />);
    expect(countOf("Tally")).toBeNull();

    rerender(<Rail screen="inbox" signals={signals(0)} extensions={tally(2)} />);
    const chip = countOf("Tally");
    expect(chip?.textContent).toBe("2");
    expect(chip?.className).toBe("count quiet");
    expect(chip?.getAttribute("title")).toBe("2 in Tally");
    expect(chip?.getAttribute("aria-label")).toBe("2 in Tally");
    expect(link("Tally").getAttribute("aria-describedby")).toBe(chip?.id);

    // Going up does not make it beat.
    rerender(<Rail screen="inbox" signals={signals(0)} extensions={tally(5)} />);
    expect(countOf("Tally")?.textContent).toBe("5");
    expect(countOf("Tally")?.className).toBe("count quiet");
    act(() => vi.advanceTimersByTime(BEAT_MS + 100));
    expect(countOf("Tally")?.className).toBe("count quiet");

    rerender(<Rail screen="inbox" signals={signals(0)} extensions={tally(0)} />);
    expect(countOf("Tally")).toBeNull();
  });

  it("never changes In's count or its dot with an extension's badge (unit S27)", () => {
    const tally = (badge: number) => [extensionInfo("tally", { badge })];
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} extensions={tally(4)} />);
    expect(countOf("In")).toBeNull();
    expect(iconOf("In")).toEqual(file(hollow(spotInIcon)));
    expect(link("In").querySelector(":scope > svg")?.getAttribute("class")).toBe(
      "inbox-icon empty",
    );

    rerender(<Rail screen="inbox" signals={signals(1)} extensions={tally(9)} />);
    expect(countOf("In")?.textContent).toBe("1");
    expect(countOf("In")?.getAttribute("aria-label")).toBe("1 new under In");
    expect(iconOf("In")).toEqual(file(spotInIcon));
    expect(countOf("Tally")?.textContent).toBe("9");
    expect(document.querySelectorAll(".rail .count")).toHaveLength(2);
  });

  it("has Send a task at its head when given: the spot, large, with a dark plus, then the words; a button, not a screen (unit S30)", () => {
    const onSend = vi.fn();
    const { container } = render(<Rail screen="dashboard" signals={signals(2)} onSend={onSend} />);
    const send = screen.getByRole("button", { name: "Send a task" });
    expect(send.title).toBe("Send a task");
    expect(send.getAttribute("aria-label")).toBe("Send a task");
    expect(send.tagName).toBe("BUTTON");
    expect(send.getAttribute("href")).toBeNull();
    // Right under the mark, before In.
    expect(container.querySelector(".rail-brand")?.nextElementSibling).toBe(send);
    expect(send.nextElementSibling).toBe(link("In"));
    expect(drawing(send.querySelector(":scope > svg"))).toEqual(file(spotNewIcon));
    // The spot's colour, and the plus in the dark ink.
    const shapes = new DOMParser().parseFromString(spotNewIcon, "image/svg+xml");
    expect(shapes.querySelector("circle")?.getAttribute("style")).toContain("var(--spot");
    expect(shapes.querySelector("path")?.getAttribute("style")).toContain("var(--ink");
    // Its words, hidden where the menu shows icons alone; its title and label stay.
    expect(send.querySelector(".tile-label")?.textContent).toBe("Send a task");
    expect(send.className).not.toContain("on");

    fireEvent.click(send);
    expect(onSend).toHaveBeenCalledTimes(1);
    expect(link("Dashboard").className).toContain("on");
  });

  it("has no Send a task without somewhere to send it (before joining)", () => {
    render(<Rail screen="settings" signals={signals(0)} />);
    expect(screen.queryByRole("button", { name: "Send a task" })).toBeNull();
  });
});
