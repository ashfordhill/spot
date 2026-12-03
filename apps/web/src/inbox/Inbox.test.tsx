import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, fakeDesk, lady, resetDesk, task } from "../testing.ts";
import { Inbox } from "./Inbox.tsx";

/* The inbox: its bar, its cards of two lines, and the words when nothing waits. */

const file = (name: string) => ({ id: `f-${name}`, name, size: 12, mime: "text/plain" });

describe("the inbox", () => {
  beforeEach(() => resetDesk(ash));

  it("with no tasks, says so in words in the dashed outline, and the bar has no number", () => {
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

  it("gives a card its second line: The Definition of Done, the proofs, the attachments, how long ago", () => {
    const sent = new Date(Date.now() - 12 * 60_000).toISOString();
    const waiting = task({
      title: "Fix the flaky checkout test",
      from: lady.id,
      done: {
        text: "The checkout test passes 50 runs in a row and a pull request is open.",
        proofs: ["pr-open", "file"],
      },
      files: [file("failing-run.log"), file("trace.txt")],
      createdAt: sent,
      updatedAt: sent,
    });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const card = screen.getByRole("button", { name: /Fix the flaky checkout test/ });
    // Line one: the edit icon on a paper tile, the title, the sender.
    expect(card.firstElementChild?.className).toBe("state paper");
    expect(card.firstElementChild?.querySelector("svg.tabler-icon-edit")).not.toBeNull();
    expect(card.querySelector(".title")?.getAttribute("title")).toBe(waiting.title);
    expect(card.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    // Line two.
    const line = card.querySelector(".sub") as HTMLElement;
    const two = line.querySelector(".two");
    expect(two?.textContent).toBe(waiting.done.text);
    expect(two?.getAttribute("title")).toBe(waiting.done.text);
    expect(within(line).getByRole("img", { name: "pull request open" }).className).toBe("chip sky");
    expect(within(line).getByRole("img", { name: "file" })).toBeTruthy();
    expect(within(line).getByRole("img", { name: "2 attachments" }).textContent).toBe("2");
    expect(line.querySelector(".ago")?.textContent).toBe("12 min");
    // In this order: the text, the proofs, the attachments, how long ago.
    expect([...line.children].map((child) => child.className)).toEqual([
      "two",
      "chip sky",
      "chip sky",
      "clip",
      "ago",
    ]);
  });

  it("leaves out the proofs and the paperclip when there are none", () => {
    act(() => useDesk.setState({ inbox: [task({ title: "Write the migration" })] }));
    render(<Inbox />);
    const line = screen.getByRole("button", { name: /Write the migration/ }).querySelector(".sub");
    expect([...(line?.children ?? [])].map((child) => child.className)).toEqual(["two", "ago"]);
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
