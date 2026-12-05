import { type Handled, type Run, RunState, type Task, TaskStatus } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, fakeDesk, lady, resetDesk, run, task } from "../testing.ts";
import { type BoardItem, Dashboard, dashboardLanes, runLine, runTime } from "./Dashboard.tsx";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 12, minute)).toISOString();

const titles = (lane: HTMLElement) =>
  [...lane.querySelectorAll(".card .title")].map((title) => title.textContent);

const titleOf = (item: BoardItem): string => ("run" in item ? item.run.title : item.handled.title);

/** What my desk keeps of a task I sent back or passed on. */
const handled = (more: Partial<Handled> = {}): Handled => ({
  taskId: "t-handled",
  title: "Clean up the old feature flags",
  from: bob.id,
  what: "sent-back",
  to: null,
  reason: "Which flags? Name them.",
  summary: null,
  artifact: null,
  at: at(30),
  ...more,
});

/** The status a run in this state leaves its task in, while the task is with me. */
const statusOf: Record<RunState, Task["status"]> = {
  running: "running",
  "needs-input": "running",
  "needs-permission": "running",
  "needs-proof": "running",
  done: "done",
  failed: "failed",
  stopped: "stopped",
};

/** A run of mine and the task Bob sent me that it runs, as the hub has it. */
const mine = (more: Partial<Run> & { state: RunState }) => {
  const one = run(more);
  return {
    run: one,
    task: task({ id: one.taskId, title: one.title, status: statusOf[one.state] }),
  };
};

/** Puts runs and their tasks in the store. */
const put = (pairs: { run: Run; task: Task }[], more: Task[] = []) =>
  useDesk.setState({
    runs: pairs.map((pair) => pair.run),
    tasks: Object.fromEntries([...pairs.map((p) => p.task), ...more].map((t) => [t.id, t])),
  });

const lanesOf = (pairs: { run: Run; task: Task }[], records: Handled[] = []) =>
  dashboardLanes({
    runs: pairs.map((pair) => pair.run),
    handled: records,
    tasks: Object.fromEntries(pairs.map((pair) => [pair.task.id, pair.task])),
  });

const namesOf = (lanes: ReturnType<typeof dashboardLanes>) =>
  lanes.map((lane) => [lane.name, lane.items.map(titleOf)]);

