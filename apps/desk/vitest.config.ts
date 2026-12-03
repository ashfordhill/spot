import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "desk",
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Each test runs a real hub and desks that talk over HTTP; give a busy machine room.
    testTimeout: 20_000,
  },
});
