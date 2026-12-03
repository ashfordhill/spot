// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* The look is decided in design/: the app's copies must not drift from it. */

const design = new URL("../../../../design/", import.meta.url);
const src = new URL("../", import.meta.url);

describe("the copies of design/", () => {
  it("has tokens.css as design/tokens.css", () => {
    expect(readFileSync(new URL("theme/tokens.css", src), "utf8")).toBe(
      readFileSync(new URL("tokens.css", design), "utf8"),
    );
  });

  it("has every rail icon as it is in design/icons", () => {
    const icons = readdirSync(new URL("icons/", design)).filter((name) => name.endsWith(".svg"));
    expect(icons.length).toBeGreaterThan(0);
    for (const name of icons) {
      expect(readFileSync(new URL(`icons/${name}`, src), "utf8")).toBe(
        readFileSync(new URL(`icons/${name}`, design), "utf8"),
      );
    }
  });
});
