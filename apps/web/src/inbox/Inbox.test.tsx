import { type Run, type RunState, receivedAt, type Task } from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, lady, resetDesk, run, task } from "../testing.ts";
import { Inbox } from "./Inbox.tsx";

/* The inbox: its bar, the todo set's groups and their rows, and the words when nothing needs me. */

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
    expect(pill?.getAttribute("title")).toBe("2 to do");
    expect(document.querySelector(".topbar")?.textContent).toContain("Everything that needs you.");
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

/** A run of mine and the task Bob sent me that it runs, as the hub has it. */
const paused = (state: RunState, more: Partial<Run> = {}) => {
  const one = run({ state, ...more });
  const status = state === "failed" || state === "stopped" ? state : "running";
  return { run: one, task: task({ id: one.taskId, title: one.title, from: one.from, status }) };
};

/** Puts runs, their tasks and more in the store, as the desk gives them. */
const put = (pairs: { run: Run; task: Task }[], inbox: Task[] = [], sent: Task[] = []) =>
  act(() =>
    useDesk.setState({
      runs: pairs.map((pair) => pair.run),
      tasks: Object.fromEntries(pairs.map((pair) => [pair.task.id, pair.task])),
      inbox,
      sent,
    }),
  );

/** A task I sent Lady that she sent back. */
const sentBack = (title: string, reason: string, at: string) =>
  task({
    title,
    from: ash.id,
    to: lady.id,
    status: "rejected",
    events: [
      { at: "2026-12-02T09:00:00.000Z", by: ash.id, kind: "sent", text: "" },
      { at, by: lady.id, kind: "rejected", text: reason },
    ],
  });

describe("the inbox's groups (unit S21: everything that needs me)", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/inbox";
  });

  it("shows the groups one under another, each with its head line, only when it holds something", () => {
    put(
      [paused("needs-input", { title: "Asks", question: "Which branch?" })],
      [task({ title: "New one" })],
      [sentBack("Came back", "Which bucket?", "2026-12-02T10:00:00.000Z")],
    );
    render(<Inbox />);
    expect(document.querySelector(".topbar .pill")?.textContent).toBe("3");
    const groups = [...document.querySelectorAll(".task-queue > .queue-group")];
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual([
      "New",
      "Paused or failed",
      "Sent back",
    ]);
    const heads = groups.map((group) =>
      [...(group.querySelector(".queue-head")?.children ?? [])].map((part) => part.textContent),
    );
    expect(heads).toEqual([
      ["New1", "From", "Received"],
      ["Paused or failed1", "From", "Since"],
      ["Sent back1", "From", "Received"],
    ]);
    expect(groups.map((group) => group.querySelector(".card .title")?.textContent)).toEqual([
      "New one",
      "Asks",
      "Came back",
    ]);
    // No table of its own per group: the rows share one.
    expect(document.querySelectorAll(".task-queue")).toHaveLength(1);
  });

  it("leaves out a group that holds nothing; with nothing at all, says No tasks", () => {
    put([paused("failed", { title: "Broke" })]);
    render(<Inbox />);
    expect(
      [...document.querySelectorAll(".queue-group")].map((g) => g.getAttribute("aria-label")),
    ).toEqual(["Paused or failed"]);
    expect(screen.queryByText("No tasks")).toBeNull();
    act(() => useDesk.setState({ runs: [] }));
    expect(screen.getByText("No tasks")).toBeTruthy();
    expect(document.querySelector(".queue-group")).toBeNull();
    expect(document.querySelector(".topbar .pill")).toBeNull();
  });

  it("a paused row: the run's tile, the title, what matters, the task's sender and since when", () => {
    const since = new Date(2026, 11, 3, 14, 5).toISOString();
    const rows: [RunState, Partial<Run>, string, string][] = [
      ["needs-input", { question: "Which branch?" }, "needs input", "Which branch?"],
      [
        "needs-permission",
        { denied: [{ tool: "Bash", input: "git push" }] },
        "needs permission",
        "Bash git push",
      ],
      ["needs-proof", {}, "needs an artifact", "Waiting for an artifact"],
      ["failed", { error: "The tests cannot pass." }, "failed", "The tests cannot pass."],
      ["stopped", {}, "stopped", "Stopped"],
    ];
    put(
      rows.map(([state, more], i) =>
        paused(state, { title: `the ${state} run`, from: lady.id, since, ...more, id: `r-${i}` }),
      ),
    );
    render(<Inbox />);
    const group = screen.getByRole("region", { name: "Paused or failed" });
    for (const [state, , label, line] of rows) {
      const row = within(group).getByRole("button", { name: new RegExp(`the ${state} run`) });
      expect(row.firstElementChild?.getAttribute("aria-label")).toBe(label);
      expect(row.querySelector(".title")?.textContent).toBe(`the ${state} run`);
      expect(row.querySelector(".sub .two")?.textContent).toBe(line);
      expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
      const time = row.querySelector("time.ago") as HTMLElement;
      expect(time.textContent).toBe("Dec 3, 2:05 PM");
      expect(time.getAttribute("dateTime")).toBe(since);
    }
    // Neither running nor done is here.
    expect(within(group).getAllByRole("button")).toHaveLength(5);
  });

  it("a paused row opens its run", () => {
    put([paused("needs-input", { id: "r-asks", title: "Asks", question: "Which branch?" })]);
    render(<Inbox />);
    fireEvent.click(screen.getByRole("button", { name: /Asks/ }));
    expect(window.location.hash).toBe("#/run/r-asks");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a sent-back row: the spot-back tile, the reason, who sent it back and when; it opens to revise", () => {
    fakeDesk({});
    const when = new Date(2026, 11, 3, 9, 30).toISOString();
    put([], [], [sentBack("Move the cron jobs", "Which queue?", when)]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Sent back" })).getByRole("button", {
      name: /Move the cron jobs/,
    });
    const tile = row.firstElementChild as HTMLElement;
    expect(tile.getAttribute("aria-label")).toBe("sent back");
    expect(tile.querySelector("svg.spot-back")).not.toBeNull();
    expect(row.querySelector(".sub .two")?.textContent).toBe("Which queue?");
    expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    expect(row.querySelector("time.ago")?.textContent).toBe("Dec 3, 9:30 AM");
    fireEvent.click(row);
    const box = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(box.className).toContain("revise");
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
  });

  it("a run that turns paused while I look joins its group; one that runs again leaves it", () => {
    const asks = paused("running", { title: "Going" });
    put([asks]);
    render(<Inbox />);
    expect(screen.getByText("No tasks")).toBeTruthy();
    act(() =>
      useDesk.getState().putRun({ ...asks.run, state: "needs-input", question: "Which one?" }),
    );
    const group = screen.getByRole("region", { name: "Paused or failed" });
    expect(within(group).getByRole("button", { name: /Going/ })).toBeTruthy();
    act(() => useDesk.getState().putRun({ ...asks.run, state: "running" }));
    expect(screen.queryByRole("region", { name: "Paused or failed" })).toBeNull();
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
