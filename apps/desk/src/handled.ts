import type { Handled, Task } from "@spot/core";

/*
 * What I did with a task that is no longer mine to run (units S16 and S19): the desk's own record
 * of a send-back, a pass, or a task I finished by hand, kept in `desk.db` so the task stays on my
 * Dashboard. The hub keeps no such thing for me: once passed on, a task is not mine to read; and a
 * task done by hand has no run.
 */

/**
 * The record of my send-back, pass or finishing by hand, from the hub's answer to it: the last
 * `rejected`, `passed` or by-hand `done` event, if it is mine. Null when there is nothing to keep:
 * the task holds none of them, or it is a task of my own passed on (it is an ordinary task from
 * me now, on my Sent board).
 */
export function handledOf(task: Task, me: string): Handled | null {
  const event = task.events.findLast(
    (event) =>
      event.by === me &&
      (event.kind === "rejected" || event.kind === "passed" || event.kind === "done"),
  );
  if (!event) return null;
  const base = { taskId: task.id, title: task.title, from: task.from, via: [], at: event.at };
  if (event.kind === "done") {
    // A run's ending is not kept here: only a task finished by hand, which has no run.
    if (!task.result?.byHand) return null;
    return {
      ...base,
      what: "by-hand",
      to: null,
      reason: null,
      summary: task.result.summary,
      artifact: task.result.proofs[0] ?? null,
    };
  }
  if (event.kind === "passed") {
    if (task.from === me) return null;
    // Who passed it on before it reached me (unit S31: In's words for the way it went): `via` up
    // to my own pass, the last time I am in it.
    const mine = task.via.lastIndexOf(me);
    return {
      ...base,
      via: mine < 0 ? task.via : task.via.slice(0, mine),
      what: "forwarded",
      to: event.text,
      reason: null,
      summary: null,
      artifact: null,
    };
  }
  return {
    ...base,
    what: "sent-back",
    to: null,
    reason: event.text,
    summary: null,
    artifact: null,
  };
}

/** Is the task live with me again: back in my inbox (revised and sent again, or passed back)? */
export const backWithMe = (task: Task, me: string): boolean =>
  task.to === me && task.status === "waiting";
