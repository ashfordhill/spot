import {
  type FittedOval,
  fitOval,
  NARROW_BOX,
  NARROW_WORDS,
  OVAL_NARROW,
  OVAL_WIDE,
  type UsedWord,
} from "@spot/core";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "../theme/theme.ts";

/*
 * "Your most used words" (unit S35): a cloud in an oval, in a box across the page; the head is
 * those four words alone. The words and their counts are the hub's (core's `usedWords`); this draws
 * them. Sizes run from 15 px (the least used shown) to 54 px (the most), in even steps of the
 * count, in the headings' type, at weight 600 from 22 px and 500 below. The top 5 in --accent, the
 * next 11 in --text, the rest in --text-dim. Core's `oval` places them; each word is measured with
 * the canvas's measureText once the fonts are in (an estimate where there is no canvas), again
 * when the theme changes its type. The picture is SVG text, centred. Under 700 px of room it is
 * nearly round (stretch 1.1) and holds the top 18. Fewer than five words: "Not enough prompts yet."
 *
 * The box has a fixed height (unit S37: about 260 px in a window 900 px tall, less in a lower one,
 * never under 170 px; app.css), and the cloud is laid out to fit the room under its head: core's
 * `fitOval` scales every word down together until all are inside, whole, none touching, and leaves
 * the least used out while the smallest would be under 11 px. The picture is drawn at its own size,
 * never scaled by the page, so a word is as large as it was measured.
 */

export const HEAD = "Your most used words";
export const TOO_FEW = "Not enough prompts yet.";
/** Fewer words than this and there is no cloud. */
export const FEWEST = 5;

const SMALLEST = 15;
const LARGEST = 54;
/** The words in each colour, most used first: the top 5, then 11. */
const ACCENT = 5;
const TEXT = 16;
/** The room the picture keeps at each side of the box. */
const SIDES = 32;
/** The picture's own margin round the words' boxes, at each side. */
const MARGIN = 4;

export type CloudWord = UsedWord & { size: number; weight: 500 | 600; ink: string };

/** The words shown, with their size, weight and colour: all of them, or the top 18 when narrow. */
export function cloudWords(words: readonly UsedWord[], narrow: boolean): CloudWord[] {
  const shown = narrow ? words.slice(0, NARROW_WORDS) : words;
  const top = shown[0]?.count ?? 0;
  const low = shown.at(-1)?.count ?? 0;
  return shown.map((word, i) => {
    const size = Math.round(
      SMALLEST + ((word.count - low) / Math.max(1, top - low)) * (LARGEST - SMALLEST),
    );
    return {
      ...word,
      size,
      weight: size >= 22 ? 600 : 500,
      ink: i < ACCENT ? "var(--accent)" : i < TEXT ? "var(--text)" : "var(--text-dim)",
    };
  });
}

/** A word's width without a canvas: the mock's estimate, in ems of the size. */
export function estimate(text: string, size: number): number {
  let em = 0;
  for (const ch of text) {
    if (ch === " ") em += 0.28;
    else if ("iljI’.,".includes(ch)) em += 0.3;
    else if ("ftr".includes(ch)) em += 0.42;
    else if ("mw".includes(ch)) em += 0.9;
    else if (ch >= "A" && ch <= "Z") em += 0.7;
    else em += 0.6;
  }
  return em * size;
}

/** The headings' type as the page has it now. */
const titleFont = (): string =>
  getComputedStyle(document.documentElement).getPropertyValue("--font-title").trim() ||
  "sans-serif";

/** Letter spacing of the words, in ems (as the headings). */
const SPACING = -0.01;

/** Measures a word as it is drawn: with the canvas once the fonts are in, else the estimate. */
function measurer(): (text: string, size: number) => number {
  const canvas = typeof OffscreenCanvas === "undefined" ? null : new OffscreenCanvas(1, 1);
  const context = canvas?.getContext("2d") ?? null;
  if (!context) return estimate;
  const family = titleFont();
  return (text, size) => {
    context.font = `${size >= 22 ? 600 : 500} ${size}px ${family}`;
    return context.measureText(text).width + SPACING * size * [...text].length;
  };
}

