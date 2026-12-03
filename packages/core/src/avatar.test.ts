import { describe, expect, it } from "vitest";
import { avatarSvg, defaultAvatar, fnv1a } from "./avatar.ts";
import { colours } from "./schemas.ts";

const seeds = Array.from({ length: 500 }, (_, i) => `person-${i}`);
const isSmile = (svg: string) => svg.includes("Q");
const isScribble = (svg: string) => svg.includes("C");

describe("avatarSvg", () => {
  it("gives the same text for the same seed, whatever the colour", () => {
    const a = avatarSvg({ seed: "BobBobber", colour: "lilac" });
    const b = avatarSvg({ seed: "BobBobber", colour: "mint" });
    expect(a).toBe(b);
    expect(avatarSvg({ seed: "Lady Allady", colour: "yellow" })).not.toBe(a);
  });

  it("never writes NaN, and draws both smiles and scribbles", () => {
    const faces = seeds.map((seed) => avatarSvg({ seed, colour: "lilac" }));
    for (const svg of faces) {
      expect(svg).not.toContain("NaN");
      expect(svg).not.toContain("Infinity");
      expect(svg).toMatch(/^<g fill="none" stroke="#[0-9a-f]{6}" stroke-width="2.2"/);
      expect(isSmile(svg) !== isScribble(svg)).toBe(true);
    }
    const smiles = faces.filter(isSmile).length;
    const scribbles = faces.filter(isScribble).length;
    expect(smiles).toBeGreaterThan(0);
    expect(scribbles).toBeGreaterThan(0);
    // About 30% smiles.
    expect(smiles / faces.length).toBeGreaterThan(0.2);
    expect(smiles / faces.length).toBeLessThan(0.4);
  });

  it("uses only the four inks", () => {
    const inks = new Set(
      seeds.map((seed) => /stroke="(#[0-9a-f]{6})"/.exec(avatarSvg({ seed, colour: "sky" }))?.[1]),
    );
    expect([...inks].sort()).toEqual(["#16131f", "#1971c2", "#6741d9", "#f08c00"]);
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
