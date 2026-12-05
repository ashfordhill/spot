import {
  act,
  createEvent,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, fakeDesk, lady, person, resetDesk, task } from "../testing.ts";
import { Inbox } from "./Inbox.tsx";

/*
 * Passing a task on from the inbox (unit S13): dragging a card onto a face in the bar, or the
 * box's pass button and its row of faces; the card leaves at once, and comes back if the hub
 * says no; the small forward arrow on a card that was passed on.
 */

const mo = person("Mo");
const DRAGGED = "application/x-spot-task";

/** What a drag carries, as jsdom has no DataTransfer of its own. */
const carrying = () => ({
  setData: vi.fn(),
  getData: vi.fn(),
  types: [DRAGGED],
  effectAllowed: "all",
  dropEffect: "none",
});

const card = (title: string) => screen.getByRole("button", { name: new RegExp(title) });
const bar = () => document.querySelector(".topbar") as HTMLElement;
const faceIn = (name: string) => bar().querySelector(`.passto .at[title="${name}"]`) as HTMLElement;

describe("passing a task on", () => {
  beforeEach(() => {
    resetDesk(ash);
    // On the hub, in joining order: Bob, me, Lady, Mo.
    act(() => useDesk.setState({ state: deskState(ash, { people: [bob, ash, lady, mo] }) }));
  });

  it("dragging a card shows who may get it in the bar; a face under it lights; the drag's end puts them away", () => {
    const waiting = task({ title: "Write the migration", from: lady.id });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const lifted = card("Write the migration");
    expect(lifted.getAttribute("draggable")).toBe("true");
    expect(bar().querySelector(".passto")).toBeNull();

    const data = carrying();
    fireEvent.dragStart(lifted, { dataTransfer: data });
    expect(data.setData).toHaveBeenCalledWith(DRAGGED, waiting.id);
    expect(data.effectAllowed).toBe("move");
    // "pass to", then everyone but me and the sender, in the order the new-task box lists them.
    const passto = bar().querySelector(".passto") as HTMLElement;
    expect(passto.querySelector(".word")?.textContent).toBe("pass to");
    const faces = [...passto.querySelectorAll(".at")];
    expect(faces.map((face) => face.getAttribute("title"))).toEqual(["Bob", "Mo"]);
    expect(faces.every((face) => face.querySelector(".face.mini"))).toBe(true);
    // A title does not show mid-drag: each name is written under its face.
    expect(faces.map((face) => face.querySelector(".name")?.textContent)).toEqual(["Bob", "Mo"]);
    // Right after the screen's name, before anything else in the bar.
    expect(passto.previousElementSibling?.className).toBe("heading");
    // The card being moved goes dim.
    expect(lifted.className).toContain("lifted");

    fireEvent.dragEnter(faceIn("Mo"), { dataTransfer: data });
    fireEvent.dragOver(faceIn("Mo"), { dataTransfer: data });
    expect(faceIn("Mo").className).toBe("at over");
    expect(faceIn("Bob").className).toBe("at");
    fireEvent.dragLeave(faceIn("Mo"), { relatedTarget: document.body });
    expect(faceIn("Mo").className).toBe("at");
    fireEvent.dragOver(faceIn("Bob"), { dataTransfer: data });
    expect(faceIn("Bob").className).toBe("at over");

    // Let go anywhere else: nothing happens, and the faces go.
    fireEvent.dragEnd(lifted, { dataTransfer: data });
    expect(bar().querySelector(".passto")).toBeNull();
    expect(lifted.className).not.toContain("lifted");
    expect(card("Write the migration")).toBeTruthy();
  });

  it("dropping it on a face passes it there: the card leaves at once", async () => {
    const waiting = task({ title: "Write the migration", from: lady.id });
    // The desk answers only when told to, so what shows before its answer can be seen.
    let answer: () => void = () => {};
    const calls: { path: string; body: unknown }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string, init?: RequestInit) => {
        const body = JSON.parse(String(init?.body));
        calls.push({ path, body });
        await new Promise<void>((done) => {
          answer = done;
        });
        return Response.json({ ...waiting, ...body, via: [ash.id] });
      }),
    );
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const data = carrying();
    fireEvent.dragStart(card("Write the migration"), { dataTransfer: data });
    fireEvent.dragOver(faceIn("Bob"), { dataTransfer: data });
    fireEvent.drop(faceIn("Bob"), { dataTransfer: data });

    // Gone before the desk has answered; the faces are put away too.
    expect(screen.queryByRole("button", { name: /Write the migration/ })).toBeNull();
    expect(bar().querySelector(".passto")).toBeNull();
    expect(document.querySelector(".pill")).toBeNull();
    await waitFor(() => expect(calls).toHaveLength(1));
    expect(calls[0]).toEqual({ path: `/api/tasks/${waiting.id}/pass`, body: { to: bob.id } });
    await act(async () => answer());
    await waitFor(() => expect(useDesk.getState().inbox).toEqual([]));
    expect(screen.queryByRole("button", { name: /Write the migration/ })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("a pass the hub refuses puts the card back and says why", async () => {
    const waiting = task({ title: "Write the migration", from: lady.id });
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { error: "You cannot pass this Spot on now: it is running." },
          {
            status: 409,
          },
        ),
      ),
    );
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const data = carrying();
    fireEvent.dragStart(card("Write the migration"), { dataTransfer: data });
    fireEvent.drop(faceIn("Mo"), { dataTransfer: data });
    expect(screen.queryByRole("button", { name: /Write the migration/ })).toBeNull();
    const slip = await screen.findByRole("alert");
    expect(slip.textContent).toBe("You cannot pass this Spot on now: it is running.");
    expect(slip.className).toBe("slip bad");
    expect(card("Write the migration")).toBeTruthy();
  });

  it("a drag that carries something else (a file) lights nothing and passes nothing", () => {
    const waiting = task({ title: "Write the migration", from: lady.id });
    const calls = fakeDesk({});
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    fireEvent.dragStart(card("Write the migration"), { dataTransfer: carrying() });
    const file = { ...carrying(), types: ["Files"] };
    fireEvent.dragOver(faceIn("Bob"), { dataTransfer: file });
    expect(faceIn("Bob").className).toBe("at");
    fireEvent.drop(faceIn("Bob"), { dataTransfer: file });
    expect(calls).toEqual([]);
    expect(card("Write the migration")).toBeTruthy();
  });

  it("a card that leaves while it is dragged (withdrawn) takes its faces with it", () => {
    const waiting = task({ title: "Write the migration", from: lady.id });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    fireEvent.dragStart(card("Write the migration"), { dataTransfer: carrying() });
    expect(bar().querySelector(".passto")).not.toBeNull();
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        status: "withdrawn",
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    expect(bar().querySelector(".passto")).toBeNull();
  });

  it("held near either end of a row of faces that does not fit, a dragged card scrolls it", () => {
    const many = Array.from({ length: 30 }, (_, at) => person(`Person ${at}`));
    act(() => useDesk.setState({ state: deskState(ash, { people: [ash, ...many] }) }));
    const waiting = task({ title: "Write the migration", from: many[0]?.id });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const data = carrying();
    fireEvent.dragStart(card("Write the migration"), { dataTransfer: data });
    const row = bar().querySelector(".passto .faces") as HTMLElement;
    expect(row.querySelectorAll(".at")).toHaveLength(29);
    row.getBoundingClientRect = () => ({ left: 600, right: 1000 }) as DOMRect;
    row.scrollLeft = 100;
    // jsdom has no DragEvent: the pointer's place is put on the event by hand.
    const overAt = (clientX: number) => {
      const event = createEvent.dragOver(row, { dataTransfer: data });
      Object.defineProperty(event, "clientX", { value: clientX });
      fireEvent(row, event);
    };
    overAt(990);
    expect(row.scrollLeft).toBe(112);
    overAt(610);
    overAt(610);
    expect(row.scrollLeft).toBe(88);
    overAt(800);
    expect(row.scrollLeft).toBe(88);
  });

  it("with nobody to pass to (only me and the sender on the hub), nothing can be picked up", () => {
    act(() => useDesk.setState({ state: deskState(ash, { people: [bob, ash] }) }));
    const waiting = task({ title: "Write the migration", from: bob.id });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const lone = card("Write the migration");
    expect(lone.getAttribute("draggable")).toBeNull();
    fireEvent.dragStart(lone, { dataTransfer: carrying() });
    expect(bar().querySelector(".passto")).toBeNull();
  });

  it('a row passed on to me is under "Forwarded to you", the way it came in faces on its first line (unit S31; S40)', () => {
    const passed = task({ title: "Bump the SDK", from: mo.id, via: [lady.id, bob.id] });
    const plain = task({ title: "Fix the test", from: bob.id });
    act(() => useDesk.setState({ inbox: [passed, plain] }));
    render(<Inbox />);
    const row = card("Bump the SDK");
    expect(row.closest(".queue-group")?.getAttribute("aria-label")).toBe("Forwarded to you");
    expect(row.querySelector(".state")).toBeNull();
    // Passed on twice: four faces and two Forwarded marks, the whole way in its words; under the
    // title, at the left (a way of four faces). No sender's face and name; the time alone.
    expect(row.querySelector(".r1 .who")).toBeNull();
    const way = row.querySelector(".r1 .way") as HTMLElement;
    expect(way.className).toBe("way long");
    expect(way.getAttribute("aria-label")).toBe(
      "Mo sent it to Lady Allady. Lady Allady passed it to Bob. Bob passed it to you.",
    );
    expect(way.querySelectorAll(".face")).toHaveLength(4);
    expect(way.querySelectorAll(".mark")).toHaveLength(2);
    const end = row.querySelector(".r2 .row-when") as HTMLElement;
    expect([...end.children].map((child) => child.className)).toEqual(["ago"]);
    // It can still be picked up and passed on.
    expect(row.getAttribute("draggable")).toBe("true");
    const straight = card("Fix the test");
    expect(straight.closest(".queue-group")?.getAttribute("aria-label")).toBe("Sent to you");
    expect(straight.querySelector(".way")).toBeNull();
    expect(straight.querySelector(".r1 .who .name")?.textContent).toBe("Bob");
    expect(document.querySelector(".passed")).toBeNull();
  });
});

