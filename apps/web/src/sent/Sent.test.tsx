import type { Task } from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, lady, resetDesk, result, task } from "../testing.ts";
import { Sent, sentLanes, sentLine } from "./Sent.tsx";

const mine = (title: string, more: Parameters<typeof task>[0] = {}) =>
  task({ from: ash.id, to: bob.id, title, ...more });

const rejected = (title: string, reason: string) =>
  mine(title, {
    status: "rejected",
    events: [{ at: "2026-12-02T10:05:00.000Z", by: bob.id, kind: "rejected", text: reason }],
  });

describe("Sent's lanes", () => {
  it("put each status in its lane, keeping the order given, failed and stopped before done", () => {
    // Newest first, as the store holds them.
    const sent = [
      mine("done, newest", { status: "done" }),
      mine("waiting", { status: "waiting" }),
      mine("stopped", { status: "stopped" }),
      rejected("sent back", "Which bucket?"),
      mine("running", { status: "running" }),
      mine("failed", { status: "failed" }),
      mine("done, oldest", { status: "done" }),
    ];
    expect(sentLanes(sent).map((lane) => [lane.name, lane.items.map((t) => t.title)])).toEqual([
      ["Sent back", ["sent back"]],
      ["Waiting", ["waiting"]],
      ["Running", ["running"]],
      ["Finished", ["stopped", "failed", "done, newest", "done, oldest"]],
    ]);
    expect(sentLanes(sent).map((lane) => lane.spot)).toEqual([true, false, false, false]);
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
      [mine("f", { status: "stopped", done }), "The thing is done."],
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
      "Sent back",
      "Waiting",
      "Running",
      "Finished",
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
    expect(screen.getByRole("region", { name: "Sent back" }).querySelector(".mark")).not.toBeNull();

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
    fireEvent.click(screen.getByRole("button", { name: "Audit the bucket rules" }));
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = screen.getByRole("button", { name: /Audit the bucket rules/ });
    expect(row.className).toBe("card strip sticker press sent");
    // No agent column on Sent: the cost and how long ago.
    expect(row.querySelectorAll(".dim")).toHaveLength(2);
    fireEvent.click(row);
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" })).toBeTruthy();
    expect(localStorage.getItem("spot.view.sent")).toBe("list");
    expect(localStorage.getItem("spot.view.dashboard")).toBe("list");
  });

  it("puts the small spot on a running card's tile while its run needs its receiver", () => {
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
    expect(tile.querySelector(".dot")).not.toBeNull();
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

  it("stays in its lane; the card shows who has it now, then the small arrow naming who passed it", () => {
    // I sent it to Lady; she passed it on to Bob.
    const passed = mine("Rewrite the importer", { to: bob.id, via: [lady.id] });
    const plain = mine("Audit the bucket rules", { to: lady.id });
    act(() => useDesk.setState({ sent: [passed, plain] }));
    render(<Sent />);
    const lane = screen.getByRole("region", { name: "Waiting" });
    const card = within(lane).getByRole("button", { name: /Rewrite the importer/ });
    const one = card.querySelector(".one") as HTMLElement;
    const face = one.querySelector(".face.small") as HTMLElement;
    expect(face.getAttribute("style")).toContain(bob.avatar.colour);
    const arrow = within(card).getByRole("img", { name: "Passed on by Lady Allady" });
    expect(arrow.getAttribute("title")).toBe("Passed on by Lady Allady");
    expect(face.nextElementSibling).toBe(arrow);
    expect(card.querySelector(".fact.name")?.textContent).toBe("Bob");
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
    expect(card.querySelector(".fact.name")?.textContent).toBe("Bob");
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

describe("Sent's stamps", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const stampOn = (title: string) =>
    screen
      .getByRole("button", { name: new RegExp(title) })
      .querySelector(".tail .stamp") as HTMLElement | null;

  it("a Large card has DONE when done, NOT DONE while its run waits for a proof; it lands when it comes", () => {
    const waitsForProof = mine("Unproven", { status: "running", needs: "input" });
    act(() =>
      useDesk.setState({
        sent: [mine("Shipped", { status: "done", result: result() }), waitsForProof],
      }),
    );
    render(<Sent />);
    expect(stampOn("Shipped")?.getAttribute("aria-label")).toBe("Done");
    expect(stampOn("Shipped")?.classList.contains("lands")).toBe(false);
    expect(stampOn("Unproven")).toBeNull();

    act(() =>
      useDesk.getState().putTask({
        ...waitsForProof,
        needs: "proof",
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    expect(stampOn("Unproven")?.getAttribute("aria-label")).toBe("Not done");
    expect(stampOn("Unproven")?.classList.contains("lands")).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    expect(document.querySelectorAll(".stamp")).toHaveLength(0);
  });
});
