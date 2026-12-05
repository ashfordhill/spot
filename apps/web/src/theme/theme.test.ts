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

  it("has the rail's one set of icons, the two marks and every state's drawing as they are in design/icons", () => {
    const folder = new URL("icons/", design);
    const icons = readdirSync(folder).filter((name) => name.endsWith(".svg"));
    // Unit S26: the Inbox is the spot coming in (spot-in), Sent the spot going out (spot-out).
    // Unit S30: "Send a Spot" (Create since S39) at the head of the menu is a new spot (spot-new; S32: the dot with
    // its sparkle). Unit S31: Artifacts, at the menu's foot, two sheets one over the other.
    // Unit S32: every state drawn on the orange dot, one file for each drawing. The two marks stay
    // (the menu has no banner since S32; nothing else that carries Spot's mark changed).
    // Unit S36: Restore, an arrow turning back on itself, on each row of a bin.
    // Unit S35: Prompt metrics, at the menu's foot, a line rising over its base (the mock's i-chart).
    // Unit S38: the first arrow of a forwarded Spot's way carries the dot at its left (spot-to).
    // Unit S39: the menu's Create is the dot with its sparkle (spot-new); Artifacts draws a file's
    // type with one of four (file-picture, file-table, file-text, file-other).
    expect(icons.sort()).toEqual([
      "artifacts.svg",
      "dashboard.svg",
      "file-other.svg",
      "file-picture.svg",
      "file-table.svg",
      "file-text.svg",
      "mark.svg",
      "metrics.svg",
      "restore.svg",
      "settings.svg",
      "spot-awaiting.svg",
      "spot-back.svg",
      "spot-done.svg",
      "spot-failed.svg",
      "spot-forward.svg",
      "spot-in.svg",
      "spot-new.svg",
      "spot-out.svg",
      "spot-review.svg",
      "spot-running.svg",
      "spot-to.svg",
      "spot.svg",
    ]);
    for (const name of icons) {
      expect(readFileSync(new URL(`icons/${name}`, src), "utf8")).toBe(
        readFileSync(new URL(name, folder), "utf8"),
      );
    }
    // One set: no folder for each theme any more (unit S16b).
    expect(
      readdirSync(new URL("icons/", src)).filter((name) => !/\.(svg|tsx)$/.test(name)),
    ).toEqual([]);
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
    expect(dark).toContain("--desk: #15131f;");
    expect(light).toContain("--desk: #f6f7fb;");
  });

  // What is drawn on the dot (a check, an exclamation mark) is one dark ink in both themes (S32).
  it("has the dark ink on the spot, the same in both themes", () => {
    expect(block(":root")).toContain("--on-spot: #15131f;");
    expect(block(':root[data-theme="light"]')).toContain("--on-spot: #15131f;");
  });

  // The dark theme is calm (unit S16b): thin lines, no hard shadow, the new type.
  it("gives the dark theme thin lines, no hard shadow, Space Grotesk for its titles", () => {
    const dark = block(":root");
    expect(dark).toContain("--edge: 1px;");
    expect(dark).toContain("--drop: none;");
    expect(dark).toContain("--drop-small: none;");
    expect(dark).toContain("--float: 0 16px 48px #00000073;");
    expect(dark).toContain('--font-title: "Space Grotesk Variable"');
    expect(tokens).not.toMatch(/Lilita|Nunito|IBM Plex/);
  });

  // Unit S38 (the owner's F4): the content in Figtree in both themes; the menu, a screen's large
  // title and a column's head keep each theme's own title type.
  it("sets the content in Figtree in both themes, the titles in each theme's own", () => {
    const dark = block(":root");
    const light = block(':root[data-theme="light"]');
    expect(dark).toContain('--font-body: "Figtree Variable", system-ui, sans-serif;');
    expect(light).toContain('--font-body: "Figtree Variable", system-ui, sans-serif;');
    expect(light).toContain(
      '--font-title: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;',
    );
  });

  // Unit S38: a column's head is a band of its state's colour (H3); a section's head is darker than
  // its rows (K1); a kind's icon is drawn in one ink on the square of its colour (C3).
  it("has the states' colours, the section's head and the ink on a kind, in both themes", () => {
    const dark = block(":root");
    const light = block(':root[data-theme="light"]');
    const both: [string, string, string][] = [
      ["--state-new", "#92e4d1", "#087970"],
      ["--state-review", "#9ccdf5", "#2f6fca"],
      ["--state-forwarded", "#c9bbf7", "#6b5bd6"],
      ["--state-back", "#f1b8c4", "#c2497a"],
      ["--state-running", "#93dde4", "#1d8a96"],
      ["--state-action", "#f08a8f", "#c8323c"],
      ["--state-done", "#a8e6b4", "#2b8a4e"],
      ["--state-waiting", "#f1d98c", "#a47a10"],
      ["--section-head", "#0b0a12", "#e8ecf3"],
      ["--on-kind", "#15131f", "#ffffff"],
    ];
    for (const [name, inDark, inLight] of both) {
      expect(dark, name).toContain(`${name}: ${inDark};`);
      expect(light, name).toContain(`${name}: ${inLight};`);
    }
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
  const raw = readFileSync(new URL("theme/dark.css", src), "utf8");
  const css = raw.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)]
    .flatMap((match) => split(match[1] ?? ""))
    .map((selector) => selector.trim())
    .filter(
      (selector) =>
        selector !== "" && !selector.startsWith("@") && !/^(\d+%|from|to)$/.test(selector),
    );

  it('paints the dark theme alone: every rule is under [data-theme="dark"]', () => {
    expect(selectors.length).toBeGreaterThan(20);
    expect(selectors.filter((selector) => !selector.startsWith('[data-theme="dark"]'))).toEqual([]);
  });

  // Most of the dark theme comes from the tokens through app.css: this file holds what the dark
  // theme paints differently, and stays short.
  it("is short", () => {
    expect(raw.split("\n").length).toBeLessThan(330);
  });

  // The outcome badge may grow from 0.9 to its size in 150ms when it comes; nothing more (with
  // reduced motion, tokens.css takes every animation away).
  it("lets the badge grow from 0.9 in 150ms, and moves nothing else", () => {
    expect(css).toMatch(
      /@keyframes grow\s*\{\s*from\s*\{\s*transform: scale\(0\.9\);\s*\}\s*to\s*\{\s*transform: none;\s*\}\s*\}/,
    );
    expect(css).toMatch(/\.badge\.lands\s*\{\s*animation: grow 150ms ease-out both;\s*\}/);
    expect(css.match(/@keyframes/g)).toHaveLength(1);
  });

  // The shade behind a box is the page's colour at 70%, so the screen still shows; nothing else
  // lets what is under it through.
  it("has nothing see-through but the shade, no gradient, no blur", () => {
    const seeThrough = css
      .split(/[;{}]/)
      .map((part) => part.trim())
      .filter((part) =>
        /opacity|rgba\(|hsla\(|#[0-9a-f]{8}\b|transparent|gradient|blur\(/i.test(part),
      );
    expect(seeThrough).toEqual([
      "background: color-mix(in srgb, var(--desk) 70%, transparent)",
      "background: color-mix(in srgb, var(--desk) 40%, transparent)",
    ]);
  });
});