describe("the dashboard's lanes (unit S26: Running, In review, Done; what needs me is in the inbox)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("put a running run in Running and a done one in Done; a run that waits, was stopped or failed is not here", () => {
    const pairs = RunState.options.map((state, i) =>
      mine({ state, title: state, startedAt: at(i), endedAt: at(20 + i) }),
    );
    const lanes = lanesOf(pairs);
    expect(lanes.map((lane) => lane.name)).toEqual(["Running", "In review", "Done"]);
    expect(namesOf(lanes)).toEqual([
      ["Running", ["running"]],
      ["In review", []],
      ["Done", ["done"]],
    ]);
  });

  it("put my done work that waits for its sender's sign-off in In review", () => {
    const done = mine({ state: "done", title: "for review", endedAt: at(4) });
    const review = { ...done, task: { ...done.task, status: "in-review" as const, review: true } };
    expect(namesOf(lanesOf([review]))).toEqual([
      ["Running", []],
      ["In review", ["for review"]],
      ["Done", []],
    ]);
  });

  it("hold no task that waits with me, none I sent and none of my own not started", () => {
    // Tasks I sent, in every status: Sent's or the inbox's, never the Dashboard's.
    const sent = TaskStatus.options.map((status) =>
      task({ title: `sent, ${status}`, from: ash.id, to: bob.id, status }),
    );
    useDesk.setState({
      inbox: [task({ title: "a task for me" }), task({ title: "mine", from: ash.id })],
      sent,
      tasks: Object.fromEntries(sent.map((t) => [t.id, t])),
    });
    render(<Dashboard />);
    expect(document.querySelectorAll(".card")).toHaveLength(0);
  });

  it("hold the latest run of each task only", () => {
    const again = mine({ taskId: "t1", title: "again", state: "running", startedAt: at(5) });
    const first = { ...again, run: run({ taskId: "t1", title: "first", state: "failed" }) };
    expect(namesOf(lanesOf([again, first])).map(([, items]) => items)).toEqual([["again"], [], []]);
  });

  it("put done runs and the tasks I did by hand, sent back or passed on in Done, newest first", () => {
    const newest = mine({ state: "done", title: "done, newest", endedAt: at(12) });
    const oldest = mine({ state: "done", title: "done, oldest", endedAt: at(4) });
    // A stopped run of a task I then sent back: the record speaks for it.
    const stopped = mine({
      taskId: "t-handled",
      title: "its run",
      state: "stopped",
      endedAt: at(25),
    });
    const its = { ...stopped, task: { ...stopped.task, status: "rejected" as const } };
    const lanes = lanesOf(
      [newest, oldest, its],
      [
        handled(),
        handled({
          taskId: "t-passed",
          title: "passed on",
          what: "forwarded",
          to: lady.id,
          at: at(10),
        }),
        handled({ taskId: "t-hand", title: "by hand", what: "by-hand", from: ash.id, at: at(8) }),
      ],
    );
    expect(namesOf(lanes)).toEqual([
      ["Running", []],
      ["In review", []],
      [
        "Done",
        ["Clean up the old feature flags", "done, newest", "passed on", "by hand", "done, oldest"],
      ],
    ]);
  });

  it("let a done run go once its task is back in my inbox, sent back or withdrawn", () => {
    const done = mine({ taskId: "t-d", title: "done", state: "done", endedAt: at(9) });
    const moved = (status: Task["status"]) =>
      namesOf(lanesOf([{ ...done, task: { ...done.task, status } }]))[2];
    expect(moved("done")).toEqual(["Done", ["done"]]);
    for (const status of ["waiting", "rejected", "withdrawn"] as const)
      expect(moved(status)).toEqual(["Done", []]);
  });

  it("are all shown, with their counts and no spot, no Todo", () => {
    const pairs = [
      mine({ title: "needs proof", state: "needs-proof", startedAt: at(6) }),
      mine({ title: "failed", state: "failed", startedAt: at(5), endedAt: at(6) }),
      mine({ title: "running", state: "running", startedAt: at(8) }),
      mine({ title: "done", state: "done", startedAt: at(9), endedAt: at(12) }),
    ];
    put(pairs, [task({ title: "waits for me" })]);
    render(<Dashboard />);
    expect(screen.getAllByRole("region").map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Running",
      "In review",
      "Done",
    ]);
    const running = screen.getByRole("region", { name: "Running" });
    expect(running.querySelector(".head")?.textContent).toBe("Running1");
    expect(titles(running)).toEqual(["running"]);
    expect(titles(screen.getByRole("region", { name: "Done" }))).toEqual(["done"]);
    expect(document.querySelector(".mark, .group-head, .spot")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Todo|Paused/);
  });

  it("move a run stopped while I watch out of Running: it is in the inbox now", () => {
    const going = mine({ title: "Going", state: "running" });
    put([going]);
    render(<Dashboard />);
    const running = screen.getByRole("region", { name: "Running" });
    expect(titles(running)).toEqual(["Going"]);
    expect(running.querySelector(".clock")).not.toBeNull();
    act(() => {
      useDesk.getState().putRun({ ...going.run, state: "stopped", endedAt: at(50), since: at(50) });
      useDesk.getState().putTask({ ...going.task, status: "stopped", updatedAt: at(50) });
    });
    expect(titles(screen.getByRole("region", { name: "Running" }))).toEqual([]);
    expect(document.querySelectorAll(".card")).toHaveLength(0);
  });

  it("say No tasks in a lane with nothing in it, with no count", () => {
    put([mine({ state: "done" })]);
    render(<Dashboard />);
    const lane = screen.getByRole("region", { name: "Running" });
    expect(lane.querySelector(".head")?.textContent).toBe("Running");
    expect(within(lane).getByText("No tasks")).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Done" })).queryByText("No tasks")).toBeNull();
  });
});

