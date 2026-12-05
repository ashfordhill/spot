import { called, type Metrics as Numbers, type Period, type PersonMeasures } from "@spot/core";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { Bar } from "../parts/Bar.tsx";
import { Face } from "../parts/Face.tsx";
import { usePeople } from "../parts/Passed.tsx";
import { Slip } from "../parts/Slip.tsx";
import { useDesk } from "../store.ts";
import { Words } from "./Words.tsx";

/*
 * Prompt metrics (unit S35; design section 8): how prompts are working, for me and the people I
 * work with, over a period. Counts and single words: nobody's prompts are shown. The hub counts
 * (`GET /api/metrics?period=…`); docs/rules.md, "Prompt metrics", says each measure in words.
 *
 * Under the head, at its right end, the period: "Last 7 days", "Last 30 days" (the screen opens at
 * it), "All time", held while the app is open (the store). It scopes everything under it. Then:
 *   You: my face, "You", and my three numbers, large: handled (the sum), sent, tokens spent.
 *   Three boxes side by side, each a small table, a row for each person (me first, as "You"; the
 *     others by name): "handled" (Forwarded, Sent back, Done), "For each Spot ran" (prompts and
 *     tokens per Spot), "Sent" (Came back, Prompt changed). A cell is the number, then its bar
 *     (form B1 of the mock): the bar's length is the number over the column's largest; number and
 *     bar in --accent in my row, --rest in the others'.
 *   Your most used words (Words.tsx).
 * Nothing in the period: "Nothing to count in this period yet." and none of the parts.
 *
 * Only two colours: mine (--accent) and everyone else's (--rest); the orange dot alone besides.
 */

export const ABOUT =
  "How prompts are working, for you and the people you work with. Counts and single words: nobody’s prompts are shown.";
export const NOTHING = "Nothing to count in this period yet.";

export const PERIODS: { id: Period; name: string }[] = [
  { id: "7d", name: "Last 7 days" },
  { id: "30d", name: "Last 30 days" },
  { id: "all", name: "All time" },
];

/** The words a title ends with, for each period. */
export const SPAN: Record<Period, string> = {
  "7d": "in the last 7 days",
  "30d": "in the last 30 days",
  all: "in all the time Spot has counted",
};

/** Tokens as they are under 1000, "64K" in thousands (no decimals), "2.5M" from a million. */
export function tokens(n: number): string {
  const whole = Math.round(n);
  if (whole < 1000) return String(whole);
  const k = Math.round(whole / 1000);
  if (k < 1000) return `${k}K`;
  return `${(whole / 1_000_000).toFixed(1)}M`;
}

/** Prompts per Spot, with one decimal. */
export const prompts = (n: number): string => n.toFixed(1);

/** "1 Spot", "43 Spots". */
const spots = (n: number) => (n === 1 ? "1 Spot" : `${n} Spots`);

type Key = Exclude<keyof PersonMeasures, "id" | "name" | "handled" | "sent" | "tokensSpent">;

type Column = {
  key: Key;
  /** Its name over the column; `dot` puts the orange dot after it. */
  name: string;
  dot?: boolean;
  /** Its name in words, and what it counts (docs/rules.md). */
  say: string;
  note: string;
  shown: (n: number) => string;
};

export const COLUMNS: Record<Key, Column> = {
  forwarded: {
    key: "forwarded",
    name: "Forwarded",
    say: "Forwarded",
    note: "How many times they passed a Spot on to someone else.",
    shown: String,
  },
  sentBack: {
    key: "sentBack",
    name: "Sent back",
    say: "Sent back",
    note: "How many times they sent a Spot back to whoever sent it, with a reason.",
    shown: String,
  },
  done: {
    key: "done",
    name: "Done",
    say: "Done",
    note: "How many Spots they finished, by an agent or by hand.",
    shown: String,
  },
  promptsPerSpot: {
    key: "promptsPerSpot",
    name: "Prompts/",
    dot: true,
    say: "Prompts per Spot",
    note: "Over the Spots their agent ran, how many prompts it was given for one, the first included: the mean.",
    shown: prompts,
  },
  tokensPerSpot: {
    key: "tokensPerSpot",
    name: "Tokens/",
    dot: true,
    say: "Tokens per Spot",
    note: "Over the Spots their agent ran and counted tokens for, what it read and wrote for one: the median.",
    shown: tokens,
  },
  cameBack: {
    key: "cameBack",
    name: "Came back",
    say: "Came back",
    note: "Of the Spots they sent, how many were sent back at least once.",
    shown: String,
  },
  promptChanged: {
    key: "promptChanged",
    name: "Prompt changed",
    say: "Prompt changed",
    note: "Of the Spots they sent, how many ran with a prompt the receiver had changed.",
    shown: String,
  },
};

