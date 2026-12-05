import { avatarSvg } from "@spot/core";
import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import artifactsIcon from "../icons/artifacts.svg?raw";
import dashboardIcon from "../icons/dashboard.svg?raw";
import { hollow } from "../icons/index.tsx";
import metricsIcon from "../icons/metrics.svg?raw";
import spotInIcon from "../icons/spot-in.svg?raw";
import spotNewIcon from "../icons/spot-new.svg?raw";
import spotOutIcon from "../icons/spot-out.svg?raw";
import { LESS_MOTION } from "../parts/motion.ts";
import { ash, extensionInfo } from "../testing.ts";
import { setTheme, THEME_KEY } from "../theme/theme.ts";
import { BEAT_MS, inWords, Rail, tiled } from "./Rail.tsx";

/** The person's system asks for less motion, or does not (jsdom has no matchMedia of its own). */
function askLessMotion(less: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: less && query === LESS_MOTION,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

/** A face as the page holds it: avatarSvg's drawing, read back from an <svg>. */
const drawn = (avatar: Parameters<typeof avatarSvg>[0]) => {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.innerHTML = avatarSvg(avatar);
  return svg.innerHTML;
};

/** In's count (New and Review, unit S39) and the Dashboard's ("Needs action"), as the desk tells them (unit S31). */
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
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("shows the one set of line icons in both themes, and no banner: no mark of either theme (unit S32)", () => {
    setTheme("dark");
    const { container } = render(<Rail screen="inbox" signals={signals(1)} />);
    const shown = () => {
      expect(container.querySelector(".rail-brand")).toBeNull();
      expect(container.querySelector(".mark")).toBeNull();
      expect(iconOf("In")).toEqual(file(spotInIcon));
      expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));
      expect(iconOf("Out")).toEqual(file(spotOutIcon));
      expect(iconOf("Artifacts")).toEqual(file(artifactsIcon));
      expect(iconOf("Prompt metrics")).toEqual(file(metricsIcon));
      // The menu's first item is Create, its dot with the sparkle, in either theme.
      const head = container.querySelector(".rail")?.firstElementChild;
      expect(head?.getAttribute("aria-label")).toBe("Create a Spot");
      expect(drawing(head?.querySelector(":scope > svg"))).toEqual(file(spotNewIcon));
    };
    shown();
    act(() => setTheme("light"));
    shown();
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
    // Prompt metrics (unit S35): the mock's i-chart, a line rising over its base, its arrow at the
    // end; in the menu's line, no colour.
    const chart = shapes(metricsIcon).documentElement;
    expect(chart.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(chart.getAttribute("stroke-width")).toBe("1.6");
    expect([...chart.querySelectorAll("path")].map((path) => path.getAttribute("d"))).toEqual([
      "M4 20h16",
      "M5 15.5l4.5-4.5 3.5 3L19 7",
      "M15 7h4v4",
    ]);
    expect(metricsIcon).not.toContain("--spot");
  });

  it("has Create, Dashboard, In and Out, then Prompt metrics, Artifacts and Settings at its foot, and marks the screen you are on (unit S31, S35, S39)", () => {
    const { rerender } = render(<Rail screen="sent" signals={signals(0)} />);
    const tiles = screen.getAllByRole("link");
    expect(tiles.map((tile) => tile.getAttribute("aria-label"))).toEqual([
      "Create a Spot",
      "Dashboard",
      "In",
      "Out",
      "Prompt metrics",
      "Artifacts",
      "Settings",
    ]);
    expect(tiles.map((tile) => tile.getAttribute("title"))).toEqual([
      "Create a Spot",
      "Dashboard",
      "In",
      "Out",
      "Prompt metrics",
      "Artifacts",
      "Settings",
    ]);
    expect(tiles.map((tile) => tile.textContent)).toEqual([
      "Create",
      "Dashboard",
      "In",
      "Out",
      "Prompt metrics",
      "Artifacts",
      "Settings",
    ]);
    // The addresses keep the code's names.
    expect(tiles.map((tile) => tile.getAttribute("href"))).toEqual([
      "#/create",
      "#/dashboard",
      "#/inbox",
      "#/sent",
      "#/metrics",
      "#/artifacts",
      "#/settings",
    ]);
    expect(link("Out").className).toContain("on");
    expect(link("In").className).not.toContain("on");
    // Prompt metrics just above Artifacts, Artifacts just above Settings, the three together at
    // the foot (unit S35).
    expect(link("Prompt metrics").className).toContain("quiet");
    expect(link("Artifacts").className).toContain("quiet");
    expect(link("Settings").className).toContain("quiet");
    expect(link("Prompt metrics").nextElementSibling).toBe(link("Artifacts"));
    expect(link("Artifacts").nextElementSibling).toBe(link("Settings"));
    rerender(<Rail screen="metrics" signals={signals(0)} />);
    expect(link("Prompt metrics").className).toContain("on");
    expect(link("Prompt metrics").getAttribute("aria-current")).toBe("page");
    expect(link("Artifacts").className).not.toContain("on");
    rerender(<Rail screen="artifacts" signals={signals(0)} />);
    expect(link("Artifacts").className).toContain("on");
    expect(link("Artifacts").getAttribute("aria-current")).toBe("page");
    expect(link("Out").className).not.toContain("on");
    // A run is the Dashboard's.
    rerender(<Rail screen="run" signals={signals(0)} />);
    expect(link("Dashboard").className).toContain("on");
  });

  it("counts New and Review on In, in a chip at its right; nothing at zero (unit S26; New alone, unit S31; with Review, unit S39)", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
    expect(countOf("In")).toBeNull();
    expect(document.querySelectorAll(".rail .count")).toHaveLength(0);

    // New and Review hold three between them.
    rerender(<Rail screen="inbox" signals={signals(3)} />);
    const chip = countOf("In");
    expect(chip?.textContent).toBe("3");
    expect(chip?.getAttribute("aria-label")).toBe("3 under In: New and Review");
    expect(chip?.getAttribute("title")).toBe(inWords(3));
    expect(link("In").getAttribute("aria-describedby")).toBe(chip?.id);
    expect(link("In").lastElementChild).toBe(chip);

    for (const on of [
      "create",
      "dashboard",
      "sent",
      "run",
      "metrics",
      "artifacts",
      "settings",
    ] as const) {
      rerender(<Rail screen={on} signals={signals(3)} />);
      expect(document.querySelectorAll(".rail .count")).toHaveLength(1);
      expect(countOf("In")?.textContent).toBe("3");
      expect(countOf("Dashboard")).toBeNull();
      expect(countOf("Out")).toBeNull();
      // Prompt metrics has no count (unit S35).
      expect(countOf("Prompt metrics")).toBeNull();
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
      "Create a Spot",
      "Dashboard",
      "In",
      "Out",
      "Tally",
      "Plain",
      "Prompt metrics",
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
    expect(countOf("In")?.getAttribute("aria-label")).toBe("1 under In: New and Review");
    expect(iconOf("In")).toEqual(file(spotInIcon));
    expect(countOf("Tally")?.textContent).toBe("9");
    expect(document.querySelectorAll(".rail .count")).toHaveLength(2);
  });

  it("has Create first, before the Dashboard: an item as the others are, the dot with its sparkle and the word Create, a link to its page (unit S39; Send a Spot, a button, before)", () => {
    const { container, rerender } = render(<Rail screen="dashboard" signals={signals(2)} />);
    const create = link("Create a Spot");
    expect(container.querySelector(".rail-brand")).toBeNull();
    // The first thing in the menu, before the Dashboard.
    expect(container.querySelector(".rail")?.firstElementChild).toBe(create);
    expect(create.nextElementSibling).toBe(link("Dashboard"));
    // Its title and label are "Create a Spot"; its word is "Create", hidden where the menu shows
    // icons alone (app.css), where it is the dot with its sparkle in its line.
    expect(create.title).toBe("Create a Spot");
    expect(create.getAttribute("aria-label")).toBe("Create a Spot");
    expect(create.tagName).toBe("A");
    expect(create.getAttribute("href")).toBe("#/create");
    expect(create.querySelector(".tile-label")?.textContent).toBe("Create");
    expect(create.textContent).toBe("Create");
    // An item of the others' kind, with the thin line round it the others do not have (app.css).
    expect(create.className).toBe("tile create");
    expect(link("Dashboard").className).not.toContain("create");
    expect(create.getAttribute("aria-disabled")).toBeNull();
    // The drawing (id c-2): the dot in the spot's colour, and at its upper right a small plus in
    // the text's colour, the sparkle.
    expect(drawing(create.querySelector(":scope > svg"))).toEqual(file(spotNewIcon));
    const shapes = new DOMParser().parseFromString(spotNewIcon, "image/svg+xml");
    const dot = shapes.querySelector("circle");
    expect([dot?.getAttribute("cx"), dot?.getAttribute("cy"), dot?.getAttribute("r")]).toEqual([
      "10",
      "14",
      "6",
    ]);
    expect(dot?.getAttribute("style")).toContain("var(--spot");
    const plus = shapes.querySelector("path");
    expect(plus?.getAttribute("d")).toBe("M19 2.5v6M16 5.5h6");
    expect(plus?.getAttribute("style")).toBeNull();
    expect(shapes.documentElement.getAttribute("stroke")).toBe("currentColor");
    expect(create.className).not.toContain("on");
    expect(link("Dashboard").className).toContain("on");

    // Marked on while its page is open, as the others are.
    rerender(<Rail screen="create" signals={signals(2)} />);
    expect(link("Create a Spot").className).toBe("tile create on");
    expect(link("Create a Spot").getAttribute("aria-current")).toBe("page");
    expect(link("Dashboard").className).not.toContain("on");
  });

  it("keeps Create before joining, off: there is nobody to send to yet (unit S32; unit S39)", () => {
    const { container } = render(<Rail screen="settings" signals={signals(0)} joined={false} />);
    const create = link("Create a Spot");
    expect(container.querySelector(".rail")?.firstElementChild).toBe(create);
    expect(create.textContent).toBe("Create");
    expect(create.getAttribute("href")).toBeNull();
    expect(create.getAttribute("aria-disabled")).toBe("true");
    expect(create.className).toBe("tile create off");
  });

  it("has my face on Settings at its right end, where a count stands: no word added to the item or its title; none before joining (unit S40)", () => {
    const { rerender } = render(<Rail screen="inbox" signals={signals(0)} me={ash.avatar} />);
    const settings = link("Settings");
    const face = settings.lastElementChild as HTMLElement;
    expect(face.className).toBe("tile-face");
    expect(face.getAttribute("aria-hidden")).toBe("true");
    // Drawn by avatarSvg, as everywhere.
    expect(face.querySelector(".face")?.getAttribute("style")).toContain(ash.avatar.colour);
    expect(face.querySelector(".face svg")?.innerHTML).toBe(drawn(ash.avatar));
    expect(settings.textContent).toBe("Settings");
    expect(settings.getAttribute("title")).toBe("Settings");
    expect(settings.getAttribute("aria-label")).toBe("Settings");
    // The item's own parts as they were: its icon and its word, then my face; its mark when open.
    expect([...settings.children].map((child) => child.tagName.toLowerCase())).toEqual([
      "svg",
      "span",
      "span",
    ]);
    expect(settings.children[1]?.className).toBe("tile-label");
    rerender(<Rail screen="settings" signals={signals(0)} me={ash.avatar} />);
    expect(link("Settings").className).toBe("tile quiet on");
    expect(link("Settings").getAttribute("aria-current")).toBe("page");
    // No other item has a face.
    expect(document.querySelectorAll(".tile-face")).toHaveLength(1);
    // The robot, when that is my kind.
    const robot = { ...ash.avatar, kind: "robot" as const };
    rerender(<Rail screen="settings" signals={signals(0)} me={robot} />);
    expect(link("Settings").querySelector(".face svg")?.innerHTML).toBe(drawn(robot));
    // Before joining: none.
    rerender(<Rail screen="settings" signals={signals(0)} joined={false} me={null} />);
    expect(link("Settings").querySelector(".tile-face")).toBeNull();
    expect(document.querySelector(".tile-face, .rail .face")).toBeNull();
  });

  describe("the Dashboard's icon (unit S32)", () => {
    const dash = () => link("Dashboard").querySelector(":scope > svg");

    it("moves while a run of mine is running, and is still with none: the drawing as it is", () => {
      askLessMotion(false);
      const { rerender } = render(<Rail screen="inbox" signals={signals(0)} />);
      expect(dash()?.getAttribute("class")).toBe("dash");
      expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));

      rerender(<Rail screen="inbox" signals={signals(0)} running />);
      expect(dash()?.getAttribute("class")).toBe("dash go");
      // The same drawing: only the class that makes it move is added.
      expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));
      // Where the menu shows icons alone it is the same icon, so it moves there too.
      expect(link("Dashboard").querySelectorAll("svg")).toHaveLength(1);

      rerender(<Rail screen="inbox" signals={signals(0)} running={false} />);
      expect(dash()?.getAttribute("class")).toBe("dash");
    });

    it("is still, top left, for a person who asks for less motion", () => {
      askLessMotion(true);
      render(<Rail screen="dashboard" signals={signals(1)} running />);
      expect(dash()?.getAttribute("class")).toBe("dash");
      expect(iconOf("Dashboard")).toEqual(file(dashboardIcon));
    });

    it("leaves the count as it is", () => {
      askLessMotion(false);
      const { rerender } = render(<Rail screen="inbox" signals={signals(0, 3)} />);
      expect(countOf("Dashboard")?.textContent).toBe("3");
      rerender(<Rail screen="inbox" signals={signals(0, 3)} running />);
      expect(countOf("Dashboard")?.textContent).toBe("3");
      expect(countOf("Dashboard")?.className).toBe("count");
    });
  });
});
