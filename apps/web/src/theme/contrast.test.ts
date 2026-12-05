// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/*
 * The colours of unit S38 read, in both themes (WCAG's contrast ratio, sRGB):
 * - a column's or a lane's head, a band of its state's colour 15% into --well: its name and its
 *   count (in a pill of the state at 24% over the band) at 4.5:1 at least against what is behind
 *   them, and the note at the right end in the dim words' colour too;
 * - a section's head (--section-head): its words, in the dim words' colour, at 4.5:1; its chevron, in
 *   the same colour, so at 3:1 as well;
 * - a kind's icon on the square of its colour: --on-kind against the hue at the theme's one
 *   lightness and strength (app.css's `oklch(…)`), at 3:1 for every hue from 0 to 360, a step of 30.
 */

const design = new URL("../../../../design/", import.meta.url);
const tokens = readFileSync(new URL("tokens.css", design), "utf8");
const app = readFileSync(new URL("app.css", import.meta.url), "utf8");

/** A theme's block of tokens: the dark's `:root { … }`, the light's over it. */
function theme(name: "dark" | "light"): Record<string, string> {
  const block = (head: string) => {
    const start = tokens.indexOf(head);
    return tokens.slice(start, tokens.indexOf("\n}", start));
  };
  const read = (text: string) =>
    Object.fromEntries(
      [...text.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]),
    );
  const dark = read(block(":root {"));
  return name === "dark" ? dark : { ...dark, ...read(block(':root[data-theme="light"] {')) };
}

type Rgb = [number, number, number];
const rgb = (hex: string): Rgb =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
const linear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const luminance = ([r, g, b]: Rgb) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
/** `color-mix(in srgb, a p, b)`, and a colour at p over another. */
const mix = (a: Rgb, b: Rgb, p: number): Rgb =>
  a.map((x, i) => x * p + (b[i] ?? 0) * (1 - p)) as Rgb;
const ratio = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);

/** OKLCH's luminance in sRGB, clipped to what sRGB shows. */
function oklchLuminance(l: number, c: number, hue: number): number {
  const a = c * Math.cos((hue * Math.PI) / 180);
  const b = c * Math.sin((hue * Math.PI) / 180);
  const l1 = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m1 = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s1 = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clip = (v: number) => Math.min(1, Math.max(0, v));
  const red = clip(4.0767416621 * l1 - 3.3077115913 * m1 + 0.2309699292 * s1);
  const green = clip(-1.2684380046 * l1 + 2.6097574011 * m1 - 0.3413193965 * s1);
  const blue = clip(-0.0041960863 * l1 - 0.7034186147 * m1 + 1.707614701 * s1);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

const STATES = ["new", "review", "forwarded", "back", "running", "action", "done", "waiting"];

describe.each(["dark", "light"] as const)("the %s theme (unit S38)", (name) => {
  const t = theme(name);
  const hex = (token: string) => {
    const value = t[token];
    if (!value) throw new Error(`No --${token} in the ${name} theme.`);
    return rgb(value);
  };

  it("draws every band over --well, as app.css says", () => {
    expect(app).toContain("--band-on: var(--well);");
    expect(app).toContain("background: color-mix(in srgb, var(--state) 15%, var(--band-on));");
    expect(app).toContain("background: color-mix(in srgb, var(--state) 24%, transparent);");
    expect(app).not.toMatch(/--band-on: var\(--(?!well)/);
  });

  it.each(STATES)("reads a %s band's name and count at 4.5:1, its note too", (state) => {
    const band = mix(hex(`state-${state}`), hex("well"), 0.15);
    const pill = mix(hex(`state-${state}`), band, 0.24);
    const text = luminance(hex("text"));
    expect(ratio(text, luminance(band))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(text, luminance(pill))).toBeGreaterThanOrEqual(4.5);
    expect(ratio(luminance(hex("text-dim")), luminance(band))).toBeGreaterThanOrEqual(4.5);
  });

  it("reads a section's head at 4.5:1 and its chevron at 3:1", () => {
    const head = luminance(hex("section-head"));
    expect(ratio(luminance(hex("text-dim")), head)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(luminance(hex("text-dim")), head)).toBeGreaterThanOrEqual(3);
  });

  it("draws a kind's icon on its square at 3:1 for every hue", () => {
    const rule =
      name === "dark"
        ? /--kind: oklch\(([\d.]+) ([\d.]+) var\(--hue/
        : /\[data-theme="light"\] \.kind-square \{\s*--kind: oklch\(([\d.]+) ([\d.]+) var\(--hue/;
    const found = app.match(rule);
    expect(found).not.toBeNull();
    const [l, c] = [Number(found?.[1]), Number(found?.[2])];
    expect([l, c]).toEqual(name === "dark" ? [0.8, 0.12] : [0.5, 0.13]);
    const ink = luminance(hex("on-kind"));
    for (let hue = 0; hue <= 360; hue += 30) {
      expect([hue, ratio(ink, oklchLuminance(l, c, hue)) >= 3]).toEqual([hue, true]);
    }
  });
});
