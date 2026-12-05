/*
 * The words of "Your most used words" laid out in an oval (unit S35; the owner: "shape the word
 * cloud into an oval or something so it's not just..lines"). The most used word is in the middle and
 * the others gather round it: each word in turn, most used first, is tried along a spiral from the
 * middle outwards, `stretch` times as wide as tall, and takes the first place where its box, with
 * 8 px of room at each side and 3 px above and below, touches no word already placed. The spiral
 * goes in steps of a quarter of a radian, 0.9 px outwards for each radian, and each word's spiral
 * starts turned 2.4 radians on from the one before. Nothing in it is random: the same words and
 * sizes always give the same places. It knows no font: it is given a way to measure a word's
 * width at a size.
 *
 * Fitted to its box (unit S37, `fitOval`): the box has a fixed height, so the words are laid out
 * to fit it. All their sizes are scaled down together until the oval is inside the box, every word
 * whole and none touching (the room above); while the smallest would be under `SMALLEST_FIT` px,
 * the least used word is left out and the rest are tried again from their own sizes.
 */

/** The oval's width over its height where there is room. */
export const OVAL_WIDE = 2.7;
/** The same in a narrow box (under `NARROW_BOX` px), where it holds `NARROW_WORDS` words. */
export const OVAL_NARROW = 1.1;
export const NARROW_BOX = 700;
export const NARROW_WORDS = 18;

/** Room around each word's box: at each side, and above and below. */
export const ROOM_SIDE = 8;
export const ROOM_ABOVE = 3;
/** Half a word's height, for its size: its letters, ascenders and descenders. */
const HALF_TALL = 0.56;
/** The spiral: radians a step, px outwards for each radian, radians each word's start turns on. */
const STEP = 0.25;
const GROWTH = 0.9;
const TURN_ON = 2.4;
/** How far a word is tried before it takes the last place tried. */
const STEPS = 6000;

/** A word to place: its text and its size in px. */
export type OvalWord = { text: string; size: number };
/** Where a word goes: its middle, and the half width and half height of its box with its room. */
export type OvalPlace = { x: number; y: number; half: number; tall: number };
/** The places, in the order of the words, and the box round them all (its left, top and size). */
export type OvalShape = {
  places: OvalPlace[];
  left: number;
  top: number;
  width: number;
  height: number;
};

/**
 * Places each word, most used first, on a spiral `stretch` times as wide as tall. `measure` gives a
 * word's width at a size.
 */
export function oval(
  words: readonly OvalWord[],
  measure: (text: string, size: number) => number,
  stretch: number = OVAL_WIDE,
): OvalShape {
  const places: OvalPlace[] = [];
  words.forEach((word, i) => {
    const half = measure(word.text, word.size) / 2 + ROOM_SIDE;
    const tall = word.size * HALF_TALL + ROOM_ABOVE;
    const free = (x: number, y: number) =>
      !places.some(
        (place) =>
          Math.abs(x - place.x) < half + place.half && Math.abs(y - place.y) < tall + place.tall,
      );
    let x = 0;
    let y = 0;
    for (let k = 0; k < STEPS; k += 1) {
      const turn = STEP * k;
      const angle = turn + i * TURN_ON;
      x = stretch * GROWTH * turn * Math.cos(angle);
      y = GROWTH * turn * Math.sin(angle);
      if (free(x, y)) break;
    }
    places.push({ x, y, half, tall });
  });
  if (places.length === 0) return { places, left: 0, top: 0, width: 0, height: 0 };
  const left = Math.min(...places.map((place) => place.x - place.half));
  const right = Math.max(...places.map((place) => place.x + place.half));
  const top = Math.min(...places.map((place) => place.y - place.tall));
  const bottom = Math.max(...places.map((place) => place.y + place.tall));
  return { places, left, top, width: right - left, height: bottom - top };
}

/** The smallest a word is drawn in a fitted oval: the least used go before a word is smaller. */
export const SMALLEST_FIT = 11;

/**
 * An oval fitted to a box: the places of the first `count` words, the box round them, and `scale`,
 * what every size was multiplied by.
 */
export type FittedOval = OvalShape & { count: number; scale: number };

/** How many times the scale is tried for one set of words before one word is left out. */
const FIT_TRIES = 30;

/**
 * Lays `words` (most used first) out on the oval inside `width` × `height` px: their sizes scaled
 * down together, never up, until the oval's box fits; while the smallest size would be under
 * `SMALLEST_FIT`, the least used is left out. A box with no room shows no word.
 */
export function fitOval(
  words: readonly OvalWord[],
  measure: (text: string, size: number) => number,
  stretch: number,
  width: number,
  height: number,
): FittedOval {
  for (let count = words.length; count > 0; count -= 1) {
    const some = words.slice(0, count);
    const least = Math.min(...some.map((word) => word.size));
    let scale = 1;
    for (let tries = 0; tries < FIT_TRIES; tries += 1) {
      if (least * scale < SMALLEST_FIT) break;
      const shape = oval(
        some.map((word) => ({ text: word.text, size: word.size * scale })),
        measure,
        stretch,
      );
      if (shape.width <= width && shape.height <= height) return { ...shape, count, scale };
      // Smaller by what it is over, and a little more: the spiral does not shrink quite evenly.
      scale *= Math.min(width / shape.width, height / shape.height, 1) * 0.98;
    }
  }
  return { places: [], left: 0, top: 0, width: 0, height: 0, count: 0, scale: 1 };
}
