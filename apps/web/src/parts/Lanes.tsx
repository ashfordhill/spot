import type { Person } from "@spot/core";
import type { CSSProperties, ReactNode } from "react";
import { ago, dollars } from "./ago.ts";
import { Face } from "./Face.tsx";
import { Passed } from "./Passed.tsx";
import { Stamp, type StampKind } from "./Stamp.tsx";
import type { View } from "./ViewSwitch.tsx";

/*
 * The lanes of the Dashboard and Sent, always all shown, in each of the three views. A lane is an
 * labeled group showing its count and cards, or "No tasks".
 *   Large:      the lanes side by side filling the page (in rows when too narrow); a card of three
 *               lines: the state tile, title and face; what matters for its state; the facts, and
 *               at their right end the small stamp (DONE, NOT DONE) when it has one.
 *   Thumbnails: the same lanes; a square holding the state tile with the face over its corner.
 *   List:       one list; each lane's head, then its rows, the columns in line down the list.
 */

export type Lane<T> = {
  name: string;
  /** The orange spot before the name while the lane holds anything: it needs me. */
  spot: boolean;
  items: T[];
};

/** What a card, square or row shows of a run or a sent task. */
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
  /** A run's start, a task's last change: how long ago is counted from it. */
  at: string;
  /** Done: the card is dimmed. */
  over: boolean;
  /** The small stamp on a Large card, and whether it comes down now. */
  stamp?: { kind: StampKind; lands: boolean; onLanded: () => void } | null;
  open: () => void;
};

const classes = (...names: (string | false | null | undefined)[]) =>
  names.filter(Boolean).join(" ");

/** The facts under a card, in order: the person, the agent, the cost, how long ago. */
export function facts(item: Shown, now: number): string[] {
  return factsOf(item, now).map(([, text]) => text);
}

function factsOf(item: Shown, now: number): [string, string][] {
  const all: [string, string | null | undefined][] = [
    ["person", item.person?.name],
    ["agent", item.agent],
    ["cost", dollars(item.cost)],
    ["ago", ago(item.at, now)],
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

function LargeCard({ item, now }: { item: Shown; now: number }) {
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
        {item.person && <Face avatar={item.person.avatar} small />}
        <Passed via={item.via ?? []} />
      </span>
      <span className="two" title={item.line || undefined}>
        {item.line}
      </span>
      <span className="tail">
        <span className="facts">
          {factsOf(item, now).map(([kind, text]) => (
            <span
              key={kind}
              className={kind === "person" || kind === "agent" ? "fact name" : "fact"}
              title={text}
            >
              {text}
            </span>
          ))}
        </span>
        {item.stamp && (
          <Stamp
            kind={item.stamp.kind}
            size="small"
            lands={item.stamp.lands}
            onLanded={item.stamp.onLanded}
          />
        )}
      </span>
    </button>
  );
}

function Square({ item }: { item: Shown }) {
  return (
    <button
      type="button"
      className={classes("card thumb sticker press", item.over && "over")}
      title={item.title}
      aria-label={item.title}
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
      <time className="dim age" dateTime={item.at}>
        {ago(item.at, now)}
      </time>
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
