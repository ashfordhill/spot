import { noUsage, type Task, TaskStatus } from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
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

describe("Sent's lanes (units S21, S22: Todo, Waiting, Running, Done)", () => {
  it("put each status in its lane: sent back in Todo; failed and stopped in Waiting; Done holds done alone", () => {
    // Newest first, as the store holds them.
    const sent = [
      mine("done, newest", { status: "done", result: ended(10) }),
      mine("waiting", { status: "waiting" }),
      mine("stopped", { status: "stopped", result: ended(30) }),
      rejected("sent back", "Which bucket?"),
      mine("running", { status: "running" }),
      mine("failed", { status: "failed" }),
      mine("withdrawn", { status: "withdrawn" }),
      mine("done, oldest", { status: "done", result: ended(5) }),
    ];
    const lanes = sentLanes(sent, ash.id);
    expect(lanes.map((lane) => [lane.name, lane.items.map((t) => t.title)])).toEqual([
      ["Todo", ["sent back"]],
      ["Waiting", ["waiting", "stopped", "failed"]],
      ["Running", ["running"]],
      ["Done", ["done, newest", "done, oldest"]],
    ]);
    expect(lanes.map((lane) => lane.spot)).toEqual([true, false, false, false]);
    expect(lanes[0]?.groups?.map((group) => [group.name, group.items.length])).toEqual([
      ["To review", 0],
      ["Sent back", 1],
    ]);
  });

  it("put work done for my review in Todo, under To review, before what was sent back (unit S22)", () => {
    const at = (minute: number) => new Date(Date.UTC(2026, 11, 3, 12, minute)).toISOString();
    const done = (title: string, minute: number) =>
      mine(title, {
        status: "in-review",
        review: true,
        result: ended(minute),
        events: [{ at: at(minute), by: bob.id, kind: "done", text: "" }],
      });
    const lanes = sentLanes(
      [done("reviewed later", 20), rejected("sent back", "Which?"), done("reviewed first", 10)],
      ash.id,
    );
    expect(lanes[0]?.groups?.map((group) => [group.name, group.items.map((t) => t.title)])).toEqual(
      [
        ["To review", ["reviewed first", "reviewed later"]],
        ["Sent back", ["sent back"]],
      ],
    );
    expect(lanes.slice(1).flatMap((lane) => lane.items)).toEqual([]);
  });

  it("put each status in one lane or none", () => {
    for (const status of TaskStatus.options) {
      const one = status === "rejected" ? rejected("it", "Why?") : mine("it", { status });
      const holding = sentLanes([one], ash.id).filter((lane) => lane.items.length > 0);
      const lane = {
        waiting: "Waiting",
        running: "Running",
        "in-review": "Todo",
        done: "Done",
        failed: "Waiting",
        stopped: "Waiting",
        rejected: "Todo",
        withdrawn: null,
      }[status];
      expect([status, holding.map((one) => one.name)]).toEqual([status, lane ? [lane] : []]);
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
          rejected("Back", "Which one?"),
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
    for (const title of ["Broken", "Halted", "Waits", "Back"]) expect(factsOf(title)).toEqual([]);
  });
});

describe("a sent card's second line", () => {
  it("says what matters for each status", () => {
    const done = { text: "The thing is done.", proofs: [] };
    const ended = result({ costUsd: 0.4, model: null });
    const failedEvent = {
      at: "2026-12-02T10:05:00.000Z",
      by: bob.id,
      kind: "failed" as const,
      text: "The base image is not published yet.",
    };
    const lines: [Task, string][] = [
      [rejected("a", "Which bucket? There are three."), "Which bucket? There are three."],
      [mine("b", { status: "done", result: ended }), "Added GET /health."],
      [
        mine("c", { status: "failed", events: [failedEvent] }),
        "The base image is not published yet.",
      ],
      [mine("d", { status: "waiting", done }), "The thing is done."],
      [mine("e", { status: "running", done }), "The thing is done."],
      [mine("f", { status: "stopped", done }), "Stopped"],
    ];
    for (const [sent, line] of lines) expect(sentLine(sent)).toBe(line);
  });
});

describe("Sent", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("begins with its bar: the name, the view switch and Send a task; no dashed + card", () => {
    render(<Sent />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Sent");
    expect(screen.getByRole("group", { name: "View" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "New task" })).toBeNull();
    expect(document.querySelector(".new")).toBeNull();
    expect(screen.getAllByRole("region").map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Todo",
      "Waiting",
      "Running",
      "Done",
    ]);
    expect(screen.getAllByText("No tasks")).toHaveLength(4);
  });

  it("opens the task box for a new task from Send a task, with its heading", () => {
    fakeDesk({});
    render(<Sent />);
    const send = screen.getByRole("button", { name: "Send a task" });
    expect(send.className).toContain("send sticker press");
    fireEvent.click(send);
    const box = screen.getByRole("dialog", { name: "Send a task" });
    expect(box.className).toContain("compose");
    const heading = within(box).getByRole("heading", { name: "Send a task" });
    // The heading is the first thing in the box, above the row of people.
    expect(box.firstElementChild).toBe(heading);
    expect(heading.nextElementSibling?.querySelector('[role="radiogroup"]')).not.toBeNull();
  });

  it("opens a sent-back card to revise it, and any other to look at it", () => {
    fakeDesk({});
    const back = rejected("Move the cron jobs", "Which queue?");
    const waiting = mine("Audit the bucket rules");
    act(() => useDesk.setState({ sent: [back, waiting] }));
    render(<Sent />);
    const lane = screen.getByRole("region", { name: "Todo" });
    expect(lane.querySelector(".head .mark")).not.toBeNull();
    // Under the "Sent back" head line, with the spot-back tile and the reason.
    const group = within(lane).getByRole("region", { name: "Sent back" });
    expect(group.querySelector(".group-head")?.textContent).toBe("Sent back1");
    const card = within(group).getByRole("button", { name: /Move the cron jobs/ });
    expect(card.querySelector(".state")?.getAttribute("aria-label")).toBe("sent back");
    expect(card.querySelector(".state .spot-back")).not.toBeNull();
    expect(card.querySelector(".two")?.textContent).toBe("Which queue?");

    fireEvent.click(screen.getByRole("button", { name: /Move the cron jobs/ }));
    const revise = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(revise.className).toContain("revise");
    expect(within(revise).getByText("Which queue?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" }).className).toContain(
      "look",
    );
    expect(screen.getByRole("button", { name: "Withdraw" })).toBeTruthy();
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

  it("says on a running card's tile that its run needs its receiver, with no spot (S21; S23 fix)", () => {
    const running = mine("Speed up the search page", { status: "running", needs: null });
    act(() => useDesk.setState({ sent: [running] }));
    render(<Sent />);
    expect(screen.getByRole("img", { name: "running" }).querySelector(".dot")).toBeNull();

    act(() =>
      useDesk.getState().putTask({
        ...running,
        needs: "input",
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    const tile = screen.getByRole("img", { name: "running: needs input" });
    // The spot means "this needs you": the run needs its receiver, not me.
    expect(tile.querySelector(".dot")).toBeNull();
    expect(tile.querySelectorAll(".dots b")).toHaveLength(3);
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

  it("the box of a task sent back after it was passed on shows 'via' too (revise)", () => {
    const back = mine("Rewrite the importer", {
      to: bob.id,
      via: [lady.id],
      status: "rejected",
      events: [{ at: "2026-12-02T10:05:00.000Z", by: bob.id, kind: "rejected", text: "Not mine." }],
    });
    act(() => useDesk.setState({ sent: [back] }));
    render(<Sent />);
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
          rejected("Back", "Which one?"),
        ],
      }),
    );
    render(<Sent />);
    expect(badgeOn("Shipped")?.getAttribute("aria-label")).toBe("Done");
    expect(badgeOn("Shipped")?.classList.contains("lands")).toBe(false);
    for (const title of ["Going", "Halted", "Broken", "Back"]) expect(badgeOn(title)).toBeNull();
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
    for (const title of ["Halted", "Broken", "Back"]) expect(badgeOn(title)).toBeNull();
  });
});

describe("a run failed or stopped over there, on Sent (unit S21)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("waits with its receiver: the failed tile and the error, or the stopped tile", () => {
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
    expect(broken.querySelector(".state")?.getAttribute("aria-label")).toBe("failed");
    expect(broken.querySelector(".two")?.textContent).toBe("No such bucket.");
    const halted = within(lane).getByRole("button", { name: /Halted/ });
    expect(halted.querySelector(".state")?.getAttribute("aria-label")).toBe("stopped");
    expect(halted.querySelector(".two")?.textContent).toBe("Stopped");
  });
});
