import { rmSync } from "node:fs";

/* Stops the hub and desks that global-setup.ts started, then removes their folder. */

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export default async function globalTeardown(): Promise<void> {
  const pids = (process.env.SPOT_E2E_PIDS ?? "").split(",").map(Number).filter(Boolean).reverse();
  for (const pid of pids) {
    if (!alive(pid)) continue;
    process.kill(pid, "SIGTERM");
    for (let waited = 0; alive(pid) && waited < 15_000; waited += 100) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (alive(pid)) process.kill(pid, "SIGKILL");
  }
  const base = process.env.SPOT_E2E_BASE;
  if (base) rmSync(base, { recursive: true, force: true });
}
