import { type Run, type RunState, receivedAt, type Task, type TaskResult } from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { github, withGithubKinds } from "../test/github.ts";
import { ash, bob, fakeDesk, lady, resetDesk, result, run, task } from "../testing.ts";
import { Inbox } from "./Inbox.tsx";

/*
 * The inbox (unit S26): its bar, its two columns ("Requests": New, Review, Sent back; "Stopped or
 * failed": Stopped, Failed), their groups and rows, and the words when a column holds nothing.
 */

const file = (name: string) => ({ id: `f-${name}`, name, size: 12, mime: "text/plain" });
const REQUESTS_NONE = "Nothing new, nothing to review, nothing sent back.";
const STOPPED_NONE = "None of your runs is stopped or failed.";

/** The columns as shown: each one's name and count, its groups' names and counts, its dim line. */
const columns = () =>
  [...document.querySelectorAll(".inbox-columns > .task-queue")].map((column) => ({
    column: column.getAttribute("aria-label"),
    head: [...(column.querySelector(".queue-title")?.children ?? [])].map((p) => p.textContent),
    groups: [...column.querySelectorAll(".queue-group")].map((group) => [
      group.getAttribute("aria-label"),
      ...[...(group.querySelector(".queue-head")?.children ?? [])].map((p) => p.textContent),
    ]),
    none: column.querySelector(".queue-none")?.textContent ?? null,
  }));