/** Grows by one each time the fonts of the headings' type have come in. */
function useFontsIn(theme: string): number {
  const [count, setCount] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a theme's own type loads when it is chosen.
  useEffect(() => {
    if (typeof document === "undefined" || !document.fonts) return;
    let live = true;
    const family = titleFont();
    Promise.all([
      document.fonts.load(`500 15px ${family}`),
      document.fonts.load(`600 54px ${family}`),
    ])
      .catch(() => [])
      .then(() => document.fonts.ready)
      .then(() => {
        if (live) setCount((n) => n + 1);
      });
    return () => {
      live = false;
    };
  }, [theme]);
  return count;
}

type Room = { width: number; height: number };
const ENDLESS: Room = { width: Number.POSITIVE_INFINITY, height: Number.POSITIVE_INFINITY };

/**
 * The room for the picture under the head, kept up to date: the width less the sides, the height
 * as it is; endless where it cannot be measured.
 */
function useRoom(place: RefObject<HTMLElement | null>): Room {
  const [room, setRoom] = useState<Room>(ENDLESS);
  useEffect(() => {
    const element = place.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const measure = () => {
      const width = element.clientWidth - SIDES;
      const height = element.clientHeight;
      setRoom((was) => (was.width === width && was.height === height ? was : { width, height }));
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(element);
    return () => resized.disconnect();
  }, [place]);
  return room;
}

/** "Your most used words, the most used largest and in the middle: maybe, also, … and more". */
export function said(words: readonly UsedWord[]): string {
  const top = words.slice(0, 8).map((word) => word.text);
  const more = words.length > top.length ? " and more" : "";
  return `${HEAD}, the most used largest and in the middle: ${top.join(", ")}${more}`;
}

/** "“maybe”: 41 times in your prompts in the last 30 days". */
export const wordTitle = (word: UsedWord, span: string): string =>
  `“${word.text}”: ${word.count} times in your prompts ${span}`;

/** A word as it is drawn in the fitted cloud: its size scaled, its weight for that size. */
export const fittedWord = (word: CloudWord, scale: number): CloudWord => {
  const size = Math.round(word.size * scale * 10) / 10;
  return { ...word, size, weight: size >= 22 ? 600 : 500 };
};

function Cloud({ words, room, span }: { words: readonly UsedWord[]; room: Room; span: string }) {
  const theme = useTheme();
  const fonts = useFontsIn(theme);
  const narrow = room.width < NARROW_BOX;
  const sized = useMemo(() => cloudWords(words, narrow), [words, narrow]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again for each theme and when the fonts come in.
  const shape: FittedOval = useMemo(
    () =>
      fitOval(
        sized,
        measurer(),
        narrow ? OVAL_NARROW : OVAL_WIDE,
        room.width - 2 * MARGIN,
        room.height - 2 * MARGIN,
      ),
    [sized, narrow, room.width, room.height, theme, fonts],
  );
  const shown = sized.slice(0, shape.count).map((word) => fittedWord(word, shape.scale));
  const left = Math.floor(shape.left - MARGIN);
  const top = Math.floor(shape.top - MARGIN);
  const width = Math.ceil(shape.width + 2 * MARGIN);
  const height = Math.ceil(shape.height + 2 * MARGIN);
  return (
    <svg
      className="cloud"
      viewBox={`${left} ${top} ${width} ${height}`}
      width={width}
      height={height}
      role="img"
      aria-label={said(words)}
      data-shape={narrow ? "narrow" : "wide"}
      data-scale={shape.scale.toFixed(3)}
    >
      {shown.map((word, i) => {
        const place = shape.places[i];
        if (!place) return null;
        return (
          <text
            key={word.text}
            x={place.x}
            y={place.y}
            textAnchor="middle"
            dominantBaseline="central"
            style={{ fontSize: `${word.size}px`, fontWeight: word.weight, fill: word.ink }}
          >
            <title>{wordTitle(word, span)}</title>
            {word.text}
          </text>
        );
      })}
    </svg>
  );
}

export function Words({ words, span }: { words: readonly UsedWord[]; span: string }) {
  const place = useRef<HTMLDivElement>(null);
  const room = useRoom(place);
  return (
    <section className="metrics-box metrics-words" aria-label={HEAD}>
      <h2>{HEAD}</h2>
      {words.length < FEWEST ? (
        <p className="too-few">{TOO_FEW}</p>
      ) : (
        <div ref={place} className="cloud-room">
          <Cloud words={words} room={room} span={span} />
        </div>
      )}
    </section>
  );
}
