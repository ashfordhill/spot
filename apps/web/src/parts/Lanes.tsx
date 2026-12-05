import type { Lane, Person } from "@spot/core";
import type { CSSProperties, ReactNode } from "react";
import { SpotForward, SpotTo } from "../icons/index.tsx";
import { Band, LANE_STATES } from "./Band.tsx";
import { Clock } from "./Clock.tsx";
import { Face } from "./Face.tsx";
import type { View } from "./ViewSwitch.tsx";

/*
 * The lanes of the Dashboard and Out, always all shown, in each of the three views. A lane's head
 * is a band in its state's colour (unit S38, parts/Band.tsx): the state's icon, the lane's name and
 * its count; empty, the lane says so ("No Spots", or the lane's own words: "Nothing needs action.").
 *   Large:      the lanes side by side filling the page (in rows when too narrow). A card is one
 *               line (unit S31): the title, and at the right the clock (only a running run on the
 *               Dashboard) and the face (its name the face's title and label), or the way in three
 *               faces (Out's Forwarded). No tile since unit S38: the head carries the state's icon,
 *               and where a card's state differs from its lane's, a chip says it in words ("Review",
 *               "In progress", "Failed"). No line of text under the title. Chips, when there are
 *               any, sit on a second line under the title; a card with none is as tall as its title.
 *   Thumbnails: the same lanes; a square holding the state tile with the face over its corner (a
 *               square has no words, so its tile stays: it is all the square says).
 *   List:       one list; each lane's head, then its rows: the title, the chips, the clock, the
 *               face, in columns in line down the list.
 * A card's chips may open something of their own (a file the agent made): the card is then a frame
 * with one button under its words that opens the card, and the chips stand above it.
 * A lane of Out may have a row between its head and its cards (unit S34: "All" and the faces of
 * the people with a card in it), and then a count of its own ("2 of 7"); the Dashboard's have
 * neither.
 */

export type { Lane } from "@spot/core";

/** A lane as drawn: its cards, and on Out the row of faces and the count it gives (unit S34). */
export type ShownLane = Lane<Shown> & {
  /** Between the head and the cards: Out's row of faces; none, and the cards follow the head. */
  row?: ReactNode;
  /** The count at the head's right end; how many cards, else. */
  count?: string;
};

/** What a lane with nothing in it says, unless it has words of its own (unit S33: never "task"). */
export const NO_SPOTS = "No Spots";

/**
 * The way a task went, in faces (unit S31; its whole way since unit S40): who sent it, who got it
 * first, then each who got it when it was passed on; the last has it now. `words` says all of it.
 */
export type ShownWay = { people: (Person | null)[]; words: string };

/** What a card, square or row shows of a run, a sent task, or a task I did by hand. */
export type Shown = {
  id: string;
  title: string;
  /** The state's tile: on a Thumbnails square alone (unit S38: no tile on a card or a row). */
  tile: ReactNode;
  /** The chips under the title, on a second line; none, and the card is one line. */
  chips?: ReactNode;
  /** A running run's clock: from when it counts. Only the Dashboard's "Running" has one. */
  clock?: string | null;
  /** The face at the right: the sender of a run, the receiver of a sent task. */
  person: Person | null;
  /** A Spot passed on (unit S40: on Out, one its receiver passed on): its way in faces, in place of the one face. */
  way?: ShownWay | null;
  /** Done: the card is dimmed. */
  over: boolean;
  open: () => void;
};

const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");

/** A face at a card's right: the person's name is its title and its label. */
export function FaceAt({ person }: { person: Person }) {
  return (
    <span className="face-at" role="img" title={person.name} aria-label={person.name}>
      <Face avatar={person.avatar} mini />
    </span>
  );
}

/**
 * The way a Spot went, in faces and two marks, no words (unit S31; the whole way since unit S40,
 * the owner: "just use icons? like Priya -> Mo (fwd) -> You"): from the left the sender, the arrow
 * carrying the orange dot at its left end (unit S38: the Spot on its way to the first receiver),
 * the first receiver, then for each time it was passed on the Forwarded mark and the one who got
 * it. The last face is who has it now. The whole way in words is the title and label of the faces
 * together; no face has a title of its own: each is told apart by its place. `large`: the faces at
 * 32px and the marks at 19px (the head of a Spot's box, a run's head); else 22px (rows and cards).
 * A way of four faces or more is `long`: it goes under the title, at its left.
 */
