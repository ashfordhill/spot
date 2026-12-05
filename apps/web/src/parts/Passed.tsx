import { called, type Person, type Task } from "@spot/core";
import { useMemo } from "react";
import { SpotForward } from "../icons/index.tsx";
import { useDesk } from "../store.ts";
import { Face, you } from "./Face.tsx";

/*
 * Passing a task on (unit S13): who may get it, and who it went through. The receiver of a waiting
 * task may hand it to anyone on the hub but themselves and its sender; `via` lists those who passed
 * it on, oldest first.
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

/** "Passed on by Priya, Bob": the names of those in `via`, in order; me as "you". */
export function passedBy(via: string[], people: Person[], me?: string | null): string {
  const name = (id: string) =>
    called(
      people.find((person) => person.id === id),
      me,
      true,
    ) || "someone";
  return `Passed on by ${via.map(name).join(", ")}`;
}

/**
 * The small forward arrow on a card (the spot-forward icon, unit S21), saying who passed the task
 * on; nothing when nobody did.
 */
export function Passed({ via }: { via: string[] }) {
  const people = usePeople();
  const me = useDesk((desk) => desk.state?.me?.id);
  if (via.length === 0) return null;
  const words = passedBy(via, people, me);
  return (
    <span className="passed" role="img" title={words} aria-label={words}>
      <SpotForward className="i" />
    </span>
  );
}

/**
 * In the box, after the person: the spot-forward icon, "via" and the small faces of those it went
 * through, in order.
 */
export function Via({ via }: { via: string[] }) {
  const people = usePeople();
  if (via.length === 0) return null;
  return (
    <span className="via">
      <SpotForward className="i" />
      <span className="from">via</span>
      <span className="ones">
        {via.map((id, at) => {
          const person = people.find((p) => p.id === id);
          return (
            <span
              // The same person may pass it on twice: their place in the order keys it.
              // biome-ignore lint/suspicious/noArrayIndexKey: the order is the point.
              key={`${id}-${at}`}
              className="one"
              role="img"
              title={person?.name ?? "someone"}
              aria-label={person?.name ?? "someone"}
            >
              {person && <Face avatar={person.avatar} mini />}
            </span>
          );
        })}
      </span>
    </span>
  );
}
