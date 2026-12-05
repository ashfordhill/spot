import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  antennas,
  avatarSvg,
  defaultAvatar,
  faceParts,
  fnv1a,
  grilles,
  hairColours,
  hairs,
  mouths,
  robotEyes,
  robotParts,
  shirts,
  skins,
  steels,
  tailSides,
} from "./avatar.ts";
import { Avatar, colours } from "./schemas.ts";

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

describe("a face's kind (unit S38)", () => {
  const robotOf = (seed: string) => avatarSvg({ seed, colour: "lilac", kind: "robot" });

  it("a face without a kind is a person, drawn as it was before the kind came", () => {
    for (const seed of seeds) {
      expect(avatarSvg({ seed, colour: "lilac", kind: "person" })).toBe(svgOf(seed));
    }
    // The very drawing of these 500 people before unit S38: not one shape of a person changed.
    const drawn = createHash("sha256").update(seeds.map(svgOf).join("\n")).digest("hex");
    expect(drawn).toBe("340d02cbae8a719f5742dd363e7866eaad64c661ff1a90c3374f74e39e9f1ad4");
    // A face kept before the kind still reads, and reads as a person; a kind is kept; no other.
    expect(Avatar.parse({ seed: "Ash", colour: "yellow" })).toEqual({
      seed: "Ash",
      colour: "yellow",
    });
    expect(Avatar.parse({ seed: "Ash", colour: "yellow", kind: "robot" }).kind).toBe("robot");
    expect(Avatar.safeParse({ seed: "Ash", colour: "yellow", kind: "alien" }).success).toBe(false);
  });

  it("a robot ninja shows no colour of skin", () => {
    const skin = skins.flat();
    for (const seed of seeds) {
      const svg = robotOf(seed);
      for (const colour of skin) expect(svg).not.toContain(colour);
    }
  });

  it("the same seed draws the same robot, whatever the colour, and not the person", () => {
    const robot = robotOf("BobBobber");
    expect(avatarSvg({ seed: "BobBobber", colour: "mint", kind: "robot" })).toBe(robot);
    expect(robot).not.toBe(svgOf("BobBobber"));
    expect(robotOf("Lady Allady")).not.toBe(robot);
  });

  it("every choice of parts is a robot of its own: far more than twenty-four to tell apart", () => {
    const parts = seeds.map(robotParts);
    // Two seeds draw the same robot only when every part is the same.
    const choices = new Set(parts.map((p) => JSON.stringify(p)));
    const robots = new Set(seeds.map(robotOf));
    expect(robots.size).toBe(choices.size);
    expect(robots.size).toBeGreaterThanOrEqual(24);
    // Twenty-four seeds whose parts differ: twenty-four robots.
    const firsts = [...new Map(seeds.map((seed) => [JSON.stringify(robotParts(seed)), seed]))]
      .slice(0, 24)
      .map(([, seed]) => robotOf(seed));
    expect(new Set(firsts).size).toBe(24);
    // Each part reached; four eyes, three antennas, two sides, three steels, three grilles.
    const reached = <T>(list: readonly T[], of: (p: (typeof parts)[number]) => T) =>
      expect(new Set(parts.map(of))).toEqual(new Set(list));
    reached(
      robotEyes.map((_, i) => i),
      (p) => p.eyes,
    );
    reached(antennas, (p) => p.antenna);
    reached(tailSides, (p) => p.tails);
    reached(
      steels.map((_, i) => i),
      (p) => p.steel,
    );
    reached(grilles, (p) => p.grille);
    expect(robotEyes.length * antennas.length * tailSides.length).toBe(24);
    expect(steels.length * grilles.length).toBe(9);
  });

  it("draws what the parts say; the seed Ash draws the owner's choice", () => {
    const find = (want: (p: ReturnType<typeof robotParts>) => boolean) =>
      seeds.find((seed) => want(robotParts(seed))) as string;
    for (const seed of seeds.slice(0, 40)) {
      const p = robotParts(seed);
      const svg = robotOf(seed);
      expect(svg).toContain(`fill="${robotEyes[p.eyes]}"`);
      expect(svg).toContain(`fill="${steels[p.steel]?.[0]}"`);
    }
    // The tails fly at the right (past x 33) or at the left (before x 7).
    expect(robotOf(find((p) => p.tails === "right"))).toContain("M27 15.2L33.8 12.8");
    expect(robotOf(find((p) => p.tails === "left"))).toContain("M13 15.2L6.2 12.8");
    // No antenna, one ball, two balls: each ball a ring of steel round its light.
    const circles = (seed: string) => (robotOf(seed).match(/<circle/g) ?? []).length;
    const none = circles(find((p) => p.antenna === "none"));
    expect(circles(find((p) => p.antenna === "one"))).toBe(none + 2);
    expect(circles(find((p) => p.antenna === "two"))).toBe(none + 4);
    // Design/mock-2026-12-05, `#n2`.
    expect(robotParts("Ash")).toEqual({
      eyes: robotEyes.indexOf("#ff9a1f"),
      antenna: "one",
      tails: "right",
      steel: 2,
      grille: "slots",
    });
  });

  it("is closed shapes with solid fills in the same frame as a person, under 4 KB", () => {
    const frame = '<g stroke="none" transform="matrix(1.1 0 0 1.1 -2 -2.3)">';
    for (const seed of seeds) {
      const svg = robotOf(seed);
      expect(svg.startsWith(frame)).toBe(true);
      expect(svg.endsWith("</g>")).toBe(true);
      expect(svg.length).toBeLessThan(4096);
      expect(svg).not.toMatch(/<script|on\w+=|href|url\(|<image|<text|<foreignObject|Gradient/i);
      expect(svg).not.toMatch(/stroke-width|<line|<polyline/);
      expect(svg).not.toMatch(/NaN|Infinity|undefined|\d\.\d{5}/);
      const shapes = svg.match(/<(path|circle|ellipse)\b[^>]*>/g) ?? [];
      expect(shapes.length).toBeGreaterThan(8);
      for (const shape of shapes) expect(shape).toMatch(/ fill="#[0-9a-f]{6}"/);
      for (const d of svg.match(/ d="[^"]*"/g) ?? []) expect(d).toMatch(/Z"$/);
    }
  });
});
