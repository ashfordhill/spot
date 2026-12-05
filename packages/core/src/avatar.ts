import { type Avatar, colours } from "./schemas.ts";

/*
 * Faces (design section 8, "Faces"). A face is a small flat portrait, head and shoulders, the kind a
 * product shows for a person with no photo (unit S16): shoulders in a shirt, a neck and a head in
 * one of six skin tones, hair in one of nine shapes and six colours, eyes, brows and one of four
 * mouths, and for about one face in four each glasses, a beard, earrings. Every part is chosen
 * from the seed, so the same seed always draws the same face and everyone sees the same face for a
 * person. The round background in the person's colour is the circle the face sits in.
 *
 * A face of the kind "robot" (unit S38) is a robot ninja instead, so that no colour of skin is
 * shown: a square head of steel, a black mask across the eyes with its two tails flying, two eyes
 * that glow, a small grille for a mouth, a neck and dark shoulders. Its parts are chosen from the
 * seed the same way. A face without a kind is a person.
 *
 * Clean closed shapes with solid fills: no lines, no gradients, no text, nothing from outside.
 */

/** FNV-1a, 32 bits, over the string's UTF-16 code units. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** A small seeded generator: numbers in [0, 1). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Skin tones, lightest first: the skin, the shade under the chin, the mouth. */
export const skins = [
  ["#f7dbc8", "#e9c1a8", "#b9545a"],
  ["#efc69e", "#ddac80", "#b04d50"],
  ["#d9a068", "#c68a52", "#9c3c3c"],
  ["#b87a4b", "#a1653a", "#6e2a24"],
  ["#8b5633", "#744528", "#3d1c15"],
  ["#6a442b", "#573722", "#2a1410"],
] as const;

/** Hair colours: the hair, and the brows (a little darker, so they show on any skin). */
export const hairColours = [
  ["#26201e", "#26201e"],
  ["#4d3122", "#3b2418"],
  ["#7c512c", "#5a3a1f"],
  ["#a5462c", "#7a3221"],
  ["#e3bc5f", "#9c7832"],
  ["#bdb8b2", "#7e7973"],
] as const;

export const shirts = ["#3b5bdb", "#0b7285", "#862e9c", "#c2255c", "#343a40", "#2b8a3e"] as const;

export const hairs = [
  "bald",
  "shaved",
  "short",
  "fringe",
  "side",
  "long",
  "curly",
  "bun",
  "afro",
] as const;
export type Hair = (typeof hairs)[number];

export const mouths = ["smile", "grin", "small", "flat"] as const;
export type Mouth = (typeof mouths)[number];

/** What a face is made of: each part's choice, from the seed. */
export type FaceParts = {
  skin: number;
  hair: Hair;
  hairColour: number;
  shirt: number;
  mouth: Mouth;
  glasses: boolean;
  beard: boolean;
  earrings: boolean;
};

const pick = <T>(list: readonly T[], random: () => number): T =>
  list[Math.floor(random() * list.length)] ?? (list[0] as T);
const index = (length: number, random: () => number): number => Math.floor(random() * length);

/** Each part of the face, chosen from the seed (`mulberry32(fnv1a(seed))`), in this order. */
export function faceParts(seed: string): FaceParts {
  const random = mulberry32(fnv1a(seed));
  return {
    skin: index(skins.length, random),
    hair: pick(hairs, random),
    hairColour: index(hairColours.length, random),
    shirt: index(shirts.length, random),
    mouth: pick(mouths, random),
    glasses: random() < 0.25,
    beard: random() < 0.25,
    earrings: random() < 0.25,
  };
}

const EYE = "#231b22";
const GOLD = "#f2c14e";

const path = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
const circle = (cx: number, cy: number, r: number, fill: string) =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;

/** Hair that falls behind the head and shoulders. */
const hairBehind: Partial<Record<Hair, string>> = {
  long: "M10.2 31.5C9.4 22 9.2 6.8 20 6.8S30.6 22 29.8 31.5Z",
  bun: "M20 2.4a3.8 3.8 0 1 0 0.01 0Z",
  afro: "M20 3.2a11.4 11.4 0 1 0 0.01 0Z",
};

