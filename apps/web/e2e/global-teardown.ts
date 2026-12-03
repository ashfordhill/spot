import { rmSync } from "node:fs";

/* Stops the demo that global-setup.ts started (it stops its hub and desks), then its folder. */

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

export default async function globalTeardown(): Promise<void> {
  const pid = Number(process.env.SPOT_E2E_DEMO);
  if (pid && alive(pid)) {
    process.kill(pid, "SIGTERM");
    for (let waited = 0; alive(pid) && waited < 15_000; waited += 100) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (alive(pid)) process.kill(pid, "SIGKILL");
  }
  const base = process.env.SPOT_E2E_BASE;
  if (base) rmSync(base, { recursive: true, force: true });
}
