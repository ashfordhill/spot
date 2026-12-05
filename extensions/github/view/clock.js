/*
 * Times of day as Spot's screens write them (unit S38): the 24-hour clock, "16:10", and before it
 * the month and the day, "12/05 16:10", or with the year, "12/05/2026 16:10"; each figure two, in
 * the viewer's own time zone. The extension imports nothing from the web app, so this is its own
 * copy of apps/web/src/parts/ago.ts's two. The page uses it (github.js, bin.js), and so does the
 * desk's side (feed-service.js: a write refused at GitHub's limit), which runs on the same machine.
 * "3 h ago" and the like are github.js's `ago`.
 */

const two = (n) => String(n).padStart(2, "0");

/** `at` (a Date, an ISO time or milliseconds) as a Date; null when it is not a time. */
function dateOf(at) {
  if (at === null || at === undefined) return null;
  const date = at instanceof Date ? at : new Date(at);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** A time of day: "16:10", "09:05", "00:00". "" for what is not a time. */
export function timeOfDay(at) {
  const date = dateOf(at);
  return date ? `${two(date.getHours())}:${two(date.getMinutes())}` : "";
}

/** A day and its time: "12/05 16:10"; with `year`, "12/05/2026 16:10". "" for what is not a time. */
export function dayAndTime(at, year = false) {
  const date = dateOf(at);
  if (!date) return "";
  const day = `${two(date.getMonth() + 1)}/${two(date.getDate())}`;
  return `${year ? `${day}/${date.getFullYear()}` : day} ${timeOfDay(date)}`;
}