type Group = {
  /** The words before the dot and after it. */
  pre: string;
  post: string;
  /** The head in words, its title and label. */
  say: string;
  columns: Column[];
};

/** The three boxes, in order. */
export const GROUPS: Group[] = [
  {
    pre: "",
    post: "handled",
    say: "Spots handled",
    columns: [COLUMNS.forwarded, COLUMNS.sentBack, COLUMNS.done],
  },
  {
    pre: "For each",
    post: "ran",
    say: "For each Spot ran",
    columns: [COLUMNS.promptsPerSpot, COLUMNS.tokensPerSpot],
  },
  {
    pre: "Sent",
    post: "",
    say: "Of the Spots sent",
    columns: [COLUMNS.cameBack, COLUMNS.promptChanged],
  },
];

/** Nothing happened in the period: no number above zero, and no words. */
export const nothing = (numbers: Numbers): boolean =>
  numbers.words.length === 0 && numbers.people.every((one) => one.handled === 0 && one.sent === 0);

/** Me first, as "You"; then the others by name. */
export function rowsOf(numbers: Numbers): (PersonMeasures & { mine: boolean })[] {
  const mine = numbers.people.filter((one) => one.id === numbers.me);
  const others = numbers.people
    .filter((one) => one.id !== numbers.me)
    .sort((a, b) => a.name.localeCompare(b.name, "en"));
  return [
    ...mine.map((one) => ({ ...one, name: called(one, numbers.me), mine: true })),
    ...others.map((one) => ({ ...one, mine: false })),
  ];
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The orange dot in the line of the words. */
const Dot = () => <i className="dot" aria-hidden="true" />;

type CellProps = {
  who: string;
  column: Column;
  value: number | null;
  /** The column's largest number: the bar's whole length. */
  top: number;
  mine: boolean;
};

/**
 * One cell (form B1): the number, right-aligned in its slot, then its bar, the number over the
 * column's largest, in one colour. 0 has no bar; a mean or median with nothing under it reads "-"
 * with no bar.
 */
export function Cell({ who, column, value, top, mine }: CellProps) {
  const shown = value === null ? "-" : column.shown(value);
  const bare = value === null || value === 0 || top <= 0;
  const width = bare ? "0%" : `${Math.min(100, (value / top) * 100)}%`;
  const classes = ["cell", mine && "me", bare && "z"].filter(Boolean).join(" ");
  return (
    <td className={classes} title={`${who} · ${column.say}: ${value === null ? "none" : shown}`}>
      <span className="in">
        <span className="v">{shown}</span>
        <span className="t">
          <i style={{ width }} />
        </span>
      </span>
    </td>
  );
}

function Measures({ group, rows }: { group: Group; rows: ReturnType<typeof rowsOf> }) {
  const people = usePeople();
  const tops = group.columns.map((column) =>
    Math.max(0, ...rows.map((row) => row[column.key] ?? 0)),
  );
  return (
    <section
      className={`metrics-box measures n${group.columns.length}`}
      aria-label={group.say}
      data-group={group.say}
    >
      <h2 className="lbl" title={group.say} aria-label={group.say}>
        {group.pre && <span>{group.pre}</span>}
        <Dot />
        {group.post && <span>{group.post}</span>}
      </h2>
      {/* Its rows scroll by themselves, under the columns' names, where the screen is as tall as
          the window and they do not fit (unit S37). */}
      <div className="rows">
        <table>
          <colgroup>
            <col className="who-col" />
            {group.columns.map((column) => (
              <col key={column.key} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <td />
              {group.columns.map((column) => (
                <th
                  key={column.key}
                  scope="col"
                  title={`${column.say}: ${column.note}`}
                  aria-label={column.say}
                >
                  {column.name}
                  {column.dot && <Dot />}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const person = people.find((one) => one.id === row.id);
              return (
                <tr key={row.id} className={row.mine ? "me" : undefined}>
                  <th scope="row" className="person" title={row.name}>
                    {person ? <Face avatar={person.avatar} /> : <span className="face" />}
                    <span className="name">{row.name}</span>
                  </th>
                  {group.columns.map((column, at) => (
                    <Cell
                      key={column.key}
                      who={row.name}
                      column={column}
                      value={row[column.key]}
                      top={tops[at] ?? 0}
                      mine={row.mine}
                    />
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function You({ mine, period }: { mine: PersonMeasures | undefined; period: Period }) {
  const me = useDesk((desk) => desk.state?.me ?? null);
  const span = SPAN[period];
  const n = mine ?? {
    handled: 0,
    done: 0,
    sentBack: 0,
    forwarded: 0,
    sent: 0,
    tokensSpent: 0,
  };
  const numbers = [
    {
      key: "handled",
      value: String(n.handled),
      dot: true,
      label: "handled",
      title: `You handled ${spots(n.handled)} ${span}: ${n.done} done, ${n.sentBack} sent back, ${n.forwarded} forwarded`,
    },
    {
      key: "sent",
      value: String(n.sent),
      dot: true,
      label: "sent",
      title: `You sent ${spots(n.sent)} to others ${span}`,
    },
    {
      key: "tokens",
      value: tokens(n.tokensSpent),
      dot: false,
      label: "Tokens spent",
      title: `Your agents read and wrote ${tokens(n.tokensSpent)} tokens ${span}`,
    },
  ];
  return (
    <section className="metrics-box metrics-you" aria-label="You">
      <span className="you-who">
        {me ? <Face avatar={me.avatar} /> : <span className="face" />}
        <span className="you-name">You</span>
      </span>
      <span className="you-numbers">
        {numbers.map((one) => (
          <span key={one.key} className="big" title={one.title} data-number={one.key}>
            <span className="value">{one.value}</span>
            <span className="says">
              {one.dot && <Dot />}
              {one.label}
            </span>
          </span>
        ))}
      </span>
    </section>
  );
}

export function Metrics() {
  const period = useDesk((desk) => desk.period);
  const choose = useDesk((desk) => desk.choosePeriod);
  const tasks = useDesk((desk) => desk.tasks);
  const runs = useDesk((desk) => desk.runs);
  const [numbers, setNumbers] = useState<Numbers | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Read again when the period changes, and whenever a Spot or a run changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: tasks and runs are the reason to read.
  useEffect(() => {
    let live = true;
    api.metrics(period).then(
      (answer) => {
        if (!live) return;
        setNumbers(answer);
        setError(null);
      },
      (e) => {
        if (live) setError(message(e));
      },
    );
    return () => {
      live = false;
    };
  }, [period, tasks, runs]);

  // The last answer stays until the next one comes, its titles in the words of its own period.
  const shown = numbers;
  const rows = shown ? rowsOf(shown) : [];

  return (
    <div className="page metrics">
      <Bar name="Prompt metrics" description={ABOUT}>
        <fieldset className="periods" aria-label="Period">
          {PERIODS.map((one) => (
            <button
              key={one.id}
              type="button"
              className={one.id === period ? "period on" : "period"}
              aria-pressed={one.id === period}
              onClick={() => choose(one.id)}
            >
              {one.name}
            </button>
          ))}
        </fieldset>
      </Bar>
      {error && <Slip>{error}</Slip>}
      {shown && nothing(shown) && <p className="metrics-none">{NOTHING}</p>}
      {shown && !nothing(shown) && (
        <>
          <You mine={shown.people.find((one) => one.id === shown.me)} period={shown.period} />
          <div className="metrics-measures">
            {GROUPS.map((group) => (
              <Measures key={group.say} group={group} rows={rows} />
            ))}
          </div>
          <Words words={shown.words} span={SPAN[shown.period]} />
        </>
      )}
    </div>
  );
}