describe("the inbox", () => {
  beforeEach(() => resetDesk(ash));

  it("with nothing in it: both columns, each saying so in one dim line; the bar has no number", () => {
    render(<Inbox />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Inbox");
    expect(document.querySelector(".pill")).toBeNull();
    expect(columns()).toEqual([
      { column: "Requests", head: ["Requests", "0"], groups: [], none: REQUESTS_NONE },
      {
        column: "Stopped or failed",
        head: ["Stopped or failed", "0"],
        groups: [],
        none: STOPPED_NONE,
      },
    ]);
    // No other empty state: no "No tasks", no picture.
    expect(screen.queryByText("No tasks")).toBeNull();
    expect(document.querySelector(".task.empty")).toBeNull();
  });

  it("puts the number in both columns on the bar", () => {
    put([pair("needs-input", { question: "Which?" })], [task(), task()]);
    render(<Inbox />);
    const pill = document.querySelector(".topbar .pill");
    expect(pill?.textContent).toBe("3");
    expect(pill?.getAttribute("title")).toBe("3 to do");
    expect(document.querySelector(".topbar")?.textContent).toContain("Everything that needs you.");
  });

  it("a New row: the New tile, the Definition of Done, 'Requested artifact:' and its chips, the sender, and the day and time it came", () => {
    withGithubKinds();
    const sent = new Date(2026, 11, 3, 14, 5).toISOString();
    const waiting = task({
      title: "Fix the flaky checkout test",
      from: lady.id,
      done: {
        text: "The checkout test passes 50 runs in a row and a pull request is open.",
        proofs: ["email", "github:pr-open", "file"],
      },
      files: [file("failing-run.log"), file("trace.txt")],
      events: [{ at: sent, by: lady.id, kind: "sent", text: "" }],
      createdAt: sent,
      updatedAt: sent,
    });
    act(() => useDesk.setState({ inbox: [waiting] }));
    render(<Inbox />);
    const card = screen.getByRole("button", { name: /Fix the flaky checkout test/ });
    const tile = card.firstElementChild as HTMLElement;
    expect(tile.className).toBe("state new");
    expect(tile.getAttribute("aria-label")).toBe("New");
    expect(tile.getAttribute("title")).toBe("New");
    expect(tile.querySelector("svg.spot-in")).not.toBeNull();
    expect(card.querySelector(".title")?.getAttribute("title")).toBe(waiting.title);
    expect(card.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    const line = card.querySelector(".sub") as HTMLElement;
    const two = line.querySelector(".two");
    expect(two?.textContent).toBe(waiting.done.text);
    expect(two?.getAttribute("title")).toBe(waiting.done.text);
    // The kinds asked for, labelled, in the order asked, each with its icon (the desk's kind's
    // own, unit S27) and its words.
    const asked = line.querySelector(".artifacts-row") as HTMLElement;
    expect([...asked.children].map((child) => child.textContent)).toEqual([
      "Requested artifact:",
      "Email",
      "Pull request · open",
      "File",
    ]);
    expect(
      [...asked.querySelectorAll(".chip .kind-icon")].map((icon) => icon.getAttribute("style")),
    ).toEqual([
      expect.stringContaining("/extensions/spot/email.svg"),
      expect.stringContaining("/extensions/github/github.svg"),
      expect.stringContaining("/extensions/spot/file.svg"),
    ]);
    expect(asked.querySelector(".chip svg")).toBeNull();
    // In my own time: month, day, hour, minute and AM or PM; no year.
    const received = card.querySelector("time.ago") as HTMLElement;
    expect(received.textContent).toBe("Dec 3, 2:05 PM");
    expect(received.getAttribute("dateTime")).toBe(sent);
    expect(received.getAttribute("title")).toBe("Received Dec 3, 2:05 PM");
    expect([...line.children].map((child) => child.className)).toEqual(["two", "artifacts-row"]);
  });

  it("has no attachment mark on a row: the files are the task box's (unit S26)", () => {
    act(() =>
      useDesk.setState({
        inbox: [task({ title: "With files", files: [file("a.log"), file("b.txt")] })],
      }),
    );
    render(<Inbox />);
    const card = screen.getByRole("button", { name: /With files/ });
    expect(card.querySelector(".clip")).toBeNull();
    expect(card.querySelector("svg.tabler-icon-paperclip")).toBeNull();
    expect(screen.queryByRole("img", { name: /attachment/ })).toBeNull();
  });

  it("draws a kind this desk does not have dim, in the task's label, and offers no Install on a row (unit S27)", () => {
    act(() =>
      useDesk.setState({
        extensions: [github()],
        inbox: [
          task({
            title: "Merge the fix",
            done: {
              text: "Merged.",
              proofs: ["github:pr-merged", "link"],
              labels: { "github:pr-merged": "Pull request · merged" },
            },
          }),
        ],
      }),
    );
    render(<Inbox />);
    const asked = screen
      .getByRole("button", { name: /Merge the fix/ })
      .querySelector(".artifacts-row") as HTMLElement;
    expect([...asked.children].map((child) => child.textContent)).toEqual([
      "Requested artifact:",
      "Pull request · merged",
      "Link",
    ]);
    const unknown = asked.querySelector(".chip.unknown");
    expect(unknown?.textContent).toBe("Pull request · merged");
    expect(unknown?.getAttribute("title")).toBe("From an extension this desk does not have");
    expect(unknown?.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-puzzle");
    expect(asked.querySelectorAll(".chip.unknown")).toHaveLength(1);
    expect(within(asked).queryByRole("button")).toBeNull();
  });

  it("leaves out the label and the chips when no artifact is asked for", () => {
    act(() => useDesk.setState({ inbox: [task({ title: "Write the migration" })] }));
    render(<Inbox />);
    const line = screen.getByRole("button", { name: /Write the migration/ }).querySelector(".sub");
    expect([...(line?.children ?? [])].map((child) => child.className)).toEqual(["two"]);
    expect(screen.queryByText("Requested artifact:")).toBeNull();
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
function pair(state: RunState, more: Partial<Run> = {}, done: Task["done"] | null = null) {
  const one = run({ state, ...more });
  const status = state === "failed" || state === "stopped" ? state : "running";
  return {
    run: one,
    task: task({
      id: one.taskId,
      title: one.title,
      from: one.from,
      status,
      ...(done ? { done } : {}),
    }),
  };
}

/** Puts runs, their tasks and more in the store, as the desk gives them. */
function put(pairs: { run: Run; task: Task }[], inbox: Task[] = [], sent: Task[] = []) {
  act(() =>
    useDesk.setState({
      runs: pairs.map((one) => one.run),
      tasks: Object.fromEntries(pairs.map((one) => [one.task.id, one.task])),
      inbox,
      sent,
    }),
  );
}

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

/** A task I sent Lady with "Review before done", done and waiting for my sign-off. */
const forReview = (title: string, at: string, more: Partial<TaskResult> = {}) =>
  task({
    title,
    from: ash.id,
    to: lady.id,
    status: "in-review",
    review: true,
    result: result({ summary: "Moved the jobs to the new queue.", endedAt: at, ...more }),
    events: [
      { at: "2026-12-02T09:00:00.000Z", by: ash.id, kind: "sent", text: "" },
      { at, by: lady.id, kind: "done", text: "" },
    ],
  });

describe("the inbox's two columns (unit S26: everything that needs me, and only that)", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/inbox";
  });

  it("Requests holds New, Review and Sent back; Stopped or failed holds Stopped and Failed; each head says its count", () => {
    put(
      [
        pair("needs-input", { title: "Asks", question: "Which branch?" }),
        pair("stopped", { title: "Halted" }),
        pair("failed", { title: "Broke", error: "No space left." }),
      ],
      [task({ title: "New one" })],
      [
        sentBack("Came back", "Which bucket?", "2026-12-02T10:00:00.000Z"),
        forReview("Look at it", "2026-12-02T11:00:00.000Z"),
      ],
    );
    render(<Inbox />);
    expect(document.querySelector(".topbar .pill")?.textContent).toBe("6");
    expect(columns()).toEqual([
      {
        column: "Requests",
        head: ["Requests", "3"],
        groups: [
          ["New", "New", "1"],
          ["Review", "Review", "1"],
          ["Sent back", "Sent back", "1"],
        ],
        none: null,
      },
      {
        column: "Stopped or failed",
        head: ["Stopped or failed", "3"],
        groups: [
          ["Stopped", "Stopped", "2"],
          ["Failed", "Failed", "1"],
        ],
        none: null,
      },
    ]);
    const titles = (name: string) =>
      [...(screen.getByRole("region", { name }).querySelectorAll(".card .title") ?? [])].map(
        (title) => title.textContent,
      );
    expect(titles("New")).toEqual(["New one"]);
    expect(titles("Review")).toEqual(["Look at it"]);
    expect(titles("Sent back")).toEqual(["Came back"]);
    expect(titles("Stopped")).toEqual(["Asks", "Halted"]);
    expect(titles("Failed")).toEqual(["Broke"]);
    // Two tables, side by side: Requests first.
    expect(document.querySelectorAll(".task-queue")).toHaveLength(2);
  });

  it("leaves out a group that holds nothing; a column with nothing says so, the other keeps its rows", () => {
    put([pair("failed", { title: "Broke" })]);
    render(<Inbox />);
    expect(columns()).toEqual([
      { column: "Requests", head: ["Requests", "0"], groups: [], none: REQUESTS_NONE },
      {
        column: "Stopped or failed",
        head: ["Stopped or failed", "1"],
        groups: [["Failed", "Failed", "1"]],
        none: null,
      },
    ]);
    act(() => useDesk.setState({ runs: [] }));
    expect(columns().map((column) => column.none)).toEqual([REQUESTS_NONE, STOPPED_NONE]);
    expect(document.querySelector(".queue-group")).toBeNull();
    expect(document.querySelector(".topbar .pill")).toBeNull();
  });

  it("a Stopped row says which stop it is; a Failed row, the error; each with its tile, the task's sender and since when", () => {
    const since = new Date(2026, 11, 3, 14, 5).toISOString();
    const missing = [{ kind: "file", value: "", ok: false, ask: "file" as const, label: "File" }];
    const rows: [RunState, Partial<Run>, string, string][] = [
      ["needs-input", { question: "Which branch?" }, "Stopped", "Has a question: Which branch?"],
      [
        "needs-permission",
        { denied: [{ tool: "Bash", input: "git push" }] },
        "Stopped",
        "Needs a permission before it can go on.",
      ],
      ["needs-proof", { proofs: missing }, "Stopped", "Needs an artifact: File."],
      ["stopped", {}, "Stopped", "Stopped by you."],
      ["failed", { error: "The tests cannot pass." }, "Failed", "The tests cannot pass."],
    ];
    put(
      rows.map(([state, more], i) =>
        pair(state, { title: `the ${state} run`, from: lady.id, since, ...more, id: `r-${i}` }),
      ),
    );
    render(<Inbox />);
    const column = screen.getByRole("region", { name: "Stopped or failed" });
    for (const [state, , tile, line] of rows) {
      const row = within(column).getByRole("button", { name: new RegExp(`the ${state} run`) });
      const square = row.firstElementChild as HTMLElement;
      expect(square.getAttribute("aria-label")).toBe(tile);
      expect(square.className).toBe(`state ${tile.toLowerCase()}`);
      expect(row.querySelector(".title")?.textContent).toBe(`the ${state} run`);
      expect(row.querySelector(".sub .two")?.textContent).toBe(line);
      expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
      const time = row.querySelector("time.ago") as HTMLElement;
      expect(time.textContent).toBe("Dec 3, 2:05 PM");
      expect(time.getAttribute("dateTime")).toBe(since);
      expect(time.getAttribute("title")).toBe("Since Dec 3, 2:05 PM");
    }
    // Neither running nor done is here.
    expect(within(column).getAllByRole("button")).toHaveLength(5);
  });

  it("a Stopped row of work its sender returned says what they want changed", () => {
    const back = pair("needs-input", {
      title: "Shorten the intro",
      question: "Bob wants changes: Shorter, please.",
    });
    back.task = {
      ...back.task,
      events: [
        { at: "2026-12-02T09:00:00.000Z", by: bob.id, kind: "sent", text: "" },
        { at: "2026-12-02T10:00:00.000Z", by: bob.id, kind: "returned", text: "Shorter, please." },
      ],
    };
    put([back]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Stopped" })).getByRole("button", {
      name: /Shorten the intro/,
    });
    expect(row.querySelector(".sub .two")?.textContent).toBe("Bob wants changes: Shorter, please.");
  });

  it("a Stopped row opens its run", () => {
    put([pair("needs-input", { id: "r-asks", title: "Asks", question: "Which branch?" })]);
    render(<Inbox />);
    fireEvent.click(screen.getByRole("button", { name: /Asks/ }));
    expect(window.location.hash).toBe("#/run/r-asks");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a Review row: the review tile, the summary, 'Handed back:' and its chips, who did it and when", () => {
    const when = new Date(2026, 11, 3, 11, 0).toISOString();
    const pr = {
      kind: "github:pr-open",
      value: "https://github.com/a/b/pull/7",
      ok: true,
      ask: "link" as const,
      label: "Pull request · open",
    };
    const email = {
      kind: "email",
      value: "Dana",
      ok: true,
      ask: "text" as const,
      label: "Email",
      checked: false,
    };
    put([], [], [forReview("Move the cron jobs", when, { proofs: [pr, email] })]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Review" })).getByRole("button", {
      name: /Move the cron jobs/,
    });
    const tile = row.firstElementChild as HTMLElement;
    expect(tile.getAttribute("aria-label")).toBe("Review");
    expect(tile.className).toBe("state review");
    expect(tile.querySelector("svg.tabler-icon-eye-check")).not.toBeNull();
    expect(row.querySelector(".sub .two")?.textContent).toBe("Moved the jobs to the new queue.");
    expect(
      [...(row.querySelector(".artifacts-row")?.children ?? [])].map((c) => c.textContent),
    ).toEqual(["Handed back:", "Pull request · open", "Email · sent to Dana"]);
    expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    expect(row.querySelector("time.ago")?.textContent).toBe("Dec 3, 11:00 AM");
  });

  it("a Sent back row: the spot-back tile, the reason, who sent it back and when; it opens to revise", () => {
    fakeDesk({});
    const when = new Date(2026, 11, 3, 9, 30).toISOString();
    put([], [], [sentBack("Move the cron jobs", "Which queue?", when)]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Sent back" })).getByRole("button", {
      name: /Move the cron jobs/,
    });
    const tile = row.firstElementChild as HTMLElement;
    expect(tile.getAttribute("aria-label")).toBe("Sent back");
    expect(tile.querySelector("svg.spot-back")).not.toBeNull();
    expect(row.querySelector(".sub .two")?.textContent).toBe("Which queue?");
    expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    expect(row.querySelector("time.ago")?.textContent).toBe("Dec 3, 9:30 AM");
    fireEvent.click(row);
    const box = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(box.className).toContain("revise");
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
  });

  it("a run that stops while I look joins Stopped; one that runs again leaves it", () => {
    const asks = pair("running", { title: "Going" });
    put([asks]);
    render(<Inbox />);
    expect(columns().map((column) => column.none)).toEqual([REQUESTS_NONE, STOPPED_NONE]);
    act(() =>
      useDesk.getState().putRun({ ...asks.run, state: "needs-input", question: "Which one?" }),
    );
    const group = screen.getByRole("region", { name: "Stopped" });
    expect(within(group).getByRole("button", { name: /Going/ })).toBeTruthy();
    act(() => useDesk.getState().putRun({ ...asks.run, state: "running" }));
    expect(screen.queryByRole("region", { name: "Stopped" })).toBeNull();
  });

  it("says neither 'Paused' nor 'Todo' anywhere (unit S26)", () => {
    put(
      [pair("needs-input", { question: "Which?" }), pair("failed", { error: "Boom." })],
      [task()],
      [sentBack("Back", "Why?", "2026-12-02T10:00:00.000Z")],
    );
    render(<Inbox />);
    expect(document.body.textContent).not.toMatch(/Paused|Todo|To review/);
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
