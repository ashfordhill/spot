import { type Person, type Task, taskWay, type Way } from "@spot/core";
import { useMemo } from "react";
import { SpotForward } from "../icons/index.tsx";
import { useDesk } from "../store.ts";
import { you } from "./Face.tsx";
import type { ShownWay } from "./Lanes.tsx";

/*
 * Passing a task on (unit S13): who may get it, and who it went through. The receiver of a waiting
 * task may hand it to anyone on the hub but themselves and its sender; `via` lists those who passed
 * it on, oldest first. Since unit S40 the way it went is drawn in faces and two marks, no words
 * (`WayFaces` in Lanes.tsx; `useWay` here), wherever the app says a Spot was passed on.
 */

const nobody: Person[] = [];

/** Everyone on the hub who may get the task from me: not me, not its sender; the desk's order. */
export function passTargets(task: Task, me: string | null | undefined, people: Person[]): Person[] {
  if (!me) return [];
  return people.filter((person) => person.id !== me && person.id !== task.from);
}

/**
 * The people on the hub, as the desk knows them and as a screen names them: me as "You" (unit S37,
 * `you`).
 */
export function usePeople(): Person[] {
  const people = useDesk((desk) => desk.state?.people ?? nobody);
  const me = useDesk((desk) => desk.state?.me?.id);
  return useMemo(() => people.map((person) => you(person, me) ?? person), [people, me]);
}

/**
 * The way a Spot was passed on, as a screen draws it (unit S40): its faces, me as "You" with my
 * face, and the whole way in words ("Mo sent it to Priya. Priya passed it to you."). Null for a
 * Spot nobody passed on. `given` makes the way of something else than a task (a record of mine:
 * `recordWay` in @spot/core); left out, the task's own way is drawn (`taskWay`).
 */
export function useWay(
  task: Pick<Task, "from" | "to" | "via"> | null,
  given?: (me: string, name: (id: string) => string) => Way | null,
): ShownWay | null {
  const people = usePeople();
  const me = useDesk((desk) => desk.state?.me?.id) ?? "";
  if (!task && !given) return null;
  const name = (id: string) => people.find((person) => person.id === id)?.name ?? "";
  const way = given ? given(me, name) : task ? taskWay(task, me, name) : null;
  if (!way) return null;
  return {
    people: way.faces.map((id) => people.find((person) => person.id === id) ?? null),
    words: way.words,
  };
}

/**
 * The small forward arrow (the spot-forward icon, unit S21) where a card has room for one mark
 * only: its title and label are the whole way in words (unit S40); nothing when nobody passed the
 * Spot on.
 */
export function Passed({ task }: { task: Pick<Task, "from" | "to" | "via"> }) {
  const way = useWay(task);
  if (!way) return null;
  return (
    <span className="passed" role="img" title={way.words} aria-label={way.words}>
      <SpotForward className="i" />
    </span>
  );
}
