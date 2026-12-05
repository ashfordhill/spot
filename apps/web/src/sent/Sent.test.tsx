import { type Task, TaskStatus } from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Inbox } from "../inbox/Inbox.tsx";
import { useDesk } from "../store.ts";
import {
  ash,
  bob,
  deskState,
  fakeDesk,
  lady,
  person,
  resetDesk,
  result,
  task,
} from "../testing.ts";
import { Sent, sentLanes } from "./Sent.tsx";

const mine = (title: string, more: Parameters<typeof task>[0] = {}) =>
  task({ from: ash.id, to: bob.id, title, ...more });

const rejected = (title: string, reason: string) =>
  mine(title, {
    status: "rejected",
    events: [{ at: "2026-12-02T10:05:00.000Z", by: bob.id, kind: "rejected", text: reason }],
  });

const titlesIn = (lane: HTMLElement) =>
  [...lane.querySelectorAll(".card .title")].map((title) => title.textContent);

/** A card, by its title: the frame round the button that opens it (unit S31). */
const cardOf = (title: string, where: HTMLElement = document.body) =>
  within(where).getByRole("button", { name: title }).closest(".card") as HTMLElement;

const ended = (minute: number) =>
  result({ endedAt: new Date(Date.UTC(2026, 11, 3, 12, minute)).toISOString() });

const mo = person("Mo");
const priya = person("Priya");

/** The task was started by its receiver: the hub's event, as it tells it. */
const startedEvent = {
  at: "2026-12-03T12:00:00.000Z",
  by: bob.id,
  kind: "started" as const,
  text: "",
};

describe("Out's lanes (unit S40: Waiting and Done; what needs me is on In)", () => {
  it("put each status in its lane: not started, started and passed on in Waiting; Done holds done alone", () => {
    // Newest first, as the store holds them.
    const sent = [
      mine("done, newest", { status: "done", result: ended(10) }),
      mine("waiting", { status: "waiting" }),
      mine("stopped", { status: "stopped", result: ended(30) }),
      rejected("sent back", "Which bucket?"),
      mine("running", { status: "running" }),
      mine("passed on", { to: lady.id, via: [bob.id], status: "running" }),
      mine("asks", { status: "running", needs: "input" }),
      mine("failed", { status: "failed" }),
      mine("withdrawn", { status: "withdrawn" }),
      mine("passed, done", { to: lady.id, via: [bob.id], status: "done", result: ended(1) }),
      mine("done, oldest", { status: "done", result: ended(5) }),
    ];
    const lanes = sentLanes(sent);
    expect(lanes.map((lane) => [lane.name, lane.items.map((t) => t.title)])).toEqual([
      ["Waiting", ["waiting", "stopped", "running", "passed on", "asks", "failed"]],
      ["Done", ["done, newest", "done, oldest", "passed, done"]],
    ]);
  });

  it("leave out work done for my review and a task sent back to me: they are In's", () => {
    const review = mine("for review", { status: "in-review", review: true, result: ended(20) });
    const lanes = sentLanes([review, rejected("sent back", "Which?")]);
    expect(lanes.flatMap((lane) => lane.items)).toEqual([]);
  });

  it("put each status in one lane or none", () => {
    for (const status of TaskStatus.options) {
      for (const via of [[], [lady.id]]) {
        const one = status === "rejected" ? rejected("it", "Why?") : mine("it", { status, via });
        const holding = sentLanes([one]).filter((lane) => lane.items.length > 0);
        const open = ["waiting", "running", "failed", "stopped"].includes(status);
        const lane = status === "done" ? "Done" : open ? "Waiting" : null;
        expect([status, via, holding.map((one) => one.name)]).toEqual([
          status,
          via,
          lane ? [lane] : [],
        ]);
      }
    }
  });
});

