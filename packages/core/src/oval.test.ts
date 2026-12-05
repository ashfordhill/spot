import { describe, expect, it } from "vitest";
import {
  fitOval,
  NARROW_WORDS,
  OVAL_NARROW,
  OVAL_WIDE,
  type OvalPlace,
  type OvalWord,
  oval,
  ROOM_ABOVE,
  ROOM_SIDE,
  SMALLEST_FIT,
} from "./oval.ts";

/** A made-up measure: each letter 0.58 of the size wide. */
const measure = (text: string, size: number) => text.length * size * 0.58;

const TEXTS = [
  "maybe",
  "also",
  "but",
  "just",
  "should",
  "make sure",
  "instead",
  "only",
  "keep",
  "I guess",
  "actually",
  "don’t",
  "for now",
  "like",
  "still",
  "same",
  "then",
  "small",
  "never",
  "every",
  "first",
  "before",
  "without",
  "simple",
  "kind of",
  "exactly",
  "already",
  "probably",
  "idk",
  "no need",
];
/** Thirty words, most used first, from 54 px down to 15. */
const WORDS: OvalWord[] = TEXTS.map((text, i) => ({
  text,
  size: Math.round(15 + ((TEXTS.length - 1 - i) / (TEXTS.length - 1)) * 39),
}));

const touch = (a: OvalPlace, b: OvalPlace) =>
  Math.abs(a.x - b.x) < a.half + b.half && Math.abs(a.y - b.y) < a.tall + b.tall;

/** How much wider than tall the words' middles spread. */
const spread = (places: OvalPlace[]) => {
  const xs = places.map((place) => place.x);
  const ys = places.map((place) => place.y);
  return (Math.max(...xs) - Math.min(...xs)) / (Math.max(...ys) - Math.min(...ys));
};

describe("the oval", () => {
  it("puts the most used word in the middle", () => {
    const { places } = oval(WORDS, measure);
    expect(places[0]).toMatchObject({ x: 0, y: 0 });
  });

  it("gives each word its box: its width and 8 px at each side, its height and 3 px above and below", () => {
    const { places } = oval(WORDS.slice(0, 1), measure);
    expect(places[0]?.half).toBeCloseTo(measure("maybe", 54) / 2 + ROOM_SIDE);
    expect(places[0]?.tall).toBeCloseTo(54 * 0.56 + ROOM_ABOVE);
  });

  it("lets no two boxes touch", () => {
    for (const stretch of [OVAL_WIDE, OVAL_NARROW]) {
      const { places } = oval(WORDS, measure, stretch);
      expect(places).toHaveLength(WORDS.length);
      places.forEach((a, i) => {
        places.slice(i + 1).forEach((b, j) => {
          expect(touch(a, b), `${WORDS[i]?.text} and ${WORDS[i + 1 + j]?.text}`).toBe(false);
        });
      });
    }
  });

  it("gives the same places on every call", () => {
    expect(oval(WORDS, measure)).toEqual(oval(WORDS, measure));
    expect(oval(WORDS, measure, OVAL_NARROW)).toEqual(oval(WORDS, measure, OVAL_NARROW));
  });

  it("is wider than tall by about the proportion asked for", () => {
    const shape = oval(WORDS, measure);
    expect(spread(shape.places)).toBeGreaterThan(OVAL_WIDE * 0.85);
    expect(spread(shape.places)).toBeLessThan(OVAL_WIDE * 1.15);
    expect(shape.width / shape.height).toBeGreaterThan(2.2);
  });

  it("is nearly round in the narrow shape, with eighteen words", () => {
    const shape = oval(WORDS.slice(0, NARROW_WORDS), measure, OVAL_NARROW);
    expect(NARROW_WORDS).toBe(18);
    expect(spread(shape.places)).toBeGreaterThan(OVAL_NARROW * 0.8);
    expect(spread(shape.places)).toBeLessThan(OVAL_NARROW * 1.25);
    expect(shape.width).toBeLessThan(oval(WORDS, measure).width);
  });

  it("holds every box inside the box it gives", () => {
    const shape = oval(WORDS, measure);
    for (const place of shape.places) {
      expect(place.x - place.half).toBeGreaterThanOrEqual(shape.left - 1e-9);
      expect(place.x + place.half).toBeLessThanOrEqual(shape.left + shape.width + 1e-9);
      expect(place.y - place.tall).toBeGreaterThanOrEqual(shape.top - 1e-9);
      expect(place.y + place.tall).toBeLessThanOrEqual(shape.top + shape.height + 1e-9);
    }
  });

  it("places nothing for no words", () => {
    expect(oval([], measure)).toEqual({ places: [], left: 0, top: 0, width: 0, height: 0 });
  });
});