describe("a card's second line (unit S26)", () => {
  it("says what matters for each state of a run", () => {
    const lines: [Partial<Run>, string][] = [
      [
        { state: "needs-input", question: "Which branch should I use?" },
        "Has a question: Which branch should I use?",
      ],
      [
        {
          state: "needs-permission",
          denied: [
            { tool: "Bash", input: "git push" },
            { tool: "Write", input: "notes.md" },
          ],
        },
        "Needs a permission before it can go on.",
      ],
      [
        {
          state: "needs-proof",
          proofs: [
            {
              kind: "github:pr-open",
              value: "",
              ok: false,
              ask: "link",
              label: "Pull request · open",
            },
            { kind: "email", value: "", ok: false, ask: "text", label: "Email" },
          ],
        },
        "Needs an artifact: Pull request · open and Email.",
      ],
      [{ state: "needs-proof" }, "Needs an artifact."],
      [{ state: "running", folder: "/home/ash/projects/feed-service/" }, "feed-service"],
      [{ state: "done", summary: "Added GET /health." }, "Added GET /health."],
      [{ state: "failed", error: "The tests cannot pass." }, "The tests cannot pass."],
      [{ state: "stopped", summary: null }, "Stopped by you."],
    ];
    for (const [more, line] of lines) expect(runLine(run(more))).toBe(line);
  });

  it("names a missing kind by the label the task carries when the artifact has none (unit S27)", () => {
    const missing = run({
      state: "needs-proof",
      proofs: [{ kind: "github:pr-merged", value: "", ok: false }],
    });
    const asked = task({
      done: {
        text: "Merged.",
        proofs: ["github:pr-merged"],
        labels: { "github:pr-merged": "Pull request · merged" },
      },
    });
    expect(runLine(missing, asked)).toBe("Needs an artifact: Pull request · merged.");
    expect(runLine(missing)).toBe("Needs an artifact: github:pr-merged.");
  });
});