describe("Out (unit S31)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("begins with its bar: Out, the bin after it, the view switch at the right; no Send a Spot, no dashed + card", () => {
    render(<Sent />);
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Out");
    // The bin, right after the page's title (unit S30); the views at the right.
    const bin = screen.getByRole("button", { name: "The bin: 0 withdrawn Spots" });
    expect(title.nextElementSibling).toBe(bin);
    expect(screen.getByRole("group", { name: "View" }).closest(".tools")).not.toBeNull();
    // "Send a Spot" is at the head of the menu (unit S30), not here.
    expect(screen.queryByRole("button", { name: "Send a Spot" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    expect(document.querySelector(".new")).toBeNull();
    // Two lanes (unit S40: no "Forwarded"), sharing the width.
    expect(screen.getAllByRole("region").map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Waiting",
      "Done",
    ]);
    expect(document.querySelector(".lanes")?.classList.contains("of-2")).toBe(true);
    expect(screen.getAllByText("No Spots")).toHaveLength(2);
    expect([...document.querySelectorAll(".lane .head")].map((h) => h.textContent)).toEqual([
      "Waiting0",
      "Done0",
    ]);
    // Each head a band of its state (unit S38): the state's icon, its name, its count in a pill; no
    // dot, no note.
    const heads = [...document.querySelectorAll(".lane > .band")];
    expect(heads.map((head) => head.className)).toEqual(["band waiting head", "band done head"]);
    expect(
      heads.map((head) => [...head.children].map((child) => child.getAttribute("class"))),
    ).toEqual([
      ["i spot-awaiting", "name", "count"],
      ["i spot-done", "name", "count"],
    ]);
    expect(document.body.textContent).not.toMatch(/Todo|Paused|Sent|Running/);
  });

  it("holds no task sent back to me and none for my review: those are on In (unit S26)", () => {
    const back = rejected("Move the cron jobs", "Which queue?");
    const review = mine("Look at it", { status: "in-review", review: true, result: result() });
    act(() => useDesk.setState({ sent: [back, review, mine("Audit the bucket rules")] }));
    render(<Sent />);
    expect(screen.queryByRole("button", { name: /Move the cron jobs/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Look at it/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Audit the bucket rules" })).toBeTruthy();
  });

  it("holds no task that was sent to me and that I passed on", () => {
    act(() =>
      useDesk
        .getState()
        .putTask(task({ title: "Bump the SDK", from: lady.id, to: bob.id, via: [ash.id] })),
    );
    render(<Sent />);
    expect(document.querySelectorAll(".card")).toHaveLength(0);
    expect(document.body.textContent).not.toContain("Bump the SDK");
  });

  it("opens a card to look at it", () => {
    fakeDesk({});
    act(() => useDesk.setState({ sent: [mine("Audit the bucket rules")] }));
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: "Audit the bucket rules" }));
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" }).className).toContain(
      "look",
    );
    const withdraw = screen.getByRole("button", { name: "Withdraw" });
    // Its title says where it goes (unit S30).
    expect(withdraw.title).toBe("Withdraw: moves it to the bin");
  });

  it("opens a task from a square and from a row too, and keeps its own view", () => {
    fakeDesk({});
    localStorage.setItem("spot.view.dashboard", "list");
    act(() => useDesk.setState({ sent: [mine("Audit the bucket rules")] }));
    render(<Sent />);
    // The dashboard's choice is not Out's.
    expect(screen.getByRole("button", { name: "Large" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Thumbnails" }));
    // A square's title is the task's and the name of the one it is with.
    fireEvent.click(screen.getByRole("button", { name: "Audit the bucket rules · Bob" }));
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = cardOf("Audit the bucket rules");
    expect(row.className).toBe("card sticker strip");
    // The title, no chips, the face: no tile (unit S38), no cost, no time.
    expect(row.querySelector(".state")).toBeNull();
    expect(row.querySelector(".chips")?.textContent).toBe("");
    expect(row.querySelector(".end")?.textContent).toBe("");
    expect(row.querySelector(".end .face-at")?.getAttribute("aria-label")).toBe("Bob");
    fireEvent.click(within(row).getByRole("button", { name: "Audit the bucket rules" }));
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" })).toBeTruthy();
    expect(localStorage.getItem("spot.view.sent")).toBe("list");
    expect(localStorage.getItem("spot.view.dashboard")).toBe("list");
  });

  it("closes the box of a task withdrawn", () => {
    fakeDesk({});
    const waiting = mine("Audit the bucket rules");
    act(() => useDesk.setState({ sent: [waiting] }));
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: "Audit the bucket rules" }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        status: "withdrawn",
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("a card in Waiting (unit S31: one thing about their work; unit S38: by a chip, no tile)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("not started: nothing but the title and their face (the lane's head has the hourglass)", () => {
    act(() => useDesk.setState({ sent: [mine("Waits")] }));
    render(<Sent />);
    const lane = screen.getByRole("region", { name: "Waiting" });
    const card = cardOf("Waits", lane);
    expect(card.querySelector(".state")).toBeNull();
    // The hourglass, the dot the sand still at the top (unit S32), on the lane's head (unit S38).
    expect(lane.querySelector(".band svg")?.getAttribute("class")).toBe("i spot-awaiting");
    expect([...card.children].map((child) => child.className)).toEqual([
      "open press",
      "lines",
      "face-at",
    ]);
    expect(card.querySelector(".chips")).toBeNull();
    expect(card.querySelector(".face-at")?.getAttribute("aria-label")).toBe("Bob");
    expect(card.textContent).toBe("Waits");
  });

  it("started, whatever its run does: the chip In progress (unit S38); no clock, no stop, no failure, no look, no changes asked for", () => {
    const returned = {
      at: "2026-12-03T12:10:00.000Z",
      by: ash.id,
      kind: "returned" as const,
      text: "Name the flags.",
    };
    const failedEvent = {
      at: "2026-12-03T12:05:00.000Z",
      by: bob.id,
      kind: "failed" as const,
      text: "The base image is not published yet.",
    };
    const started = [
      mine("Going", { status: "running", events: [startedEvent] }),
      mine("Asks", { status: "running", needs: "input", events: [startedEvent] }),
      mine("Holds a key", { status: "running", needs: "permission" }),
      mine("Holds a file", { status: "running", needs: "proof" }),
      mine("Is seen", { status: "running", needs: "look" }),
      mine("Halted", { status: "stopped", result: result() }),
      mine("Broken", { status: "failed", events: [startedEvent, failedEvent] }),
      mine("Sent again", {
        status: "running",
        needs: "input",
        events: [startedEvent, returned],
      }),
    ];
    act(() => useDesk.setState({ sent: started }));
    render(<Sent />);
    const lane = screen.getByRole("region", { name: "Waiting" });
    expect(titlesIn(lane)).toEqual(started.map((one) => one.title));
    for (const one of started) {
      const card = cardOf(one.title, lane);
      expect(card.querySelector(".state")).toBeNull();
      const chips = card.querySelector(".chips") as HTMLElement;
      expect([one.title, [...chips.children].map((chip) => chip.className)]).toEqual([
        one.title,
        ["chip"],
      ]);
      expect(chips.textContent).toBe("In progress");
      expect(card.textContent).toBe(`${one.title}In progress`);
      expect(card.querySelector(".clock, .badge, .two, .dots")).toBeNull();
    }
    expect(document.body.textContent).not.toMatch(
      /question|permission|artifact|stopped|failed|look|changes|not published/i,
    );
    expect(document.querySelector('[aria-label="Failed"], [aria-label="Stopped"]')).toBeNull();
  });

  it("goes from the hourglass to In progress when it starts, and stays In progress when their run stops", () => {
    const waiting = mine("Speed up the search page");
    act(() => useDesk.setState({ sent: [waiting] }));
    render(<Sent />);
    const chip = () =>
      cardOf("Speed up the search page").querySelector(".chips")?.textContent ?? null;
    expect(chip()).toBeNull();
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        status: "running",
        events: [startedEvent],
        updatedAt: "2026-12-03T12:00:00.000Z",
      }),
    );
    expect(chip()).toBe("In progress");
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        status: "running",
        needs: "input",
        events: [startedEvent],
        updatedAt: "2026-12-03T12:01:00.000Z",
      }),
    );
    expect(chip()).toBe("In progress");
    expect(titlesIn(screen.getByRole("region", { name: "Waiting" }))).toEqual([
      "Speed up the search page",
    ]);
  });
});

