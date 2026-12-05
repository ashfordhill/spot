import { allWords, faceWords, type Person } from "@spot/core";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Face } from "../parts/Face.tsx";

/*
 * Out's row of faces (unit S34; the owner's way A, "faces alone"; the mock's `.strip`): between a
 * lane's head and its cards, "All", then a face for each person who has a card in the lane (most
 * cards first, then by name; @spot/core's `laneFaces`). No names and no counts in the row: a face's
 * title and label say both ("Bob: 3 Spots"). Pressing a face shows only that person's cards;
 * pressing "All", or the chosen face again, brings everyone back. The one chosen ("All" at the
 * start) has the accent's ring; while a face is chosen the others are dim until the pointer is on
 * them.
 *
 * When the faces do not fit, they move sideways beside "All", which stays at the row's start. The
 * mouse wheel over the row ("All" too) moves them (the owner: "mouse scrolls moves the selections horizontally"),
 * and while they can still move that way the page does not scroll; a wheel or a pad that scrolls
 * sideways moves them too. No scrollbar is drawn: an end where faces are hidden fades. By keyboard
 * each face is a button, and the one in focus is brought into view, clear of the fade.
 */

/** A face in the row: the person and how many of the lane's cards are theirs. */
export type RowFace = { person: Person; count: number };

/** How far an end where faces are hidden fades, and how far a face in focus stands from it (px). */
export const FADE = 28;

/** What a turn of the wheel says: as a `WheelEvent` has it. */
type Turn = { deltaX: number; deltaY: number; deltaMode: number };
/** Where the faces stand: how far moved, how far they can move, how wide the row is. */
type At = { left: number; max: number; width: number };

/**
 * Where the faces stand after a turn of the wheel or a sideways scroll: the wheel's turn (or the
 * pad's sideways one, when it is the larger) moves them along; null when they cannot move that way
 * any more, so the page scrolls instead.
 */
export function sideways(turn: Turn, at: At): number | null {
  const unit = turn.deltaMode === 1 ? 16 : turn.deltaMode === 2 ? at.width : 1;
  const raw = Math.abs(turn.deltaX) > Math.abs(turn.deltaY) ? turn.deltaX : turn.deltaY;
  const delta = raw * unit;
  if (delta === 0 || at.max <= 0) return null;
  if (delta < 0 && at.left <= 0) return null;
  if (delta > 0 && at.left >= at.max - 0.5) return null;
  return Math.min(at.max, Math.max(0, at.left + delta));
}

/** Which ends hide faces, and so fade. */
export function hiddenEnds(at: At): { start: boolean; end: boolean } {
  return { start: at.left > 0.5, end: at.left < at.max - 0.5 };
}

/**
 * Where the faces stand once `face` (its left edge and width, in the row's own coordinates) is in
 * view, clear of the fade at either end; as they were when it is already.
 */
export function inView(face: { left: number; width: number }, at: At): number {
  const from = face.left - FADE;
  const to = face.left + face.width + FADE - at.width;
  if (from < at.left) return Math.max(0, from);
  if (to > at.left) return Math.min(at.max, to);
  return at.left;
}

const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");

const where = (row: HTMLElement): At => ({
  left: row.scrollLeft,
  max: row.scrollWidth - row.clientWidth,
  width: row.clientWidth,
});

type WhoseProps = {
  /** The lane's name: the row is named for it ("Waiting by teammate"). */
  lane: string;
  faces: RowFace[];
  /** How many cards the lane holds: All's title. */
  total: number;
  /** The person chosen, or null: "All". */
  chosen: string | null;
  onChoose: (person: string | null) => void;
};

export function Whose({ lane, faces, total, chosen, onChoose }: WhoseProps) {
  const whole = useRef<HTMLDivElement>(null);
  const slide = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ start: false, end: false });
  const measure = useCallback(() => {
    const row = slide.current;
    if (!row) return;
    const next = hiddenEnds(where(row));
    setEnds((was) => (was.start === next.start && was.end === next.end ? was : next));
  }, []);

  // The wheel is heard by the whole row, "All" too, and not passively, so that it can keep the
  // page still; it moves the faces.
  useEffect(() => {
    const row = slide.current;
    const over = whole.current;
    if (!row || !over) return;
    const wheel = (event: WheelEvent) => {
      // A pinch or a zoom is the page's; so is a turn the page has already begun to scroll with (a
      // browser lets only a gesture's first turn be stopped): the faces and the page never move at
      // once.
      if (event.ctrlKey || !event.cancelable) return;
      const to = sideways(event, where(row));
      if (to === null) return;
      event.preventDefault();
      row.scrollLeft = to;
      measure();
    };
    over.addEventListener("wheel", wheel, { passive: false });
    row.addEventListener("scroll", measure, { passive: true });
    const resized = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    resized?.observe(row);
    return () => {
      over.removeEventListener("wheel", wheel);
      row.removeEventListener("scroll", measure);
      resized?.disconnect();
    };
  }, [measure]);

  // Faces come and go with the lane's cards: the ends are measured again.
  const people = faces.map((face) => face.person.id).join(" ");
  // biome-ignore lint/correctness/useExhaustiveDependencies: measured again when the faces change.
  useLayoutEffect(measure, [measure, people]);

  // A face pressed by the mouse is chosen where it stands: brought into view as it took the focus,
  // the row would slide under the pointer and the press land on the next face (S29's review). Only
  // the keyboard's focus brings a face into view.
  const pressing = useRef(false);
  const bring = (face: HTMLElement) => {
    const row = slide.current;
    if (!row || pressing.current) return;
    const to = inView({ left: face.offsetLeft, width: face.offsetWidth }, where(row));
    if (to !== row.scrollLeft) row.scrollLeft = to;
  };

  return (
    // biome-ignore lint/a11y/useSemanticElements: a row of buttons, not a form's fieldset.
    <div ref={whole} className="whose" role="group" aria-label={`${lane} by teammate`}>
      <button
        type="button"
        className={classes("all press", chosen === null && "on")}
        aria-pressed={chosen === null}
        title={allWords(total)}
        onClick={() => onChoose(null)}
      >
        All
      </button>
      <div
        ref={slide}
        className={classes("slide", ends.start && "fade-start", ends.end && "fade-end")}
      >
        {faces.map(({ person, count }) => {
          const on = person.id === chosen;
          const words = faceWords(person.name, count);
          return (
            <button
              key={person.id}
              type="button"
              className={classes("teammate press", on && "on", chosen !== null && !on && "dim")}
              aria-pressed={on}
              title={words}
              aria-label={words}
              onPointerDown={() => {
                pressing.current = true;
              }}
              onClick={() => {
                pressing.current = false;
                onChoose(on ? null : person.id);
              }}
              onBlur={() => {
                pressing.current = false;
              }}
              onFocus={(event) => bring(event.currentTarget)}
            >
              <Face avatar={person.avatar} mini />
            </button>
          );
        })}
      </div>
    </div>
  );
}