describe("passing a task on from the box", () => {
  beforeEach(() => {
    resetDesk(ash);
    act(() => useDesk.setState({ state: deskState(ash, { people: [bob, ash, lady, mo] }) }));
    fakeDesk({
      "GET /api/settings": {
        agent: "fake",
        model: null,
        permission: "edits",
        folders: [],
        extensions: [],
      },
      "GET /api/agents": [
        { id: "fake", name: "Fake", ok: true, version: "1", reason: null, models: [] },
      ],
    });
  });

  const openBox = (title: string) => {
    fireEvent.click(card(title));
    return screen.getByRole("dialog", { name: title });
  };

  it("the third round button shows the row of faces in the prompt's place; pressed again, puts it away", () => {
    const waiting = task({ title: "Write the migration", from: lady.id, prompt: "Up and down." });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const box = openBox("Write the migration");
    const passOn = within(box).getByRole("button", { name: "Pass it on" });
    expect(passOn.getAttribute("title")).toBe("Pass it on");
    expect(passOn.className).toBe("round paper sticker press");
    expect(passOn.getAttribute("aria-pressed")).toBe("false");
    expect(passOn.querySelector("svg.spot-forward")).not.toBeNull();
    // Beside send back, before the chips.
    expect(passOn.previousElementSibling?.getAttribute("aria-label")).toBe("Send back");
    expect(passOn.nextElementSibling?.className).toBe("mid");

    fireEvent.click(passOn);
    expect(passOn.getAttribute("aria-pressed")).toBe("true");
    expect(within(box).queryByLabelText("Prompt")).toBeNull();
    const row = box.querySelector(".slot.passing .passrow") as HTMLElement;
    // Captioned as the slots of the box are ("Prompt", "Why?").
    expect(box.querySelector(".slot.passing > .cap")?.textContent).toBe("Pass to");
    const picks = [...row.querySelectorAll("button.pick")];
    expect(picks.map((pick) => pick.querySelector(".name")?.textContent)).toEqual(["Bob", "Mo"]);
    expect(picks.map((pick) => pick.getAttribute("title"))).toEqual(["Bob", "Mo"]);
    expect(picks.every((pick) => pick.querySelector(".face:not(.mini)"))).toBe(true);
    // Run is still there, as before.
    expect(within(box).getByRole("button", { name: "Run" })).toBeTruthy();

    fireEvent.click(passOn);
    expect(box.querySelector(".passrow")).toBeNull();
    expect((within(box).getByLabelText("Prompt") as HTMLTextAreaElement).value).toBe(
      "Up and down.",
    );
  });

  it("opening the send-back slot puts the row away, and the other way round", () => {
    const waiting = task({ title: "Write the migration", from: lady.id });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const box = openBox("Write the migration");
    fireEvent.click(within(box).getByRole("button", { name: "Pass it on" }));
    fireEvent.click(within(box).getByRole("button", { name: "Send back" }));
    expect(box.querySelector(".passrow")).toBeNull();
    expect(within(box).getByLabelText("Why?")).toBeTruthy();
    fireEvent.click(within(box).getByRole("button", { name: "Pass it on" }));
    expect(within(box).queryByLabelText("Why?")).toBeNull();
    expect(box.querySelector(".passrow")).not.toBeNull();
    expect(within(box).getByRole("button", { name: "Send back" })).toBeTruthy();
  });

  it("pressing a face passes the task and closes the box; the card leaves at once", async () => {
    const waiting = task({ title: "Write the migration", from: lady.id });
    const calls = fakeDesk({
      [`POST /api/tasks/${waiting.id}/pass`]: { ...waiting, to: mo.id, via: [ash.id] },
    });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const box = openBox("Write the migration");
    fireEvent.click(within(box).getByRole("button", { name: "Pass it on" }));
    fireEvent.click(within(box).getByRole("button", { name: "Pass it to Mo" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: /Write the migration/ })).toBeNull();
    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        path: `/api/tasks/${waiting.id}/pass`,
        body: { to: mo.id },
      }),
    );
    await waitFor(() => expect(useDesk.getState().inbox).toEqual([]));
  });

  it("with nobody to pass to, the button is not shown", () => {
    act(() => useDesk.setState({ state: deskState(ash, { people: [bob, ash] }) }));
    const waiting = task({ title: "Write the migration", from: bob.id });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const box = openBox("Write the migration");
    expect(within(box).queryByRole("button", { name: "Pass it on" })).toBeNull();
    expect(within(box).getByRole("button", { name: "Send back" })).toBeTruthy();
  });

  it("the box's head is the way it came, in faces at 32px with its marks, in place of 'from' and the rest (unit S40)", () => {
    const passed = task({ title: "Bump the SDK", from: mo.id, via: [lady.id, bob.id] });
    act(() => useDesk.setState({ inbox: [passed] }));
    render(<Inbox />);
    const box = openBox("Bump the SDK");
    const top = box.querySelector(".top") as HTMLElement;
    expect([...top.children].map((child) => child.className)).toEqual(["", "way large long"]);
    expect(top.textContent).toBe("Bump the SDK");
    expect(top.querySelector(".whom, .via, .who")).toBeNull();
    const way = top.querySelector(".way") as HTMLElement;
    expect(way.getAttribute("title")).toBe(
      "Mo sent it to Lady Allady. Lady Allady passed it to Bob. Bob passed it to you.",
    );
    // Mo, the arrow, Lady, the mark, Bob, the mark, me: in order, the faces at 32px.
    expect([...way.children].map((child) => child.getAttribute("class"))).toEqual([
      "face mini",
      "i arrow spot-to",
      "face mini",
      "i mark spot-forward",
      "face mini",
      "i mark spot-forward",
      "face mini",
    ]);
    expect([...way.querySelectorAll(".face")].map((face) => face.getAttribute("style"))).toEqual(
      [mo, lady, bob, ash].map((one) => expect.stringContaining(one.avatar.colour)),
    );
    // Mo may not get it back from me (he sent it); Lady and Bob may.
    fireEvent.click(within(box).getByRole("button", { name: "Pass it on" }));
    expect(
      [...box.querySelectorAll(".passrow .pick")].map((pick) => pick.getAttribute("title")),
    ).toEqual(["Bob", "Lady Allady"]);
  });
});
