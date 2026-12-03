import { type Avatar, colours } from "./schemas.ts";

/*
 * Faces (design section 8, "Faces"). The same seed always draws the same face, so everyone sees
 * the same face for a person.
 */

const inks = ["#16131f", "#1971c2", "#f08c00", "#6741d9"] as const;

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

/** A number for an SVG attribute: two places at most, never "-0". */
const n = (value: number): string => {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
};

type Point = { x: number; y: number };

/** One smooth open curve through the points: Catmull-Rom, written as cubic Béziers. */
function catmullRom(points: Point[]): string {
  const at = (i: number): Point => points[Math.max(0, Math.min(points.length - 1, i))] as Point;
  const first = at(0);
  let d = `M${n(first.x)} ${n(first.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(p2.x)} ${n(p2.y)}`;
  }
  return d;
}

/** The inside of a 40×40 SVG: the face's strokes, drawn in one ink. */
export function avatarSvg(avatar: Avatar): string {
  const random = mulberry32(fnv1a(avatar.seed));
  const between = (low: number, high: number) => low + random() * (high - low);
  const ink = inks[Math.floor(random() * inks.length)] ?? inks[0];
  const dot = (x: number, y: number, r: number) =>
    `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${ink}" stroke="none"/>`;
  const parts: string[] = [];

  if (random() < 0.3) {
    // A smile: the mouth, then two eyes, one of them sometimes a short stroke.
    const start = { x: between(11, 13), y: between(22, 24) };
    const end = { x: between(27, 29), y: between(21, 23) };
    const bow = between(4, 8);
    // A quadratic's middle sits halfway to its control point, so the control is 2 × bow down.
    const control = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 + 2 * bow };
    parts.push(
      `<path d="M${n(start.x)} ${n(start.y)}Q${n(control.x)} ${n(control.y)} ${n(end.x)} ${n(end.y)}"/>`,
    );
    const eyes = [
      { x: between(14, 16), y: between(14, 16) },
      { x: between(24, 26), y: between(13, 15) },
    ];
    const wink = random() < 0.35 ? (random() < 0.5 ? 0 : 1) : -1;
    eyes.forEach((eye, i) => {
      parts.push(
        i === wink
          ? `<path d="M${n(eye.x - 1.5)} ${n(eye.y - 1)}L${n(eye.x + 1.5)} ${n(eye.y + 1)}"/>`
          : dot(eye.x, eye.y, 1.8),
      );
    });
  } else {
    // A scribble: 6 to 8 points around (20,21), joined as one smooth curve, sometimes a dot.
    const count = 6 + Math.floor(random() * 3);
    const points: Point[] = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 * 1.6 + random() * 0.8;
      const distance = 5 + random() * 10;
      points.push({ x: 20 + Math.cos(angle) * distance, y: 21 + Math.sin(angle) * distance });
    }
    parts.push(`<path d="${catmullRom(points)}"/>`);
    if (random() < 0.45) {
      // Upper half: SVG's y grows downwards, so the angle runs from π to 2π.
      const angle = Math.PI + random() * Math.PI;
      const distance = between(11, 14);
      parts.push(dot(20 + Math.cos(angle) * distance, 20 + Math.sin(angle) * distance, 2.6));
    }
  }

  return `<g fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${parts.join("")}</g>`;
}

/** A new person's face: the seed is their name, the colour picked by the same hash. */
export function defaultAvatar(name: string): Avatar {
  return { seed: name, colour: colours[fnv1a(name) % colours.length] ?? "lilac" };
}
