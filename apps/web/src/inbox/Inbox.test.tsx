import {
  type Handled,
  type Run,
  type RunState,
  receivedAt,
  type Task,
  type TaskResult,
} from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { github, withGithubKinds } from "../test/github.ts";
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
import { Inbox } from "./Inbox.tsx";

/*
 * In (unit S31; the inbox before): its bar, its two columns ("New" at the left, with its groups
 * "Sent to you", "Forwarded to you", "Sent back to you" and "To review"; "Forwarded" over "Sent
 * back" at the right, my records), their rows, and the words when a list holds nothing.
 */

const file = (name: string) => ({ id: `f-${name}`, name, size: 12, mime: "text/plain" });
const mo = person("Mo");

/**
 * The lists as shown: each one's name, its head's words (name, count, and a record list's line),
 * its groups' names and their heads' words, its dim line.
 */
const lists = () =>
  [...document.querySelectorAll(".inbox-columns .task-queue")].map((list) => ({
    list: list.getAttribute("aria-label"),
    head: [...(list.querySelector(".queue-title")?.querySelectorAll(":scope > span") ?? [])].map(
      (p) => p.textContent,
    ),
    groups: [...list.querySelectorAll(".queue-group")].map((group) => [
      group.getAttribute("aria-label"),
      ...[...(group.querySelector(".queue-head")?.querySelectorAll(":scope > span") ?? [])].map(
        (p) => p.textContent,
      ),
    ]),
    none: list.querySelector(".queue-none")?.textContent ?? null,
  }));

const EMPTY = [
  { list: "New", head: ["New", "0"], groups: [], none: "Nothing new." },
  {
    list: "Forwarded",
    head: ["Forwarded", "0", "You passed these on"],
    groups: [],
    none: "Nothing forwarded.",
  },
  {
    list: "Sent back",
    head: ["Sent back", "0", "You sent these back"],
    groups: [],
    none: "Nothing sent back.",
  },
];

/** The titles of the rows of a group or a list, in order. */
const titles = (name: string) =>
  [...screen.getByRole("region", { name }).querySelectorAll(".card .title")].map(
    (title) => title.textContent,
  );

