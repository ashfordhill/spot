/* The types of tools/examples.mjs, for the desk's test of it (apps/desk/src/examples.test.ts). */

export type ExampleOptions = {
  /** The hub's address. */
  hubUrl: string;
  /** The hub's invite code: Priya and Mo join with it. */
  invite: string;
  /** Ash's desk's address, joined already. */
  ash: string;
  /** Bob's desk's address, joined already. */
  bob: string;
  /** A folder holding shop-web, billing and feed-service. */
  work: string;
};

export function seedExamples(
  options: ExampleOptions,
): Promise<{ ashRuns: number; bobRuns: number }>;
