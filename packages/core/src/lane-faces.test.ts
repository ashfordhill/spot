import { describe, expect, it } from "vitest";
import {
  allWords,
  faceWords,
  keepChoices,
  laneChoice,
  laneCount,
  laneFaces,
  laneShown,
  outFaceOf,
  sentLanes,
} from "./places.ts";
import type { Task } from "./schemas.ts";

/*
 * Out's row of faces (unit S34): whose face stands for a card in each lane, the order of the faces,
 * the choice as it stands, the cards shown, the count's words, the titles, and each lane's choice
 * let go when its person's last card leaves.
 */

const ME = "me";
const NAMES: Record<string, string> = {
  bob: "Bob",
  mo: "Mo",
  priya: "Priya",
  cleo: "Cleo",
  ana: "ana",
};
const name = (id: string) => NAMES[id] ?? "";

let made = 0;
const at = (minute: number) => new Date(Date.UTC(2026, 11, 4, 9, minute)).toISOString();
const sent = (to: string, more: Partial<Task> = {}): Task => {
  made += 1;
  return {
    id: `t-${made}`,
    from: ME,
    to,
    title: `Spot ${made}`,
    prompt: "",
    done: { text: "It is done.", proofs: [] },
    files: [],
    status: "waiting",
    needs: null,
    runPrompt: null,
    result: null,
    costUsd: null,
    events: [{ at: at(made), by: ME, kind: "sent", text: "" }],
    via: [],
    review: false,
    createdAt: at(made),
    updatedAt: at(made),
    ...more,
  };
};
const doneBy = (to: string, more: Partial<Task> = {}) =>
  sent(to, {
    status: "done",
    result: {
      summary: "Done.",
      proofs: [],
      costUsd: null,
      model: null,
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      agent: "",
      startedAt: at(made),
      endedAt: at(made),
      note: "",
      inputs: [],
      inputsCut: false,
      byHand: false,
    },
    ...more,
  });

const ids = (faces: { id: string; count: number }[]) => faces.map((face) => [face.id, face.count]);

describe("whose face stands for a card (unit S34)", () => {
  it("is the one who has it now: in Waiting the one it was sent to, or whoever it was passed on to (unit S40); in Done the one who did it", () => {
    const waiting = sent("bob", { status: "running" });
    const forwarded = sent("mo", { via: ["bob"] });
    const done = doneBy("priya");
    const lanes = sentLanes([waiting, forwarded, done]);
    expect(lanes.map((lane) => [lane.name, lane.items.map(outFaceOf)])).toEqual([
      ["Waiting", ["bob", "mo"]],
      ["Done", ["priya"]],
    ]);
    // In Waiting's row, the Spot Bob passed on counts under Mo, who has it now, not under Bob.
    const names: Record<string, string> = { bob: "Bob", mo: "Mo" };
    const waitingLane = lanes[0]?.items ?? [];
    expect(laneFaces(waitingLane, (id) => names[id] ?? "")).toEqual([
      { id: "bob", count: 1 },
      { id: "mo", count: 1 },
    ]);
    expect(laneShown(waitingLane, "mo").map((task) => task.via)).toEqual([["bob"]]);
  });

  it("is the face the card shows: a Spot passed on, then done, is the one who did it", () => {
    expect(outFaceOf(doneBy("mo", { via: ["bob"] }))).toBe("mo");
  });
});

describe("the faces of a lane's row (unit S34)", () => {
  it("are one for each person with a card, most cards first, then by name", () => {
    const items = [
      sent("priya"),
      sent("bob"),
      sent("mo"),
      sent("bob"),
      sent("cleo"),
      sent("priya"),
      sent("bob"),
      sent("ana"),
    ];
    expect(ids(laneFaces(items, name))).toEqual([
      ["bob", 3],
      ["priya", 2],
      // One each, by name, whatever the case of the first letter.
      ["ana", 1],
      ["cleo", 1],
      ["mo", 1],
    ]);
  });

  it("are none for a lane whose cards are all one person's, or that has none", () => {
    expect(laneFaces([], name)).toEqual([]);
    expect(laneFaces([sent("bob")], name)).toEqual([]);
    expect(laneFaces([sent("bob"), sent("bob"), sent("bob")], name)).toEqual([]);
    expect(ids(laneFaces([sent("bob"), sent("mo")], name))).toEqual([
      ["bob", 1],
      ["mo", 1],
    ]);
  });

  it("keep one order when two have no name to tell them apart", () => {
    const items = [sent("x2"), sent("x1"), sent("x3")];
    expect(ids(laneFaces(items, () => ""))).toEqual([
      ["x1", 1],
      ["x2", 1],
      ["x3", 1],
    ]);
  });
});

