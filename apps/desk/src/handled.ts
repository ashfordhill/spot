import type { Handled, Task } from "@spot/core";

/*
 * What I did with a task that is no longer mine (unit S16): the desk's own record of a send-back
 * or a pass, kept in `desk.db` so the task stays on my Dashboard. The hub keeps no such thing for
 * me: once passed on, a task is not mine to read.
 */

/**
 * The record of my send-back or pass, from the hub's answer to it: the last `rejected` or `passed`
 * event, if it is mine. Null when the task holds neither (nothing to keep).
 */
export function handledOf(task: Task, me: string): Handled | null {
  const event = task.events.findLast(
    (event) => event.by === me && (event.kind === "rejected" || event.kind === "passed"),
  );
  if (!event) return null;
  const forwarded = event.kind === "passed";
  return {
    taskId: task.id,
    title: task.title,
    from: task.from,
    what: forwarded ? "forwarded" : "sent-back",
    to: forwarded ? event.text : null,
    reason: forwarded ? null : event.text,
    at: event.at,
  };
}

/** Is the task live with me again: back in my inbox (revised and sent again, or passed back)? */
export const backWithMe = (task: Task, me: string): boolean =>
  task.to === me && task.status === "waiting";
