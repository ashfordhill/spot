import type { DeskEventName, DeskState, Person, Task } from "@spot/core";
import { create } from "zustand";
import { api, listen } from "./api.ts";

/*
 * What the screens know: the desk's state (me, the hub, people, signals) and the two boxes, kept
 * current from the desk's event stream.
 */

export type Desk = {
  /** Null until the desk has answered once. */
  state: DeskState | null;
  /** Waiting tasks sent to me, oldest first. */
  inbox: Task[];
  /** Tasks I sent, except withdrawn ones, newest first. */
  sent: Task[];
  /** When each task heard of was last updated, so that an older copy arriving late is let go. */
  seen: Record<string, string>;
  /** Reads the state, and the boxes when joined. */
  load: () => Promise<void>;
  /** Applies one event of the stream. */
  take: (event: DeskEventName, data: unknown) => void;
  setState: (state: DeskState) => void;
  putTask: (task: Task) => void;
};

const byCreated = (a: Task, b: Task) =>
  a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;

/** `list` without the task, and with it again when `keep` says so, ordered by when it was made. */
function place(list: Task[], task: Task, keep: boolean, newestFirst: boolean): Task[] {
  const rest = list.filter((t) => t.id !== task.id);
  if (!keep) return rest.length === list.length ? list : rest;
  const sorted = [...rest, task].sort(byCreated);
  return newestFirst ? sorted.reverse() : sorted;
}

const seenIn = (lists: Task[][]): Record<string, string> =>
  Object.fromEntries(lists.flat().map((task) => [task.id, task.updatedAt]));

export const useDesk = create<Desk>((set, get) => ({
  state: null,
  inbox: [],
  sent: [],
  seen: {},

  async load() {
    const state = await api.state();
    if (!state.me) {
      set({ state, inbox: [], sent: [], seen: {} });
      return;
    }
    const [inbox, sent] = await Promise.all([api.inbox(), api.sent()]);
    set((desk) => ({ state, inbox, sent, seen: { ...desk.seen, ...seenIn([inbox, sent]) } }));
  },

  take(event, data) {
    if (event === "state") get().setState(data as DeskState);
    else if (event === "task") get().putTask(data as Task);
  },

  setState(state) {
    const was = get().state;
    set({ state });
    // Joined just now (here or in another window): the boxes can be read.
    if (state.me && !was?.me) void get().load();
  },

  putTask(task) {
    const me = get().state?.me?.id;
    const seen = get().seen[task.id];
    if (!me || (seen && task.updatedAt < seen)) return;
    set((desk) => ({
      inbox: place(desk.inbox, task, task.to === me && task.status === "waiting", false),
      sent: place(desk.sent, task, task.from === me && task.status !== "withdrawn", true),
      seen: { ...desk.seen, [task.id]: task.updatedAt },
    }));
  },
}));

/** Opens the event stream and keeps the store current. Returns a function that stops it. */
export function follow(): () => void {
  const desk = useDesk.getState();
  return listen(
    (event, data) => desk.take(event, data),
    () => void desk.load().catch(() => {}),
  );
}

/** A person by id, from the people the desk knows. */
export function usePerson(id: string): Person | null {
  return useDesk((desk) => desk.state?.people.find((person) => person.id === id) ?? null);
}