describe("the oval fitted to its box (unit S37)", () => {
  /** Every word's box inside the room, and no two touching. */
  const holds = (
    shape: ReturnType<typeof fitOval>,
    width: number,
    height: number,
    words = WORDS,
  ) => {
    expect(shape.width).toBeLessThanOrEqual(width);
    expect(shape.height).toBeLessThanOrEqual(height);
    expect(shape.places).toHaveLength(shape.count);
    shape.places.forEach((a, i) => {
      // Each word whole: its box with its room inside the shape's box.
      expect(a.x - a.half).toBeGreaterThanOrEqual(shape.left - 1e-9);
      expect(a.x + a.half).toBeLessThanOrEqual(shape.left + shape.width + 1e-9);
      expect(a.y - a.tall).toBeGreaterThanOrEqual(shape.top - 1e-9);
      expect(a.y + a.tall).toBeLessThanOrEqual(shape.top + shape.height + 1e-9);
      shape.places.slice(i + 1).forEach((b, j) => {
        expect(touch(a, b), `${words[i]?.text} and ${words[i + 1 + j]?.text}`).toBe(false);
      });
    });
  };

  it("is the oval as it is where it fits: nothing scaled, nothing left out", () => {
    const whole = oval(WORDS, measure);
    const shape = fitOval(WORDS, measure, OVAL_WIDE, whole.width, whole.height);
    expect(shape).toEqual({ ...whole, count: WORDS.length, scale: 1 });
    expect(fitOval(WORDS, measure, OVAL_WIDE, Infinity, Infinity).scale).toBe(1);
  });

  it("scales every word down together until all are inside, whole and none touching", () => {
    const whole = oval(WORDS, measure);
    // A box 260px tall at 1440 wide: the words' room is about 1100 by 200.
    for (const [width, height] of [
      [1100, 200],
      [760, 160],
      [whole.width * 0.8, whole.height * 0.8],
    ] as const) {
      const shape = fitOval(WORDS, measure, OVAL_WIDE, width, height);
      expect(shape.scale).toBeLessThan(1);
      holds(shape, width, height);
      // Scaled together: each place is the oval of the words at their sizes times the scale.
      const scaled = WORDS.slice(0, shape.count).map((word) => ({
        text: word.text,
        size: word.size * shape.scale,
      }));
      expect(shape.places).toEqual(oval(scaled, measure, OVAL_WIDE).places);
    }
  });

  it("never draws a word under 11px: the least used are left out first", () => {
    const shape = fitOval(WORDS, measure, OVAL_WIDE, 520, 120);
    expect(SMALLEST_FIT).toBe(11);
    expect(shape.count).toBeGreaterThan(0);
    expect(shape.count).toBeLessThan(WORDS.length);
    // The ones shown are the most used, in order; the smallest of them is 11px or more.
    const smallest = Math.min(...WORDS.slice(0, shape.count).map((word) => word.size));
    expect(smallest * shape.scale).toBeGreaterThanOrEqual(SMALLEST_FIT);
    holds(shape, 520, 120);
    // With one more word, the smallest would have been under 11px to fit.
    const more = fitOval(WORDS.slice(0, shape.count + 1), measure, OVAL_WIDE, 520, 120);
    expect(more.count).toBeLessThanOrEqual(shape.count);
  });

  it("fits the narrow, nearly round shape too", () => {
    const words = WORDS.slice(0, NARROW_WORDS);
    const shape = fitOval(words, measure, OVAL_NARROW, 300, 170);
    holds(shape, 300, 170, words);
    expect(shape.scale).toBeLessThan(1);
  });

  it("shows nothing where there is no room", () => {
    expect(fitOval(WORDS, measure, OVAL_WIDE, 10, 10)).toMatchObject({ count: 0, places: [] });
    expect(fitOval([], measure, OVAL_WIDE, 500, 200)).toMatchObject({ count: 0, places: [] });
  });
});
