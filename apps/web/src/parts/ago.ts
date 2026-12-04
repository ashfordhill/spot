import { useEffect, useState } from "react";

/* How long ago something happened, and what it cost, as the cards say them. */

/** "now" under a minute (or for a time ahead), then "5 min", "2 h", "3 d". */
export function ago(at: string, now: number = Date.now()): string {
  const minutes = Math.floor((now - Date.parse(at)) / 60_000);
  if (!(minutes >= 1)) return "now";
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h`;
  return `${Math.floor(hours / 24)} d`;
}

/** The time now, again every `ms`, so what `ago` says moves on by itself. */
export function useNow(ms = 30_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(timer);
  }, [ms]);
  return now;
}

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

/** A whole number with thousands commas: 48,210. */
export const thousands = (n: number): string =>
  String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** The day and time in the viewer's own time zone: "3 Dec 2026, 14:05". */
export function dayAndTime(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getDate()} ${months[d.getMonth()]} ${d.getFullYear()}, ${two(d.getHours())}:${two(d.getMinutes())}`;
}