/** Hair on top of the head, over the forehead. */
const hairFront: Record<Hair, string[]> = {
  bald: [],
  shaved: [
    "M12.6 17C12.5 11.5 15.7 8.5 20 8.5S27.5 11.5 27.4 17C26.6 13.7 24.2 11.8 20 11.8S13.4 13.7 12.6 17Z",
  ],
  short: [
    "M12.2 19C11.4 10.2 15.2 6.8 20 6.8S28.6 10.2 27.8 19H27.2C27 15.4 26.1 13.4 24.7 12.3C22 13.6 17.5 13.4 15 12.1C13.7 13.4 13 15.5 12.8 19Z",
  ],
  fringe: [
    "M12 20.5C11.2 10 15 6.6 20 6.6S28.8 10 28 20.5H27.2C27.2 17.4 26.8 15.2 26 13.9H14C13.2 15.2 12.8 17.4 12.8 20.5Z",
  ],
  side: [
    "M12.3 18.8C11.4 9.8 15.6 6.2 21 6.4C26.4 6.6 28.9 10.6 27.7 18.8C27.2 15.2 26.4 13.2 25 12.3C21.4 12.6 17 11.6 14.6 10.2C13.4 12.2 12.7 15 12.3 18.8Z",
  ],
  long: [
    "M12.4 21C11.8 10.6 15.2 7 20 7S28.2 10.6 27.6 21C27 15.2 24.4 11.8 20 10.9C15.6 11.8 13 15.2 12.4 21Z",
  ],
  curly: [
    "M12.4 17C12.2 11 15.4 8.4 20 8.4S27.8 11 27.6 17C26.4 13.6 24 12.4 20 12.6S13.6 13.6 12.4 17Z",
    "M12.6 13.4a3 3 0 1 0 0.01 0ZM13.1 9a3.1 3.1 0 1 0 0.01 0ZM15.6 5.7a3.2 3.2 0 1 0 0.01 0ZM19.8 4.2a3.3 3.3 0 1 0 0.01 0ZM24 5.2a3.2 3.2 0 1 0 0.01 0ZM26.8 8.5a3.1 3.1 0 1 0 0.01 0ZM27.4 12.9a3 3 0 1 0 0.01 0Z",
  ],
  bun: [
    "M12.5 17.4C12.2 11 15.6 7.8 20 7.8S27.8 11 27.5 17.4C26.6 13.6 24 11.8 20 11.8S13.4 13.6 12.5 17.4Z",
  ],
  afro: [
    "M12.5 17.4C12.4 11.6 15.4 8.2 20 8.2S27.6 11.6 27.5 17.4C26.2 14.6 23.8 13.2 20 13.2S13.8 14.6 12.5 17.4Z",
  ],
};

const mouthOf: Record<Mouth, string> = {
  smile: "M17.3 21.9H22.7C22.5 24.4 21.4 25.3 20 25.3S17.5 24.4 17.3 21.9Z",
  grin: "M17.6 22.3C19.2 23.5 20.8 23.5 22.4 22.3C22.2 23.9 21.2 24.6 20 24.6S17.8 23.9 17.6 22.3Z",
  small: "M20 21.9a1.3 1.1 0 1 0 0.01 0Z",
  flat: "M18.1 22.6H21.9a0.6 0.6 0 0 1 0 1.2H18.1a0.6 0.6 0 0 1 0-1.2Z",
};

const BEARD =
  "M12.7 18.4C12.8 25.8 16 29 20 29S27.2 25.8 27.3 18.4C26.5 21.4 25.3 23.3 23.6 24C22.2 22.6 21.1 22.3 20 22.3S17.8 22.6 16.4 24C14.7 23.3 13.5 21.4 12.7 18.4Z";
const GLASSES =
  "M14.15 18.2a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0ZM14.95 18.2a1.95 1.95 0 1 0 3.9 0a1.95 1.95 0 1 0-3.9 0ZM20.35 18.2a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0ZM21.15 18.2a1.95 1.95 0 1 0 3.9 0a1.95 1.95 0 1 0-3.9 0ZM19.5 17.7H20.5V18.6H19.5Z";

// ── the robot ninja (unit S38) ────────────────────────────────────────────────

/**
 * The eyes' glow on the black mask: the tokens' orange and three of their pastels (aqua, mint and
 * pink: four hues apart, where sky is too near aqua and lilac reads as white).
 */
export const robotEyes = ["#ff9a1f", "#93dde4", "#a8e6b4", "#f1b8c4"] as const;

export const antennas = ["none", "one", "two"] as const;
export type Antenna = (typeof antennas)[number];

/** The side the mask's two tails fly at. */
export const tailSides = ["right", "left"] as const;
export type TailSide = (typeof tailSides)[number];

