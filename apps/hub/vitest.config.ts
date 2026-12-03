import { defineProject } from "vitest/config";

export default defineProject({
  test: {
    name: "hub",
    environment: "node",
    include: ["src/**/*.test.ts"],
    // The life-of-a-task tests make many requests; give a busy machine room.
    testTimeout: 20_000,
  },
});
