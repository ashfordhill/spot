import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { dollars, runningFor, when } from "./ago.ts";
import { keptView, useView, type ViewScreen, ViewSwitch } from "./ViewSwitch.tsx";

/* The day and time, how long a run has been going, the cost, and the view switch. */

describe("the day and time (unit S16)", () => {
  /** A time of the viewer's own day, so the test reads the same in every time zone. */
  const local = (month: number, day: number, hours: number, minutes: number) =>
    new Date(2026, month, day, hours, minutes).toISOString();

  it("is month, day, hour, minute and AM or PM, with no year", () => {
    expect(when(local(11, 3, 14, 5))).toBe("Dec 3, 2:05 PM");
    expect(when(local(0, 21, 9, 30))).toBe("Jan 21, 9:30 AM");
  });

  it("reads midnight as 12 AM and noon as 12 PM", () => {
    expect(when(local(11, 3, 0, 0))).toBe("Dec 3, 12:00 AM");
    expect(when(local(11, 3, 0, 59))).toBe("Dec 3, 12:59 AM");
    expect(when(local(11, 3, 12, 0))).toBe("Dec 3, 12:00 PM");
    expect(when(local(11, 3, 23, 59))).toBe("Dec 3, 11:59 PM");
  });

  it("has a single-digit day and hour as they are, and the minutes always two", () => {
    expect(when(local(4, 7, 3, 4))).toBe("May 7, 3:04 AM");
  });

  it("puts the year after the day for the receipt", () => {
    expect(when(local(11, 3, 14, 5), true)).toBe("Dec 3, 2026, 2:05 PM");
    expect(when(new Date(2027, 0, 9, 0, 3).toISOString(), true)).toBe("Jan 9, 2027, 12:03 AM");
  });

  it("is empty for a time that cannot be read", () => {
    expect(when("not a time")).toBe("");
    expect(when("not a time", true)).toBe("");
  });
});

describe("how long a run has been going", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  const before = (ms: number) => new Date(now - ms).toISOString();
  const minute = 60_000;

  it("is under a minute for the first minute, and for a time ahead or one that cannot be read", () => {
    expect(runningFor(before(0), now)).toBe("<1 min");
    expect(runningFor(before(59_999), now)).toBe("<1 min");
    expect(runningFor(before(-5 * minute), now)).toBe("<1 min");
    expect(runningFor("not a time", now)).toBe("<1 min");
  });

  it("counts whole minutes, then hours and minutes", () => {
    expect(runningFor(before(minute), now)).toBe("1 min");
    expect(runningFor(before(12 * minute + 30_000), now)).toBe("12 min");
    expect(runningFor(before(59 * minute), now)).toBe("59 min");
    expect(runningFor(before(60 * minute), now)).toBe("1 h");
    expect(runningFor(before(125 * minute), now)).toBe("2 h 5 min");
    expect(runningFor(before(26 * 60 * minute), now)).toBe("26 h");
  });
});

describe("the cost", () => {
  it("is dollars to two places when above zero, and nothing otherwise", () => {
    expect(dollars(0.4211)).toBe("$0.42");
    expect(dollars(0.005)).toBe("$0.01");
    // A real cost under half a cent (Claude Code with haiku: $0.0034) is not "$0.00".
    expect(dollars(0.0034)).toBe("<$0.01");
    expect(dollars(0.0049)).toBe("<$0.01");
    expect(dollars(12)).toBe("$12.00");
    expect(dollars(0)).toBeNull();
    expect(dollars(null)).toBeNull();
  });
});

function Switch({ screen: which }: { screen: ViewScreen }) {
  const [view, setView] = useView(which);
  return (
    <div>
      <ViewSwitch view={view} onChange={setView} />
      <output>{view}</output>
    </div>
  );
}

describe("the view switch", () => {
  beforeEach(() => localStorage.clear());

  it("has Large, Thumbnails and List, each named, Large chosen at first", () => {
    render(<Switch screen="dashboard" />);
    const buttons = screen.getAllByRole("button");
    expect(buttons.map((b) => [b.getAttribute("title"), b.getAttribute("aria-label")])).toEqual([
      ["Large", "Large"],
      ["Thumbnails", "Thumbnails"],
      ["List", "List"],
    ]);
    expect(buttons.map((b) => b.getAttribute("aria-pressed"))).toEqual(["true", "false", "false"]);
    expect(buttons[0]?.className).toBe("view on");
    expect(keptView("dashboard")).toBe("large");
  });

  it("keeps the choice of each screen apart, across a new page", () => {
    const first = render(<Switch screen="dashboard" />);
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(screen.getByRole("status").textContent).toBe("list");
    expect(screen.getByRole("button", { name: "List" }).className).toBe("view on");
    expect(localStorage.getItem("spot.view.dashboard")).toBe("list");
    first.unmount();

    // Sent has its own, Large until chosen; the dashboard's is read back when it opens again.
    const sent = render(<Switch screen="sent" />);
    expect(screen.getByRole("status").textContent).toBe("large");
    fireEvent.click(screen.getByRole("button", { name: "Thumbnails" }));
    sent.unmount();
    render(<Switch screen="dashboard" />);
    expect(screen.getByRole("status").textContent).toBe("list");
    expect(keptView("sent")).toBe("thumbnails");
  });

  it("is Large when what is kept is not a view", () => {
    localStorage.setItem("spot.view.sent", "huge");
    expect(keptView("sent")).toBe("large");
  });
});
