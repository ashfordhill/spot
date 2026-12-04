import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, lady, resetDesk, task } from "../testing.ts";
import { Inbox, receivedAt } from "./Inbox.tsx";

/* The inbox: its bar, its task rows, and the words when nothing waits. */

const file = (name: string) => ({ id: `f-${name}`, name, size: 12, mime: "text/plain" });

describe("the inbox", () => {
  beforeEach(() => resetDesk(ash));

  it("with no tasks, shows an empty state and the bar has no number", () => {
    render(<Inbox />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Inbox");
    expect(document.querySelector(".pill")).toBeNull();
    const empty = document.querySelector(".task.empty") as HTMLElement;
    expect(within(empty).getByText("No tasks").className).toBe("none");
    expect(within(empty).getByText("Tasks sent to you land here.").className).toBe("hint");
    // Plain words now: no picture standing for them, no dot.
    expect(empty.getAttribute("role")).toBeNull();
    expect(empty.getAttribute("aria-label")).toBeNull();
    expect(empty.querySelector("svg")).toBeNull();
    expect(screen.queryByRole("img", { name: "Nothing waiting" })).toBeNull();
  });

  it("puts the number waiting on the bar", () => {
    act(() => useDesk.setState({ inbox: [task(), task()] }));
    render(<Inbox />);
    const pill = document.querySelector(".topbar .pill");
    expect(pill?.textContent).toBe("2");
    expect(pill?.getAttribute("title")).toBe("2 waiting");
  });

  it("shows the Definition of Done, proofs, attachments, sender, and the day and time it came", () => {
    const sent = new Date(2026, 11, 3, 14, 5).toISOString();
    const waiting = task({
      title: "Fix the flaky checkout test",
      from: lady.id,
      done: {
        text: "The checkout test passes 50 runs in a row and a pull request is open.",
        proofs: ["pr-open", "file"],
      },
      files: [file("failing-run.log"), file("trace.txt")],
      events: [{ at: sent, by: lady.id, kind: "sent", text: "" }],
      createdAt: sent,
      updatedAt: sent,
    });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const card = screen.getByRole("button", { name: /Fix the flaky checkout test/ });
    expect(card.firstElementChild?.className).toBe("state paper");
    expect(card.firstElementChild?.querySelector("svg.tabler-icon-edit")).not.toBeNull();
    expect(card.querySelector(".title")?.getAttribute("title")).toBe(waiting.title);
    expect(card.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    const line = card.querySelector(".sub") as HTMLElement;
    const two = line.querySelector(".two");
    expect(two?.textContent).toBe(waiting.done.text);
    expect(two?.getAttribute("title")).toBe(waiting.done.text);
    expect(within(line).getByRole("img", { name: "pull request open" }).className).toBe("chip sky");
    expect(within(line).getByRole("img", { name: "file" })).toBeTruthy();
    expect(within(line).getByRole("img", { name: "2 attachments" }).textContent).toBe("2");
    // In my own time: month, day, hour, minute and AM or PM; no year.
    const received = card.querySelector("time.ago") as HTMLElement;
    expect(received.textContent).toBe("Dec 3, 2:05 PM");
    expect(received.getAttribute("dateTime")).toBe(sent);
    expect([...line.children].map((child) => child.className)).toEqual(["two", "evidence"]);
  });

  it("leaves out the proofs and the paperclip when there are none", () => {
    act(() => useDesk.setState({ inbox: [task({ title: "Write the migration" })] }));
    render(<Inbox />);
    const line = screen.getByRole("button", { name: /Write the migration/ }).querySelector(".sub");
    expect([...(line?.children ?? [])].map((child) => child.className)).toEqual(["two"]);
  });

  it("opens the task box when a card is pressed", () => {
    fakeDesk({ "GET /api/settings": {}, "GET /api/agents": [] });
    act(() => useDesk.setState({ inbox: [task({ title: "Bump the SDK" })] }));
    render(<Inbox />);
    fireEvent.click(screen.getByRole("button", { name: /Bump the SDK/ }));
    const box = screen.getByRole("dialog", { name: "Bump the SDK" });
    expect(box.querySelector(".box.receive")).not.toBeNull();
    // The box for a received task has no heading of its own.
    expect(within(screen.getByRole("dialog")).queryByText("Send a task")).toBeNull();
  });
});

describe("when a task reached me", () => {
  const at = (hour: number) => new Date(Date.UTC(2026, 11, 3, hour)).toISOString();

  it("is when it was sent, or sent again after I sent it back", () => {
    const sent = { at: at(9), by: bob.id, kind: "sent" as const, text: "" };
    expect(receivedAt(task({ to: ash.id, events: [sent] }), ash.id)).toBe(at(9));
    const again = task({
      to: ash.id,
      events: [
        sent,
        { at: at(10), by: ash.id, kind: "rejected", text: "Which one?" },
        { at: at(11), by: bob.id, kind: "revised", text: "" },
      ],
    });
    expect(receivedAt(again, ash.id)).toBe(at(11));
  });

  it("is when it was passed to me, not when it was first sent", () => {
    const passed = task({
      to: ash.id,
      via: [lady.id],
      events: [
        { at: at(9), by: bob.id, kind: "sent", text: "" },
        { at: at(13), by: lady.id, kind: "passed", text: ash.id },
      ],
    });
    expect(receivedAt(passed, ash.id)).toBe(at(13));
    // Passed on by me and back to me again: the last time it came.
    const round = task({
      to: ash.id,
      via: [ash.id, lady.id],
      events: [
        { at: at(9), by: bob.id, kind: "sent", text: "" },
        { at: at(10), by: ash.id, kind: "passed", text: lady.id },
        { at: at(12), by: lady.id, kind: "passed", text: ash.id },
      ],
    });
    expect(receivedAt(round, ash.id)).toBe(at(12));
  });

  it("is when it was made, for a task with no such event", () => {
    const old = task({ events: [], createdAt: at(8) });
    expect(receivedAt(old, ash.id)).toBe(at(8));
  });
});
