/*
 * Times and costs, as the cards, the inbox and the receipt say them. A running run's counting clock
 * is parts/Clock.tsx (unit S21).
 */

/**
 * A cost to two places, "$0.42"; one above zero that two places would show as "$0.00" (a short
 * run of a small model) is "<$0.01", so it never reads as free.
 */
export const money = (cost: number): string =>
  cost > 0 && cost < 0.005 ? "<$0.01" : `$${cost.toFixed(2)}`;

/** "$0.42", or null when there is no cost or it is not above zero. */
export const dollars = (cost: number | null): string | null =>
  cost !== null && cost > 0 ? money(cost) : null;

/**
 * A length of time as a receipt says it: "<1 s" under a second, then "45 s", "1 min 12 s" (seconds
 * shown under ten minutes), "14 min", "2 h 5 min". Rounded to the second; nothing below zero.
 */
export function duration(ms: number): string {
  if (!(ms >= 1000)) return "<1 s";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes < 10) return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
}

/**
 * A file's size (unit S31): "820 B", "14 KB", "1.4 MB" (one place under ten), "" when not known.
 */
export function bytes(size: number | null): string {
  if (size === null || !(size >= 0)) return "";
  if (size < 1000) return `${size} B`;
  const units = ["KB", "MB", "GB"];
  let n = size / 1000;
  let unit = 0;
  while (n >= 1000 && unit < units.length - 1) {
    n /= 1000;
    unit += 1;
  }
  const shown = n < 10 ? (Math.round(n * 10) / 10).toString() : String(Math.round(n));
  return `${shown} ${units[unit]}`;
}

/** A whole number with thousands commas: 48,210. */
export const thousands = (n: number): string =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const two = (n: number): string => String(n).padStart(2, "0");

/**
 * A time of day on the 24-hour clock, the hour and the minute two figures each: "16:10", "09:05"
 * (unit S38). The one way a time of day is written, alone or after a day.
 */
export function timeOfDay(d: Date): string {
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
}

/** The month and the day, two figures each, a slash between: "12/02" (unit S39, Artifacts). */
export function day(d: Date): string {
  return `${two(d.getMonth() + 1)}/${two(d.getDate())}`;
}

/**
 * The day and time in the viewer's own time zone (unit S16), the one form everywhere. Unit S38 (the
 * owner: "MM/DD hh:mm format"): the month and the day, two figures each, a slash between, then the
 * time of day, "12/05 16:10"; with the year (the receipt, the box of something handled, a bin
 * row's title), "12/05/2026 16:10". "" for a time that is not one.
 */
export function when(at: string, year = false): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  return year ? `${day(d)}/${d.getFullYear()} ${timeOfDay(d)}` : `${day(d)} ${timeOfDay(d)}`;
}
