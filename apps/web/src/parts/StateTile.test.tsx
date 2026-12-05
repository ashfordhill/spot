import { TILE_NAMES, type TileKind } from "@spot/core";
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import spotAwaiting from "../icons/spot-awaiting.svg?raw";
import spotBack from "../icons/spot-back.svg?raw";
import spotDone from "../icons/spot-done.svg?raw";
import spotFailed from "../icons/spot-failed.svg?raw";
import spotForward from "../icons/spot-forward.svg?raw";
import spotIn from "../icons/spot-in.svg?raw";
import spotReview from "../icons/spot-review.svg?raw";
import spotRunning from "../icons/spot-running.svg?raw";
import { bob } from "../testing.ts";
import { Badge } from "./Badge.tsx";
import { Dots } from "./Dots.tsx";
import { LESS_MOTION } from "./motion.ts";
import { DRAWINGS, StateIcon, Tile } from "./StateTile.tsx";

/*
 * Every state drawn on the orange dot (unit S32), the owner's picks of 2026-12-04, from one table
 * (`DRAWINGS`). Each shape is written as its kind, where it stands and what it is drawn in: "line"
 * (the text's colour), "dot" (the spot) or "ink" (the dark ink on the spot).
 */

const KINDS = Object.keys(TILE_NAMES) as TileKind[];

/** What a drawing draws, shape by shape. */
function shapesOf(svg: Element): string[] {
  return [...svg.children].map((shape) => {
    const at = (name: string) => shape.getAttribute(name);
    const style = at("style") ?? "";
    const paint = style.includes("var(--spot")
      ? "dot"
      : style.includes("var(--on-spot")
        ? `ink${at("stroke-width") ? ` ${at("stroke-width")}` : ""}`
        : `line${at("stroke-opacity") ? ` ${at("stroke-opacity")}` : ""}`;
    const where =
      shape.tagName.toLowerCase() === "circle"
        ? `${at("cx")} ${at("cy")} ${at("r")}`
        : (at("d") ?? "");
    return `${shape.tagName.toLowerCase()} ${where} ${paint}`;
  });
}

const parsed = (text: string) =>
  new DOMParser().parseFromString(text, "image/svg+xml").documentElement;

/** Each state's drawing, as the brief gives it, and the file in design/icons that holds it. */
const PICKS: Record<TileKind, { file: string; shapes: string[] }> = {
  // New: as it was (unit S26), the spot coming into the tray.
  new: {
    file: spotIn,
    shapes: [
      "path M12 10v6.5M8.5 13L12 16.5 15.5 13M4.5 16v3a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-3 line",
      "circle 12 5 2.5 dot",
    ],
  },
  // Review: under the glass, the dot in its lens (id r-c).
  review: {
    file: spotReview,
    shapes: ["circle 10.5 10.5 6.5 line", "path M15.5 15.5l5 5 line", "circle 10.5 10.5 2.8 dot"],
  },
  // Sent back: a round hook, the dot at its tail (id bk-2).
  "sent-back": {
    file: spotBack,
    shapes: [
      "path M5 8.5h9a4.75 4.75 0 0 1 0 9.5h-.5M8.5 5L5 8.5 8.5 12 line",
      "circle 9 18 2.5 dot",
    ],
  },
  // Stopped and failed: one drawing (unit S31), the big dot with the exclamation mark (id f-2).
  stopped: {
    file: spotFailed,
    shapes: ["circle 12 12 9.5 dot", "path M12 6.8v6.2 ink 2.2", "circle 12 16.9 1.35 ink"],
  },
  failed: {
    file: spotFailed,
    shapes: ["circle 12 12 9.5 dot", "path M12 6.8v6.2 ink 2.2", "circle 12 16.9 1.35 ink"],
  },
  // Awaiting: the hourglass, the dot the sand still at the top (id w-1).
  awaiting: {
    file: spotAwaiting,
    shapes: [
      "path M6 20v-2a6 6 0 1 1 12 0v2a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM6 4v2a6 6 0 1 0 12 0V4a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1z line",
      "circle 12 6.7 2.2 dot",
    ],
  },
  // Running: a thin ring at a third of the text's strength, the dot riding on it at the top.
  running: { file: spotRunning, shapes: ["circle 12 12 8.3 line .32", "circle 12 3.7 3.7 dot"] },
  "in-progress": {
    file: spotRunning,
    shapes: ["circle 12 12 8.3 line .32", "circle 12 3.7 3.7 dot"],
  },
  // Done: the big dot, the check on it in the dark ink (id d-a).
  done: { file: spotDone, shapes: ["circle 12 12 9.5 dot", "path M7.5 12.4l3 3 6-6.4 ink 2.2"] },
  // Forwarded: Sent back's mirror image (id fw-2).
  forwarded: {
    file: spotForward,
    shapes: [
      "path M19 8.5h-9a4.75 4.75 0 0 0 0 9.5h.5M15.5 5L19 8.5 15.5 12 line",
      "circle 15 18 2.5 dot",
    ],
  },
};

/** The person's system asks for less motion, or does not (jsdom has no matchMedia of its own). */
function askLessMotion(less: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: less && query === LESS_MOTION,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
}

