/* The types of tools/history.mjs, for the desk's test of the demo's examples (unit S35). */

export type HistorySpot = {
  days: number;
  at: [number, number];
  from: string;
  to: string;
  title: string;
  done: string;
  /** The kind of artifact it needs (unit S40): "file", "link", "email" or one of GitHub's. */
  needs: string;
  /** What was handed back for it: an address, an email's line ("who | subject"), a file's name. */
  handed: string;
  /** Sent with Review before done, and signed off. */
  review?: boolean;
  prompt: string;
  desk?: boolean;
  changed?: string;
  back?: { reason: string; again: string };
  pass?: string;
  hand?: string;
  run?: {
    work: number;
    tokens: [number, number] | null;
    said?: string[];
    answered?: string[];
    changed?: boolean;
  };
};

/** The weeks before the demo's two working days, oldest first. */
export const HISTORY: HistorySpot[];
/** How many days before the demo's day the history reaches back. */
export const HISTORY_DAYS: number;
/** That time `days` days before `now`'s day, in local time; Saturday to Friday, Sunday to Monday. */
export function pastOf(now?: Date): (days: number, hour: number, minute: number) => string;
export function seedHistory(options: unknown): Promise<void>;
