import { noUsage, type Task, TaskStatus } from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { Inbox } from "../inbox/Inbox.tsx";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, lady, resetDesk, result, task } from "../testing.ts";
import { Sent, sentLanes, sentLine, sentTime } from "./Sent.tsx";

const mine = (title: string, more: Parameters<typeof task>[0] = {}) =>
  task({ from: ash.id, to: bob.id, title, ...more });

const rejected = (title: string, reason: string) =>
  mine(title, {
    status: "rejected",
    events: [{ at: "2026-12-02T10:05:00.000Z", by: bob.id, kind: "rejected", text: reason }],
  });

const titlesIn = (lane: HTMLElement) =>
  [...lane.querySelectorAll(".card .title")].map((title) => title.textContent);

const ended = (minute: number) =>
  result({ endedAt: new Date(Date.UTC(2026, 11, 3, 12, minute)).toISOString() });

describe("Sent's lanes (unit S26: Waiting, Running, Done; what needs me is in the inbox)", () => {
  it("put each status in its lane: not started, stopped and failed in Waiting; Done holds done alone", () => {
    // Newest first, as the store holds them.
    const sent = [
      mine("done, newest", { status: "done", result: ended(10) }),
      mine("waiting", { status: "waiting" }),
      mine("stopped", { status: "stopped", result: ended(30) }),
      rejected("sent back", "Which bucket?"),
      mine("running", { status: "running" }),
      mine("asks", { status: "running", needs: "input" }),
      mine("failed", { status: "failed" }),
      mine("withdrawn", { status: "withdrawn" }),
      mine("done, oldest", { status: "done", result: ended(5) }),
    ];
    const lanes = sentLanes(sent);
    expect(lanes.map((lane) => [lane.name, lane.items.map((t) => t.title)])).toEqual([
      ["Waiting", ["waiting", "stopped", "asks", "failed"]],
      ["Running", ["running"]],
      ["Done", ["done, newest", "done, oldest"]],
    ]);
  });

  it("leave out work done for my review and a task sent back to me: they are the inbox's", () => {
    const review = mine("for review", { status: "in-review", review: true, result: ended(20) });
    const lanes = sentLanes([review, rejected("sent back", "Which?")]);
    expect(lanes.flatMap((lane) => lane.items)).toEqual([]);
  });

  it("put each status in one lane or none", () => {
    for (const status of TaskStatus.options) {
      const one = status === "rejected" ? rejected("it", "Why?") : mine("it", { status });
      const holding = sentLanes([one]).filter((lane) => lane.items.length > 0);
      const lane = {
        waiting: "Waiting",
        running: "Running",
        "in-review": null,
        done: "Done",
        failed: "Waiting",
        stopped: "Waiting",
        rejected: null,
        withdrawn: null,
      }[status];
      expect([status, holding.map((one) => one.name)]).toEqual([status, lane ? [lane] : []]);
    }
  });

  it("move a task from Running to Waiting while the other person's run waits for them", () => {
    for (const needs of ["input", "permission", "proof"] as const) {
      const lanes = sentLanes([mine("it", { status: "running", needs })]);
      expect(lanes.map((lane) => lane.items.length)).toEqual([1, 0, 0]);
    }
  });
});