describe("choosing a face (unit S34)", () => {
  const items = [sent("bob"), sent("mo"), sent("bob"), sent("priya"), sent("bob")];

  it("shows that person's cards alone, in the lane's order; All shows every one", () => {
    expect(laneShown(items, "bob").map((task) => task.id)).toEqual(
      [items[0], items[2], items[4]].map((task) => task?.id),
    );
    expect(laneShown(items, "mo")).toEqual([items[1]]);
    expect(laneShown(items, null)).toEqual(items);
  });

  it("holds while the person has a card in a lane that has a row; else it is All", () => {
    expect(laneChoice(items, "mo")).toBe("mo");
    expect(laneChoice(items, null)).toBeNull();
    expect(laneChoice(items, undefined)).toBeNull();
    // Nobody with a card here.
    expect(laneChoice(items, "cleo")).toBeNull();
    // Every card is the person's: the lane has no row.
    expect(laneChoice([sent("bob"), sent("bob")], "bob")).toBeNull();
    expect(laneChoice([], "bob")).toBeNull();
  });

  it("says how many are shown of how many, and the number alone at All", () => {
    expect(laneCount(2, 7, true)).toBe("2 of 7");
    expect(laneCount(1, 2, true)).toBe("1 of 2");
    expect(laneCount(7, 7, false)).toBe("7");
    expect(laneCount(0, 0, false)).toBe("0");
  });

  it("names each face and how many are theirs, and All everyone's (titles and labels)", () => {
    expect(faceWords("Bob", 3)).toBe("Bob: 3 Spots");
    expect(faceWords("Mo", 1)).toBe("Mo: 1 Spot");
    expect(allWords(7)).toBe("Everyone: 7 Spots");
    expect(allWords(1)).toBe("Everyone: 1 Spot");
  });
});

describe("each lane's choice after the lanes change (unit S34)", () => {
  it("keeps each lane's choice by itself while its person has a card there", () => {
    const lanes = sentLanes([
      sent("bob"),
      sent("mo"),
      sent("priya", { via: ["bob"] }),
      sent("cleo", { via: ["bob"] }),
      doneBy("bob"),
      doneBy("priya"),
    ]);
    const chosen = { Waiting: "cleo", Done: "bob" };
    expect(keepChoices(chosen, lanes)).toBe(chosen);
  });

  it("lets a lane go back to All when its person's last card leaves it, and leaves the others", () => {
    const moWaits = sent("mo");
    const before = [sent("bob"), moWaits, doneBy("bob"), doneBy("priya")];
    const chosen = { Waiting: "mo", Done: "priya" };
    expect(keepChoices(chosen, sentLanes(before))).toBe(chosen);
    // Mo's last card in Waiting is done now: in Done, not Waiting.
    const after = [
      before[0] as Task,
      doneBy("mo", { id: moWaits.id }),
      before[2] as Task,
      before[3] as Task,
    ];
    expect(keepChoices(chosen, sentLanes(after))).toEqual({ Done: "priya" });
    // Withdrawn: gone from every lane (the bin), as sent back and in review are (In's).
    expect(keepChoices({ Waiting: "mo" }, sentLanes([before[0] as Task]))).toEqual({});
  });

  it("lets a lane go back to All when its row goes: every card left is one person's", () => {
    const lanes = sentLanes([sent("bob"), sent("bob")]);
    expect(keepChoices({ Waiting: "bob" }, lanes)).toEqual({});
  });
});
