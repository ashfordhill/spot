import type { Task } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "../App.tsx";
import { Dashboard } from "../dashboard/Dashboard.tsx";
import { Inbox } from "../inbox/Inbox.tsx";
import { useDesk } from "../store.ts";
import { FakeEventSource } from "../test-setup.ts";
import {
  ash,
  bob,
  deskState,
  fakeDesk,
  lady,
  person,
  resetDesk,
  result,
  run,
  task,
} from "../testing.ts";
import { BinBox } from "./Bin.tsx";
import { Sent } from "./Sent.tsx";
import { FADE, hiddenEnds, inView, sideways } from "./Whose.tsx";

/*
 * Out's row of faces (unit S34): a row in each lane with more than one person in it, "All" then the
 * faces, most cards first, each titled with its name and count; pressing a face shows only that
 * person's cards and says "2 of 7"; again, or "All", everyone; each lane by itself; no row on the
 * Dashboard, on In or in the bin; the choice held across screens, let go when its person's last
 * card leaves, and gone after a reload; the wheel moves the faces and not the page, and the face in
 * focus comes into view.
 */

const mo = person("Mo");
const priya = person("Priya");
const cleo = person("Cleo");
const people = [ash, bob, lady, mo, priya, cleo];

const sent = (to: string, title: string, more: Partial<Task> = {}) =>
  task({ from: ash.id, to, title, ...more });
const done = (to: string, title: string, minute: number, more: Partial<Task> = {}) =>
  sent(to, title, {
    status: "done",
    result: result({ endedAt: new Date(Date.UTC(2026, 11, 3, 12, minute)).toISOString() }),
    ...more,
  });

/**
 * Ash's Out: Waiting with Bob ×3, Mo ×2, Priya, Cleo; Done with Bob alone. Two in Waiting were
 * passed on (unit S40): Priya's came through Bob, one of Mo's through Lady; each counts under the
 * one who has it now.
 */
const OUT = () => [
  sent(bob.id, "Fix the flaky checkout test"),
  sent(mo.id, "Raise the disk alert"),
  sent(bob.id, "Move shop-web to React 19", { status: "running" }),
  sent(priya.id, "Rewrite the CSV importer", { via: [bob.id] }),
  sent(cleo.id, "Answer the refund ticket"),
  sent(bob.id, "Add a dark mode to the docs site"),
  sent(mo.id, "Rotate the staging keys", { status: "failed", via: [lady.id] }),
  done(bob.id, "Bump the Node image", 10),
];

const lane = (name: string) => screen.getByRole("region", { name });
const rowOf = (name: string) =>
  within(lane(name)).queryByRole("group", { name: `${name} by teammate` });
const titles = (name: string) =>
  [...lane(name).querySelectorAll(".card .title")].map((title) => title.textContent);
const count = (name: string) => lane(name).querySelector(".head .count")?.textContent;
const face = (name: string, label: string) =>
  within(lane(name)).getByRole("button", { name: label });
const all = (name: string) => within(lane(name)).getByRole("button", { name: "All" });

function show(tasks: Task[]) {
  resetDesk(ash);
  useDesk.setState({ state: deskState(ash, { people }), sent: tasks });
  return render(<Sent />);
}

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

