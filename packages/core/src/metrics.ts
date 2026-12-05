import { z } from "zod";
import { laterPrompts } from "./receipt.ts";
import type { Person, Task, TaskEvent } from "./schemas.ts";
import { usedWords } from "./words.ts";

/*
 * Prompt metrics (unit S35): for a period, every person's numbers, and to the person who asks,
 * their own most used words. The hub counts (it holds every Spot between its people); a desk knows
 * only its own Spots and cannot. docs/rules.md, "Prompt metrics", says each measure in words.
 *
 * The answer holds people's names and ids, counts, means and medians, and the asker's own words
 * and short phrases with a count each: no prompt, title, Definition of Done, reason or summary,
 * whole or in part. Everyone on a hub may read everyone's numbers, their own included; a person's
 * words go to that person alone.
 *
 * A withdrawn Spot counts nowhere. A Spot to oneself counts for what its person did (done, tokens,
 * prompts) and in nothing about sending.
 *
 * For a person, over the Spots they finished in the period (by when each was done: the move that
 * made it done, a "done", or a "signed-off" for work that was under review):
 *   done            how many, by an agent or by hand.
 *   tokensSpent     over those an agent ran and reported tokens for, tokens in and out, added up.
 *   promptsPerSpot  over those an agent ran, the mean number of prompts the receiver gave the
 *                   agent: the prompt as run and every prompt after it (`laterPrompts`), as the
 *                   receipt counts them. Null when none ran.
 *   tokensPerSpot   over those an agent ran and reported tokens for, the median of tokens in and
 *                   out together. Null when there is none.
 * For a person as a sender, over the Spots they sent to someone else in the period (by when each
 * was sent; a Spot of their own they passed on was sent when they passed it):
 *   sent            how many.
 *   cameBack        how many of them were sent back at least once.
 *   promptChanged   how many of them were started, the last time, with a prompt as run that is
 *                   not the prompt as sent (space at the ends does not count).
 * For a person as one who hands a Spot on or back, in the period:
 *   forwarded       how many times they passed a Spot on to someone else (a pass of a Spot of
 *                   their own is a sending, not a forwarding).
 *   sentBack        how many times they sent a Spot back to whoever sent it.
 * And one sum:
 *   handled         forwarded, sentBack and done together.
 */

export const Period = z.enum(["7d", "30d", "all"]);
export type Period = z.infer<typeof Period>;

/** The days each period reaches back; null: all the time Spot has counted. */
export const PERIOD_DAYS: Record<Period, number | null> = { "7d": 7, "30d": 30, all: null };

/** `GET /metrics?period=…` on the hub, `GET /api/metrics?period=…` on the desk; 30 days at first. */
export const MetricsQuery = z.object({ period: Period.default("30d") });
export type MetricsQuery = z.infer<typeof MetricsQuery>;

const id = z.string().min(1);
const count = z.number().int().nonnegative();

/** One person's numbers for the period. */
export const PersonMeasures = z.object({
  id,
  name: z.string(),
  handled: count,
  forwarded: count,
  sentBack: count,
  done: count,
  tokensSpent: count,
  promptsPerSpot: z.number().nonnegative().nullable(),
  tokensPerSpot: z.number().nonnegative().nullable(),
  sent: count,
  cameBack: count,
  promptChanged: count,
});
export type PersonMeasures = z.infer<typeof PersonMeasures>;

export const UsedWordShape = z.object({ text: z.string().min(1), count: count });

/** The answer: the period, every person on the hub in the hub's order, and the asker's words. */
export const Metrics = z.object({
  period: Period,
  /** Where the period begins (null: all time) and when it was counted. */
  since: z.string().nullable(),
  until: z.string(),
  /** Who asked: the words are theirs. */
  me: id,
  people: z.array(PersonMeasures),
  words: z.array(UsedWordShape),
});
export type Metrics = z.infer<typeof Metrics>;

const last = (events: readonly TaskEvent[], ...kinds: TaskEvent["kind"][]) =>
  events.findLast((event) => kinds.includes(event.kind));

/** When the Spot became done: the move that made it so. Null unless it is done. */
export function doneAt(task: Task): string | null {
  if (task.status !== "done") return null;
  return last(task.events, "done", "signed-off")?.at ?? task.updatedAt;
}

/** The first person the Spot was with: the one who passed it on first, else who has it now. */
export function firstReceiver(task: Task): string {
  return task.events.find((event) => event.kind === "passed")?.by ?? task.to;
}

/**
 * When the Spot was sent to someone else: when it was made, or, for a Spot of one's own passed on,
 * when its sender passed it. Null for a Spot that never left its sender.
 */
