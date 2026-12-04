// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/* The look is decided in design/: the app's copies must not drift from it. */

const design = new URL("../../../../design/", import.meta.url);
const src = new URL("../", import.meta.url);

describe("the copies of design/", () => {
  it("has tokens.css and dark.css as they are in design/", () => {
    for (const name of ["tokens.css", "dark.css"]) {
      expect(readFileSync(new URL(`theme/${name}`, src), "utf8")).toBe(
        readFileSync(new URL(name, design), "utf8"),
      );
    }
  });

  it("has every rail icon of both themes as it is in design/icons", () => {
    for (const theme of ["dark", "light"]) {
      const folder = new URL(`icons/${theme}/`, design);
      const icons = readdirSync(folder).filter((name) => name.endsWith(".svg"));
      expect(icons.sort()).toEqual([
        "dashboard.svg",
        "inbox.svg",
        "sent.svg",
        "settings.svg",
        "spot.svg",
      ]);
      for (const name of icons) {
        expect(readFileSync(new URL(`icons/${theme}/${name}`, src), "utf8")).toBe(
          readFileSync(new URL(name, folder), "utf8"),
        );
      }
    }
  });
});

describe("tokens.css", () => {
  const tokens = readFileSync(new URL("tokens.css", design), "utf8");
  const block = (selector: string) => {
    const start = tokens.indexOf(`${selector} {`);
    return tokens.slice(start, tokens.indexOf("}", start));
  };
  const names = (text: string) => [...text.matchAll(/(--[\w-]+):/g)].map((m) => m[1]).sort();

  // Dark is :root, the default; light overrides every one of the same names.
  it("has the dark theme as the default and the light one over the same names", () => {
    const dark = block(":root");
    const light = block(':root[data-theme="light"]');
    expect(dark).toContain("color-scheme: dark;");
    expect(light).toContain("color-scheme: light;");
    expect(names(dark).length).toBeGreaterThan(40);
    expect(names(light)).toEqual(names(dark));
    expect(dark).toContain("--desk: #1d1933;");
    expect(light).toContain("--desk: #f6f7fb;");
  });
});

/** A selector list split at its own commas, not those inside :has(…) or :where(…). */
function split(list: string): string[] {
  const parts = [""];
  let depth = 0;
  for (const char of list) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (char === "," && depth === 0) parts.push("");
    else parts[parts.length - 1] += char;
  }
  return parts;
}

describe("dark.css", () => {
  const css = readFileSync(new URL("theme/dark.css", src), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)]
    .flatMap((match) => split(match[1] ?? ""))
    .map((selector) => selector.trim())
    .filter(
      (selector) =>
        selector !== "" && !selector.startsWith("@") && !/^(\d+%|from|to)$/.test(selector),
    );

  it('paints the dark theme alone: every rule is under [data-theme="dark"]', () => {
    expect(selectors.length).toBeGreaterThan(100);
    expect(selectors.filter((selector) => !selector.startsWith('[data-theme="dark"]'))).toEqual([]);
  });

  // The dark theme has no see-through fill at all, not even the shade behind a box.
  it("has nothing see-through, no gradient, no blur", () => {
    expect(css).not.toMatch(/opacity|rgba\(|hsla\(|#[0-9a-f]{8}\b|gradient|blur\(/i);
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
