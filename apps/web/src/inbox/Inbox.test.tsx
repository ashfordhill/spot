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
import { FOLDED, Inbox } from "./Inbox.tsx";

/*
 * In (unit S31; the inbox before): its bar, its three columns (unit S39: "New", with its groups
 * "Sent to you", "Forwarded to you" and "Sent back to you"; "Review", what was handed back for my
 * sign-off, "To review" under New before; "Forwarded" over "Sent back", my records), their rows,
 * and the words when a list holds nothing.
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
  { list: "Review", head: ["Review", "0"], groups: [], none: "Nothing to review." },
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

  it("with nothing in it: New, Review, Forwarded and Sent back, each saying so in one dim line; the bar has no number", () => {
    render(<Inbox />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("In");
    expect(document.querySelector(".topbar")?.textContent).toContain("What others sent you.");
    expect(document.querySelector(".pill")).toBeNull();
    expect(lists()).toEqual(EMPTY);
    // Three columns (unit S39): New; Review; Forwarded over Sent back.
    const columns = document.querySelector(".inbox-columns") as HTMLElement;
    expect([...columns.children].map((child) => child.className)).toEqual([
      "task-queue in-new",
      "task-queue in-review",
      "records",
    ]);
    // Review's head is a band in its own colour, with its icon, its name and its count.
    const review = document.querySelector(".in-review .band") as HTMLElement;
    expect(review.getAttribute("data-state")).toBe("review");
    expect(review.querySelector("svg")?.getAttribute("class")).toContain("spot-review");
    // No other empty state: no "No Spots", no picture, no "Stopped or failed".
    expect(screen.queryByText("No Spots")).toBeNull();
    expect(document.querySelector(".task.empty")).toBeNull();
    expect(screen.queryByRole("region", { name: "Stopped or failed" })).toBeNull();
  });

  it("has no number beside its title (unit S38: the menu has it); each column's head has its own count (unit S39)", () => {
    put([pair("needs-input", { question: "Which?" }), pair("failed")], [task(), task()]);
    records([record("Passed", "forwarded", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    expect(document.querySelector(".topbar .pill")).toBeNull();
    // Beside the title, the bin alone.
    const line = document.querySelector(".topbar .heading-line") as HTMLElement;
    expect([...line.children].map((child) => child.tagName)).toEqual(["H1", "BUTTON"]);
    expect(line.textContent).toBe("In");
    expect(lists()[0]?.head).toEqual(["New", "2"]);
    expect(lists()[1]?.head).toEqual(["Review", "0"]);
    act(() => useDesk.setState({ sent: [forReview("Look at it", "2026-12-02T11:00:00.000Z")] }));
    expect(lists()[0]?.head).toEqual(["New", "2"]);
    expect(lists()[1]?.head).toEqual(["Review", "1"]);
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
      head: ["New", "5"],
      groups: [
        ["Sent to you", "Sent to you", "2"],
        ["Forwarded to you", "Forwarded to you", "2"],
        ["Sent back to you", "Sent back to you", "1"],
      ],
      none: null,
    });
    expect(titles("Sent to you")).toEqual(["Sooner", "Later"]);
    expect(titles("Forwarded to you")).toEqual(["Passed soon", "Passed late"]);
    expect(titles("Sent back to you")).toEqual(["Came back"]);
    // Handed back for my sign-off: Review's, a column of its own (unit S39), no group in it.
    expect(lists()[1]).toEqual({ list: "Review", head: ["Review", "1"], groups: [], none: null });
    expect(titles("Review")).toEqual(["Look at it"]);
    // Each head (unit S38: a section's, darker than its rows) has the chevron that folds it, then
    // its state's small icon (unit S32): the spot coming in, the hook on, the hook back; the dot
    // under the glass.
    const icons = [...document.querySelectorAll(".queue-head")].map((head) =>
      [...head.querySelectorAll("svg")].map((svg) => svg.getAttribute("class") ?? ""),
    );
    expect(icons).toEqual([
      [expect.stringContaining("chevron"), "i spot-in"],
      [expect.stringContaining("chevron"), "i spot-forward"],
      [expect.stringContaining("chevron"), "i spot-back"],
    ]);
    // No row has a tile (unit S38, the owner's R0): the head says it.
    expect(document.querySelector(".task-queue .card .state")).toBeNull();
    expect(document.querySelector(".task-queue .card .tile")).toBeNull();
  });

  it("folds a group away by its head and opens it again, and keeps it folded in this browser (unit S38)", () => {
    localStorage.removeItem(FOLDED);
    put(
      [],
      [
        sentAt("Sooner", "2026-12-02T10:10:00.000Z"),
        passedAt("Passed", "2026-12-02T10:20:00.000Z"),
      ],
    );
    const { unmount } = render(<Inbox />);
    const head = screen.getByRole("button", { name: /Sent to you/ });
    expect(head.getAttribute("aria-expanded")).toBe("true");
    expect(head.getAttribute("title")).toBe("Fold Sent to you");
    fireEvent.click(head);
    expect(head.getAttribute("aria-expanded")).toBe("false");
    expect(head.getAttribute("title")).toBe("Unfold Sent to you");
    expect(titles("Sent to you")).toEqual([]);
    // The count stays; the other group is open.
    expect(lists()[0]?.groups[0]).toEqual(["Sent to you", "Sent to you", "1"]);
    expect(titles("Forwarded to you")).toEqual(["Passed"]);
    expect(JSON.parse(localStorage.getItem(FOLDED) ?? "[]")).toEqual(["direct"]);
    unmount();
    render(<Inbox />);
    expect(titles("Sent to you")).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: /Sent to you/ }));
    expect(titles("Sent to you")).toEqual(["Sooner"]);
    expect(localStorage.getItem(FOLDED)).toBe("[]");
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

  it("a row sent to me, in two lines (unit S38): the title and the sender; 'Needs:' and its chips, and the day and time it came, level with them", () => {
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
    // No tile (unit S38): two lines, nothing else.
    expect(card.querySelector(".state")).toBeNull();
    expect([...card.children].map((child) => child.className)).toEqual(["r1", "r2"]);
    // The first: the title, and at the right the sender's face and name.
    const [first, second] = [...card.children] as HTMLElement[];
    expect([...(first?.children ?? [])].map((child) => child.className)).toEqual(["title", "who"]);
    expect(card.querySelector(".title")?.getAttribute("title")).toBe(waiting.title);
    expect(card.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    // The second: the chips, then at the right the time. No Definition of Done, no line of text
    // (unit S31).
    expect([...(second?.children ?? [])].map((child) => child.className)).toEqual([
      "artifacts-row",
      "row-when",
    ]);
    expect(card.querySelector(".two")).toBeNull();
    expect(card.textContent).not.toContain(waiting.done.text);
    // The kinds asked for, labelled "Needs:" (unit S38), in the order asked, each with its icon
    // (the desk's kind's own, unit S27) on its square and its words.
    const asked = second?.querySelector(".artifacts-row") as HTMLElement;
    expect([...asked.children].map((child) => child.textContent)).toEqual([
      "Needs:",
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
    // In my own time (unit S38): month/day and the 24-hour clock; no year.
    const received = card.querySelector(".row-when time.ago") as HTMLElement;
    expect(received.textContent).toBe("12/03 14:05");
    expect(received.getAttribute("dateTime")).toBe(sent);
    expect(received.getAttribute("title")).toBe("Received 12/03 14:05");
    // No chevron at the end (the mock's row).
    expect(card.querySelector(".row-arrow")).toBeNull();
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
      "Needs:",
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
    const row = screen.getByRole("button", { name: /Write the migration/ });
    // The second line holds the time alone, at the right.
    expect([...(row.querySelector(".r2")?.children ?? [])].map((child) => child.className)).toEqual(
      ["row-when"],
    );
    expect(screen.queryByText("Needs:")).toBeNull();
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
    expect(within(screen.getByRole("dialog")).queryByText("Create a Spot")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Bump the CLI/ }));
    const passed = screen.getByRole("dialog", { name: "Bump the CLI" });
    expect(passed.querySelector(".box.receive")).not.toBeNull();
  });

  it("a row forwarded to me ends its first line with the way it came in faces; the time stands alone at its foot (unit S40)", () => {
    put([], [passedAt("Bump the SDK", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Forwarded to you" })).getByRole(
      "button",
      { name: /Bump the SDK/ },
    );
    expect(row.querySelector(".state")).toBeNull();
    // The title, then the way: Bob, the arrow, Lady, the Forwarded mark, me; no face and name.
    const first = row.querySelector(".r1") as HTMLElement;
    expect([...first.children].map((child) => child.className)).toEqual(["title", "way"]);
    expect(first.querySelector(".who")).toBeNull();
    const way = first.querySelector(".way") as HTMLElement;
    const words = "Bob sent it to Lady Allady. Lady Allady passed it to you.";
    expect(way.getAttribute("role")).toBe("img");
    expect(way.getAttribute("title")).toBe(words);
    expect(way.getAttribute("aria-label")).toBe(words);
    // The size the faces have in In's Forwarded list.
    expect([...way.children].map((child) => child.getAttribute("class"))).toEqual([
      "face tiny",
      "i arrow spot-to",
      "face tiny",
      expect.stringContaining("mark"),
      "face tiny",
    ]);
    // Me last: the way ends with my face.
    expect([...way.querySelectorAll(".face")].map((face) => face.getAttribute("style"))).toEqual(
      [bob, lady, ash].map((one) => expect.stringContaining(one.avatar.colour)),
    );
    // No "via Lady Allady · " at the foot: the time alone.
    const at = row.querySelector(".row-when") as HTMLElement;
    expect([...at.children].map((child) => child.className)).toEqual(["ago"]);
    expect(at.textContent).toMatch(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
    expect(row.textContent).not.toMatch(/via/);
  });

  it("a Review row (unit S39; To review before): the title, 'Handed back:' and its chips, no summary; who did it and when; it opens the review box", () => {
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
    const row = within(screen.getByRole("region", { name: "Review" })).getByRole("button", {
      name: /Move the cron jobs/,
    });
    expect(row.querySelector(".state")).toBeNull();
    expect(row.querySelector(".two")).toBeNull();
    expect(row.textContent).not.toContain("Moved the jobs to the new queue.");
    // A file handed back says its name (unit S31).
    expect(
      [...(row.querySelector(".artifacts-row")?.children ?? [])].map((c) => c.textContent),
    ).toEqual(["Handed back:", "Pull request · open", "Email · sent to Dana", "checkout-p95.csv"]);
    expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    expect(row.querySelector("time.ago")?.textContent).toBe("12/03 11:00");
    fireEvent.click(row);
    const box = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(box.className).toContain("review");
  });

  it("a Sent back to you row: the title, no reason; who sent it back and when; it opens to revise", () => {
    fakeDesk({});
    const when = new Date(2026, 11, 3, 9, 30).toISOString();
    put([], [], [sentBack("Move the cron jobs", "Which queue?", when)]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Sent back to you" })).getByRole(
      "button",
      { name: /Move the cron jobs/ },
    );
    expect(row.querySelector(".state")).toBeNull();
    expect(row.querySelector(".two")).toBeNull();
    expect(row.textContent).not.toContain("Which queue?");
    expect(row.querySelector(".who .name")?.textContent).toBe("Lady Allady");
    const time = row.querySelector("time.ago") as HTMLElement;
    expect(time.textContent).toBe("12/03 09:30");
    expect(time.getAttribute("title")).toBe("Sent back 12/03 09:30");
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
    expect(lists().slice(2)).toEqual([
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
    // Each list's head is a band of its state (unit S38): its icon (the spot going on, going
    // back), its name, its count, its line at the right; no dot.
    const heads = [...document.querySelectorAll(".records .queue-title")];
    expect(heads.map((head) => head.className)).toEqual([
      "band forwarded queue-title",
      "band back queue-title",
    ]);
    expect(heads[0]?.querySelector("svg.spot-forward")).not.toBeNull();
    expect(heads[1]?.querySelector("svg.spot-back")).not.toBeNull();
    expect(document.querySelector(".records .card .state")).toBeNull();
  });

  it("a Forwarded row: the title, the way in faces (who sent it, the arrow with the spot, me, the Forwarded mark, the one I passed it to); no chip, no status", () => {
    records([record("Bump the SDK", "forwarded", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Forwarded" })).getByRole("button", {
      name: /Bump the SDK/,
    });
    expect(row.querySelector(".state")).toBeNull();
    const words = "Bob sent it to you. You passed it to Lady Allady.";
    const way = within(row).getByRole("img", { name: words });
    expect(way.getAttribute("title")).toBe(words);
    // Three faces: the sender, the arrow with the spot at its left (unit S38, spot-to), me, the
    // Forwarded mark, the one I passed it to.
    expect([...way.children].map((child) => child.getAttribute("class"))).toEqual([
      "face tiny",
      "i arrow spot-to",
      "face tiny",
      expect.stringContaining("spot-forward"),
      "face tiny",
    ]);
    expect(row.querySelector(".chip")).toBeNull();
    expect(row.querySelector(".badge")).toBeNull();
    expect(row.querySelector("time")).toBeNull();
    expect([...row.children].map((c) => c.className)).toEqual(["r1"]);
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

  it("a Sent back row: the title, the face of the one I sent it back to, named", () => {
    records([record("Clean up the flags", "sent-back", "2026-12-02T10:00:00.000Z")]);
    render(<Inbox />);
    const row = within(screen.getByRole("region", { name: "Sent back" })).getByRole("button", {
      name: /Clean up the flags/,
    });
    expect(row.querySelector(".state")).toBeNull();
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

  it("a record's box has the way at its head when it was passed on: in faces at 32px, in place of 'from' and the sender (unit S40)", () => {
    records([
      record("Bump the SDK", "forwarded", "2026-12-02T10:00:00.000Z", { via: [mo.id] }),
      record("Clean up the flags", "sent-back", "2026-12-02T11:00:00.000Z"),
    ]);
    render(<Inbox />);
    fireEvent.click(screen.getByRole("button", { name: /Bump the SDK/ }));
    const passed = screen.getByRole("dialog", { name: "Bump the SDK" });
    const top = passed.querySelector(".top") as HTMLElement;
    // Bob sent it to Mo, Mo passed it to me, I passed it to Lady: four faces, under the title.
    expect([...top.children].map((child) => child.className)).toEqual(["", "way large long"]);
    expect(top.querySelector(".way")?.getAttribute("aria-label")).toBe(
      "Bob sent it to Mo. Mo passed it to you. You passed it to Lady Allady.",
    );
    expect(top.querySelectorAll(".face.mini")).toHaveLength(4);
    expect(top.textContent).toBe("Bump the SDK");
    fireEvent.keyDown(document, { key: "Escape" });
    // Sent back, never passed on: "from" and the sender, as before.
    fireEvent.click(screen.getByRole("button", { name: /Clean up the flags/ }));
    const back = screen.getByRole("dialog", { name: "Clean up the flags" });
    expect(back.querySelector(".top .way")).toBeNull();
    expect(back.querySelector(".top .whom")?.textContent).toBe("fromBob");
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
        .slice(2)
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
