/* The types of tools/examples.mjs, for the desk's test of it (apps/desk/src/examples.test.ts). */

export type ExampleOptions = {
  /** The hub's address. */
  hubUrl: string;
  /** The hub's invite code: Priya and Mo join with it. */
  invite: string;
  /** Ash's desk's address, joined already, with GitHub installed and on, as a new desk starts. */
  ash: string;
  /** Bob's desk's address, joined already, as Ash's. */
  bob: string;
  /** A folder holding shop-web, billing and feed-service. */
  work: string;
  /** When the demo starts (default: now): the history is laid out before it. */
  now?: Date;
};

/** The times of the history: the two working days before `now`, and this morning's slots. */
export function timesOf(now?: Date): {
  d1: (hour: number, minute: number, second?: number) => string;
  d2: (hour: number, minute: number, second?: number) => string;
  morning: (slot: number) => string;
  first: Date;
};

export function seedExamples(options: ExampleOptions): Promise<{
  ashRuns: number;
  bobRuns: number;
  /** The hub tokens of everyone with no desk: Priya, Mo and the four teammates. */
  tokens: Record<string, string>;
}>;