describe("the dashboard", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
    window.location.hash = "#/dashboard";
  });

  it("begins with its bar: the name and the view switch, Large chosen", () => {
    render(<Dashboard />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Dashboard");
    const views = screen.getByRole("group", { name: "View" });
    expect(within(views).getByRole("button", { name: "Large" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(document.querySelectorAll(".card.large")).toHaveLength(0);
  });

  it("gives each card its state's tile and nothing else: Running, Awaiting, Done; dims the done ones", () => {
    const review = mine({ state: "done", title: "the in-review run", startedAt: at(3) });
    put([
      mine({ state: "running", title: "the running run", startedAt: at(1) }),
      mine({ state: "done", title: "the done run", startedAt: at(2) }),
      { ...review, task: { ...review.task, status: "in-review", review: true } },
    ]);
    render(<Dashboard />);
    const tiles: [string, string, string][] = [
      ["the running run", "running", "Running"],
      ["the done run", "done", "Done"],
      ["the in-review run", "awaiting", "Awaiting"],
    ];
    for (const [title, kind, name] of tiles) {
      const card = screen.getByRole("button", { name: new RegExp(title) });
      const tile = card.querySelector(".state");
      expect(tile?.className).toBe(`state ${kind}`);
      expect(tile?.getAttribute("aria-label")).toBe(name);
      expect(tile?.getAttribute("title")).toBe(name);
      expect(card.className.includes("over")).toBe(kind === "done");
    }
    // Running hops; the others draw one icon.
    expect(screen.getByRole("img", { name: "Running" }).querySelectorAll(".dots b")).toHaveLength(
      3,
    );
    expect(
      screen.getByRole("img", { name: "Awaiting" }).querySelector("svg")?.getAttribute("class"),
    ).toContain("tabler-icon-hourglass-empty");
    expect(
      screen
        .getByRole("button", { name: /the done run/ })
        .querySelector(".state svg")
        ?.getAttribute("class"),
    ).toContain("tabler-icon-check");
  });

  it("shows on a Large card the person at its top right, the second line and the cost; no agent's name", async () => {
    fakeDesk({
      "GET /api/agents": [
        { id: "fake", name: "Demo agent", ok: true, version: "1", reason: null, models: [] },
      ],
    });
    const shipped = mine({
      id: "r-42",
      from: lady.id,
      title: "Fix the flaky checkout test",
      state: "done",
      summary: "The test passes 50 runs in a row.",
      costUsd: 0.4211,
    });
    put([shipped, mine({ from: bob.id, title: "free", costUsd: 0, state: "running" })]);
    render(<Dashboard />);
    const card = screen.getByRole("button", { name: /Fix the flaky checkout test/ });
    expect(card.className).toContain("card large");
    // The person is one unit on the first line, after the title: the face, the name under it.
    const unit = card.querySelector(".one > .person-unit") as HTMLElement;
    expect(unit.previousElementSibling?.className).toBe("title");
    expect(unit.querySelector(".face")).not.toBeNull();
    expect(unit.querySelector(".name")?.textContent).toBe("Lady Allady");
    expect(unit.getAttribute("title")).toBe("Lady Allady");
    expect(card.querySelector(".two")?.textContent).toBe("The test passes 50 runs in a row.");
    expect(card.querySelector(".two")?.getAttribute("title")).toBe(
      "The test passes 50 runs in a row.",
    );
    // The cost among the facts: no agent's name.
    const facts = () => [...card.querySelectorAll(".fact")].map((fact) => fact.textContent);
    expect(facts()).toContain("$0.42");
    await waitFor(() => expect(document.body.textContent).not.toContain("Demo agent"));
    // No cost above zero: no cost.
    const free = screen.getByRole("button", { name: /free/ });
    expect([...free.querySelectorAll(".fact")].map((fact) => fact.textContent)).not.toContain(
      "$0.00",
    );
    fireEvent.click(card);
    expect(window.location.hash).toBe("#/run/r-42");
  });

  it("shows squares in Thumbnails and rows in List, and each opens its run; no agent column", () => {
    put([mine({ id: "r-7", title: "Rename the billing flags", from: bob.id, state: "running" })]);
    render(<Dashboard />);

    fireEvent.click(screen.getByRole("button", { name: "Thumbnails" }));
    const square = screen.getByRole("button", { name: "Rename the billing flags · Bob" });
    expect(square.className).toContain("card thumb");
    expect(square.getAttribute("title")).toBe("Rename the billing flags · Bob");
    expect(square.textContent).toBe("");
    expect(square.querySelector(".pic .state.running")).not.toBeNull();
    expect(square.querySelector(".pic .face")).not.toBeNull();
    fireEvent.click(square);
    expect(window.location.hash).toBe("#/run/r-7");

    window.location.hash = "#/dashboard";
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = screen.getByRole("button", { name: /Rename the billing flags/ });
    expect(row.className).toBe("card strip sticker press");
    expect(row.querySelector(".title")?.getAttribute("title")).toBe("Rename the billing flags");
    expect(row.querySelector(".person")?.textContent).toBe("Bob");
    // Running: the clock, no badge.
    expect(row.querySelector(".clock")).not.toBeNull();
    expect(row.querySelector(".outcome")?.textContent).toBe("");
    // No group head line in any lane.
    expect(document.querySelector(".group-head")).toBeNull();
    // An empty lane is its head and one dashed row saying so.
    const done = screen.getByRole("region", { name: "Done" });
    expect(done.querySelector(".none.strip")?.textContent).toBe("No tasks");
    fireEvent.click(row);
    expect(window.location.hash).toBe("#/run/r-7");
  });

  it("with no runs, shows the three lanes, each saying No tasks", () => {
    render(<Dashboard />);
    const lanes = screen.getAllByRole("region");
    expect(lanes.map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Running",
      "In review",
      "Done",
    ]);
    for (const lane of lanes) {
      expect(lane.className).toBe("lane");
      expect(within(lane).getByText("No tasks")).toBeTruthy();
      expect(lane.querySelector(".mark")).toBeNull();
    }
  });
});

describe("a card's time (unit S21)", () => {
  it("running: the clock since it started; done: how long the agent worked; else none", () => {
    const usage = { workMs: 245_000, turns: 2, tokensIn: null, tokensOut: null };
    expect(runTime(run({ state: "running", startedAt: at(3) }))).toEqual({ running: at(3) });
    expect(runTime(run({ state: "done", usage }))).toEqual({ worked: 245_000 });
    for (const state of [
      "needs-input",
      "needs-permission",
      "needs-proof",
      "failed",
      "stopped",
    ] as const)
      expect(runTime(run({ state, usage }))).toBeNull();
  });

  it("counts from the task's last start, as the sender's clock does (unit S25)", () => {
    const happened = (kind: "started" | "failed", minute: number) => ({
      at: at(minute),
      by: ash.id,
      kind,
      text: "",
    });
    const going = run({ state: "running", startedAt: at(3), since: at(40) });
    // Failed at 10, told something at 40: the task started again at 40, and the clock with it.
    const again = task({
      id: going.taskId,
      status: "running",
      events: [happened("started", 3), happened("failed", 10), happened("started", 40)],
    });
    expect(runTime(going, again)).toEqual({ running: at(40) });
    // An answer brings the run back to running (its `since`) but does not start the task again.
    const answered = { ...again, events: again.events.slice(0, 1) };
    expect(runTime(going, answered)).toEqual({ running: at(3) });
    // The task kept here has not yet heard that the run went again: from when it did.
    const behind = { ...again, status: "failed" as const, events: again.events.slice(0, 2) };
    expect(runTime(going, behind)).toEqual({ running: at(40) });
    // A task unknown here: from the run's start.
    expect(runTime(going)).toEqual({ running: at(3) });
  });

  it("reads on the cards: a counting clock while running, the time worked in words once done", () => {
    const usage = { workMs: 245_000, turns: 2, tokensIn: null, tokensOut: null };
    const started = new Date(Date.now() - 12 * 60_000 - 5_000).toISOString();
    put([
      mine({ title: "Going", state: "running", startedAt: started }),
      mine({ title: "Shipped", state: "done", usage, startedAt: at(1) }),
    ]);
    render(<Dashboard />);
    const card = (title: string) => screen.getByRole("button", { name: new RegExp(title) });
    const factsOf = (title: string) =>
      [...card(title).querySelectorAll(".fact")].map((fact) => fact.textContent);
    expect(card("Going").querySelector(".fact .clock")?.textContent).toMatch(/^12:0[5-9]$/);
    expect(factsOf("Shipped")).toContain("4 min 5 s");
    expect(card("Shipped").querySelector(".clock")).toBeNull();
  });
});

describe("a task I sent back or passed on", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("is a card in Done: the arrow, the title, the sender, my reason, and its badge", () => {
    useDesk.setState({
      state: deskState(ash, {
        handled: [
          handled(),
          handled({
            taskId: "t-2",
            title: "Bump the SDK",
            from: lady.id,
            what: "forwarded",
            to: bob.id,
            reason: null,
          }),
        ],
      }),
    });
    render(<Dashboard />);
    const done = screen.getByRole("region", { name: "Done" });
    const back = within(done).getByRole("button", { name: /Clean up the old feature flags/ });
    expect(back.querySelector(".state")?.getAttribute("aria-label")).toBe("Sent back");
    expect(back.querySelector(".person-unit .name")?.textContent).toBe("Bob");
    expect(back.querySelector(".two")?.textContent).toBe("Which flags? Name them.");
    expect(back.querySelectorAll(".fact")).toHaveLength(0);
    const badge = back.querySelector(".badge") as HTMLElement;
    expect(badge.getAttribute("aria-label")).toBe("Sent back");
    expect(badge.className).toBe("badge sent-back");

    const passed = within(done).getByRole("button", { name: /Bump the SDK/ });
    expect(passed.querySelector(".state")?.getAttribute("aria-label")).toBe("Forwarded");
    expect(passed.querySelector(".person-unit .name")?.textContent).toBe("Lady Allady");
    expect(passed.querySelector(".two")?.textContent).toBe("");
    const to = within(passed).getByRole("img", { name: "Forwarded to Bob" });
    expect(to.className).toBe("badge forwarded");
    expect(to.querySelector(".to .face")).not.toBeNull();
    expect(to.querySelector(".to .name")?.textContent).toBe("Bob");
  });

  it("opens a small box that reads what I did; nothing can be done in it", () => {
    const record = handled({ at: new Date(2026, 11, 3, 14, 5).toISOString() });
    useDesk.setState({ state: deskState(ash, { handled: [record] }) });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: /Clean up the old feature flags/ }));
    const box = screen.getByRole("dialog", { name: "Clean up the old feature flags" });
    expect(within(box).getByRole("heading").textContent).toBe("Clean up the old feature flags");
    expect(box.querySelector(".whom")?.textContent).toBe("fromBob");
    expect(within(box).getByRole("img", { name: "Sent back" })).toBeTruthy();
    expect(box.querySelector("time")?.textContent).toBe("Dec 3, 2026, 2:05 PM");
    expect(within(box).getByText("Which flags? Name them.")).toBeTruthy();
    expect(within(box).queryAllByRole("button")).toHaveLength(0);
    expect(box.querySelectorAll("input, textarea")).toHaveLength(0);
    // The task comes back to me: its record goes, and its box with it.
    act(() => useDesk.setState({ state: deskState(ash, { handled: [] }) }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the box of a pass says to whom", () => {
    useDesk.setState({
      state: deskState(ash, {
        handled: [handled({ what: "forwarded", to: lady.id, reason: null })],
      }),
    });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: /Clean up the old feature flags/ }));
    const box = screen.getByRole("dialog");
    expect(within(box).getByRole("img", { name: "Forwarded to Lady Allady" })).toBeTruthy();
    expect(within(box).queryByText("Why?")).toBeNull();
  });
});