describe("Out's row of faces (unit S34)", () => {
  it("stands between a lane's head and its cards: All, then a face for each person, most cards first, then by name", () => {
    show(OUT());
    const row = rowOf("Waiting") as HTMLElement;
    expect(row).not.toBeNull();
    // Head, row, cards, in that order.
    const head = lane("Waiting").querySelector(".head");
    expect(head?.nextElementSibling).toBe(row);
    expect(row.nextElementSibling?.classList.contains("cards")).toBe(true);
    // "All" first and outside the faces that move; then the faces.
    const buttons = within(row).getAllByRole("button");
    expect(buttons[0]?.textContent).toBe("All");
    expect(buttons[0]?.closest(".slide")).toBeNull();
    expect(buttons.slice(1).map((one) => one.getAttribute("aria-label"))).toEqual([
      "Bob: 3 Spots",
      "Mo: 2 Spots",
      "Cleo: 1 Spot",
      "Priya: 1 Spot",
    ]);
    for (const one of buttons.slice(1)) expect(one.closest(".slide")).not.toBeNull();
  });

  it("has faces alone: no names and no counts in the row; each face's title and label say both", () => {
    show(OUT());
    const row = rowOf("Waiting") as HTMLElement;
    expect(row.textContent).toBe("All");
    const bobs = face("Waiting", "Bob: 3 Spots");
    expect(bobs.getAttribute("title")).toBe("Bob: 3 Spots");
    expect(bobs.querySelector(".face.mini")).not.toBeNull();
    // "All" says how many the lane holds when the pointer rests on it.
    expect(all("Waiting").getAttribute("title")).toBe("Everyone: 7 Spots");
  });

  it("starts at All, marked as chosen; the lane shows every card and its count alone", () => {
    show(OUT());
    expect(all("Waiting").getAttribute("aria-pressed")).toBe("true");
    expect(all("Waiting").classList.contains("on")).toBe(true);
    for (const one of within(rowOf("Waiting") as HTMLElement)
      .getAllByRole("button")
      .slice(1)) {
      expect(one.getAttribute("aria-pressed")).toBe("false");
      expect(one.classList.contains("dim")).toBe(false);
    }
    expect(titles("Waiting")).toHaveLength(7);
    expect(count("Waiting")).toBe("7");
  });

  it("shows only that person's cards when a face is pressed, marks it, and says how many of how many", () => {
    show(OUT());
    fireEvent.click(face("Waiting", "Mo: 2 Spots"));
    expect(titles("Waiting")).toEqual(["Raise the disk alert", "Rotate the staging keys"]);
    expect(count("Waiting")).toBe("2 of 7");
    const mos = face("Waiting", "Mo: 2 Spots");
    expect(mos.getAttribute("aria-pressed")).toBe("true");
    expect(mos.classList.contains("on")).toBe(true);
    expect(all("Waiting").getAttribute("aria-pressed")).toBe("false");
    // The others are dim; the row and its faces stay as they were.
    expect(face("Waiting", "Bob: 3 Spots").classList.contains("dim")).toBe(true);
    expect(within(rowOf("Waiting") as HTMLElement).getAllByRole("button")).toHaveLength(5);
  });

  it("chooses one person at a time: another face takes the choice over", () => {
    show(OUT());
    fireEvent.click(face("Waiting", "Mo: 2 Spots"));
    fireEvent.click(face("Waiting", "Bob: 3 Spots"));
    expect(titles("Waiting")).toEqual([
      "Fix the flaky checkout test",
      "Move shop-web to React 19",
      "Add a dark mode to the docs site",
    ]);
    expect(count("Waiting")).toBe("3 of 7");
    expect(face("Waiting", "Mo: 2 Spots").getAttribute("aria-pressed")).toBe("false");
  });

  it("brings everyone back when the chosen face is pressed again, or All", () => {
    show(OUT());
    fireEvent.click(face("Waiting", "Cleo: 1 Spot"));
    expect(titles("Waiting")).toEqual(["Answer the refund ticket"]);
    expect(count("Waiting")).toBe("1 of 7");
    fireEvent.click(face("Waiting", "Cleo: 1 Spot"));
    expect(titles("Waiting")).toHaveLength(7);
    expect(count("Waiting")).toBe("7");
    expect(all("Waiting").getAttribute("aria-pressed")).toBe("true");

    fireEvent.click(face("Waiting", "Priya: 1 Spot"));
    fireEvent.click(all("Waiting"));
    expect(titles("Waiting")).toHaveLength(7);
    expect(face("Waiting", "Priya: 1 Spot").getAttribute("aria-pressed")).toBe("false");
    // All again changes nothing.
    fireEvent.click(all("Waiting"));
    expect(titles("Waiting")).toHaveLength(7);
  });

  it("counts a Spot that was passed on under the one who has it now (unit S40)", () => {
    show(OUT());
    // Bob passed Priya's on: it is not among Bob's three.
    fireEvent.click(face("Waiting", "Bob: 3 Spots"));
    expect(titles("Waiting")).not.toContain("Rewrite the CSV importer");
    fireEvent.click(face("Waiting", "Priya: 1 Spot"));
    expect(titles("Waiting")).toEqual(["Rewrite the CSV importer"]);
    expect(lane("Waiting").querySelector(".card .way")?.getAttribute("aria-label")).toBe(
      "You sent it to Bob. Bob passed it to Priya.",
    );
    expect(within(rowOf("Waiting") as HTMLElement).queryByRole("button", { name: /Lady/ })).toBe(
      null,
    );
  });

  it("filters each lane by itself", () => {
    show([...OUT(), done(mo.id, "Renew the certificates", 12)]);
    fireEvent.click(face("Waiting", "Mo: 2 Spots"));
    // Done: Bob and Mo, one each.
    expect(titles("Done")).toEqual(["Renew the certificates", "Bump the Node image"]);
    expect(count("Done")).toBe("2");
    fireEvent.click(face("Done", "Bob: 1 Spot"));
    expect(titles("Done")).toEqual(["Bump the Node image"]);
    expect(count("Done")).toBe("1 of 2");
    // Waiting kept its own choice.
    expect(count("Waiting")).toBe("2 of 7");
    expect(face("Waiting", "Mo: 2 Spots").getAttribute("aria-pressed")).toBe("true");
    expect(face("Done", "Mo: 1 Spot").getAttribute("aria-pressed")).toBe("false");
  });

  it("has no row in a lane whose cards are all one person's, or that has none", () => {
    const first = show(OUT());
    // Done holds Bob's alone.
    expect(rowOf("Done")).toBeNull();
    expect(count("Done")).toBe("1");
    first.unmount();
    show([sent(bob.id, "One"), sent(bob.id, "Two")]);
    expect(rowOf("Waiting")).toBeNull();
    expect(rowOf("Done")).toBeNull();
    expect(within(lane("Done")).getByText("No Spots")).toBeTruthy();
  });

  it("has the row in each of the three views", () => {
    for (const view of ["large", "thumbnails", "list"]) {
      localStorage.setItem("spot.view.sent", view);
      const { unmount } = show(OUT());
      expect(rowOf("Waiting"), view).not.toBeNull();
      fireEvent.click(face("Waiting", "Mo: 2 Spots"));
      const cards = lane("Waiting").querySelectorAll(".card");
      expect(cards, view).toHaveLength(2);
      expect(count("Waiting"), view).toBe("2 of 7");
      unmount();
    }
  });

  it("goes back to All when the chosen person's last card leaves the lane", () => {
    const tasks = OUT();
    show(tasks);
    fireEvent.click(face("Waiting", "Cleo: 1 Spot"));
    expect(count("Waiting")).toBe("1 of 7");
    const cleos = tasks.find((one) => one.title === "Answer the refund ticket") as Task;
    // Cleo is done with it: it leaves Waiting for Done.
    act(() =>
      useDesk.getState().putTask({
        ...cleos,
        status: "done",
        result: result(),
        updatedAt: "2026-12-04T12:00:00.000Z",
      }),
    );
    expect(count("Waiting")).toBe("6");
    expect(all("Waiting").getAttribute("aria-pressed")).toBe("true");
    expect(
      within(rowOf("Waiting") as HTMLElement).queryByRole("button", { name: /Cleo/ }),
    ).toBeNull();
    expect(useDesk.getState().outChosen).toEqual({});
    // Done has a row now, Bob and Cleo; a new Spot for Cleo in Waiting does not choose her again.
    expect(rowOf("Done")).not.toBeNull();
    act(() => useDesk.getState().putTask(sent(cleo.id, "Answer the next ticket")));
    expect(count("Waiting")).toBe("7");
    expect(all("Waiting").getAttribute("aria-pressed")).toBe("true");
  });

  it("goes back to All when the lane's row goes: every card left is the chosen person's", () => {
    const tasks = [sent(bob.id, "Bob's"), sent(mo.id, "Mo's")];
    show(tasks);
    fireEvent.click(face("Waiting", "Mo: 1 Spot"));
    act(() => useDesk.getState().putTask({ ...(tasks[0] as Task), status: "withdrawn" }));
    expect(rowOf("Waiting")).toBeNull();
    expect(count("Waiting")).toBe("1");
    expect(useDesk.getState().outChosen).toEqual({});
  });

  it("lets the choice go when the lane changes while Out is not open", () => {
    const tasks = OUT();
    const { unmount } = show(tasks);
    fireEvent.click(face("Waiting", "Priya: 1 Spot"));
    unmount();
    const priyas = tasks.find((one) => one.title === "Rewrite the CSV importer") as Task;
    act(() =>
      useDesk
        .getState()
        .putTask({ ...priyas, status: "rejected", updatedAt: "2026-12-04T12:00:00.000Z" }),
    );
    expect(useDesk.getState().outChosen).toEqual({});
    render(<Sent />);
    expect(all("Waiting").getAttribute("aria-pressed")).toBe("true");
  });

  it("is not on the Dashboard, on In, or in the bin", () => {
    resetDesk(ash);
    const passed = task({ title: "Passed", via: [], to: ash.id, from: bob.id });
    useDesk.setState({
      state: deskState(ash, { people }),
      sent: OUT(),
      runs: [
        run({ title: "Bob's", from: bob.id, state: "running" }),
        run({ title: "Mo's", from: mo.id, state: "running" }),
        run({ title: "Mo's too", from: mo.id, state: "done", endedAt: "2026-12-03T10:00:00.000Z" }),
        run({ title: "Lady's", from: lady.id, state: "done", endedAt: "2026-12-03T11:00:00.000Z" }),
      ],
      inbox: [passed, task({ title: "From Mo", from: mo.id, to: ash.id })],
    });
    const dashboard = render(<Dashboard />);
    expect(document.querySelector(".whose")).toBeNull();
    dashboard.unmount();
    const inbox = render(<Inbox />);
    expect(document.querySelector(".whose")).toBeNull();
    inbox.unmount();
    render(
      <BinBox
        items={[
          { task: sent(bob.id, "Gone", { status: "withdrawn" }), at: "2026-12-03T10:00:00.000Z" },
          {
            task: sent(mo.id, "Gone too", { status: "withdrawn" }),
            at: "2026-12-03T11:00:00.000Z",
          },
        ]}
        onOpen={() => {}}
        onClose={() => {}}
      />,
    );
    expect(document.querySelector(".whose")).toBeNull();
  });
});