/** Steel, darkest first: the head, the darker parts (neck, ears, antenna, grille), the collar. */
export const steels = [
  ["#8e98a8", "#555d6c", "#6f7989"],
  ["#aab3c1", "#69727f", "#8790a0"],
  ["#c5ccd8", "#7d8796", "#9aa4b3"],
] as const;

/** The mouth, a small grille: a round one, a half round, or a bar of three slots. */
export const grilles = ["round", "smile", "slots"] as const;
export type Grille = (typeof grilles)[number];

/** What a robot ninja is made of: each part's choice, from the seed. */
export type RobotParts = {
  eyes: number;
  antenna: Antenna;
  tails: TailSide;
  steel: number;
  grille: Grille;
};

/**
 * Each part of the robot, chosen from the seed (`mulberry32(fnv1a(seed))`), in this order. The
 * seed "Ash" draws the owner's choice of 2026-12-05 (design/mock-2026-12-05, `#n2`): orange eyes,
 * one antenna, the tails at the right, the lightest steel, three slots.
 */
export function robotParts(seed: string): RobotParts {
  const random = mulberry32(fnv1a(seed));
  return {
    eyes: index(robotEyes.length, random),
    antenna: pick(antennas, random),
    tails: pick(tailSides, random),
    steel: index(steels.length, random),
    grille: pick(grilles, random),
  };
}

const MASK = "#171a22";
const TAIL = "#2f3442";
const SUIT = "#262a36";

/** The mask's two tails: the upper in the mask's black, the lower a little lighter. */
const tailsOf: Record<TailSide, readonly [string, string]> = {
  right: ["M27 15.2L33.8 12.8L32.6 16.4L27.2 17.4Z", "M27 17.2L33 20L30.8 21.8L26.8 18.8Z"],
  left: ["M13 15.2L6.2 12.8L7.4 16.4L12.8 17.4Z", "M13 17.2L7 20L9.2 21.8L13.2 18.8Z"],
};

/**
 * Each antenna: its stalks and its balls, in the darker steel, each ball with a light that glows as
 * the eyes (the steel round it keeps it on a circle of the same colour).
 */
type Ball = readonly [cx: number, cy: number, r: number, light: number];
const antennaOf: Record<Antenna, { stalks: string; balls: readonly Ball[] }> = {
  none: { stalks: "", balls: [] },
  one: { stalks: "M19.4 5.6H20.6V9.6H19.4Z", balls: [[20, 5.2, 1.5, 1]] },
  two: {
    stalks: "M16.3 9.6L14.4 6.1L15.4 5.6L17.5 9.6ZM23.7 9.6L25.6 6.1L24.6 5.6L22.5 9.6Z",
    balls: [
      [14.8, 5.6, 1.35, 0.85],
      [25.2, 5.6, 1.35, 0.85],
    ],
  },
};

/** Each grille: its plate, in the darker steel, and its slots, in the head's steel. */
const grilleOf: Record<Grille, readonly [string, string]> = {
  round: ["M20 20.9a2 2 0 1 0 0.01 0Z", "M19 21.7H19.6V24.1H19ZM20.4 21.7H21V24.1H20.4Z"],
  smile: [
    "M15.9 21.4H24.1C24.1 23.7 22.3 25 20 25S15.9 23.7 15.9 21.4Z",
    "M17.9 21.4H18.5V23.9H17.9ZM19.7 21.4H20.3V24.4H19.7ZM21.5 21.4H22.1V23.9H21.5Z",
  ],
  slots: [
    "M16.6 21.6H23.4A0.7 0.7 0 0 1 24.1 22.3V23.3A0.7 0.7 0 0 1 23.4 24H16.6A0.7 0.7 0 0 1 15.9 23.3V22.3A0.7 0.7 0 0 1 16.6 21.6Z",
    "M17.9 21.6H18.5V24H17.9ZM19.7 21.6H20.3V24H19.7ZM21.5 21.6H22.1V24H21.5Z",
  ],
};

const SHOULDERS = "M3.6 41C4 32.6 10.4 28.6 20 28.6S36 32.6 36.4 41Z";
const HEAD =
  "M16.4 9.2H23.6A4 4 0 0 1 27.6 13.2V21.8A4 4 0 0 1 23.6 25.8H16.4A4 4 0 0 1 12.4 21.8V13.2A4 4 0 0 1 16.4 9.2Z";