/** A run of mine and the task Bob sent me that it runs, as the hub has it. */
function pair(state: RunState, more: Partial<Run> = {}) {
  const one = run({ state, ...more });
  const status = state === "failed" || state === "stopped" ? state : "running";
  return {
    run: one,
    task: task({ id: one.taskId, title: one.title, from: one.from, status }),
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

/** My desk's records: what I passed on and what I sent back. */
function records(handled: Handled[], tasks: Task[] = []) {
  act(() =>
    useDesk.setState((desk) => ({
      state: deskState(ash, { people: [bob, ash, lady, mo], handled }),
      tasks: { ...desk.tasks, ...Object.fromEntries(tasks.map((one) => [one.id, one])) },
    })),
  );
}

/** A task sent to me straight, received at `at`. */
const sentAt = (title: string, at: string, more: Partial<Task> = {}) =>
  task({ title, events: [{ at, by: bob.id, kind: "sent", text: "" }], ...more });

/** A task Lady passed to me, received at `at`. */
const passedAt = (title: string, at: string) =>
  task({
    title,
    via: [lady.id],
    events: [
      { at: "2026-12-02T08:00:00.000Z", by: bob.id, kind: "sent", text: "" },
      { at, by: lady.id, kind: "passed", text: ash.id },
    ],
  });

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

/** My record of a task Bob sent me that I passed on to Lady (or sent back to Bob). */
const record = (
  title: string,
  what: "forwarded" | "sent-back",
  at: string,
  more = {},
): Handled => ({
  taskId: `t-${title}`,
  title,
  from: bob.id,
  what,
  to: what === "forwarded" ? lady.id : null,
  via: [],
  reason: what === "sent-back" ? "Not mine: the feed is Mo's." : null,
  summary: null,
  artifact: null,
  at,
  ...more,
});

describe("In (unit S31)", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/inbox";
  });

  it("with nothing in it: New, Forwarded and Sent back, each saying so in one dim line; the bar has no number", () => {
    render(<Inbox />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("In");
    expect(document.querySelector(".topbar")?.textContent).toContain("What others sent you.");
    expect(document.querySelector(".pill")).toBeNull();
    expect(lists()).toEqual(EMPTY);
    // New at the left; Forwarded over Sent back at the right.
    const columns = document.querySelector(".inbox-columns") as HTMLElement;
    expect([...columns.children].map((child) => child.className)).toEqual([
      "task-queue",
      "records",
    ]);
    // No other empty state: no "No tasks", no picture, no "Stopped or failed".
    expect(screen.queryByText("No tasks")).toBeNull();
    expect(document.querySelector(".task.empty")).toBeNull();
    expect(screen.queryByRole("region", { name: "Stopped or failed" })).toBeNull();
  });

  it("counts New alone on the bar: not the runs that need action, not the records", () => {
    put([pair("needs-input", { question: "Which?" }), pair("failed")], [task(), task()]);
    records([record("Passed", "forwarded", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    const pill = document.querySelector(".topbar .pill");
    expect(pill?.textContent).toBe("2");
    expect(pill?.getAttribute("title")).toBe("2 new");
    expect(lists()[0]?.head).toEqual(["New", "2"]);
  });

  it("has New's groups in order, each with its state's icon, its name and its count, oldest first", () => {
    put(
      [],
      [
        sentAt("Later", "2026-12-02T10:30:00.000Z"),
        passedAt("Passed late", "2026-12-02T10:40:00.000Z"),
        sentAt("Sooner", "2026-12-02T10:10:00.000Z"),
        passedAt("Passed soon", "2026-12-02T10:20:00.000Z"),
      ],
      [
        forReview("Look at it", "2026-12-02T11:00:00.000Z"),
        sentBack("Came back", "Which bucket?", "2026-12-02T10:00:00.000Z"),
      ],
    );
    render(<Inbox />);
    expect(lists()[0]).toEqual({
      list: "New",
      head: ["New", "6"],
      groups: [
        ["Sent to you", "Sent to you", "2"],
        ["Forwarded to you", "Forwarded to you", "2"],
        ["Sent back to you", "Sent back to you", "1"],
        ["To review", "To review", "1"],
      ],
      none: null,
    });
    expect(titles("Sent to you")).toEqual(["Sooner", "Later"]);
    expect(titles("Forwarded to you")).toEqual(["Passed soon", "Passed late"]);
    expect(titles("Sent back to you")).toEqual(["Came back"]);
    expect(titles("To review")).toEqual(["Look at it"]);
    // Each head's icon is its state's: the spot coming in, going on, going back; the eye.
    const icons = [...document.querySelectorAll(".queue-head")].map(
      (head) => head.firstElementChild?.getAttribute("class") ?? "",
    );
    expect(icons[0]).toContain("spot-in");
    expect(icons[1]).toContain("spot-forward");
    expect(icons[2]).toContain("spot-back");
    expect(icons[3]).toContain("tabler-icon-eye-check");
    // And each row's tile.
    const tiles = (name: string) =>
      [...screen.getByRole("region", { name }).querySelectorAll(".card .state")].map((tile) =>
        tile.getAttribute("aria-label"),
      );
    expect(tiles("Sent to you")).toEqual(["New", "New"]);
    expect(tiles("Forwarded to you")).toEqual(["Forwarded", "Forwarded"]);
    expect(tiles("Sent back to you")).toEqual(["Sent back"]);
    expect(tiles("To review")).toEqual(["Review"]);
  });

  it("leaves out a group that holds nothing, and says 'Nothing new.' once New holds nothing", () => {
    put([], [passedAt("Passed", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    expect(lists()[0]?.groups).toEqual([["Forwarded to you", "Forwarded to you", "1"]]);
    act(() => useDesk.setState({ inbox: [] }));
    expect(lists()).toEqual(EMPTY);
    expect(document.querySelector(".topbar .pill")).toBeNull();
  });

  it("has no run of mine: a run that stopped, failed or waits for my look is the Dashboard's", () => {
    const file = { kind: "file", value: "f-1", ok: true, ask: "file" as const, name: "a.md" };
    put([
      pair("needs-input", { title: "Asks", question: "Which branch?" }),
      pair("stopped", { title: "Halted" }),
      pair("failed", { title: "Broke", error: "No space left." }),
      pair("needs-look", { title: "Made a file", proofs: [file] }),
    ]);
    render(<Inbox />);
    expect(lists()).toEqual(EMPTY);
    for (const title of ["Asks", "Halted", "Broke", "Made a file"]) {
      expect(screen.queryByRole("button", { name: new RegExp(title) })).toBeNull();
    }
  });

  it("a row sent to me: the New tile, the title, 'Requested artifact:' and its chips, no line of text; the sender and the day and time it came", () => {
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
    // The title and the chips: no Definition of Done, no line of text (unit S31).
    const lines = card.querySelector(".lines") as HTMLElement;
    expect([...lines.children].map((child) => child.className)).toEqual(["title", "artifacts-row"]);
    expect(card.querySelector(".two")).toBeNull();
    expect(card.textContent).not.toContain(waiting.done.text);
    // The kinds asked for, labelled, in the order asked, each with its icon (the desk's kind's
    // own, unit S27) and its words.
    const asked = lines.querySelector(".artifacts-row") as HTMLElement;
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
    // At the right: the face and the name, then the day and time; then the chevron.
    const end = card.querySelector(".row-end") as HTMLElement;
    expect([...end.children].map((child) => child.className)).toEqual(["who", "ago"]);
    expect(card.lastElementChild?.getAttribute("class")).toContain("row-arrow");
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

  it("leaves out the label and the chips when no artifact is asked for: the title alone", () => {
    act(() => useDesk.setState({ inbox: [task({ title: "Write the migration" })] }));
    render(<Inbox />);
    const lines = screen
      .getByRole("button", { name: /Write the migration/ })
      .querySelector(".lines");
    expect([...(lines?.children ?? [])].map((child) => child.className)).toEqual(["title"]);
    expect(screen.queryByText("Requested artifact:")).toBeNull();
  });

  it("opens the task box when a row sent or forwarded to me is pressed", () => {
    fakeDesk({ "GET /api/settings": {}, "GET /api/agents": [] });
    act(() =>
      useDesk.setState({
        inbox: [task({ title: "Bump the SDK" }), passedAt("Bump the CLI", "2026-12-02T10:00:00Z")],
      }),
    );
    render(<Inbox />);
    fireEvent.click(screen.getByRole("button", { name: /Bump the SDK/ }));
    const box = screen.getByRole("dialog", { name: "Bump the SDK" });
    expect(box.querySelector(".box.receive")).not.toBeNull();
    // The box for a received task has no heading of its own.
    expect(within(screen.getByRole("dialog")).queryByText("Send a task")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Bump the CLI/ }));
    const passed = screen.getByRole("dialog", { name: "Bump the CLI" });
    expect(passed.querySelector(".box.receive")).not.toBeNull();
  });

  it("a row forwarded to me says 'via' and whom, after the sender", () => {
    put([], [passedAt("Bump the SDK", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Forwarded to you" })).getByRole(
      "button",
      { name: /Bump the SDK/ },
    );
    expect(row.querySelector(".state svg.spot-forward")).not.toBeNull();
    expect(row.querySelector(".who .name")?.textContent).toBe("Bob");
    expect(row.querySelector(".via-words")?.textContent).toBe("via Lady Allady");
  });

  it("a To review row: the Review tile, the title, 'Handed back:' and its chips, no summary; who did it and when; it opens the review box", () => {
    fakeDesk({});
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
    const handed = {
      kind: "file",
      value: "f-csv",
      ok: true,
      ask: "file" as const,
      label: "File",
      name: "checkout-p95.csv",
    };
    put([], [], [forReview("Move the cron jobs", when, { proofs: [pr, email, handed] })]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "To review" })).getByRole("button", {
      name: /Move the cron jobs/,
    });
    const tile = row.firstElementChild as HTMLElement;
    expect(tile.getAttribute("aria-label")).toBe("Review");
    expect(tile.className).toBe("state review");
    expect(tile.querySelector("svg.tabler-icon-eye-check")).not.toBeNull();
    expect(row.querySelector(".two")).toBeNull();
    expect(row.textContent).not.toContain("Moved the jobs to the new queue.");
    // A file handed back says its name (unit S31).
    expect(
      [...(row.querySelector(".artifacts-row")?.children ?? [])].map((c) => c.textContent),
    ).toEqual(["Handed back:", "Pull request · open", "Email · sent to Dana", "checkout-p95.csv"]);
    expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    expect(row.querySelector("time.ago")?.textContent).toBe("Dec 3, 11:00 AM");
    fireEvent.click(row);
    const box = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(box.className).toContain("review");
  });

  it("a Sent back to you row: the spot-back tile, the title, no reason; who sent it back and when; it opens to revise", () => {
    fakeDesk({});
    const when = new Date(2026, 11, 3, 9, 30).toISOString();
    put([], [], [sentBack("Move the cron jobs", "Which queue?", when)]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Sent back to you" })).getByRole(
      "button",
      { name: /Move the cron jobs/ },
    );
    const tile = row.firstElementChild as HTMLElement;
    expect(tile.getAttribute("aria-label")).toBe("Sent back");
    expect(tile.querySelector("svg.spot-back")).not.toBeNull();
    expect(row.querySelector(".two")).toBeNull();
    expect(row.textContent).not.toContain("Which queue?");
    expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    const time = row.querySelector("time.ago") as HTMLElement;
    expect(time.textContent).toBe("Dec 3, 9:30 AM");
    expect(time.getAttribute("title")).toBe("Sent back Dec 3, 9:30 AM");
    fireEvent.click(row);
    const box = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(box.className).toContain("revise");
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
    // The reason is in the box.
    expect(within(box).getByText("Which queue?")).toBeTruthy();
  });

  it("a task that comes to me while I look joins its group; one I start leaves New", () => {
    const waiting = sentAt("Arrives", "2026-12-02T10:00:00.000Z");
    render(<Inbox />);
    expect(lists()).toEqual(EMPTY);
    act(() => useDesk.setState({ inbox: [waiting] }));
    expect(titles("Sent to you")).toEqual(["Arrives"]);
    act(() =>
      useDesk.setState({ inbox: [], tasks: { [waiting.id]: { ...waiting, status: "running" } } }),
    );
    expect(screen.queryByRole("region", { name: "Sent to you" })).toBeNull();
    expect(lists()[0]?.none).toBe("Nothing new.");
  });

  it("says neither 'Paused', 'Todo' nor 'Stopped or failed' anywhere", () => {
    put(
      [pair("needs-input", { question: "Which?" }), pair("failed", { error: "Boom." })],
      [task()],
      [sentBack("Back", "Why?", "2026-12-02T10:00:00.000Z")],
    );
    render(<Inbox />);
    expect(document.body.textContent).not.toMatch(/Paused|Todo|Stopped or failed|Inbox/);
  });
});

describe("In's records: Forwarded and Sent back (unit S31)", () => {
  beforeEach(() => resetDesk(ash));

  it("lists what I passed on and what I sent back, newest first, each in its own list, with its count", () => {
    records([
      record("Passed first", "forwarded", "2026-12-02T10:00:00.000Z"),
      record("Sent back", "sent-back", "2026-12-02T10:30:00.000Z"),
      record("Passed last", "forwarded", "2026-12-02T11:00:00.000Z"),
      // Done by hand: the Dashboard's, not In's.
      { ...record("By hand", "sent-back", "2026-12-02T12:00:00.000Z"), what: "by-hand" },
    ]);
    render(<Inbox />);
    expect(lists().slice(1)).toEqual([
      {
        list: "Forwarded",
        head: ["Forwarded", "2", "You passed these on"],
        groups: [],
        none: null,
      },
      {
        list: "Sent back",
        head: ["Sent back", "1", "You sent these back"],
        groups: [],
        none: null,
      },
    ]);
    expect(titles("Forwarded")).toEqual(["Passed last", "Passed first"]);
    expect(titles("Sent back")).toEqual(["Sent back"]);
    expect(screen.queryByRole("button", { name: /By hand/ })).toBeNull();
    // Records count for nothing: New is empty, the bar has no number.
    expect(lists()[0]?.none).toBe("Nothing new.");
    expect(document.querySelector(".topbar .pill")).toBeNull();
    // Each list's head has its icon: the spot going on, going back.
    const heads = [...document.querySelectorAll(".records .queue-title")];
    expect(heads[0]?.querySelector("svg.spot-forward")).not.toBeNull();
    expect(heads[1]?.querySelector("svg.spot-back")).not.toBeNull();
  });

  it("a Forwarded row: the Forwarded tile, the title, the way in faces (who sent it → me ⤳ the one I passed it to); no chip, no status", () => {
    records([record("Bump the SDK", "forwarded", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Forwarded" })).getByRole("button", {
      name: /Bump the SDK/,
    });
    const tile = row.firstElementChild as HTMLElement;
    expect(tile.getAttribute("aria-label")).toBe("Forwarded");
    expect(tile.querySelector("svg.spot-forward")).not.toBeNull();
    const words = "Bob sent it to you. You passed it to Lady Allady.";
    const way = within(row).getByRole("img", { name: words });
    expect(way.getAttribute("title")).toBe(words);
    // Three faces: the sender, a small plain arrow, me, the Forwarded mark, the one I passed it to.
    expect([...way.children].map((child) => child.getAttribute("class"))).toEqual([
      "face tiny",
      expect.stringContaining("arrow"),
      "face tiny",
      expect.stringContaining("spot-forward"),
      "face tiny",
    ]);
    expect(row.querySelector(".chip")).toBeNull();
    expect(row.querySelector(".badge")).toBeNull();
    expect(row.querySelector("time")).toBeNull();
    expect([...(row.querySelector(".lines")?.children ?? [])].map((c) => c.className)).toEqual([
      "title",
    ]);
  });

  it("a Forwarded row that came to me by a pass gives the whole way in its words", () => {
    records([
      record("Bump the CLI", "forwarded", "2026-12-02T10:00:00.000Z", {
        via: [mo.id],
        to: lady.id,
      }),
    ]);
    render(<Inbox />);
    const words = "Bob sent it to Mo. Mo passed it to you. You passed it to Lady Allady.";
    expect(screen.getByRole("img", { name: words })).toBeTruthy();
  });

  it("a Sent back row: the Sent back tile, the title, the face of the one I sent it back to, named", () => {
    records([record("Clean up the flags", "sent-back", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Sent back" })).getByRole("button", {
      name: /Clean up the flags/,
    });
    const tile = row.firstElementChild as HTMLElement;
    expect(tile.getAttribute("aria-label")).toBe("Sent back");
    expect(tile.querySelector("svg.spot-back")).not.toBeNull();
    const face = within(row).getByRole("img", { name: "Bob" });
    expect(face.getAttribute("title")).toBe("Bob");
    expect(face.className).toBe("face-at");
    // No name beside the face, no reason, no time.
    expect(row.textContent).toBe("Clean up the flags");
  });

  it("pressing a record opens my desk's small box of it: to whom I passed it, or why I sent it back", () => {
    records([
      record("Bump the SDK", "forwarded", "2026-12-02T10:00:00.000Z"),
      record("Clean up the flags", "sent-back", "2026-12-02T11:00:00.000Z"),
    ]);
    render(<Inbox />);
    fireEvent.click(screen.getByRole("button", { name: /Bump the SDK/ }));
    const passed = screen.getByRole("dialog", { name: "Bump the SDK" });
    expect(passed.className).toContain("handled");
    expect(within(passed).getByText("I passed it on")).toBeTruthy();
    expect(passed.textContent).toContain("Lady Allady");
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(screen.getByRole("button", { name: /Clean up the flags/ }));
    const back = screen.getByRole("dialog", { name: "Clean up the flags" });
    expect(within(back).getByText("I sent it back")).toBeTruthy();
    expect(within(back).getByText("Not mine: the feed is Mo's.")).toBeTruthy();
  });

  it("a record goes from its list when its task is back with me, and the task is New again", () => {
    const passed = record("Bump the SDK", "forwarded", "2026-12-02T10:00:00.000Z");
    const back = record("Clean up the flags", "sent-back", "2026-12-02T11:00:00.000Z");
    records([passed, back]);
    render(<Inbox />);
    expect(titles("Forwarded")).toEqual(["Bump the SDK"]);
    // Lady passes it back to me; Bob sends the other again.
    const again = task({
      id: passed.taskId,
      title: passed.title,
      via: [ash.id, lady.id],
      events: [{ at: "2026-12-02T12:00:00.000Z", by: lady.id, kind: "passed", text: ash.id }],
    });
    const revised = task({ id: back.taskId, title: back.title });
    records([passed, back], [again, revised]);
    expect(
      lists()
        .slice(1)
        .map((list) => list.none),
    ).toEqual(["Nothing forwarded.", "Nothing sent back."]);
    expect(titles("Forwarded to you")).toEqual(["Bump the SDK"]);
    expect(titles("Sent to you")).toEqual(["Clean up the flags"]);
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