describe("a sent card's time (unit S21)", () => {
  const usage = { workMs: 45_000, turns: 1, tokensIn: null, tokensOut: null };
  const started = {
    at: "2026-12-03T12:00:00.000Z",
    by: bob.id,
    kind: "started" as const,
    text: "",
  };

  it("running: the clock since its last start; done: how long the agent worked; else none", () => {
    expect(sentTime(mine("a", { status: "running", events: [started] }))).toEqual({
      running: started.at,
    });
    expect(sentTime(mine("b", { status: "done", result: result({ usage }) }))).toEqual({
      worked: 45_000,
    });
    for (const status of ["waiting", "rejected", "failed", "stopped"] as const)
      expect(sentTime(mine(status, { status, result: result({ usage }) }))).toBeNull();
  });

  it("none while its run waits for its receiver: it is not running (units S21, S22; S23 fix)", () => {
    for (const needs of ["input", "permission", "proof"] as const)
      expect(sentTime(mine(needs, { status: "running", needs, events: [started] }))).toBeNull();
  });

  it("done by hand (unit S19): none, as no agent worked on it", () => {
    const hand = result({ byHand: true, agent: "", model: null, usage: noUsage(), costUsd: null });
    expect(sentTime(mine("d", { status: "done", result: hand }))).toBeNull();
  });

  it("shows on the cards only for those", () => {
    resetDesk(ash);
    localStorage.clear();
    const now = new Date(Date.now() - 3 * 60_000 - 1_000).toISOString();
    act(() =>
      useDesk.setState({
        sent: [
          mine("Going", { status: "running", events: [{ ...started, at: now }] }),
          mine("Shipped", { status: "done", result: result({ usage }) }),
          mine("Broken", { status: "failed", result: result({ usage }) }),
          mine("Halted", { status: "stopped", result: result({ usage }) }),
          mine("Waits", { status: "waiting" }),
        ],
      }),
    );
    render(<Sent />);
    const card = (title: string) => screen.getByRole("button", { name: new RegExp(title) });
    const factsOf = (title: string) =>
      [...card(title).querySelectorAll(".fact")].map((fact) => fact.textContent);
    expect(factsOf("Going")).toHaveLength(1);
    expect(card("Going").querySelector(".fact .clock")?.textContent).toMatch(/^03:0[1-5]$/);
    expect(factsOf("Shipped")).toContain("45 s");
    for (const title of ["Broken", "Halted", "Waits"]) expect(factsOf(title)).toEqual([]);
  });
});

describe("a sent card's second line (unit S26)", () => {
  it("says what matters for each status; why it waits with them, in their name", () => {
    const done = { text: "The thing is done.", proofs: [] };
    const ended = result({ costUsd: 0.4, model: null });
    const failedEvent = {
      at: "2026-12-02T10:05:00.000Z",
      by: bob.id,
      kind: "failed" as const,
      text: "The base image is not published yet.",
    };
    const returned = {
      at: "2026-12-02T10:07:00.000Z",
      by: ash.id,
      kind: "returned" as const,
      text: "Name the flags.",
    };
    const lines: [Task, string][] = [
      [mine("b", { status: "done", result: ended }), "Added GET /health."],
      [
        mine("c", { status: "failed", events: [failedEvent] }),
        "Bob's run failed: The base image is not published yet.",
      ],
      [mine("d", { status: "waiting", done }), "The thing is done."],
      [mine("e", { status: "running", done }), "The thing is done."],
      [mine("f", { status: "stopped", done }), "Bob's run was stopped"],
      [mine("g", { status: "running", needs: "input", done }), "Bob's run has a question"],
      [mine("h", { status: "running", needs: "permission", done }), "Bob's run needs a permission"],
      [mine("i", { status: "running", needs: "proof", done }), "Bob's run needs an artifact"],
      [
        mine("j", { status: "running", needs: "input", done, events: [returned] }),
        "You asked Bob for changes: Name the flags.",
      ],
    ];
    for (const [sent, line] of lines) expect(sentLine(sent, "Bob")).toBe(line);
  });
});

