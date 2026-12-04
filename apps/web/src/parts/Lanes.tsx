import type { Person } from "@spot/core";
import type { CSSProperties, ReactNode } from "react";
import { dollars, duration } from "./ago.ts";
import { Badge, type BadgeKind, badgeWords } from "./Badge.tsx";
import { Clock } from "./Clock.tsx";
import { Face, PersonUnit } from "./Face.tsx";
import { Passed } from "./Passed.tsx";
import type { View } from "./ViewSwitch.tsx";

/*
 * The lanes of the Dashboard and Sent, always all shown, in each of the three views. A lane is a
 * labeled group showing its count and cards, or "No tasks". A "Todo" lane (unit S21) holds the
 * todo set: its cards under the small head line of each of its groups that holds something
 * ("New", "Paused or failed", "To review", "Sent back"), in the set's order.
 *   Large:      the lanes side by side filling the page (in rows when too narrow); a card of three
 *               lines: the state tile, the title and the person (face, name under it) at the top
 *               right; what matters for its state; the facts, and at their right end the outcome
 *               badge when it has one.
 *   Thumbnails: the same lanes; a square holding the state tile with the face over its corner.
 *   List:       one list; each lane's head, then its rows, the columns in line down the list.
 */

export type Lane<T> = {
  name: string;
  /** The orange spot before the name while the lane holds anything: it needs me. */
  spot: boolean;
  items: T[];
  /** The groups of a "Todo" lane, in order: each shows under its head line while it holds any. */
  groups?: { name: string; items: T[] }[];
};

/**
 * The one time a card shows: while running, the clock since it started (unit S21: counting each
 * second); once done, how long the agent worked; done by hand, "by hand" in its place (no agent
 * worked on it). Any other card shows none.
 */
export type CardTime = { running: string } | { worked: number } | "by-hand" | null;

/** What a card, square or row shows of a run, a sent task, or a task I handled. */
export type Shown = {
  id: string;
  title: string;
  tile: ReactNode;
  /** The second line: what matters for its state. */
  line: string;
  /** The sender of a run, the receiver of a sent task (the one it is with now). */
  person: Person | null;
  /** A sent task's: those who passed it on, in order; the small forward arrow says so. */
  via?: string[];
  cost: number | null;
  time: CardTime;
  /** Done: the card is dimmed. */
  over: boolean;
  /** How many times the task was sent back (unit S19): a chip says so from 2. */
  sentBack?: number;
  /** How many times its sender returned the work for changes (unit S22): a chip from 2. */
  returned?: number;
  /** The outcome badge, and whether it comes down now. */
  badge?: { kind: BadgeKind; to?: Person | null; lands: boolean; onLanded: () => void } | null;
  open: () => void;
};

const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");

/** What the card's time says once it has stopped moving, or null for a clock or for none. */
export function timeOf(time: CardTime): string | null {
  if (!time || time === "by-hand") return time === "by-hand" ? "by hand" : null;
  return "worked" in time ? duration(time.worked) : null;
}

/** The card's time as drawn: the running clock, or the words. */
function TimeText({ time }: { time: CardTime }) {
  if (time && time !== "by-hand" && "running" in time) return <Clock since={time.running} />;
  return <>{timeOf(time)}</>;
}

/** The chip of a task sent back twice or more (unit S19), or null: none for 0 or 1. */
export const sentBackChip = (count: number | undefined): string | null =>
  count !== undefined && count >= 2 ? `sent back ×${count}` : null;

/** The chip of work returned for changes twice or more (unit S22), or null: none for 0 or 1. */
export const returnedChip = (count: number | undefined): string | null =>
  count !== undefined && count >= 2 ? `returned ×${count}` : null;

type Fact = {
  kind: "cost" | "time" | "sent-back" | "returned";
  text: string | null;
  node: ReactNode;
};

/**
 * The facts under a Large card, in order: the cost, the time, how often it was sent back, how
 * often it was returned for changes.
 */
function factsOf(item: Shown): Fact[] {
  const fact = (kind: Fact["kind"], text: string | null): Fact | null =>
    text ? { kind, text, node: text } : null;
  const clock =
    item.time && item.time !== "by-hand" && "running" in item.time
      ? {
          kind: "time" as const,
          text: null,
          node: <TimeText time={item.time} />,
        }
      : null;
  const all = [
    fact("cost", dollars(item.cost)),
    clock ?? fact("time", timeOf(item.time)),
    fact("sent-back", sentBackChip(item.sentBack)),
    fact("returned", returnedChip(item.returned)),
  ];
  return all.filter((one): one is Fact => one !== null);
}

function Head({ lane }: { lane: Lane<unknown> }) {
  const count = lane.items.length;
  const tone = lane.spot ? "attention" : lane.name.toLowerCase().replaceAll(" ", "-");
  return (
    <h2 className={`head ${tone}`}>
      {lane.spot && count > 0 && <span className="mark" aria-hidden="true" />}
      <span>{lane.name}</span>
      {count > 0 && <span className="count">{count}</span>}
    </h2>
  );
}

