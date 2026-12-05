import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * Spot names no kind of artifact (unit S27): the desk, the hub, @spot/core and the screens read
 * the desk's registry, and an extension brings its own. So nothing in apps/ or packages/ speaks of
 * GitHub or pull requests, but the tests, the one table that reads old stores
 * (packages/core/src/old-kinds.ts), and the demo's examples (tools/, outside these folders).
 */

const repo = fileURLToPath(new URL("../../../", import.meta.url));
// "gh pr" as the command alone: not the end of one word and the start of the next (unit S35:
// "Not enough prompts yet." is no pull request).
const WORDS = /github|pull request|pr-open|pr-merged|\bgh pr\b/i;
const SOURCE = /\.(?:ts|tsx|js|mjs|cjs|jsx|css|html|json|svg)$/;
const ALLOWED = new Set(["packages/core/src/old-kinds.ts"]);

/** A test, or a test's own helpers. */
const isTest = (path: string) =>
  /\.test\.[a-z]+$/.test(path) || /(?:^|\/)(?:e2e|test)\//.test(path);

function filesIn(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) {
      continue;
    }
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(path));
    else if (SOURCE.test(entry.name)) found.push(path);
  }
  return found;
}

describe("Spot names no kind of artifact", () => {
  it("nothing in apps/ or packages/ speaks of GitHub or pull requests, outside tests and the old-store table", () => {
    const named: string[] = [];
    for (const top of ["apps", "packages"]) {
      for (const path of filesIn(join(repo, top))) {
        const name = relative(repo, path);
        if (isTest(name) || ALLOWED.has(name)) continue;
        readFileSync(path, "utf8")
          .split("\n")
          .forEach((line, i) => {
            if (WORDS.test(line)) named.push(`${name}:${i + 1}: ${line.trim()}`);
          });
      }
    }
    expect(named).toEqual([]);
  });

  it("would see one", () => {
    expect(WORDS.test("const kind = 'pr-merged';")).toBe(true);
    expect(WORDS.test("Open a Pull Request")).toBe(true);
    expect(WORDS.test("IconBrandGithubFilled")).toBe(true);
    expect(WORDS.test("run gh pr view 12")).toBe(true);
    expect(WORDS.test("Not enough prompts yet.")).toBe(false);
    expect(isTest("apps/web/e2e/runs.spec.ts")).toBe(true);
    expect(isTest("apps/desk/src/test/kinds.ts")).toBe(true);
    expect(isTest("apps/desk/src/runs.ts")).toBe(false);
  });
});
