import type { Person } from "@spot/core";
import type { CSSProperties, ReactNode } from "react";
import { dollars, duration, runningFor } from "./ago.ts";
import { Badge, type BadgeKind, badgeWords } from "./Badge.tsx";
import { Face, PersonUnit } from "./Face.tsx";
import { Passed } from "./Passed.tsx";
import type { View } from "./ViewSwitch.tsx";

/*
 * The lanes of the Dashboard and Sent, always all shown, in each of the three views. A lane is a
 * labeled group showing its count and cards, or "No tasks".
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
};

/**
 * The one time a card shows (unit S16): while running, how long since it started (kept current);
 * once done or stopped, how long the agent worked. Any other card shows none.
 */
export type CardTime = { running: string } | { worked: number } | null;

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
  /** The agent's name: runs only. */
  agent: string | null;
  cost: number | null;
  time: CardTime;
  /** Done: the card is dimmed. */
  over: boolean;
  /** How many times the task was sent back (unit S19): a chip says so from 2. */
  sentBack?: number;
  /** The outcome badge, and whether it comes down now. */
  badge?: { kind: BadgeKind; to?: Person | null; lands: boolean; onLanded: () => void } | null;
  open: () => void;
};

const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");

/** What the card's time says, or null when it shows none. */
export function timeOf(time: CardTime, now: number): string | null {
  if (!time) return null;
  return "running" in time ? runningFor(time.running, now) : duration(time.worked);
}

/** The chip of a task sent back twice or more (unit S19), or null: none for 0 or 1. */
export const sentBackChip = (count: number | undefined): string | null =>
  count !== undefined && count >= 2 ? `sent back ×${count}` : null;

/** The facts under a Large card, in order: the agent, the cost, the time, how often sent back. */
export function facts(item: Shown, now: number): string[] {
  return factsOf(item, now).map(([, text]) => text);
}

function factsOf(item: Shown, now: number): [string, string][] {
  const all: [string, string | null | undefined][] = [
    ["agent", item.agent],
    ["cost", dollars(item.cost)],
    ["time", timeOf(item.time, now)],
    ["sent-back", sentBackChip(item.sentBack)],
  ];
  return all.filter((fact): fact is [string, string] => Boolean(fact[1]));
}

function Head({ lane }: { lane: Lane<unknown> }) {
  const count = lane.items.length;
  const tone = lane.spot ? "attention" : lane.name.toLowerCase();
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

function LargeCard({ item, now }: { item: Shown; now: number }) {
  const all = factsOf(item, now);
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
            {all.map(([kind, text]) => (
              <span key={kind} className={kind === "agent" ? "fact name" : "fact"} title={text}>
                {text}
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

function Row({ item, runs, now }: { item: Shown; runs: boolean; now: number }) {
  const cost = dollars(item.cost);
  const back = sentBackChip(item.sentBack);
  return (
    <button
      type="button"
      className={classes("card strip sticker press", !runs && "sent", item.over && "over")}
      onClick={item.open}
    >
      {item.tile}
      <span className="title" title={item.title}>
        {item.title}
      </span>
      <span className="two" title={item.line || undefined}>
        {back && <span className="fact">{back}</span>}
        {item.line}
      </span>
      <span className="person">
        {item.person && <Face avatar={item.person.avatar} />}
        <Passed via={item.via ?? []} />
        <span title={item.person?.name}>{item.person?.name}</span>
      </span>
      {runs && (
        <span className="dim runner" title={item.agent ?? undefined}>
          {item.agent}
        </span>
      )}
      <span className="dim cost">{cost}</span>
      <span className="dim age">{timeOf(item.time, now)}</span>
      <span className="outcome">
        <BadgeOf item={item} />
      </span>
    </button>
  );
}

type LanesProps = {
  lanes: Lane<Shown>[];
  view: View;
  /** Runs have an agent column in the list. */
  runs: boolean;
  now: number;
};

export function Lanes({ lanes, view, runs, now }: LanesProps) {
  if (view === "list") {
    return (
      <div className="lanes list">
        {lanes.map((lane) => (
          <section key={lane.name} className="lane" aria-label={lane.name}>
            <Head lane={lane} />
            <div className="cards">
              {lane.items.length === 0 ? (
                <p className="none strip">No tasks</p>
              ) : (
                lane.items.map((item) => <Row key={item.id} item={item} runs={runs} now={now} />)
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
          {lane.items.length === 0 ? (
            <p className="none">No tasks</p>
          ) : (
            <div className={view === "thumbnails" ? "cards squares" : "cards"}>
              {lane.items.map((item) =>
                view === "thumbnails" ? (
                  <Square key={item.id} item={item} />
                ) : (
                  <LargeCard key={item.id} item={item} now={now} />
                ),
              )}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