export function WayFaces({ way, large = false }: { way: ShownWay; large?: boolean }) {
  const face = (person: Person | null, at: number) =>
    person ? (
      <Face key={`face-${at}`} avatar={person.avatar} tiny={!large} mini={large} />
    ) : (
      <span key={`face-${at}`} className={large ? "face mini" : "face tiny"} />
    );
  // Before the second face the arrow with the spot; before each one after it, the Forwarded mark.
  const mark = (at: number) =>
    at === 1 ? (
      <SpotTo key={`mark-${at}`} className="i arrow" />
    ) : (
      <SpotForward key={`mark-${at}`} className="i mark" />
    );
  const classes = ["way", large && "large", way.people.length > 3 && "long"]
    .filter(Boolean)
    .join(" ");
  return (
    <span className={classes} role="img" title={way.words} aria-label={way.words}>
      {way.people.flatMap((person, at) =>
        at === 0 ? [face(person, at)] : [mark(at), face(person, at)],
      )}
    </span>
  );
}

/** At a card's right end: the clock, then the face or the way. */
function End({ item }: { item: Shown }) {
  return (
    <>
      {item.clock && <Clock since={item.clock} className="clock" />}
      {item.way ? <WayFaces way={item.way} /> : item.person && <FaceAt person={item.person} />}
    </>
  );
}

/** A lane's head: the band of its state (unit S38). */
function Head({ lane }: { lane: ShownLane }) {
  return (
    <Band
      state={LANE_STATES[lane.name] ?? "waiting"}
      name={lane.name}
      count={lane.count ?? lane.items.length}
      className="head"
    />
  );
}

/**
 * A card that opens with one button under its words, so that a chip on it can open something of
 * its own (a link inside a button is not allowed).
 */
function Card({
  item,
  className,
  children,
}: {
  item: Shown;
  className: string;
  children: ReactNode;
}) {
  return (
    <div className={classes("card sticker", className, item.over && "over")} data-card={item.id}>
      <button
        type="button"
        className="open press"
        title={item.title}
        aria-label={item.title}
        onClick={item.open}
      />
      {children}
    </div>
  );
}

function LargeCard({ item }: { item: Shown }) {
  return (
    <Card item={item} className="large">
      <span className="lines">
        <span className="title">{item.title}</span>
        {item.chips && <span className="chips">{item.chips}</span>}
      </span>
      <End item={item} />
    </Card>
  );
}

/**
 * A square's `title`: "<title> · <name>"; for a Spot that was passed on, "<title> · " and the whole
 * way in words (unit S40: a square has room for one face, the one who has it now).
 */
export const squareTitle = (item: Pick<Shown, "title" | "person" | "way">): string =>
  item.way
    ? `${item.title} · ${item.way.words}`
    : item.person
      ? `${item.title} · ${item.person.name}`
      : item.title;

function Square({ item }: { item: Shown }) {
  const said = squareTitle(item);
  return (
    <button
      type="button"
      className={classes("card thumb sticker press", item.over && "over")}
      title={said}
      aria-label={said}
      onClick={item.open}
    >
      <span className="pic">
        {item.tile}
        {item.person && <Face avatar={item.person.avatar} />}
      </span>
    </button>
  );
}

function Row({ item }: { item: Shown }) {
  return (
    <Card item={item} className="strip">
      <span className="title">{item.title}</span>
      <span className="chips">{item.chips}</span>
      <span className="end">
        <End item={item} />
      </span>
    </Card>
  );
}

type LanesProps = {
  lanes: ShownLane[];
  view: View;
  /** What an empty lane says, by its name; "No Spots" else. */
  none?: Record<string, string>;
};

export function Lanes({ lanes, view, none = {} }: LanesProps) {
  const empty = (lane: ShownLane) => none[lane.name] ?? NO_SPOTS;
  if (view === "list") {
    return (
      <div className="lanes list">
        {lanes.map((lane) => (
          <section key={lane.name} className="lane" aria-label={lane.name}>
            <Head lane={lane} />
            {lane.row}
            <div className="cards">
              {lane.items.length === 0 ? (
                <p className="none strip">{empty(lane)}</p>
              ) : (
                lane.items.map((item) => <Row key={item.id} item={item} />)
              )}
            </div>
          </section>
        ))}
      </div>
    );
  }
  return (
    <div
      className={classes("lanes", view, `of-${lanes.length}`)}
      style={{ "--n": lanes.length } as CSSProperties}
    >
      {lanes.map((lane) => (
        <section key={lane.name} className="lane" aria-label={lane.name}>
          <Head lane={lane} />
          {lane.row}
          {lane.items.length === 0 ? (
            <p className="none">{empty(lane)}</p>
          ) : (
            <div className={view === "thumbnails" ? "cards squares" : "cards"}>
              {lane.items.map((item) =>
                view === "thumbnails" ? (
                  <Square key={item.id} item={item} />
                ) : (
                  <LargeCard key={item.id} item={item} />
                ),
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
