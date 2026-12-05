import { describe, expect, it } from "vitest";
import { dayAndTime, timeOfDay } from "./view/clock.js";

/*
 * The extension's times of day (unit S38), as Spot's screens write them: "16:10", "12/05 16:10",
 * "12/05/2026 16:10", in the viewer's own time zone. Each time here is made in the time zone the
 * test runs in, so it reads the same anywhere.
 */

const local = (month, day, hour, minute) => new Date(2026, month - 1, day, hour, minute);

describe("a time of day", () => {
  it("is the 24-hour clock, two figures each: a morning, an afternoon, midnight, noon", () => {
    expect(timeOfDay(local(12, 5, 9, 5))).toBe("09:05");
    expect(timeOfDay(local(12, 5, 16, 10))).toBe("16:10");
    expect(timeOfDay(local(12, 5, 0, 0))).toBe("00:00");
    expect(timeOfDay(local(12, 5, 12, 0))).toBe("12:00");
    expect(timeOfDay(local(12, 5, 23, 59))).toBe("23:59");
  });

  it("takes a Date, an ISO time or milliseconds; nothing for what is not a time", () => {
    const at = local(12, 5, 16, 10);
    expect(timeOfDay(at.toISOString())).toBe("16:10");
    expect(timeOfDay(at.getTime())).toBe("16:10");
    expect(timeOfDay("not a time")).toBe("");
    expect(timeOfDay(null)).toBe("");
    expect(timeOfDay(undefined)).toBe("");
  });
});

describe("a day and its time", () => {
  it("is MM/DD and the time of day, a day and a month of one figure written with two", () => {
    expect(dayAndTime(local(12, 5, 16, 10))).toBe("12/05 16:10");
    expect(dayAndTime(local(1, 5, 9, 5))).toBe("01/05 09:05");
    expect(dayAndTime(local(12, 3, 0, 0))).toBe("12/03 00:00");
    expect(dayAndTime(local(7, 14, 12, 0))).toBe("07/14 12:00");
  });

  it("with the year, MM/DD/YYYY and the time of day", () => {
    expect(dayAndTime(local(12, 5, 16, 10), true)).toBe("12/05/2026 16:10");
    expect(dayAndTime(local(1, 5, 9, 5), true)).toBe("01/05/2026 09:05");
    expect(dayAndTime(local(12, 3, 0, 0), true)).toBe("12/03/2026 00:00");
    expect(dayAndTime(local(12, 5, 12, 0).toISOString(), true)).toBe("12/05/2026 12:00");
  });

  it("is nothing for what is not a time", () => {
    expect(dayAndTime("never")).toBe("");
    expect(dayAndTime(undefined, true)).toBe("");
  });
});