describe("every state, drawn on the orange dot (unit S32)", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("draws each state from the one table, as the owner picked it, the file in design/icons", () => {
    expect(Object.keys(DRAWINGS).sort()).toEqual([...KINDS].sort());
    for (const kind of KINDS) {
      const { container, unmount } = render(<Tile kind={kind} />);
      const svg = container.querySelector(".state > svg");
      expect([kind, svg && shapesOf(svg)]).toEqual([kind, PICKS[kind].shapes]);
      // The file's drawing, whole: its shapes and the drawing's own lines, 2 wide, round ends.
      expect([kind, svg && shapesOf(svg)]).toEqual([kind, shapesOf(parsed(PICKS[kind].file))]);
      expect(svg?.getAttribute("viewBox")).toBe("0 0 24 24");
      expect(svg?.getAttribute("stroke")).toBe("currentColor");
      expect(svg?.getAttribute("stroke-width")).toBe("2");
      expect(svg?.getAttribute("stroke-linecap")).toBe("round");
      expect(svg?.getAttribute("fill")).toBe("none");
      unmount();
    }
  });

  it("draws the dark ink on the dot from its token, the dot from the spot's", () => {
    for (const file of [spotDone, spotFailed]) {
      const svg = parsed(file);
      for (const shape of svg.querySelectorAll("[style*='--on-spot']")) {
        expect(shape.getAttribute("style")).toMatch(/^(stroke|fill):var\(--on-spot,#15131f\)$/);
      }
      expect(svg.querySelector("circle")?.getAttribute("style")).toBe("fill:var(--spot,#ff9a1f)");
    }
    // Done and Failed are the same dot, told apart by what is on it.
    expect(shapesOf(parsed(spotDone))[0]).toBe(shapesOf(parsed(spotFailed))[0]);
    expect(shapesOf(parsed(spotDone))[1]).not.toBe(shapesOf(parsed(spotFailed))[1]);
  });

  it("puts every state on the same tile: one square, named by its title and label, its one drawing", () => {
    const looks = KINDS.map((kind) => {
      const { container, unmount } = render(<Tile kind={kind} />);
      const tile = container.firstElementChild as HTMLElement;
      expect(tile.getAttribute("role")).toBe("img");
      expect(tile.getAttribute("aria-label")).toBe(TILE_NAMES[kind]);
      expect(tile.getAttribute("title")).toBe(TILE_NAMES[kind]);
      expect(tile.getAttribute("data-kind")).toBe(kind);
      expect(tile.children).toHaveLength(1);
      // No style of its own: what it looks like is the one `.state` rule (app.css, theme.test).
      expect(tile.getAttribute("style")).toBeNull();
      const look = [tile.tagName, tile.className.split(" ")[0], tile.firstElementChild?.tagName];
      unmount();
      return look;
    });
    expect(new Set(looks.map((look) => look.join(" ")))).toEqual(new Set(["SPAN state svg"]));
  });

  it("draws Running as the ring that turns, still for a person who asks for less motion", () => {
    askLessMotion(false);
    const { container, rerender } = render(<Tile kind="running" />);
    const ring = () => container.querySelector(".state > svg") as SVGElement;
    expect(ring().getAttribute("class")).toBe("i spot-running");
    // No hopping dots stand for the state.
    expect(container.querySelector(".dots")).toBeNull();
    rerender(<Tile kind="in-progress" />);
    expect(ring().getAttribute("class")).toBe("i spot-running");
    expect(container.querySelector(".dots")).toBeNull();
  });

  it("keeps Running's ring still for a person who asks for less motion: the dot at the top", () => {
    askLessMotion(true);
    const { container } = render(<Tile kind="running" />);
    const ring = container.querySelector(".state > svg") as SVGElement;
    expect(ring.getAttribute("class")).toBe("i still spot-running");
    // Still, the drawing as it is: the dot at the top of the ring.
    expect(shapesOf(ring)[1]).toBe("circle 12 3.7 3.7 dot");
    // A drawing that does not move is never marked still.
    const { container: done } = render(<StateIcon kind="done" />);
    expect(done.firstElementChild?.getAttribute("class")).toBe("i spot-done");
  });

  it("puts the same drawing, sized to it, in a badge's small mark", () => {
    const { rerender } = render(<Badge kind="sent-back" />);
    const back = screen.getByRole("img", { name: "Sent back" }).querySelector("svg") as SVGElement;
    expect(back.getAttribute("class")).toBe("i spot-back");
    expect(shapesOf(back)).toEqual(PICKS["sent-back"].shapes);
    rerender(<Badge kind="forwarded" to={bob} />);
    const on = screen.getByRole("img", { name: "Forwarded to Bob" }).querySelector("svg");
    expect(on?.getAttribute("class")).toBe("i spot-forward");
    expect(on && shapesOf(on)).toEqual(PICKS.forwarded.shapes);
    // Done's badge keeps its words alone, and its colour (the class: mint, app.css).
    rerender(<Badge kind="done" />);
    expect(screen.getByRole("img", { name: "Done" }).querySelector("svg")).toBeNull();
    expect(screen.getByRole("img", { name: "Done" }).className).toBe("badge done");
  });

  it("leaves the conversation's writing dots as they are: they are not a state", () => {
    const { container } = render(<Dots />);
    expect(container.innerHTML).toBe('<span class="dots"><b></b><b></b><b></b></span>');
  });
});
