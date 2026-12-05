import {
  binOf,
  laneChoice,
  laneCount,
  laneFaces,
  laneShown,
  type Person,
  sentLanes,
  sentTile,
  sentWay,
  sentWords,
  type Task,
} from "@spot/core";
import { useMemo, useState } from "react";
import { Bar } from "../parts/Bar.tsx";
import { Chip } from "../parts/Chip.tsx";
import { you } from "../parts/Face.tsx";
import { Lanes, type Shown, type ShownLane } from "../parts/Lanes.tsx";
import { usePeople } from "../parts/Passed.tsx";
import { Tile } from "../parts/StateTile.tsx";
import { useView, ViewSwitch } from "../parts/ViewSwitch.tsx";
import { useDesk } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";
import { BinBox, BinButton } from "./Bin.tsx";
import { type RowFace, Whose } from "./Whose.tsx";

/*
 * Out (design section 8; unit S31, once "Sent"): what I asked of others, in three lanes always
 * shown:
 *   "Waiting":   the person I sent it to has it, not finished. Its head has the hourglass. Started,
 *                whatever its run does (running, stopped, failed, waiting for its maker's look,
 *                returned for changes): the chip "In progress" (unit S38; the Running tile before,
 *                so named); not started, none. Nothing else: no clock, no stop, no failure.
 *   "Forwarded": its receiver passed it on and it is not finished: the Forwarded tile, the title,
 *                and the way in three faces, me → the first receiver ⤳ the one who has it now; the
 *                way in words is their title and label ("You sent it to Bob. Bob passed it to Mo.
 *                Mo passed it to Priya.").
 *   "Done":      done only, newest first by when each ended.
 * Work that came for my review and a task sent back to me need me: they are on In ("To review",
 * "Sent back to you"), not here. A task someone sent me that I passed on is on no lane here: it is
 * In's record. The bar has, after its title, the bin (unit S30: the tasks I withdrew, in no lane;
 * each can be restored from it, unit S36), and at the right the view switch; "Send a Spot" is at
 * the head of the menu. A card opens the task to look at it (withdraw while it waits).
 * Each lane may be filtered by teammate (unit S34): a row of faces between its head and its cards
 * (`Whose`), each lane by itself; the choice is the store's (`outChosen`), so it holds on every
 * screen until a reload, and goes back to "All" when its person's last card leaves the lane.
 */

// The lanes and a card's tile are @spot/core's (places.ts): the examples' test reads the same rules
// (unit S23).
export { sentLanes } from "@spot/core";

export function Sent() {
  const sent = useDesk((desk) => desk.sent);
  const tasks = useDesk((desk) => desk.tasks);
  const me = useDesk((desk) => desk.state?.me?.id ?? "");
  // As a screen names them: me as "You" (unit S37).
  const people = usePeople();
  const [view, setView] = useView("sent");
  // The task whose box is open, and where it was opened: a lane or the bin.
  const [open, setOpen] = useState<{ id: string; from: "lane" | "bin" } | null>(null);
  const [binOpen, setBinOpen] = useState(false);
  const outChosen = useDesk((desk) => desk.outChosen);
  const chooseOut = useDesk((desk) => desk.chooseOut);
  const person = (id: string): Person | null => people?.find((p) => p.id === id) ?? null;
  const name = (id: string) => person(id)?.name ?? "";
  const lanes = sentLanes(sent);
  const bin = useMemo(() => binOf(Object.values(tasks), me), [tasks, me]);
  // A task that leaves its lane (come back to me for review, sent back, withdrawn) closes its box.
  const opened =
    open === null
      ? null
      : open.from === "bin"
        ? (bin.find((item) => item.task.id === open.id)?.task ?? null)
        : (lanes.flatMap((lane) => lane.items).find((t) => t.id === open.id) ?? null);

  const shownOf = (task: Task): Shown => {
    const passed = task.via.length > 0 && task.status !== "done";
    const way = passed ? sentWay(task, me, name) : null;
    const words = sentWords(task);
    return {
      id: task.id,
      title: task.title,
      tile: <Tile kind={sentTile(task)} />,
      chips: words && <Chip>{words}</Chip>,
      person: person(task.to),
      way: way && {
        people: [you(person(way.faces[0]), me), person(way.faces[1]), person(way.faces[2])],
        words: way.words,
      },
      over: task.status === "done",
      open: () => setOpen({ id: task.id, from: "lane" }),
    };
  };
  // Each lane with its row of faces, when it has one, and the cards of the one chosen (unit S34).
  const shown = lanes.map((lane): ShownLane => {
    const chosen = laneChoice(lane.items, outChosen[lane.name]);
    const items = laneShown(lane.items, chosen).map(shownOf);
    const faces = laneFaces(lane.items, name).flatMap(({ id, count }): RowFace[] => {
      const who = person(id);
      return who ? [{ person: who, count }] : [];
    });
    return {
      name: lane.name,
      items,
      count: laneCount(items.length, lane.items.length, chosen !== null),
      row: faces.length > 0 && (
        <Whose
          lane={lane.name}
          faces={faces}
          total={lane.items.length}
          chosen={chosen}
          onChoose={(id) => chooseOut(lane.name, id)}
        />
      ),
    };
  });

  return (
    <div className="page board">
      <Bar
        name="Out"
        description="What you asked of others."
        badge={<BinButton count={bin.length} onOpen={() => setBinOpen(true)} />}
      >
        <ViewSwitch view={view} onChange={setView} />
      </Bar>
      <Lanes lanes={shown} view={view} />
      {binOpen && (
        <BinBox
          items={bin}
          onOpen={(id) => setOpen({ id, from: "bin" })}
          onClose={() => setBinOpen(false)}
        />
      )}
      {opened && (
        <TaskBox
          key={`${opened.id}-${opened.status}`}
          use="look"
          task={opened}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}
