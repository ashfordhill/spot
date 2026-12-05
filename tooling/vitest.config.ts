import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

/** One Vitest run for the whole repo; each workspace is a project with its own config. */
export default defineConfig({
  root: new URL("../", import.meta.url).pathname,
  test: {
    maxWorkers: Math.min(4, availableParallelism()),
    projects: [
      "apps/*",
      "packages/*",
      // The extensions Spot ships (unit S27) keep their own tests beside them, in plain JS. No test
      // leaves this machine (unit S29): tooling/no-network.js.
      {
        test: {
          name: "extensions",
          environment: "node",
          include: ["extensions/*/*.test.js"],
          setupFiles: ["tooling/no-network.js"],
        },
      },
      // The demo's tools keep their tests beside them too (unit S41: the Docker image's forwarder).
      {
        test: {
          name: "tools",
          environment: "node",
          include: ["tools/*.test.mjs"],
          setupFiles: ["tooling/no-network.js"],
        },
      },
    ],
  },
});
