import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { dollars, timeOfDay, when } from "./ago.ts";
import { keptView, useView, type ViewScreen, ViewSwitch } from "./ViewSwitch.tsx";

/* The day and time, how long a run has been going, the cost, and the view switch. */

describe("the day and time (unit S16; written 12/05 16:10 since unit S38)", () => {
  /** A time of the viewer's own day, so the test reads the same in every time zone. */
  const local = (month: number, day: number, hours: number, minutes: number) =>
    new Date(2026, month, day, hours, minutes).toISOString();

  it("is the month and the day, then the hour and the minute, each two figures, no year", () => {
    expect(when(local(11, 5, 16, 10))).toBe("12/05 16:10");
    expect(when(local(11, 3, 14, 5))).toBe("12/03 14:05");
  });

  it("writes a morning and an afternoon on the 24-hour clock", () => {
    expect(when(local(11, 5, 9, 5))).toBe("12/05 09:05");
    expect(when(local(11, 5, 16, 10))).toBe("12/05 16:10");
    expect(when(local(11, 5, 23, 59))).toBe("12/05 23:59");
  });

  it("reads midnight as 00:00 and noon as 12:00", () => {
    expect(when(local(11, 3, 0, 0))).toBe("12/03 00:00");
    expect(when(local(11, 3, 0, 59))).toBe("12/03 00:59");
    expect(when(local(11, 3, 12, 0))).toBe("12/03 12:00");
  });

  it("writes a day and a month of one figure with two", () => {
    expect(when(local(4, 7, 3, 4))).toBe("05/07 03:04");
    expect(when(local(0, 1, 8, 0))).toBe("01/01 08:00");
  });

  it("puts the year after the day where it is asked for", () => {
    expect(when(local(11, 5, 16, 10), true)).toBe("12/05/2026 16:10");
    expect(when(new Date(2027, 0, 9, 0, 3).toISOString(), true)).toBe("01/09/2027 00:03");
  });

  it("is empty for a time that cannot be read", () => {
    expect(when("not a time")).toBe("");
    expect(when("not a time", true)).toBe("");
  });

  it("says a time of day alone the same way", () => {
    expect(timeOfDay(new Date(2026, 11, 5, 9, 5))).toBe("09:05");
    expect(timeOfDay(new Date(2026, 11, 5, 16, 10))).toBe("16:10");
    expect(timeOfDay(new Date(2026, 11, 5, 0, 0))).toBe("00:00");
    expect(timeOfDay(new Date(2026, 11, 5, 12, 0))).toBe("12:00");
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
