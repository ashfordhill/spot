import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BEAT_MS, Rail } from "./Rail.tsx";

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
});