describe("the choice across screens and a reload (unit S34)", () => {
  beforeEach(() => {
    resetDesk(null);
    useDesk.setState({ state: null });
    window.location.hash = "";
  });

  it("holds when I go to another screen and come back; nothing of it is kept for a reload", async () => {
    const tasks = [...OUT(), done(mo.id, "Renew the certificates", 12)];
    fakeDesk({
      "GET /api/state": deskState(ash, { people }),
      "GET /api/tasks?box=inbox": [],
      "GET /api/tasks?box=sent": tasks,
      "GET /api/runs": [],
      "GET /api/tasks": tasks,
    });
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    const goTo = (hash: string) =>
      act(() => {
        window.location.hash = hash;
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
    goTo("#/sent");
    await waitFor(() => expect(rowOf("Waiting")).not.toBeNull());
    fireEvent.click(face("Waiting", "Mo: 2 Spots"));
    fireEvent.click(face("Done", "Bob: 1 Spot"));
    goTo("#/inbox");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("In");
    goTo("#/dashboard");
    goTo("#/sent");
    expect(count("Waiting")).toBe("2 of 7");
    expect(face("Waiting", "Mo: 2 Spots").getAttribute("aria-pressed")).toBe("true");
    expect(count("Done")).toBe("1 of 2");
    // Held in the app's memory alone: nothing in the browser's storage, and a new page (a reload)
    // starts with no choice, at All.
    expect(Object.keys(localStorage).filter((key) => !key.startsWith("spot.view"))).toEqual([]);
    expect(sessionStorage.length).toBe(0);
    expect(useDesk.getInitialState().outChosen).toEqual({});
  });
});

describe("moving the faces (unit S34)", () => {
  /** The faces' strip with a width, a width of faces and a place, as a browser lays it out. */
  function laidOut(slide: HTMLElement, width: number, content: number) {
    let left = 0;
    Object.defineProperty(slide, "clientWidth", { configurable: true, get: () => width });
    Object.defineProperty(slide, "scrollWidth", { configurable: true, get: () => content });
    Object.defineProperty(slide, "scrollLeft", {
      configurable: true,
      get: () => left,
      set: (to: number) => {
        left = Math.max(0, Math.min(content - width, to));
        slide.dispatchEvent(new Event("scroll"));
      },
    });
    return { at: () => left };
  }

  it("moves sideways with the wheel, and keeps the page still while it can move that way", () => {
    show(OUT());
    const slide = lane("Waiting").querySelector(".slide") as HTMLElement;
    const place = laidOut(slide, 100, 260);
    // Down the wheel: the faces move on, the page does not scroll.
    expect(fireEvent.wheel(slide, { deltaY: 60 })).toBe(false);
    expect(place.at()).toBe(60);
    // A pad's sideways scroll moves them too.
    expect(fireEvent.wheel(slide, { deltaX: 50, deltaY: 4 })).toBe(false);
    expect(place.at()).toBe(110);
    // Lines, not pixels.
    expect(fireEvent.wheel(slide, { deltaY: 3, deltaMode: 1 })).toBe(false);
    expect(place.at()).toBe(158);
    // At the end: the wheel is the page's again.
    expect(fireEvent.wheel(slide, { deltaY: 60 })).toBe(false);
    expect(place.at()).toBe(160);
    expect(fireEvent.wheel(slide, { deltaY: 60 })).toBe(true);
    // Back up to the start, then the page's; over "All" too, which is part of the row.
    expect(fireEvent.wheel(all("Waiting"), { deltaY: -100 })).toBe(false);
    expect(place.at()).toBe(60);
    expect(fireEvent.wheel(slide, { deltaY: -200 })).toBe(false);
    expect(place.at()).toBe(0);
    expect(fireEvent.wheel(slide, { deltaY: -10 })).toBe(true);
    // A pinch is the page's.
    expect(fireEvent.wheel(slide, { deltaY: 60, ctrlKey: true })).toBe(true);
    // So is a turn the page already scrolls with (one the browser will not let be stopped): the
    // faces stay where they are, so the two never move at once.
    act(() => {
      slide.dispatchEvent(
        new WheelEvent("wheel", { deltaY: 60, bubbles: true, cancelable: false }),
      );
    });
    expect(place.at()).toBe(0);
  });

  it("lets the page scroll when the faces fit", () => {
    show(OUT());
    const slide = lane("Waiting").querySelector(".slide") as HTMLElement;
    laidOut(slide, 300, 300);
    expect(fireEvent.wheel(slide, { deltaY: 60 })).toBe(true);
  });

  it("fades an end where faces are hidden, and only then", () => {
    show(OUT());
    const slide = lane("Waiting").querySelector(".slide") as HTMLElement;
    laidOut(slide, 100, 260);
    act(() => {
      slide.scrollLeft = 0;
    });
    expect([...slide.classList]).toEqual(["slide", "fade-end"]);
    act(() => {
      slide.scrollLeft = 80;
    });
    expect([...slide.classList]).toEqual(["slide", "fade-start", "fade-end"]);
    act(() => {
      slide.scrollLeft = 160;
    });
    expect([...slide.classList]).toEqual(["slide", "fade-start"]);
  });

  it("brings the face in focus into view, clear of the fade", () => {
    show(OUT());
    const slide = lane("Waiting").querySelector(".slide") as HTMLElement;
    const place = laidOut(slide, 100, 260);
    const priyas = face("Waiting", "Priya: 1 Spot");
    Object.defineProperty(priyas, "offsetLeft", { configurable: true, get: () => 190 });
    Object.defineProperty(priyas, "offsetWidth", { configurable: true, get: () => 40 });
    act(() => priyas.focus());
    expect(place.at()).toBe(190 + 40 + FADE - 100);
    const bobs = face("Waiting", "Bob: 3 Spots");
    Object.defineProperty(bobs, "offsetLeft", { configurable: true, get: () => 4 });
    Object.defineProperty(bobs, "offsetWidth", { configurable: true, get: () => 40 });
    act(() => bobs.focus());
    expect(place.at()).toBe(0);
  });

  it("chooses a face pressed by the mouse where it stands, half under the fade: the row does not slide under the pointer (S29's review)", () => {
    show(OUT());
    const slide = lane("Waiting").querySelector(".slide") as HTMLElement;
    const place = laidOut(slide, 100, 260);
    const priyas = face("Waiting", "Priya: 1 Spot");
    Object.defineProperty(priyas, "offsetLeft", { configurable: true, get: () => 80 });
    Object.defineProperty(priyas, "offsetWidth", { configurable: true, get: () => 40 });
    // As a browser does it: the press, the focus it gives, then the click.
    fireEvent.pointerDown(priyas);
    act(() => priyas.focus());
    expect(place.at()).toBe(0);
    fireEvent.click(priyas);
    expect(priyas.getAttribute("aria-pressed")).toBe("true");
    // The keyboard's focus still brings a face into view.
    act(() => priyas.blur());
    const bobs = face("Waiting", "Bob: 3 Spots");
    Object.defineProperty(bobs, "offsetLeft", { configurable: true, get: () => 190 });
    Object.defineProperty(bobs, "offsetWidth", { configurable: true, get: () => 40 });
    act(() => bobs.focus());
    expect(place.at()).toBe(190 + 40 + FADE - 100);
  });

  it("works out where the faces stand from the wheel's turn", () => {
    const at = { left: 0, max: 200, width: 120 };
    expect(sideways({ deltaX: 0, deltaY: 40, deltaMode: 0 }, at)).toBe(40);
    expect(sideways({ deltaX: 0, deltaY: -40, deltaMode: 0 }, at)).toBeNull();
    expect(sideways({ deltaX: 0, deltaY: 0, deltaMode: 0 }, at)).toBeNull();
    expect(sideways({ deltaX: 0, deltaY: 1, deltaMode: 2 }, at)).toBe(120);
    expect(sideways({ deltaX: 0, deltaY: 500, deltaMode: 0 }, at)).toBe(200);
    expect(sideways({ deltaX: 0, deltaY: 10, deltaMode: 0 }, { ...at, left: 200 })).toBeNull();
    expect(sideways({ deltaX: 0, deltaY: 10, deltaMode: 0 }, { ...at, max: 0 })).toBeNull();
    expect(hiddenEnds({ left: 0, max: 0, width: 100 })).toEqual({ start: false, end: false });
    expect(hiddenEnds({ left: 10, max: 50, width: 100 })).toEqual({ start: true, end: true });
    expect(inView({ left: 50, width: 40 }, { left: 0, max: 200, width: 200 })).toBe(0);
    expect(inView({ left: 10, width: 40 }, { left: 30, max: 200, width: 100 })).toBe(0);
  });
});