describe("Sent", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("begins with its bar: the name, the bin after it, the view switch at the right; no Send a task, no dashed + card", () => {
    render(<Sent />);
    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Sent");
    // The bin, right after the page's title (unit S30); the views at the right.
    const bin = screen.getByRole("button", { name: "The bin: 0 withdrawn tasks" });
    expect(title.nextElementSibling).toBe(bin);
    expect(screen.getByRole("group", { name: "View" }).closest(".tools")).not.toBeNull();
    // "Send a task" is at the head of the menu (unit S30), not here.
    expect(screen.queryByRole("button", { name: "Send a task" })).toBeNull();
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    expect(document.querySelector(".new")).toBeNull();
    expect(screen.getAllByRole("region").map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Waiting",
      "Running",
      "Done",
    ]);
    expect(screen.getAllByText("No tasks")).toHaveLength(3);
    expect(document.body.textContent).not.toMatch(/Todo|Paused/);
  });

  it("holds no task sent back to me and none for my review: those are in the inbox (unit S26)", () => {
    const back = rejected("Move the cron jobs", "Which queue?");
    const review = mine("Look at it", { status: "in-review", review: true, result: result() });
    act(() => useDesk.setState({ sent: [back, review, mine("Audit the bucket rules")] }));
    render(<Sent />);
    expect(screen.queryByRole("button", { name: /Move the cron jobs/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /Look at it/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Audit the bucket rules/ })).toBeTruthy();
  });

  it("opens a card to look at it", () => {
    fakeDesk({});
    act(() => useDesk.setState({ sent: [mine("Audit the bucket rules")] }));
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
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
    // The dashboard's choice is not Sent's.
    expect(screen.getByRole("button", { name: "Large" }).getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(screen.getByRole("button", { name: "Thumbnails" }));
    // A square's title is the task's and the name of the one it is with.
    fireEvent.click(screen.getByRole("button", { name: "Audit the bucket rules · Bob" }));
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = screen.getByRole("button", { name: /Audit the bucket rules/ });
    expect(row.className).toBe("card strip sticker press");
    // No agent column (unit S21): the cost and the time.
    expect(row.querySelectorAll(".dim")).toHaveLength(2);
    fireEvent.click(row);
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" })).toBeTruthy();
    expect(localStorage.getItem("spot.view.sent")).toBe("list");
    expect(localStorage.getItem("spot.view.dashboard")).toBe("list");
  });

  it("moves a card from Running to Waiting while the other person's run waits for them: the awaiting tile, and why (unit S26)", () => {
    const running = mine("Speed up the search page", { status: "running", needs: null });
    act(() => useDesk.setState({ sent: [running] }));
    render(<Sent />);
    const runningLane = () => screen.getByRole("region", { name: "Running" });
    const waitingLane = () => screen.getByRole("region", { name: "Waiting" });
    expect(titlesIn(runningLane())).toEqual(["Speed up the search page"]);
    const tile = screen.getByRole("img", { name: "Running" });
    expect(tile.className).toBe("state running");
    expect(tile.querySelectorAll(".dots b")).toHaveLength(3);

    act(() =>
      useDesk.getState().putTask({
        ...running,
        needs: "input",
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    expect(titlesIn(runningLane())).toEqual([]);
    const card = within(waitingLane()).getByRole("button", { name: /Speed up the search page/ });
    expect(card.querySelector(".state")?.getAttribute("aria-label")).toBe("Awaiting");
    expect(card.querySelector(".state")?.className).toBe("state awaiting");
    expect(card.querySelector(".two")?.textContent).toBe("Bob's run has a question");
    // No clock while their run waits.
    expect(card.querySelector(".clock")).toBeNull();

    // Answered over there, it runs again.
    act(() =>
      useDesk.getState().putTask({
        ...running,
        needs: null,
        updatedAt: "2026-12-02T13:05:00.000Z",
      }),
    );
    expect(titlesIn(runningLane())).toEqual(["Speed up the search page"]);
  });

  it("closes the box of a task withdrawn", () => {
    fakeDesk({});
    const waiting = mine("Audit the bucket rules");
    act(() => useDesk.setState({ sent: [waiting] }));
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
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

describe("a task passed on, on Sent", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
    fakeDesk({});
  });

  it("stays in its lane; the card shows the small arrow naming who passed it, then who has it now", () => {
    // I sent it to Lady; she passed it on to Bob.
    const passed = mine("Rewrite the importer", { to: bob.id, via: [lady.id] });
    const plain = mine("Audit the bucket rules", { to: lady.id });
    act(() => useDesk.setState({ sent: [passed, plain] }));
    render(<Sent />);
    const lane = screen.getByRole("region", { name: "Waiting" });
    const card = within(lane).getByRole("button", { name: /Rewrite the importer/ });
    const unit = card.querySelector(".one > .person-unit") as HTMLElement;
    expect(unit.querySelector(".face")?.getAttribute("style")).toContain(bob.avatar.colour);
    expect(unit.querySelector(".name")?.textContent).toBe("Bob");
    const arrow = within(card).getByRole("img", { name: "Passed on by Lady Allady" });
    expect(arrow.getAttribute("title")).toBe("Passed on by Lady Allady");
    expect(arrow.nextElementSibling).toBe(unit);
    expect(
      within(lane)
        .getByRole("button", { name: /Audit the bucket rules/ })
        .querySelector(".passed"),
    ).toBeNull();

    // List: the arrow before the name.
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = screen.getByRole("button", { name: /Rewrite the importer/ });
    const who = row.querySelector(".person") as HTMLElement;
    expect([...who.children].map((child) => child.className)).toEqual(["face", "passed", ""]);
    expect(who.lastElementChild?.textContent).toBe("Bob");
  });

  it("moves to the person it is with when the pass is heard, without a reload", () => {
    const waiting = mine("Rewrite the importer", { to: lady.id });
    act(() => useDesk.setState({ sent: [waiting] }));
    render(<Sent />);
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        to: bob.id,
        via: [lady.id],
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    const card = screen.getByRole("button", { name: /Rewrite the importer/ });
    expect(card.querySelector(".person-unit .name")?.textContent).toBe("Bob");
    expect(within(card).getByRole("img", { name: "Passed on by Lady Allady" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Waiting" })).getByRole("button")).toBe(card);
  });

  it("the box says 'to' the one who has it, then 'via' and the faces of those it went through", () => {
    const passed = mine("Rewrite the importer", { to: bob.id, via: [lady.id, ash.id] });
    act(() => useDesk.setState({ sent: [passed] }));
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: /Rewrite the importer/ }));
    const box = screen.getByRole("dialog", { name: "Rewrite the importer" });
    const top = box.querySelector(".top") as HTMLElement;
    // The title, then the person and those it went through, together (under a long title they
    // go to a line of their own as one).
    expect([...top.children].map((child) => child.className)).toEqual(["", "whom"]);
    const whom = top.querySelector(".whom") as HTMLElement;
    expect([...whom.children].map((child) => child.className)).toEqual(["from", "who", "via"]);
    expect(top.querySelector(".who .name")?.textContent).toBe("Bob");
    expect([...top.querySelectorAll(".via .one")].map((one) => one.getAttribute("title"))).toEqual([
      "Lady Allady",
      "Ash",
    ]);
  });

  it("the box of a task sent back after it was passed on shows 'via' too (revise, from the inbox)", () => {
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
    const via = box.querySelector(".top .via") as HTMLElement;
    expect(via.previousElementSibling?.className).toBe("who");
    expect(via.querySelector(".one")?.getAttribute("title")).toBe("Lady Allady");
  });

  it("a task never passed on shows no 'via' and no arrow", () => {
    act(() => useDesk.setState({ sent: [mine("Audit the bucket rules")] }));
    render(<Sent />);
    expect(document.querySelector(".passed")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
    expect(screen.getByRole("dialog").querySelector(".via")).toBeNull();
  });
});

describe("Sent's badges", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const badgeOn = (title: string) =>
    screen
      .getByRole("button", { name: new RegExp(title) })
      .querySelector(".tail .badge, .outcome .badge") as HTMLElement | null;

  it("Done when done (it lands when it comes), in Done alone; no Not done and no Stopped", () => {
    const going = mine("Going", { status: "running", needs: "proof" });
    act(() =>
      useDesk.setState({
        sent: [
          mine("Shipped", { status: "done", result: result() }),
          going,
          mine("Halted", { status: "stopped", result: result() }),
          mine("Broken", { status: "failed", result: result() }),
        ],
      }),
    );
    render(<Sent />);
    expect(badgeOn("Shipped")?.getAttribute("aria-label")).toBe("Done");
    expect(badgeOn("Shipped")?.classList.contains("lands")).toBe(false);
    for (const title of ["Going", "Halted", "Broken"]) expect(badgeOn(title)).toBeNull();
    expect(document.querySelector(".badge.not-done, .badge.stopped")).toBeNull();

    act(() =>
      useDesk.getState().putTask({
        ...going,
        status: "done",
        needs: null,
        result: result(),
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    expect(badgeOn("Going")?.getAttribute("aria-label")).toBe("Done");
    expect(badgeOn("Going")?.classList.contains("lands")).toBe(true);
    // The same on List's rows.
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(badgeOn("Shipped")?.className).toBe("badge done");
    for (const title of ["Halted", "Broken"]) expect(badgeOn(title)).toBeNull();
  });
});

describe("a run failed or stopped over there, on Sent (units S21, S26)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("waits with its receiver: the failed tile and why in their name, or the awaiting tile", () => {
    const failed = mine("Broken", {
      status: "failed",
      events: [
        { at: "2026-12-02T10:05:00.000Z", by: bob.id, kind: "failed", text: "No such bucket." },
      ],
    });
    act(() =>
      useDesk.setState({ sent: [failed, mine("Halted", { status: "stopped" }), mine("Waits")] }),
    );
    render(<Sent />);
    const lane = screen.getByRole("region", { name: "Waiting" });
    expect(titlesIn(lane)).toEqual(["Broken", "Halted", "Waits"]);
    const broken = within(lane).getByRole("button", { name: /Broken/ });
    expect(broken.querySelector(".state")?.getAttribute("aria-label")).toBe("Failed");
    expect(broken.querySelector(".two")?.textContent).toBe("Bob's run failed: No such bucket.");
    const halted = within(lane).getByRole("button", { name: /Halted/ });
    expect(halted.querySelector(".state")?.getAttribute("aria-label")).toBe("Awaiting");
    expect(halted.querySelector(".two")?.textContent).toBe("Bob's run was stopped");
    const waits = within(lane).getByRole("button", { name: /Waits/ });
    expect(waits.querySelector(".state")?.getAttribute("aria-label")).toBe("Awaiting");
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
    expect(bin.title).toBe("The bin: 1 withdrawn task");
    expect(bin.getAttribute("aria-label")).toBe("The bin: 1 withdrawn task");
    expect(bin.querySelector(".count")?.textContent).toBe("1");
    expect(bin.querySelector("svg")).not.toBeNull();

    tell(withdrawn("Move the cron jobs", "2026-12-04T11:00:00.000Z"));
    expect(binButton().title).toBe("The bin: 2 withdrawn tasks");
    expect(binButton().querySelector(".count")?.textContent).toBe("2");
  });

  it("has no count while it is empty, and its pop-up says so", () => {
    render(<Sent />);
    expect(binButton().title).toBe("The bin: 0 withdrawn tasks");
    expect(binButton().querySelector(".count")).toBeNull();
    fireEvent.click(binButton());
    const box = screen.getByRole("dialog", { name: "Withdrawn" });
    expect(within(box).getByRole("heading", { name: "Withdrawn" })).toBeTruthy();
    expect(within(box).getByText("Nothing withdrawn.")).toBeTruthy();
    expect(within(box).queryByRole("listitem")).toBeNull();
  });

  it("opens Withdrawn: each title, who it was sent to and when it was withdrawn, newest first; nothing to put back or empty", () => {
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
    // The rows and Close: nothing more.
    expect(
      within(box)
        .getAllByRole("button")
        .map((b) => b.getAttribute("aria-label") ?? ""),
    ).toEqual(["Close", "", ""]);
    expect(within(box).queryByRole("button", { name: /Restore|Put back|Empty/ })).toBeNull();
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
    await screen.findByRole("button", { name: "The bin: 1 withdrawn task" });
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
    expect(binButton().title).toBe("The bin: 0 withdrawn tasks");
  });
});
