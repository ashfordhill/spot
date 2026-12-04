import type { Person, Task } from "@spot/core";

/*
 * What the desk knows of the hub, kept in memory (design section 6): its people and every task I
 * sent or received. Loaded when the event stream connects, then kept current from its events and
 * from the answers to my own moves. A task I passed on is let go: it is no longer mine to read.
 */

const byCreated = (a: Task, b: Task) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;

export class Mirror {
  connected = false;
  private readonly peopleById = new Map<string, Person>();
  private readonly tasksById = new Map<string, Task>();

  /** Everyone on the hub, in joining order. */
  people(): Person[] {
    return [...this.peopleById.values()];
  }

  person(id: string): Person | null {
    return this.peopleById.get(id) ?? null;
  }

  task(id: string): Task | null {
    return this.tasksById.get(id) ?? null;
  }

  /** Every task I sent or received, newest first. */
  tasks(): Task[] {
    return [...this.tasksById.values()].sort(byCreated).reverse();
  }

  /** Waiting tasks sent to me, oldest first. */
  inbox(me: string): Task[] {
    return [...this.tasksById.values()]
      .filter((task) => task.to === me && task.status === "waiting")
      .sort(byCreated);
  }

  /**
   * Tasks I sent someone else, except withdrawn ones, newest first. A task of my own (unit S19) is
   * in my inbox, not here.
   */
  sent(me: string): Task[] {
    return this.tasks().filter(
      (task) => task.from === me && task.to !== me && task.status !== "withdrawn",
    );
  }

  /** Puts everyone in place of the people known. */
  setPeople(people: Person[]): void {
    this.peopleById.clear();
    for (const person of people) this.peopleById.set(person.id, person);
  }

  putPerson(person: Person): void {
    this.peopleById.set(person.id, person);
  }

  /**
   * Keeps the task unless an older copy of it arrives late. Returns whether anything changed, so
   * the screens hear of each change once.
   */
  putTask(task: Task): boolean {
    const known = this.tasksById.get(task.id);
    if (known) {
      if (task.updatedAt < known.updatedAt) return false;
      if (JSON.stringify(known) === JSON.stringify(task)) return false;
    }
    this.tasksById.set(task.id, task);
    return true;
  }

  /** Lets a task go (I passed it on: it is no longer mine). Returns whether it was known. */
  dropTask(id: string): boolean {
    return this.tasksById.delete(id);
  }

  /** Lets go of every task but these (the hub's list when the link connects). */
  keepTasks(ids: Iterable<string>): void {
    const keep = new Set(ids);
    for (const id of [...this.tasksById.keys()]) if (!keep.has(id)) this.tasksById.delete(id);
  }
}