/** A little larger than drawn, so the face reads at 28px; the circle it sits in cuts the rest. */
const framed = (parts: string[]) =>
  `<g stroke="none" transform="matrix(1.1 0 0 1.1 -2 -2.3)">${parts.join("")}</g>`;

/** The robot ninja: nowhere a colour of skin. */
function robotSvg(seed: string): string {
  const robot = robotParts(seed);
  const glow = robotEyes[robot.eyes] ?? robotEyes[0];
  const [steel, dark, collar] = steels[robot.steel] ?? steels[0];
  const [upper, lower] = tailsOf[robot.tails];
  const antenna = antennaOf[robot.antenna];
  const [plate, slots] = grilleOf[robot.grille];
  // The mask's tails behind it all; the antenna.
  const parts = [path(upper, MASK), path(lower, TAIL)];
  if (antenna.stalks) parts.push(path(antenna.stalks, dark));
  for (const [cx, cy, r, light] of antenna.balls) {
    parts.push(circle(cx, cy, r, dark), circle(cx, cy, light, glow));
  }
  // The neck, dark shoulders, the collar's opening; the ears' bolts, the head.
  parts.push(path("M17.2 24H22.8V30H17.2Z", dark), path(SHOULDERS, SUIT));
  parts.push(path("M15.6 28.9L20 34.2L24.4 28.9L23 28.6H17Z", collar));
  parts.push(circle(12.2, 18, 1.9, dark), circle(27.8, 18, 1.9, dark), path(HEAD, steel));
  // The mask across the eyes, the eyes, the grille.
  parts.push(path("M12.4 14.2H27.6V19.6H12.4Z", MASK));
  parts.push(circle(16.8, 16.9, 1.35, glow), circle(23.2, 16.9, 1.35, glow));
  parts.push(path(plate, dark), path(slots, steel));
  return framed(parts);
}

/**
 * The inside of a 40×40 SVG: the portrait, to sit in a circle of the person's colour. A robot
 * ninja for the kind "robot"; a person otherwise, a face without a kind too.
 */
export function avatarSvg(avatar: Avatar): string {
  if (avatar.kind === "robot") return robotSvg(avatar.seed);
  const face = faceParts(avatar.seed);
  const [skin, shade, lips] = skins[face.skin] ?? skins[0];
  const [hair, brow] = hairColours[face.hairColour] ?? hairColours[0];
  const parts: string[] = [];
  const behind = hairBehind[face.hair];
  if (behind) parts.push(path(behind, hair));
  // Neck, shoulders in a shirt, the neck's opening.
  parts.push(path("M16.7 22H23.3V30H16.7Z", shade));
  parts.push(
    path("M3.6 41C4 32.6 10.4 28.6 20 28.6S36 32.6 36.4 41Z", shirts[face.shirt] ?? "#343a40"),
  );
  parts.push(path("M16.7 28.6L20 32.4L23.3 28.6Z", shade));
  // Ears, earrings, the head.
  parts.push(circle(12.8, 18.4, 2, skin), circle(27.2, 18.4, 2, skin));
  if (face.earrings) parts.push(circle(12.6, 21.3, 1, GOLD), circle(27.4, 21.3, 1, GOLD));
  parts.push(`<ellipse cx="20" cy="17.6" rx="7.4" ry="8.6" fill="${skin}"/>`);
  if (face.beard) parts.push(path(BEARD, hair));
  for (const d of hairFront[face.hair]) parts.push(path(d, hair));
  // Brows, eyes, glasses, the mouth.
  parts.push(
    `<path d="M15 15.2a0.6 0.6 0 0 1 0.6-0.6H18.2a0.6 0.6 0 0 1 0 1.2H15.6a0.6 0.6 0 0 1-0.6-0.6ZM21.2 15.2a0.6 0.6 0 0 1 0.6-0.6H24.4a0.6 0.6 0 0 1 0 1.2H21.8a0.6 0.6 0 0 1-0.6-0.6Z" fill="${brow}"/>`,
  );
  parts.push(circle(16.9, 18.2, 1.25, EYE), circle(23.1, 18.2, 1.25, EYE));
  if (face.glasses) parts.push(`<path d="${GLASSES}" fill="${EYE}" fill-rule="evenodd"/>`);
  parts.push(path(mouthOf[face.mouth], lips));
  return framed(parts);
}

/** A new person's face: the seed is their name, the colour picked by the same hash. */
export function defaultAvatar(name: string): Avatar {
  return { seed: name, colour: colours[fnv1a(name) % colours.length] ?? "lilac" };
}