describe("the dashboard's badges", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const badgeOn = (title: string) =>
    screen
      .getByRole("button", { name: new RegExp(title) })
      .querySelector(".tail .badge, .outcome .badge") as HTMLElement | null;

  it("Done when done, in Done alone; no Not done and no Stopped, in any view", () => {
    put(
      RunState.options.map((state) =>
        mine({ title: `the ${state} run`, state, costUsd: state === "done" ? 0.4 : null }),
      ),
    );
    render(<Dashboard />);
    for (const view of ["Large", "Thumbnails", "List"]) {
      fireEvent.click(screen.getByRole("button", { name: view }));
      const badges = [...document.querySelectorAll(".badge")];
      expect(badges.map((badge) => badge.getAttribute("aria-label"))).toEqual(
        view === "Thumbnails" ? [] : ["Done"],
      );
      expect(document.querySelector(".badge.not-done, .badge.stopped")).toBeNull();
      expect(document.body.textContent).not.toMatch(/Not done/);
    }
    fireEvent.click(screen.getByRole("button", { name: "Large" }));
    expect(badgeOn("the done run")?.className).toBe("badge done");
    const done = screen.getByRole("region", { name: "Done" });
    expect(done.querySelector(".badge")?.getAttribute("aria-label")).toBe("Done");
    // On a Large card, after the facts, the cost among them.
    const tail = badgeOn("the done run")?.parentElement as HTMLElement;
    expect(tail.firstElementChild?.className).toBe("facts");
    expect(tail.textContent).toContain("$0.40");
  });

  it("not in Thumbnails, where the state tile says it", () => {
    put([mine({ title: "Shipped", state: "done" })]);
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Thumbnails" }));
    expect(document.querySelectorAll(".badge")).toHaveLength(0);
  });

  it("lands on a card whose run turns done while the dashboard is open; one done before does not move", () => {
    const going = mine({ id: "r-go", title: "Going", state: "running" });
    put([going, mine({ title: "Old news", state: "done" })]);
    render(<Dashboard />);
    expect(badgeOn("Old news")?.classList.contains("lands")).toBe(false);
    act(() => useDesk.getState().putRun({ ...going.run, state: "done" }));
    expect(badgeOn("Going")?.classList.contains("lands")).toBe(true);
  });
});

