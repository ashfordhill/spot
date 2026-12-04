import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { ago, dollars } from "./ago.ts";
import { keptView, useView, type ViewScreen, ViewSwitch } from "./ViewSwitch.tsx";

/* How long ago, the cost, and the view switch. */

describe("how long ago", () => {
  const now = Date.parse("2026-12-03T12:00:00.000Z");
  const before = (ms: number) => new Date(now - ms).toISOString();
  const minute = 60_000;

  it("is now under a minute, and for a time ahead or one that cannot be read", () => {
    expect(ago(before(0), now)).toBe("now");
    expect(ago(before(59_999), now)).toBe("now");
    expect(ago(before(-5 * minute), now)).toBe("now");
    expect(ago("not a time", now)).toBe("now");
  });

  it("counts whole minutes, then hours, then days", () => {
    expect(ago(before(minute), now)).toBe("1 min");
    expect(ago(before(5 * minute + 30_000), now)).toBe("5 min");
    expect(ago(before(59 * minute), now)).toBe("59 min");
    expect(ago(before(60 * minute), now)).toBe("1 h");
    expect(ago(before(150 * minute), now)).toBe("2 h");
    expect(ago(before(24 * 60 * minute - 1), now)).toBe("23 h");
    expect(ago(before(24 * 60 * minute), now)).toBe("1 d");
    expect(ago(before(3 * 24 * 60 * minute + 5 * minute), now)).toBe("3 d");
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