export function sentAt(task: Task): string | null {
  if (firstReceiver(task) !== task.from) return task.createdAt;
  return task.events.find((event) => event.kind === "passed" && event.by === task.from)?.at ?? null;
}

/** Was the Spot last started with a prompt as run that is not the prompt as sent? */
export function promptChanged(task: Task): boolean {
  const round = task.events.findLastIndex((event) =>
    ["sent", "revised", "passed"].includes(event.kind),
  );
  const started = task.events.slice(round + 1).some((event) => event.kind === "started");
  return started && task.runPrompt !== null && task.runPrompt.trim() !== task.prompt.trim();
}

/** Tokens in and out of the run that finished it, added up; null when the agent reported none. */
export function tokensOf(task: Task): number | null {
  const usage = task.result?.usage;
  if (!usage || task.result?.byHand) return null;
  if (usage.tokensIn === null && usage.tokensOut === null) return null;
  return (usage.tokensIn ?? 0) + (usage.tokensOut ?? 0);
}

/** The prompts the receiver gave the agent that finished it: the prompt as run and every one after. */
export function promptsOf(task: Task): number | null {
  if (!task.result || task.result.byHand) return null;
  return 1 + laterPrompts(task.result.inputs).length;
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[middle] ?? 0)
    : ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2;
}

export function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/** Where the period begins, counted back from `now`; null for all time. */
export function periodStart(period: Period, now: string): string | null {
  const days = PERIOD_DAYS[period];
  if (days === null) return null;
  return new Date(Date.parse(now) - days * 24 * 60 * 60 * 1000).toISOString();
}

/**
 * The prompts `personId` wrote in the period: the prompt as sent of every Spot they sent (a Spot to
 * oneself too), by when it was last written, and every prompt they gave their agent in a run after
 * its first. The prompt as run counts for nobody: it is the sender's text, perhaps changed by the
 * receiver, and the two cannot be told apart.
 */
export function promptsWrittenBy(
  tasks: readonly Task[],
  personId: string,
  within: (at: string) => boolean,
): string[] {
  const out: string[] = [];
  for (const task of tasks) {
    if (task.status === "withdrawn") continue;
    if (task.from === personId && task.prompt.trim() !== "") {
      const written = last(task.events, "sent", "revised")?.at ?? task.createdAt;
      if (within(written)) out.push(task.prompt);
    }
    for (const input of laterPrompts(task.result?.inputs ?? [])) {
      if (input.by === personId && input.text.trim() !== "" && within(input.at)) {
        out.push(input.text);
      }
    }
  }
  return out;
}

/**
 * Every person's numbers for the period and the asker's (`me`) own words, from every Spot on the
 * hub, counted at `now`.
 */
export function measure(
  tasks: readonly Task[],
  people: readonly Person[],
  me: string,
  period: Period,
  now: string,
): Metrics {
  const since = periodStart(period, now);
  const from = since === null ? Number.NEGATIVE_INFINITY : Date.parse(since);
  const within = (at: string | null): at is string => at !== null && Date.parse(at) >= from;
  const counted = tasks.filter((task) => task.status !== "withdrawn");

  const measures = people.map((person): PersonMeasures => {
    const finished = counted.filter((task) => task.to === person.id && within(doneAt(task)));
    const ran = finished.flatMap((task) => {
      const prompts = promptsOf(task);
      return prompts === null ? [] : [prompts];
    });
    const tokens = finished.flatMap((task) => {
      const spent = tokensOf(task);
      return spent === null ? [] : [spent];
    });
    const sent = counted.filter((task) => task.from === person.id && within(sentAt(task)));
    let forwarded = 0;
    let sentBack = 0;
    for (const task of counted) {
      for (const event of task.events) {
        if (event.by !== person.id || !within(event.at)) continue;
        if (event.kind === "passed" && event.by !== task.from) forwarded += 1;
        if (event.kind === "rejected") sentBack += 1;
      }
    }
    const done = finished.length;
    return {
      id: person.id,
      name: person.name,
      handled: forwarded + sentBack + done,
      forwarded,
      sentBack,
      done,
      tokensSpent: tokens.reduce((sum, value) => sum + value, 0),
      promptsPerSpot: mean(ran),
      tokensPerSpot: median(tokens),
      sent: sent.length,
      cameBack: sent.filter((task) => task.events.some((event) => event.kind === "rejected"))
        .length,
      promptChanged: sent.filter(promptChanged).length,
    };
  });

  return {
    period,
    since,
    until: now,
    me,
    people: measures,
    words: usedWords(promptsWrittenBy(counted, me, within)),
  };
}