describe("a task I did by hand (unit S19)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const byHand = (more: Partial<Handled> = {}) =>
    handled({
      taskId: "t-hand",
      title: "Merge the hotfix branch",
      from: ash.id,
      what: "by-hand",
      reason: null,
      summary: "Merged it after the review.",
      artifact: { kind: "link", value: "https://git.example.test/shop-web/pull/482", ok: true },
      ...more,
    });

  it("is a card in Done with the Done badge, and 'by hand' where a run's card has its time", () => {
    useDesk.setState({ state: deskState(ash, { handled: [byHand()] }) });
    render(<Dashboard />);
    const done = screen.getByRole("region", { name: "Done" });
    const card = within(done).getByRole("button", { name: /Merge the hotfix branch/ });
    expect(card.querySelector(".state")?.getAttribute("aria-label")).toBe("Done");
    expect(card.querySelector(".state")?.className).toBe("state done");
    // A task of my own: from You.
    expect(card.querySelector(".person-unit .name")?.textContent).toBe("You");
    expect(card.querySelector(".two")?.textContent).toBe("Merged it after the review.");
    expect([...card.querySelectorAll(".fact")].map((fact) => fact.textContent)).toEqual([
      "by hand",
    ]);
    expect(card.querySelector(".badge")?.getAttribute("aria-label")).toBe("Done");
    expect(card.querySelector(".badge")?.className).toBe("badge done");
    expect(card.className).toContain("over");
  });

  it("opens the small box: what I did, when, and its artifact", () => {
    const record = byHand({ from: bob.id, at: new Date(2026, 11, 3, 14, 5).toISOString() });
    useDesk.setState({ state: deskState(ash, { handled: [record] }) });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: /Merge the hotfix branch/ }));
    const box = screen.getByRole("dialog", { name: "Merge the hotfix branch" });
    expect(box.querySelector(".whom")?.textContent).toBe("fromBob");
    expect(within(box).getByText("I did it by hand")).toBeTruthy();
    expect(within(box).getByRole("img", { name: "Done" })).toBeTruthy();
    expect(box.querySelector("time")?.textContent).toBe("Dec 3, 2026, 2:05 PM");
    expect(within(box).getByText("What I did")).toBeTruthy();
    expect(within(box).getByText("Merged it after the review.")).toBeTruthy();
    const artifact = within(box).getByRole("link", { name: "Link" });
    expect(artifact.getAttribute("href")).toBe("https://git.example.test/shop-web/pull/482");
    expect(within(box).getByText("https://git.example.test/shop-web/pull/482")).toBeTruthy();
    expect(within(box).queryByText("Why?")).toBeNull();
    expect(box.querySelectorAll("input, textarea")).toHaveLength(0);
  });

  it("a file as its artifact opens as an attachment does, by its name", () => {
    const record = byHand({
      summary: "",
      artifact: { kind: "file", value: "f-1", ok: true, name: "merged.png" },
    });
    useDesk.setState({ state: deskState(ash, { handled: [record] }) });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: /Merge the hotfix branch/ }));
    const box = screen.getByRole("dialog");
    expect(within(box).getByRole("link", { name: "File" }).getAttribute("href")).toBe(
      "/api/files/f-1",
    );
    expect(within(box).getByText("merged.png")).toBeTruthy();
  });
});