describe("A Spot its receiver passed on, on Out (unit S40: in Waiting, its way in faces)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
    fakeDesk({});
    useDesk.setState({ state: deskState(ash, { people: [bob, ash, lady, mo, priya] }) });
  });

  const wayOf = (card: HTMLElement) => card.querySelector(".way") as HTMLElement;
  const colours = (way: Element) =>
    [...way.querySelectorAll(".face")].map((face) => face.getAttribute("style"));

  it("waits in Waiting: the title, and the way in three faces: me, the arrow with the spot, the one I sent it to, the Forwarded mark, the one who has it now", () => {
    const passed = mine("Rewrite the importer", { to: lady.id, via: [bob.id] });
    act(() => useDesk.setState({ sent: [passed] }));
    render(<Sent />);
    expect(screen.queryByRole("region", { name: "Forwarded" })).toBeNull();
    const lane = screen.getByRole("region", { name: "Waiting" });
    const card = cardOf("Rewrite the importer", lane);
    expect(card.querySelector(".state")).toBeNull();
    expect([...card.children].map((child) => child.className)).toEqual([
      "open press",
      "lines",
      "way",
    ]);
    const way = wayOf(card);
    const words = "You sent it to Bob. Bob passed it to Lady Allady.";
    expect(way.getAttribute("role")).toBe("img");
    expect(way.getAttribute("title")).toBe(words);
    expect(way.getAttribute("aria-label")).toBe(words);
    const parts = [...way.children].map((child) => child.getAttribute("class") ?? "");
    expect(parts).toHaveLength(5);
    expect(parts[0]).toBe("face tiny");
    // The first arrow carries the spot at its left (unit S38, spot-to).
    expect(parts[1]).toBe("i arrow spot-to");
    expect(parts[2]).toBe("face tiny");
    expect(parts[3]).toContain("mark");
    expect(parts[4]).toBe("face tiny");
    // Me first: the way starts with my face.
    expect(colours(way)).toEqual(
      [ash, bob, lady].map((one) => expect.stringContaining(one.avatar.colour)),
    );
    // Not started: no chip, no clock, no one face of its own.
    expect(card.textContent).toBe("Rewrite the importer");
    expect(card.querySelector(".chips, .clock, .face-at")).toBeNull();
    expect(titlesIn(screen.getByRole("region", { name: "Done" }))).toEqual([]);
  });

  it("started by the one who has it now, it has the chip In progress, as any Spot in Waiting", () => {
    const passed = mine("Rewrite the importer", {
      to: lady.id,
      via: [bob.id],
      status: "running",
      events: [{ ...startedEvent, by: lady.id }],
    });
    act(() => useDesk.setState({ sent: [passed] }));
    render(<Sent />);
    const card = cardOf("Rewrite the importer", screen.getByRole("region", { name: "Waiting" }));
    expect(card.querySelector(".chips")?.textContent).toBe("In progress");
    expect(wayOf(card).querySelectorAll(".face")).toHaveLength(3);
  });

  it("passed on twice: four faces and two Forwarded marks, under the title; the words give the whole way", () => {
    const twice = mine("Translate the emails", { to: priya.id, via: [bob.id, mo.id] });
    act(() => useDesk.setState({ sent: [twice] }));
    render(<Sent />);
    const card = cardOf("Translate the emails", screen.getByRole("region", { name: "Waiting" }));
    const way = wayOf(card);
    expect(way.className).toBe("way long");
    expect(way.getAttribute("aria-label")).toBe(
      "You sent it to Bob. Bob passed it to Mo. Mo passed it to Priya.",
    );
    expect(way.getAttribute("title")).toBe(way.getAttribute("aria-label"));
    expect(within(card).getByRole("img", { name: /Mo passed it to Priya/ })).toBe(way);
    const parts = [...way.children].map((child) => (child.getAttribute("class") ?? "").split(" "));
    expect(parts.map((part) => part[1])).toEqual([
      "tiny",
      "arrow",
      "tiny",
      "mark",
      "tiny",
      "mark",
      "tiny",
    ]);
    expect(colours(way)).toEqual(
      [ash, bob, mo, priya].map((one) => expect.stringContaining(one.avatar.colour)),
    );
  });

  it("stays in Waiting when the pass is heard, without a reload, its one face giving way to the way; once done, it is in Done with the face of the one who did it", () => {
    const waiting = mine("Rewrite the importer", { to: bob.id });
    act(() => useDesk.setState({ sent: [waiting] }));
    render(<Sent />);
    const waitingLane = () => screen.getByRole("region", { name: "Waiting" });
    expect(titlesIn(waitingLane())).toEqual(["Rewrite the importer"]);
    expect(cardOf("Rewrite the importer").querySelector(".way")).toBeNull();
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        to: lady.id,
        via: [bob.id],
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    expect(titlesIn(waitingLane())).toEqual(["Rewrite the importer"]);
    expect(cardOf("Rewrite the importer").querySelector(".face-at")).toBeNull();
    expect(wayOf(cardOf("Rewrite the importer")).getAttribute("aria-label")).toBe(
      "You sent it to Bob. Bob passed it to Lady Allady.",
    );
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        to: lady.id,
        via: [bob.id],
        status: "done",
        result: result(),
        updatedAt: "2026-12-02T14:00:00.000Z",
      }),
    );
    expect(titlesIn(waitingLane())).toEqual([]);
    const done = cardOf("Rewrite the importer", screen.getByRole("region", { name: "Done" }));
    expect(done.querySelector(".state")).toBeNull();
    expect(done.querySelector(".way")).toBeNull();
    expect(done.querySelector(".face-at")?.getAttribute("aria-label")).toBe("Lady Allady");
  });

  it("its box's head: the title, then the way's faces at 32px in place of 'to', the face and the name", () => {
    const passed = mine("Rewrite the importer", { to: lady.id, via: [bob.id] });
    act(() => useDesk.setState({ sent: [passed] }));
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: "Rewrite the importer" }));
    const box = screen.getByRole("dialog", { name: "Rewrite the importer" });
    const top = box.querySelector(".top") as HTMLElement;
    expect([...top.children].map((child) => child.className)).toEqual(["", "way large"]);
    const way = top.querySelector(".way") as HTMLElement;
    expect(way.getAttribute("aria-label")).toBe(
      "You sent it to Bob. Bob passed it to Lady Allady.",
    );
    expect([...way.querySelectorAll(".face")].map((face) => face.className)).toEqual([
      "face mini",
      "face mini",
      "face mini",
    ]);
    expect(way.querySelector(".arrow")).not.toBeNull();
    expect(way.querySelectorAll(".mark")).toHaveLength(1);
    // No words: no "to", no name, no "via".
    expect(top.textContent).toBe("Rewrite the importer");
    expect(top.querySelector(".whom, .via")).toBeNull();
  });

  it("the box of one sent back to me after it was passed on has the way at its head too (revise, from In)", () => {
    const back = mine("Rewrite the importer", {
      to: bob.id,
      via: [lady.id],
      status: "rejected",
      events: [{ at: "2026-12-02T10:05:00.000Z", by: bob.id, kind: "rejected", text: "Not mine." }],
    });
    act(() => useDesk.setState({ sent: [back] }));
    render(<Inbox />);
    fireEvent.click(screen.getByRole("button", { name: /Rewrite the importer/ }));
    const box = screen.getByRole("dialog", { name: "Rewrite the importer" });
    expect(box.className).toContain("revise");
    const way = box.querySelector(".top .way.large") as HTMLElement;
    expect(way.getAttribute("aria-label")).toBe(
      "You sent it to Lady Allady. Lady Allady passed it to Bob.",
    );
    expect(box.querySelector(".top .whom, .top .via")).toBeNull();
  });

  it("in the other views: a list strip ends with the way; a square keeps one face, the way in its title's words", () => {
    const passed = mine("Rewrite the importer", { to: lady.id, via: [bob.id] });
    act(() => useDesk.setState({ sent: [passed] }));
    localStorage.setItem("spot.view.sent", "list");
    const list = render(<Sent />);
    const strip = document.querySelector(".lane .strip") as HTMLElement;
    expect(strip.querySelector(".end .way")?.getAttribute("aria-label")).toBe(
      "You sent it to Bob. Bob passed it to Lady Allady.",
    );
    list.unmount();
    localStorage.setItem("spot.view.sent", "thumbnails");
    render(<Sent />);
    const square = document.querySelector(".lane .card.thumb") as HTMLElement;
    expect(square.getAttribute("title")).toBe(
      "Rewrite the importer · You sent it to Bob. Bob passed it to Lady Allady.",
    );
    expect(square.querySelectorAll(".face")).toHaveLength(1);
  });

  it("a Spot never passed on keeps its head: 'to', the face and the name; no way", () => {
    act(() => useDesk.setState({ sent: [mine("Audit the bucket rules")] }));
    render(<Sent />);
    expect(document.querySelector(".way, .passed")).toBeNull();
    expect(cardOf("Audit the bucket rules").querySelector(".face-at")).not.toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Audit the bucket rules" }));
    const top = screen.getByRole("dialog").querySelector(".top") as HTMLElement;
    expect(top.querySelector(".way, .via")).toBeNull();
    expect(top.querySelector(".whom .from")?.textContent).toBe("to");
    expect(top.querySelector(".whom .who .name")?.textContent).toBe("Bob");
  });
});