function BadgeOf({ item }: { item: Shown }) {
  if (!item.badge) return null;
  return (
    <Badge
      kind={item.badge.kind}
      to={item.badge.to}
      lands={item.badge.lands}
      onLanded={item.badge.onLanded}
    />
  );
}

function LargeCard({ item }: { item: Shown }) {
  const all = factsOf(item);
  return (
    <button
      type="button"
      className={classes("card large sticker press", item.over && "over")}
      onClick={item.open}
    >
      <span className="one">
        {item.tile}
        <span className="title" title={item.title}>
          {item.title}
        </span>
        <Passed via={item.via ?? []} />
        {item.person && <PersonUnit person={item.person} />}
      </span>
      <span className="two" title={item.line || undefined}>
        {item.line}
      </span>
      {(all.length > 0 || item.badge) && (
        <span className="tail">
          <span className="facts">
            {all.map((fact) => (
              <span key={fact.kind} className="fact" title={fact.text ?? undefined}>
                {fact.node}
              </span>
            ))}
          </span>
          <BadgeOf item={item} />
        </span>
      )}
    </button>
  );
}

/** A square's `title`: "<title> · <name>". */
export const squareTitle = (item: Pick<Shown, "title" | "person">): string =>
  item.person ? `${item.title} · ${item.person.name}` : item.title;

function Square({ item }: { item: Shown }) {
  const said = squareTitle(item);
  const badge = item.badge ? ` · ${badgeWords(item.badge.kind, item.badge.to)}` : "";
  return (
    <button
      type="button"
      className={classes("card thumb sticker press", item.over && "over")}
      title={said}
      aria-label={`${said}${badge}`}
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
  const cost = dollars(item.cost);
  const back = sentBackChip(item.sentBack);
  const returned = returnedChip(item.returned);
  return (
    <button
      type="button"
      className={classes("card strip sticker press", item.over && "over")}
      onClick={item.open}
    >
      {item.tile}
      <span className="title" title={item.title}>
        {item.title}
      </span>
      <span className="two" title={item.line || undefined}>
        {back && <span className="fact">{back}</span>}
        {returned && <span className="fact">{returned}</span>}
        {item.line}
      </span>
      <span className="person">
        {item.person && <Face avatar={item.person.avatar} />}
        <Passed via={item.via ?? []} />
        <span title={item.person?.name}>{item.person?.name}</span>
      </span>
      <span className="dim cost">{cost}</span>
      <span className="dim age">
        <TimeText time={item.time} />
      </span>
      <span className="outcome">
        <BadgeOf item={item} />
      </span>
    </button>
  );
}

/** A group's small head line inside a "Todo" lane: its name and how many it holds. */
function GroupHead({ name, count }: { name: string; count: number }) {
  return (
    <h3 className="group-head">
      <span>{name}</span>
      <span className="count">{count}</span>
    </h3>
  );
}

/** A lane's cards, under the head line of each group when it has groups. */
function Grouped<T>({
  lane,
  draw,
  className,
}: {
  lane: Lane<T>;
  draw: (item: T) => ReactNode;
  className: string;
}) {
  if (!lane.groups) return <div className={className}>{lane.items.map(draw)}</div>;
  return (
    <div className={`${className} grouped`}>
      {lane.groups
        .filter((group) => group.items.length > 0)
        .map((group) => (
          <section key={group.name} className="group" aria-label={group.name}>
            <GroupHead name={group.name} count={group.items.length} />
            <div className="group-items">{group.items.map(draw)}</div>
          </section>
        ))}
    </div>
  );
}

type LanesProps = {
  lanes: Lane<Shown>[];
  view: View;
};

export function Lanes({ lanes, view }: LanesProps) {
  if (view === "list") {
    return (
      <div className="lanes list">
        {lanes.map((lane) => (
          <section key={lane.name} className="lane" aria-label={lane.name}>
            <Head lane={lane} />
            {lane.items.length === 0 ? (
              <div className="cards">
                <p className="none strip">No tasks</p>
              </div>
            ) : (
              <Grouped
                lane={lane}
                className="cards"
                draw={(item) => <Row key={item.id} item={item} />}
              />
            )}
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
          {lane.items.length === 0 ? (
            <p className="none">No tasks</p>
          ) : (
            <Grouped
              lane={lane}
              className={view === "thumbnails" ? "cards squares" : "cards"}
              draw={(item) =>
                view === "thumbnails" ? (
                  <Square key={item.id} item={item} />
                ) : (
                  <LargeCard key={item.id} item={item} />
                )
              }
            />
          )}
        </section>
      ))}
    </div>
  );
}
