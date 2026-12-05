// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * What a Spot asks to be handed back is labelled "Needs:" (unit S38; the owner: "Swap "Requested"
 * for Needs"), on a row, in a Spot's box, on the run's screen, and "Needs" over the picker; neither
 * "Requested artifact:" (units S26 to S37) nor "Requested:" (the mock of 2026-12-05 for a while) is
 * left anywhere a person reads it: the web app's sources, the extensions', the mock, the guide and
 * the rules. Comments may still tell what it was called before, so they are skipped. "Handed back:"
 * and "Made:" stay.
 */

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const OLD = /Requested artifact|Requested:/;

/** Every file under `dir` with one of `ends`, but tests and their helpers. */
function files(dir: string, ends: RegExp): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      return entry.name === "node_modules" || entry.name === "test" ? [] : files(path, ends);
    }
    return ends.test(entry.name) && !/\.test\.|\.spec\./.test(entry.name) ? [path] : [];
  });
}

/** The source without its comments: `/* … *\/`, `// …` to the line's end, `<!-- … -->`. */
const words = (source: string): string =>
  source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/(^|[\s;{}(),])\/\/.*$/gm, "$1");

describe('"Needs:", never "Requested" (unit S38)', () => {
  const read = [
    ...files(join(repo, "apps/web/src"), /\.(tsx?|css)$/),
    ...files(join(repo, "extensions"), /\.(js|css|html)$/),
    join(repo, "design/mockup.html"),
    join(repo, "docs/guide.md"),
    join(repo, "docs/rules.md"),
  ];

  it("reads every file it should", () => {
    expect(read.length).toBeGreaterThan(50);
    expect(read).toContain(join(repo, "apps/web/src/parts/Proofs.tsx"));
  });

  it.each(read.map((path) => [relative(repo, path), path]))("%s says Needs", (_, path) => {
    const found = words(readFileSync(path, "utf8"))
      .split("\n")
      .filter((line) => OLD.test(line));
    expect(found).toEqual([]);
  });
});
