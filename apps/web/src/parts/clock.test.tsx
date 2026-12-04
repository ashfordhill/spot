import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Clock, clock, TICK_MS, ticking } from "./Clock.tsx";

/* The clock of a running run (unit S21): its words, and the one ticking source behind them all. */

describe("the clock's words", () => {
  it("is minutes and seconds, two digits each; hours in front from an hour on", () => {
    expect(clock(0)).toBe("00:00");
    expect(clock(999)).toBe("00:00");
    expect(clock(161_000)).toBe("02:41");
    expect(clock(59 * 60_000 + 59_000)).toBe("59:59");
    expect(clock(3_600_000)).toBe("1:00:00");
    expect(clock(3_600_000 + 2 * 60_000 + 41_000)).toBe("1:02:41");
    expect(clock(11 * 3_600_000)).toBe("11:00:00");
    // A start a little ahead of this computer's clock: never below zero.
    expect(clock(-5_000)).toBe("00:00");
    expect(clock(Number.NaN)).toBe("00:00");
  });
});

describe("the ticking clock", () => {
  const start = new Date("2026-12-04T10:00:00.000Z");

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(start);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("counts up each second from when the run started", () => {
    const since = new Date(start.getTime() - 161_000).toISOString();
    render(<Clock since={since} />);
    const shown = () => screen.getByTitle(/^Running for/).textContent;
    expect(shown()).toBe("02:41");
    act(() => vi.advanceTimersByTime(TICK_MS));
    expect(shown()).toBe("02:42");
    act(() => vi.advanceTimersByTime(18 * TICK_MS));
    expect(shown()).toBe("03:00");
    act(() => vi.advanceTimersByTime(57 * 60_000));
    expect(shown()).toBe("1:00:00");
  });

  it("is one source for the whole screen: one timer for many clocks, none once they go", () => {
    const since = start.toISOString();
    const { rerender, unmount } = render(
      <>
        <Clock since={since} />
        <Clock since={since} className="chip" />
        <Clock since={since} />
      </>,
    );
    expect(ticking()).toEqual({ clocks: 3, timers: 1 });
    expect(vi.getTimerCount()).toBe(1);
    act(() => vi.advanceTimersByTime(5 * TICK_MS));
    expect([...document.querySelectorAll("time.clock")].map((t) => t.textContent)).toEqual([
      "00:05",
      "00:05",
      "00:05",
    ]);
    expect(document.querySelector("time.clock.chip")).not.toBeNull();

    // A run stops: its clock goes at once; the others keep the one timer.
    rerender(<Clock since={since} />);
    expect(ticking()).toEqual({ clocks: 1, timers: 1 });
    unmount();
    expect(ticking()).toEqual({ clocks: 0, timers: 0 });
    expect(vi.getTimerCount()).toBe(0);
  });
});