/* What unit S16b took away from the dark theme: the first look's sticker skin. */
describe("the dark theme has none of the sticker look", () => {
  const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");
  const tokens = strip(readFileSync(new URL("tokens.css", design), "utf8"));
  const darkTokens = tokens.slice(0, tokens.indexOf(':root[data-theme="light"]'));
  const sharedDark = tokens.slice(tokens.indexOf("dark: anything but light") - 6);
  const tally = strip(readFileSync(new URL("../extensions/tally/view/tally.css", design), "utf8"));
  const darkTally = tally.slice(tally.indexOf('[data-theme="dark"]'));
  const dark = strip(readFileSync(new URL("dark.css", design), "utf8"));
  const sheets = { darkTokens, sharedDark, dark, darkTally };

  for (const [name, text] of Object.entries(sheets)) {
    it(`${name}: no Lilita One or Nunito, no line of 2px or more, no hard shadow, nothing turned or moved when pressed`, () => {
      expect(text).not.toMatch(/Lilita|Nunito/);
      expect(text).not.toMatch(
        /border(-(top|right|bottom|left))?(-width)?:\s*(\d*\.)?\d*[2-9](\.\d+)?px/,
      );
      expect(text).not.toMatch(/--edge:\s*[2-9]/);
      expect(text).not.toMatch(/0 \d+px 0 /);
      expect(text).not.toMatch(/rotate\(|translate[XY]?\(/);
      expect(text).not.toMatch(/:active/);
    });
  }
});

describe("app.css", () => {
  const css = readFileSync(new URL("theme/app.css", src), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = [...css.matchAll(/([^{}]+)\{/g)]
    .flatMap((match) => (match[1] ?? "").split(","))
    .map((selector) => selector.trim())
    .filter((selector) => selector.startsWith(".") || selector.startsWith("#"));

  // A log line's class is its kind (agent, tool, out, me, note, ask, error); a rule for another screen
  // that names one of these classes on its own would style every such line too.
  it("styles a log line's kind only inside something", () => {
    const kinds = ["agent", "tool", "out", "me", "note", "ask", "error"];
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

  // A card's words are raised over its open button (z-index 1). The shade, the box and the pair
  // stand higher, so nothing on the screen is drawn over an open box (S33's look found Out's cards
  // drawn over the box for a new Spot).
  it("draws the shade and the box above every layer of the screen", () => {
    const raised = [...css.matchAll(/z-index:\s*(\d+)/g)].map((match) => Number(match[1]));
    const top = Math.max(...raised);
    for (const name of ["shade", "box", "pair"]) {
      const body = new RegExp(`(?:^|\\})\\s*\\.${name}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";
      expect(body, name).toContain(`z-index: ${top};`);
    }
    expect(top).toBeGreaterThan(1);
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

/* A run's conversation and its side (unit S30). */
describe("what I sent, in a run", () => {
  const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");
  /** Each rule's selector and body; a rule inside @media keeps its own selector. */
  const rules = (text: string) =>
    strip(text)
      .split("}")
      .map((chunk) => {
        const open = chunk.lastIndexOf("{");
        return {
          selector: chunk.slice(0, open).split("{").at(-1)?.trim() ?? "",
          body: chunk.slice(open + 1),
        };
      })
      .filter((rule) => rule.selector !== "");
  const sheets = {
    app: readFileSync(new URL("theme/app.css", src), "utf8"),
    dark: readFileSync(new URL("theme/dark.css", src), "utf8"),
  };

  it("is set in the agent's type in the conversation: no face, size, weight or line height of its own; the bubble stays", () => {
    for (const [name, sheet] of Object.entries(sheets)) {
      const mine = rules(sheet).filter((rule) => /\.me\b/.test(rule.selector));
      expect([name, mine.length > 0]).toEqual([name, true]);
      for (const rule of mine) {
        const said = rule.body.replace(/font:\s*inherit;?/, "");
        expect([rule.selector, said]).not.toEqual([
          rule.selector,
          expect.stringMatching(/font|line-height/),
        ]);
      }
    }
    const bubble = rules(sheets.app).find((rule) => rule.selector === ".log .me")?.body ?? "";
    expect(bubble).toMatch(/font:\s*inherit/);
    expect(bubble).toMatch(/border-radius/);
    expect(bubble).toMatch(/background/);
  });

  it("shows three lines at most of each prompt on the side", () => {
    const words = rules(sheets.app).find((rule) => rule.selector === ".said-bubble .words");
    expect(words?.body).toMatch(/-webkit-line-clamp:\s*3;/);
    expect(words?.body).toMatch(/\bline-clamp:\s*3;/);
    expect(words?.body).toMatch(/overflow:\s*hidden;/);
  });
});

/* Every state drawn on the orange dot (unit S32): one plain tile, the turning ring, the moving
   Dashboard icon. */
describe("the states on the orange dot", () => {
  const strip = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, "");
  const app = strip(readFileSync(new URL("theme/app.css", src), "utf8"));
  const dark = strip(readFileSync(new URL("theme/dark.css", src), "utf8"));
  /** The body of the first rule whose selector is exactly `selector`. */
  const literal = (text: string) => text.replace(/[.*+?^$()|[\]\\]/g, "\\$&");
  const rule = (css: string, selector: string) => {
    const at = css.search(new RegExp(`(^|\\n)${literal(selector)} \\{`));
    return at === -1 ? null : css.slice(css.indexOf("{", at) + 1, css.indexOf("}", at));
  };

  it("puts every state on one plain tile: the paper, the dim line, the text's colour; no pastel behind any", () => {
    const tile = rule(app, ".state") ?? "";
    expect(tile).toMatch(/background: var\(--paper\);/);
    expect(tile).toMatch(/border: 1px solid var\(--line-dim\);/);
    expect(tile).toMatch(/color: var\(--text\);/);
    // No rule gives a state of its own a colour, in either sheet.
    for (const css of [app, dark]) {
      const own = [...css.matchAll(/([^{}]*\.state[.:][^{}]*)\{([^}]*)\}/g)].filter(([, , body]) =>
        /background|color|border-color/.test(body ?? ""),
      );
      expect(own.map(([, selector]) => selector?.trim())).toEqual([]);
    }
  });

  it("turns Running's ring once in 2.4 s, evenly, for ever, unless it is still", () => {
    expect(rule(app, ".spot-running:not(.still)")).toMatch(
      /animation: turn 2\.4s linear infinite;/,
    );
    expect(app).toMatch(/@keyframes turn \{\s*to \{\s*transform: rotate\(360deg\);\s*\}\s*\}/);
  });

  it("moves the Dashboard's icon clockwise, a box a second, by the keyframes of the mock", () => {
    expect(rule(app, ".rail .dash.go rect")).toMatch(/animation: dash-lit 4s linear infinite;/);
    // dashboard.svg's boxes are top left, top right, bottom left, bottom right: clockwise is the
    // first, the second, the fourth, the third.
    const delay = (n: number) => rule(app, `.rail .dash.go rect:nth-of-type(${n})`);
    expect([delay(2), delay(4), delay(3)].map((body) => body?.trim())).toEqual([
      "animation-delay: 1s;",
      "animation-delay: 2s;",
      "animation-delay: 3s;",
    ]);
    const boxes = [
      ...readFileSync(new URL("icons/dashboard.svg", src), "utf8").matchAll(
        /<rect x="([\d.]+)" y="([\d.]+)"/g,
      ),
    ].map(([, x, y]) => `${x},${y}`);
    expect(boxes).toEqual(["3.5,3.5", "14,3.5", "3.5,14", "14,14"]);
    expect(app).toMatch(
      /@keyframes dash-lit \{\s*0% \{\s*fill: transparent;\s*stroke: currentColor;\s*\}\s*6%,\s*25% \{\s*fill: var\(--spot\);\s*stroke: var\(--spot\);\s*\}\s*31%,\s*100% \{\s*fill: transparent;\s*stroke: currentColor;\s*\}\s*\}/,
    );
  });

  it("names each keyframes once in all the sheets: of two with one name, the last is the only one", () => {
    // S32's first moving Dashboard icon was named `lit`, as S30's fading outline is: the outline's,
    // later in app.css, took its place and the icon stood still.
    const tokens = strip(readFileSync(new URL("theme/tokens.css", src), "utf8"));
    const names = [tokens, app, dark].flatMap((css) =>
      [...css.matchAll(/@keyframes ([\w-]+)/g)].map(([, name]) => name),
    );
    expect(names).toContain("dash-lit");
    expect(names).toContain("lit");
    expect(names.filter((name, at) => names.indexOf(name) !== at)).toEqual([]);
  });

  it("takes every animation away for a person who asks for less motion (tokens.css)", () => {
    const tokens = readFileSync(new URL("tokens.css", design), "utf8");
    expect(tokens).toMatch(
      /@media \(prefers-reduced-motion: reduce\) \{[^@]*animation: none !important;/,
    );
  });
});

/* An extension's count in the menu (unit S28): S27 drew it on --line-dim, which in the light theme
   is nearly the colour of its number. Its fill is now made from the menu's own colours. */
describe("an extension's count in the menu", () => {
  const tokens = readFileSync(new URL("tokens.css", design), "utf8");
  const app = readFileSync(new URL("theme/app.css", src), "utf8");
  const mock = readFileSync(new URL("mockup.html", design), "utf8");
  const block = (selector: string) => {
    const start = tokens.indexOf(`${selector} {`);
    return tokens.slice(start, tokens.indexOf("}", start));
  };
  const themes = {
    dark: block(":root"),
    light: block(':root[data-theme="light"]'),
  };
  const hex = (theme: keyof typeof themes, name: string): number[] => {
    const value = new RegExp(`${name}:\\s*(#[0-9a-f]{6})\\b`, "i").exec(themes[theme])?.[1];
    if (!value) throw new Error(`${name} is not a colour in the ${theme} theme`);
    return [1, 3, 5].map((at) => Number.parseInt(value.slice(at, at + 2), 16));
  };
  /** A colour as the rule says it: var(--x), or color-mix(in srgb, var(--a) p%, var(--b)). */
  const colour = (theme: keyof typeof themes, value: string): number[] => {
    const mix = /^color-mix\(in srgb, var\((--[\w-]+)\) (\d+)%, var\((--[\w-]+)\)\)$/.exec(value);
    if (mix) {
      const [, a, p, b] = mix;
      const share = Number(p) / 100;
      const one = hex(theme, a ?? "");
      const two = hex(theme, b ?? "");
      return one.map((channel, i) => channel * share + (two[i] ?? 0) * (1 - share));
    }
    const plain = /^var\((--[\w-]+)\)$/.exec(value);
    if (plain) return hex(theme, plain[1] ?? "");
    throw new Error(`Not a colour this test reads: ${value}`);
  };
  const luminance = (rgb: number[]) => {
    const [r = 0, g = 0, b = 0] = rgb.map((channel) => {
      const c = channel / 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: number[], b: number[]) => {
    const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return ((high ?? 0) + 0.05) / ((low ?? 0) + 0.05);
  };
  const rule = /\.tile \.count\.quiet \{([^}]*)\}/.exec(app)?.[1] ?? "";
  const background = /background:\s*([^;]+);/.exec(rule)?.[1]?.trim() ?? "";
  const words = /\bcolor:\s*([^;]+);/.exec(rule)?.[1]?.trim() ?? "";

  for (const theme of ["dark", "light"] as const) {
    it(`reads at 4.5:1 or more and shows on the menu and on the chosen item (${theme})`, () => {
      const fill = colour(theme, background);
      expect(words).toBe("var(--rail-text)");
      expect(contrast(colour(theme, words), fill)).toBeGreaterThanOrEqual(4.5);
      // Its fill is seen: on the menu, and on the item chosen.
      expect(contrast(fill, hex(theme, "--rail"))).toBeGreaterThanOrEqual(1.4);
      expect(contrast(fill, hex(theme, "--rail-active"))).toBeGreaterThanOrEqual(1.4);
      // It stays quiet: never the spot's colour.
      expect(background).not.toContain("--spot");
    });
  }

  it("is drawn the same in the mock", () => {
    const mocked = /\.rail \.tile \.count\.quiet\{([^}]*)\}/.exec(mock)?.[1] ?? "";
    expect(mocked.replace(/\s/g, "")).toContain(`background:${background.replace(/\s/g, "")}`);
    expect(mocked).toContain("color:var(--rail-text)");
    // It never beats: no animation on a quiet count, here or in the mock.
    expect(rule).not.toContain("animation");
    expect(mocked).not.toContain("animation");
  });
});
