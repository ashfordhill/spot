import type { Lane, Person } from "@spot/core";
import { IconArrowRight } from "@tabler/icons-react";
import type { CSSProperties, ReactNode } from "react";
import { SpotForward } from "../icons/index.tsx";
import { Clock } from "./Clock.tsx";
import { Face } from "./Face.tsx";
import { I } from "./Icon.tsx";
import type { View } from "./ViewSwitch.tsx";

/*
 * The lanes of the Dashboard and Out, always all shown, in each of the three views. A lane is a
 * group with its name and, at the right end of its head, its count; empty, it says so ("No Spots",
 * or the lane's own words: "Nothing needs action.").
 *   Large:      the lanes side by side filling the page (in rows when too narrow). A card is one
 *               line (unit S31): the state tile, the title, and at the right the clock (only a
 *               running run on the Dashboard) and the face (its name the face's title and label),
 *               or the way in three faces (Out's Forwarded). No line of text under the title: what
 *               a line used to say, the tile, the lane and the chips say. Chips, when there are
 *               any, sit on a second line under the title; a card with none is as tall as its title.
 *   Thumbnails: the same lanes; a square holding the state tile with the face over its corner.
 *   List:       one list; each lane's head, then its rows: the tile, the title, the chips, the
 *               clock, the face, in columns in line down the list.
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

/** The way a task went, in three faces (unit S31): who sent it, who got it, who has it now. */
export type ShownWay = { people: [Person | null, Person | null, Person | null]; words: string };

/** What a card, square or row shows of a run, a sent task, or a task I did by hand. */
export type Shown = {
  id: string;
  title: string;
  tile: ReactNode;
  /** The chips under the title, on a second line; none, and the card is one line. */
  chips?: ReactNode;
  /** A running run's clock: from when it counts. Only the Dashboard's "Running" has one. */
  clock?: string | null;
  /** The face at the right: the sender of a run, the receiver of a sent task. */
  person: Person | null;
  /** Out's "Forwarded": the way in three faces, in place of the one face. */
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
 * The way a task went, in three faces in one line (unit S31): the sender, a small plain arrow, the
 * first receiver, the Forwarded mark (the dot is the task), the one who has it now. The whole way
 * in words is the title and label of the three together.
 */
export function WayFaces({ way }: { way: ShownWay }) {
  const [from, first, now] = way.people;
  const face = (person: Person | null) =>
    person ? <Face avatar={person.avatar} tiny /> : <span className="face tiny" />;
  return (
    <span className="way" role="img" title={way.words} aria-label={way.words}>
      {face(from)}
      <I of={IconArrowRight} className="arrow" />
      {face(first)}
      <SpotForward className="i mark" />
      {face(now)}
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

function Head({ lane }: { lane: ShownLane }) {
  const tone = lane.name.toLowerCase().replaceAll(" ", "-");
  return (
    <h2 className={`head ${tone}`}>
      <span>{lane.name}</span>
      <span className="count">{lane.count ?? lane.items.length}</span>
    </h2>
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
      {item.tile}
      <span className="lines">
        <span className="title">{item.title}</span>
        {item.chips && <span className="chips">{item.chips}</span>}
      </span>
      <End item={item} />
    </Card>
  );
}

/** A square's `title`: "<title> · <name>". */
export const squareTitle = (item: Pick<Shown, "title" | "person">): string =>
  item.person ? `${item.title} · ${item.person.name}` : item.title;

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
      {item.tile}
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
