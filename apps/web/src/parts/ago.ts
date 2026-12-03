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

/** "$0.42", or null when there is no cost or it is not above zero. */
export const dollars = (cost: number | null): string | null =>
  cost !== null && cost > 0 ? `$${cost.toFixed(2)}` : null;
