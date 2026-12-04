import { describe, expect, it } from "vitest";
import {
  avatarSvg,
  defaultAvatar,
  faceParts,
  fnv1a,
  hairColours,
  hairs,
  mouths,
  shirts,
  skins,
} from "./avatar.ts";
import { colours } from "./schemas.ts";

/* Faces (unit S16): a small flat portrait, every part chosen from the seed. */

const seeds = Array.from({ length: 500 }, (_, i) => `person-${i}`);
const svgOf = (seed: string) => avatarSvg({ seed, colour: "lilac" });

describe("avatarSvg", () => {
  it("gives the same SVG for the same seed, whatever the colour", () => {
    const a = avatarSvg({ seed: "BobBobber", colour: "lilac" });
    expect(avatarSvg({ seed: "BobBobber", colour: "mint" })).toBe(a);
    expect(svgOf("BobBobber")).toBe(a);
    expect(svgOf("Lady Allady")).not.toBe(a);
  });

  it("gives twenty different seeds at least fifteen different faces", () => {
    const twenty = ["Ash", "Bob", "Priya", "Mo", ...Array.from({ length: 16 }, (_, i) => `n${i}`)];
    expect(new Set(twenty.map(svgOf)).size).toBeGreaterThanOrEqual(15);
    // A new seed (the dice in Settings) gives another person: rarely the very same face.
    expect(new Set(seeds.map(svgOf)).size).toBeGreaterThan(490);
  });

  it("reaches every choice of every part, and each extra for about one face in four", () => {
    const parts = seeds.map(faceParts);
    const reached = <T>(list: readonly T[], of: (p: (typeof parts)[number]) => T) =>
      expect(new Set(parts.map(of))).toEqual(new Set(list));
    reached(
      skins.map((_, i) => i),
      (p) => p.skin,
    );
    reached(hairs, (p) => p.hair);
    reached(
      hairColours.map((_, i) => i),
      (p) => p.hairColour,
    );
    reached(
      shirts.map((_, i) => i),
      (p) => p.shirt,
    );
    reached(mouths, (p) => p.mouth);
    expect(hairs.length).toBeGreaterThanOrEqual(8);
    expect(hairs).toEqual(
      expect.arrayContaining(["short", "long", "curly", "bun", "fringe", "shaved", "bald"]),
    );
    expect(mouths).toHaveLength(4);
    expect(skins).toHaveLength(6);
    expect(hairColours).toHaveLength(6);
    for (const extra of ["glasses", "beard", "earrings"] as const) {
      const share = parts.filter((p) => p[extra]).length / parts.length;
      expect(share).toBeGreaterThan(0.18);
      expect(share).toBeLessThan(0.32);
    }
  });

  it("draws what the parts say", () => {
    const find = (want: (p: ReturnType<typeof faceParts>) => boolean) =>
      seeds.find((seed) => want(faceParts(seed))) as string;
    const glasses = find((p) => p.glasses);
    const plain = find((p) => !p.glasses && !p.beard && !p.earrings && p.hair === "bald");
    expect(svgOf(glasses)).toContain('fill-rule="evenodd"');
    expect(svgOf(plain)).not.toContain('fill-rule="evenodd"');
    // The skin, the shirt and the hair colour of the parts are the ones drawn.
    const seed = find((p) => p.hair === "curly");
    const p = faceParts(seed);
    const svg = svgOf(seed);
    expect(svg).toContain(`fill="${skins[p.skin]?.[0]}"`);
    expect(svg).toContain(`fill="${shirts[p.shirt]}"`);
    expect(svg).toContain(`fill="${hairColours[p.hairColour]?.[0]}"`);
  });

  it("is closed shapes with solid fills: no lines, no script, nothing from outside, under 4 KB", () => {
    for (const seed of seeds) {
      const svg = svgOf(seed);
      expect(svg.length).toBeLessThan(4096);
      expect(svg).not.toMatch(/<script|on\w+=|href|url\(|<image|<text|<foreignObject|Gradient/i);
      expect(svg).not.toMatch(/stroke-width|<line|<polyline/);
      expect(svg).not.toMatch(/NaN|Infinity|undefined/);
      // Every shape has a fill of its own: a colour, never "none".
      const shapes = svg.match(/<(path|circle|ellipse)\b[^>]*>/g) ?? [];
      expect(shapes.length).toBeGreaterThan(8);
      for (const shape of shapes) expect(shape).toMatch(/ fill="#[0-9a-f]{6}"/);
      // Every path is closed.
      for (const d of svg.match(/ d="[^"]*"/g) ?? []) expect(d).toMatch(/Z"$/);
    }
  });
});

describe("defaultAvatar", () => {
  it("seeds a new face with the name and picks the colour by the same hash", () => {
    const avatar = defaultAvatar("Keymaster99");
    expect(avatar.seed).toBe("Keymaster99");
    expect(avatar.colour).toBe(colours[fnv1a("Keymaster99") % 7]);
    expect(new Set(seeds.map((seed) => defaultAvatar(seed).colour)).size).toBe(7);
  });
});
