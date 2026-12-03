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

describe("app.css", () => {
  const css = readFileSync(new URL("theme/app.css", src), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)]
    .flatMap((match) => (match[1] ?? "").split(","))
    .map((selector) => selector.trim())
    .filter((selector) => selector.startsWith(".") || selector.startsWith("#"));

  // A log line's class is its kind (agent, tool, me, note, ask, error); a rule for another screen
  // that names one of these classes on its own would style every such line too.
  it("styles a log line's kind only inside something", () => {
    const kinds = ["agent", "tool", "me", "note", "ask", "error"];
    const bare = selectors.filter((selector) => {
      const first = selector.split(/[\s>+~]+/)[0] ?? "";
      return kinds.some((kind) => new RegExp(`\\.${kind}(?![\\w-])`).test(first));
    });
    expect(bare).toEqual([]);
  });

  // Filled icons carry the class `fill` (`<I className="fill">`): a rule for anything else by that
  // name would reach them too.
  it("names no class `fill`", () => {
    expect(selectors.filter((selector) => /\.fill(?![\w-])/.test(selector))).toEqual([]);
  });

  // Every coloured surface is one solid colour (tokens.css). The shade over the screens when a box
  // is open is the one thing that lets what is under it through.
  it("has nothing see-through but the shade", () => {
    const seeThrough = css
      .split(/[;{}]/)
      .map((part) => part.trim())
      .filter((part) => /opacity|rgba\(|hsla\(|#[0-9a-f]{8}\b|transparent\s+\d/i.test(part));
    expect(seeThrough.length).toBeGreaterThan(0);
    for (const part of seeThrough) expect(part).toMatch(/^background: rgba\(13, 10, 28, 0\.\d+\)$/);
  });
});
