/*
 * Where the e2e tests find the hub and the two desks that global-setup.ts starts, and Cleo: a third
 * person joined to the hub directly (no desk), as tools/seed-demo.mjs joins people.
 */

export const HUB_PORT = 4501;
export const HUB = `http://127.0.0.1:${HUB_PORT}`;
export const ASH = "http://127.0.0.1:4512";
export const BOB = "http://127.0.0.1:4513";

/** Cleo's token and id on the hub, as global-setup.ts left them. */
export function cleo(): { token: string; id: string } {
  const kept = process.env.SPOT_E2E_CLEO;
  if (!kept) throw new Error("global-setup.ts did not join Cleo to the hub.");
  return JSON.parse(kept) as { token: string; id: string };
}