describe("how often a task was sent back, on a card (unit S19)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const backs = (count: number) =>
    Array.from({ length: count }, (_, n) => ({
      at: at(n),
      by: ash.id,
      kind: "rejected" as const,
      text: "Which one?",
    }));

  it("is a dim chip, 'sent back ×2', from two times on, on a Large card and a List row", () => {
    const twice = run({ taskId: "t-2", title: "Twice", state: "done", endedAt: at(5) });
    const once = run({ taskId: "t-1", title: "Once", state: "done", endedAt: at(4) });
    useDesk.setState({
      runs: [twice, once],
      tasks: {
        "t-2": task({ id: "t-2", status: "done", events: backs(2) }),
        "t-1": task({ id: "t-1", status: "done", events: backs(1) }),
      },
    });
    render(<Dashboard />);
    const facts = (name: RegExp) =>
      [...screen.getByRole("button", { name }).querySelectorAll(".fact")].map((f) => f.textContent);
    expect(facts(/Twice/)).toContain("sent back ×2");
    expect(facts(/Once/).some((fact) => fact?.startsWith("sent back"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = screen.getByRole("button", { name: /Twice/ });
    expect(row.className).toContain("strip");
    expect(row.querySelector(".two .fact")?.textContent).toBe("sent back ×2");
    expect(screen.getByRole("button", { name: /Once/ }).querySelector(".two .fact")).toBeNull();
  });
});
