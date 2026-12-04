import type { Person, Task } from "@spot/core";
import { SpotForward } from "../icons/index.tsx";
import { useDesk } from "../store.ts";
import { Face } from "./Face.tsx";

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

/** The people on the hub, as the desk knows them. */
export const usePeople = (): Person[] => useDesk((desk) => desk.state?.people ?? nobody);

/** "Passed on by Priya, Bob": the names of those in `via`, in order. */
export function passedBy(via: string[], people: Person[]): string {
  const name = (id: string) => people.find((person) => person.id === id)?.name ?? "someone";
  return `Passed on by ${via.map(name).join(", ")}`;
}

/**
 * The small forward arrow on a card (the spot-forward icon, unit S21), saying who passed the task
 * on; nothing when nobody did.
 */
export function Passed({ via }: { via: string[] }) {
  const people = usePeople();
  if (via.length === 0) return null;
  const words = passedBy(via, people);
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