describe("Done on Out", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("holds done alone, newest first: dimmed, no tile, no badge, no time and no cost", () => {
    act(() =>
      useDesk.setState({
        sent: [
          mine("Older", { status: "done", result: ended(2) }),
          mine("Newer", { status: "done", result: ended(9) }),
          mine("Halted", { status: "stopped", result: result() }),
        ],
      }),
    );
    render(<Sent />);
    const lane = screen.getByRole("region", { name: "Done" });
    expect(titlesIn(lane)).toEqual(["Newer", "Older"]);
    const card = cardOf("Newer", lane);
    expect(card.className).toBe("card sticker large over");
    expect(card.querySelector(".state")).toBeNull();
    expect(card.textContent).toBe("Newer");
    expect(document.querySelector(".badge, .fact")).toBeNull();
  });
});

describe("the bin (unit S30)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const withdrawn = (title: string, at: string, more: Parameters<typeof task>[0] = {}) =>
    mine(title, {
      status: "withdrawn",
      updatedAt: at,
      events: [{ at, by: ash.id, kind: "withdrawn", text: "" }],
      ...more,
    });
  /** Puts the tasks in the store as the desk tells of them. */
  const tell = (...tasks: Task[]) =>
    act(() => {
      for (const one of tasks) useDesk.getState().putTask(one);
    });
  const binButton = () => screen.getByRole("button", { name: /^The bin: / }) as HTMLButtonElement;

  it("holds a withdrawn task, in no lane; the count is small and quiet, the title and label say how many", () => {
    tell(
      mine("Audit the bucket rules"),
      withdrawn("Rewrite the importer", "2026-12-04T10:00:00.000Z"),
    );
    render(<Sent />);
    const lanes = screen.getAllByRole("region").flatMap((lane) => titlesIn(lane));
    expect(lanes).toEqual(["Audit the bucket rules"]);
    const bin = binButton();
    expect(bin.title).toBe("The bin: 1 withdrawn Spot");
    expect(bin.getAttribute("aria-label")).toBe("The bin: 1 withdrawn Spot");
    expect(bin.querySelector(".count")?.textContent).toBe("1");
    expect(bin.querySelector("svg")).not.toBeNull();

    tell(withdrawn("Move the cron jobs", "2026-12-04T11:00:00.000Z"));
    expect(binButton().title).toBe("The bin: 2 withdrawn Spots");
    expect(binButton().querySelector(".count")?.textContent).toBe("2");
  });

  it("has no count while it is empty, and its pop-up says so", () => {
    render(<Sent />);
    expect(binButton().title).toBe("The bin: 0 withdrawn Spots");
    expect(binButton().querySelector(".count")).toBeNull();
    fireEvent.click(binButton());
    const box = screen.getByRole("dialog", { name: "Withdrawn" });
    expect(within(box).getByRole("heading", { name: "Withdrawn" })).toBeTruthy();
    expect(within(box).getByText("Nothing withdrawn.")).toBeTruthy();
    expect(within(box).queryByRole("listitem")).toBeNull();
  });

  it("opens Withdrawn: each title, who it was sent to and when it was withdrawn, newest first; Restore on each, nothing to empty", () => {
    tell(
      withdrawn("Rewrite the importer", "2026-12-04T10:00:00.000Z", { to: lady.id }),
      withdrawn("Move the cron jobs", "2026-12-04T11:30:00.000Z"),
    );
    render(<Sent />);
    fireEvent.click(binButton());
    const box = screen.getByRole("dialog", { name: "Withdrawn" });
    const rows = within(box).getAllByRole("listitem");
    expect(rows.map((row) => row.querySelector(".title")?.textContent)).toEqual([
      "Move the cron jobs",
      "Rewrite the importer",
    ]);
    expect(rows.map((row) => row.querySelector(".who .name")?.textContent)).toEqual([
      bob.name,
      lady.name,
    ]);
    const time = rows[0]?.querySelector("time") as HTMLTimeElement;
    expect(time.dateTime).toBe("2026-12-04T11:30:00.000Z");
    expect(time.title).toMatch(/^Withdrawn /);
    // Close, and each row's own press and its Restore (unit S36): nothing to empty.
    expect(
      within(box)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") ?? ""),
    ).toEqual([
      "Close",
      "",
      "Restore: sends it to Bob again",
      "",
      "Restore: sends it to Lady Allady again",
    ]);
    expect(within(box).queryByRole("button", { name: /Put back|Empty/ })).toBeNull();
  });

  it("opens a task in it to read, as a done task is opened; it cannot be withdrawn again", () => {
    fakeDesk({});
    tell(withdrawn("Rewrite the importer", "2026-12-04T10:00:00.000Z"));
    render(<Sent />);
    fireEvent.click(binButton());
    fireEvent.click(screen.getByRole("button", { name: /Rewrite the importer/ }));
    const look = screen.getByRole("dialog", { name: "Rewrite the importer" });
    expect(look.className).toContain("look");
    expect(within(look).queryByRole("button", { name: "Withdraw" })).toBeNull();
    // Escape closes the box on top; the bin is still open under it.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Rewrite the importer" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Withdrawn" })).toBeTruthy();
  });

  it("takes a task withdrawn from its box: it leaves its lane and is in the bin", async () => {
    const waiting = mine("Audit the bucket rules");
    const gone = {
      ...waiting,
      status: "withdrawn" as const,
      updatedAt: "2026-12-04T12:00:00.000Z",
    };
    fakeDesk({ [`POST /api/tasks/${waiting.id}/withdraw`]: gone });
    tell(waiting);
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
    fireEvent.click(screen.getByRole("button", { name: "Withdraw" }));
    await screen.findByRole("button", { name: "The bin: 1 withdrawn Spot" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByRole("region").flatMap((lane) => titlesIn(lane))).toEqual([]);
    fireEvent.click(binButton());
    expect(
      within(screen.getByRole("dialog", { name: "Withdrawn" })).getByText("Audit the bucket rules"),
    ).toBeTruthy();
  });

  it("is on no other screen: a withdrawn task is not in the inbox", () => {
    tell(
      withdrawn("Rewrite the importer", "2026-12-04T10:00:00.000Z", { to: ash.id, from: bob.id }),
    );
    tell(withdrawn("Move the cron jobs", "2026-12-04T10:00:00.000Z"));
    render(<Inbox />);
    expect(document.body.textContent).not.toMatch(/Rewrite the importer|Move the cron jobs/);
  });

  it("holds only what I sent to someone else", () => {
    tell(
      withdrawn("Sent to me", "2026-12-04T10:00:00.000Z", { from: bob.id, to: ash.id }),
      withdrawn("My own, removed", "2026-12-04T10:00:00.000Z", { to: ash.id }),
    );
    render(<Sent />);
    expect(binButton().title).toBe("The bin: 0 withdrawn Spots");
  });
});
