import {
  type Handled,
  type Run,
  RunState,
  type Task,
  TaskStatus,
  todo,
  todoCount,
} from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, fakeDesk, lady, resetDesk, run, task } from "../testing.ts";
import { type BoardItem, Dashboard, dashboardLanes, runLine, runTime } from "./Dashboard.tsx";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 12, minute)).toISOString();

const titles = (lane: HTMLElement) =>
  [...lane.querySelectorAll(".card .title")].map((title) => title.textContent);

const titleOf = (item: BoardItem): string => {
  if ("run" in item) return item.run.title;
  if ("handled" in item) return item.handled.title;
  return item.todo.group === "paused" ? item.todo.run.title : item.todo.task.title;
};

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

const lanesOf = (
  pairs: { run: Run; task: Task }[],
  tasks: Task[] = [],
  records: Handled[] = [],
) => {
  const runs = pairs.map((pair) => pair.run);
  const set = todo({
    me: ash.id,
    tasks: [...pairs.map((pair) => pair.task), ...tasks],
    runs,
    handled: records.map((record) => record.taskId),
    complete: true,
  });
  return dashboardLanes({ set, runs, handled: records });
};

const namesOf = (lanes: ReturnType<typeof dashboardLanes>) =>
  lanes.map((lane) => [lane.name, lane.items.map(titleOf)]);

describe("the dashboard's lanes (units S21, S22: Todo, Running, In review, Done)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("put each run state in exactly one lane: stopped and failed in Todo, none in Done but done", () => {
    const pairs = RunState.options.map((state, i) =>
      mine({ state, title: state, startedAt: at(i), endedAt: at(20 + i) }),
    );
    const lanes = lanesOf(pairs);
    expect(lanes.map((lane) => lane.name)).toEqual(["Todo", "Running", "In review", "Done"]);
    expect(lanes.map((lane) => lane.spot)).toEqual([true, false, false, false]);
    for (const state of RunState.options) {
      const holding = lanes.filter((lane) => lane.items.some((item) => titleOf(item) === state));
      const lane = state === "running" ? "Running" : state === "done" ? "Done" : "Todo";
      expect([state, holding.map((one) => one.name)]).toEqual([state, [lane]]);
    }
    // Todo holds them under "Paused or failed", oldest first by when each came to its state.
    expect(lanes[0]?.groups?.map((group) => [group.name, group.items.map(titleOf)])).toEqual([
      ["New", []],
      ["Paused or failed", ["needs-input", "needs-permission", "needs-proof", "failed", "stopped"]],
      ["To review", []],
      ["Sent back", []],
    ]);
  });

  it("hold the whole todo set in Todo, group by group: New, Paused or failed, To review, Sent back", () => {
    const waiting = task({ title: "a task for me" });
    const own = task({ title: "a task of my own", from: ash.id });
    const back = task({
      title: "a task sent back",
      from: ash.id,
      to: bob.id,
      status: "rejected",
      events: [{ at: at(3), by: bob.id, kind: "rejected", text: "Which one?" }],
    });
    // Work Bob did on a task I sent, for my review (unit S22).
    const review = task({
      title: "a task to review",
      from: ash.id,
      to: bob.id,
      status: "in-review",
      events: [{ at: at(4), by: bob.id, kind: "done", text: "" }],
    });
    // Tasks that need nobody here: neither in Todo nor anywhere else.
    const others = TaskStatus.options
      .filter((status) => status !== "rejected" && status !== "in-review")
      .map((status) => task({ title: `sent, ${status}`, from: ash.id, to: bob.id, status }));
    const asks = mine({ state: "needs-input", title: "a run that asks" });
    const lanes = lanesOf([asks], [waiting, own, back, review, ...others]);
    expect(lanes[0]?.groups?.map((group) => [group.name, group.items.map(titleOf)])).toEqual([
      ["New", ["a task for me", "a task of my own"]],
      ["Paused or failed", ["a run that asks"]],
      ["To review", ["a task to review"]],
      ["Sent back", ["a task sent back"]],
    ]);
    expect(namesOf(lanes)).toEqual([
      [
        "Todo",
        [
          "a task for me",
          "a task of my own",
          "a run that asks",
          "a task to review",
          "a task sent back",
        ],
      ],
      ["Running", []],
      ["In review", []],
      ["Done", []],
    ]);
  });

  it("hold the latest run of each task only", () => {
    const again = mine({ taskId: "t1", title: "again", state: "running", startedAt: at(5) });
    const first = { ...again, run: run({ taskId: "t1", title: "first", state: "failed" }) };
    expect(namesOf(lanesOf([again, first])).map(([, items]) => items)).toEqual([
      [],
      ["again"],
      [],
      [],
    ]);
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
      [],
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
      ["Todo", []],
      ["Running", []],
      ["In review", []],
      [
        "Done",
        ["Clean up the old feature flags", "done, newest", "passed on", "by hand", "done, oldest"],
      ],
    ]);
  });

  it("let a paused run go once its task has moved on; one revised back to me is New", () => {
    const failed = mine({ taskId: "t-f", title: "failed", state: "failed" });
    const stopped = mine({ taskId: "t-s", title: "stopped", state: "stopped", endedAt: at(9) });
    const moved = (f: Task["status"], s: Task["status"]) =>
      namesOf(
        lanesOf([
          { ...failed, task: { ...failed.task, status: f } },
          { ...stopped, task: { ...stopped.task, status: s } },
        ]),
      )[0];
    expect(moved("failed", "stopped")).toEqual(["Todo", ["failed", "stopped"]]);
    // Started again: its run is running (the newer one would be), the failed one still stands.
    expect(moved("running", "stopped")).toEqual(["Todo", ["failed", "stopped"]]);
    // Revised and back in my inbox: the task is New; withdrawn: nowhere.
    expect(moved("waiting", "withdrawn")).toEqual(["Todo", ["failed"]]);
    const lanes = lanesOf([{ ...failed, task: { ...failed.task, status: "waiting" } }]);
    expect(lanes[0]?.groups?.[0]?.items.map((item) => "todo" in item && item.todo.group)).toEqual([
      "new",
    ]);
  });

  it("count in Todo what the desk counts for the rail", () => {
    const pairs = RunState.options.map((state) => mine({ state }));
    const waiting = task();
    const lanes = lanesOf(pairs, [waiting]);
    const set = todo({
      me: ash.id,
      tasks: [...pairs.map((p) => p.task), waiting],
      runs: pairs.map((p) => p.run),
      complete: true,
    });
    expect(lanes[0]?.items).toHaveLength(todoCount(set));
    expect(todoCount(set)).toBe(6);
  });

  it("are all shown, with their counts, the spot on Todo, and each group under its head line", () => {
    const pairs = [
      mine({ title: "needs proof", state: "needs-proof", startedAt: at(6) }),
      mine({ title: "failed", state: "failed", startedAt: at(5), endedAt: at(6) }),
      mine({ title: "running", state: "running", startedAt: at(8) }),
      mine({ title: "done", state: "done", startedAt: at(9), endedAt: at(12) }),
    ];
    put(pairs, [task({ title: "waits for me" })]);
    render(<Dashboard />);
    const lane = screen.getByRole("region", { name: "Todo" });
    expect(lane.querySelector(".head")?.textContent).toBe("Todo3");
    expect(lane.querySelector(".head .mark")).not.toBeNull();
    const groups = within(lane).getAllByRole("region");
    expect(groups.map((group) => group.getAttribute("aria-label"))).toEqual([
      "New",
      "Paused or failed",
    ]);
    expect(groups.map((group) => group.querySelector(".group-head")?.textContent)).toEqual([
      "New1",
      "Paused or failed2",
    ]);
    expect(titles(groups[1] as HTMLElement)).toEqual(["needs proof", "failed"]);
    const running = screen.getByRole("region", { name: "Running" });
    expect(running.querySelector(".head")?.textContent).toBe("Running1");
    expect(running.querySelector(".mark")).toBeNull();
    expect(titles(screen.getByRole("region", { name: "Done" }))).toEqual(["done"]);
  });

  it("open a New card's task box, a paused card's run, a sent-back card's box to revise it", () => {
    fakeDesk({});
    window.location.hash = "#/dashboard";
    const asks = mine({ id: "r-asks", title: "Which branch", state: "needs-input" });
    const back = task({
      title: "Move the cron jobs",
      from: ash.id,
      to: bob.id,
      status: "rejected",
      events: [{ at: at(3), by: bob.id, kind: "rejected", text: "Which queue?" }],
    });
    const waiting = task({ title: "Audit the bucket rules" });
    put([asks], [back, waiting]);
    useDesk.setState({ inbox: [waiting], sent: [back] });
    render(<Dashboard />);

    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
    const box = screen.getByRole("dialog", { name: "Audit the bucket rules" });
    expect(box.querySelector(".box.receive")).not.toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });

    const sentBack = screen.getByRole("button", { name: /Move the cron jobs/ });
    expect(sentBack.querySelector(".state")?.getAttribute("aria-label")).toBe("sent back");
    expect(sentBack.querySelector(".two")?.textContent).toBe("Which queue?");
    expect(sentBack.querySelector(".person-unit .name")?.textContent).toBe("Bob");
    fireEvent.click(sentBack);
    const revise = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(revise.className).toContain("revise");
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: /Which branch/ }));
    expect(window.location.hash).toBe("#/run/r-asks");
  });

  it("move a run stopped while I watch from Running to Todo, and its clock goes", () => {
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
    const lane = screen.getByRole("region", { name: "Todo" });
    expect(titles(lane)).toEqual(["Going"]);
    expect(lane.querySelector(".clock")).toBeNull();
    expect(lane.querySelector(".two")?.textContent).toBe("Stopped");
  });

  it("say No tasks when empty, with no count and no spot", () => {
    put([mine({ state: "done" })]);
    render(<Dashboard />);
    const lane = screen.getByRole("region", { name: "Todo" });
    expect(lane.querySelector(".head")?.textContent).toBe("Todo");
    expect(lane.querySelector(".mark")).toBeNull();
    expect(within(lane).getByText("No tasks")).toBeTruthy();
    expect(
      within(screen.getByRole("region", { name: "Running" })).getByText("No tasks"),
    ).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "Done" })).queryByText("No tasks")).toBeNull();
  });
});

describe("a card's second line", () => {
  it("says what matters for each state of a run", () => {
    const lines: [Partial<Run>, string][] = [
      [
        { state: "needs-input", question: "Which branch should I use?" },
        "Which branch should I use?",
      ],
      [
        {
          state: "needs-permission",
          denied: [
            { tool: "Bash", input: "git push" },
            { tool: "Write", input: "notes.md" },
          ],
        },
        "Bash git push",
      ],
      [{ state: "needs-proof" }, "Waiting for an artifact"],
      [{ state: "running", folder: "/home/ash/projects/feed-service/" }, "feed-service"],
      [{ state: "done", summary: "Added GET /health." }, "Added GET /health."],
      [{ state: "failed", error: "The tests cannot pass." }, "The tests cannot pass."],
      [{ state: "stopped", summary: null }, "Stopped"],
    ];
    for (const [more, line] of lines) expect(runLine(run(more))).toBe(line);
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

  it("gives each run state its tile, and dims the done ones", () => {
    const tiles: [RunState, string, string][] = [
      ["running", "going", "running"],
      ["needs-input", "you", "needs input"],
      ["needs-permission", "you", "needs permission"],
      ["needs-proof", "you", "needs an artifact"],
      ["failed", "bad", "failed"],
      ["stopped", "paper", "stopped"],
      ["done", "ok", "done"],
    ];
    put(tiles.map(([state], i) => mine({ state, title: `the ${state} run`, startedAt: at(i) })));
    render(<Dashboard />);
    for (const [state, tone, label] of tiles) {
      const card = screen.getByRole("button", { name: new RegExp(`the ${state} run`) });
      const tile = card.querySelector(".state");
      expect(tile?.className).toBe(`state ${tone}`);
      expect(tile?.getAttribute("aria-label")).toBe(label);
      expect(card.className.includes("over")).toBe(state === "done");
    }
    // Running hops; stopped is a filled square.
    expect(screen.getByRole("img", { name: "running" }).querySelectorAll(".dots b")).toHaveLength(
      3,
    );
    expect(screen.getByRole("img", { name: "stopped" }).querySelector("svg")).not.toBeNull();
  });

  it("draws the icon of the artifact that is missing on a needs-proof tile; else the paperclip", () => {
    put([
      mine({
        state: "needs-proof",
        proofs: [
          { kind: "pr-open", value: "https://github.com/a/b/pull/1", ok: true },
          { kind: "link", value: "", ok: false },
        ],
      }),
    ]);
    const { unmount } = render(<Dashboard />);
    const tile = screen.getByRole("img", { name: "needs an artifact" });
    expect(tile.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-link");
    unmount();
    // None was named, none holds (unit S22): any artifact will do.
    put([mine({ state: "needs-proof", proofs: [] })]);
    render(<Dashboard />);
    const any = screen.getByRole("img", { name: "needs an artifact" });
    expect(any.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-paperclip");
  });

  it("shows on a Large card the person at its top right, the second line and the cost; no agent's name", async () => {
    fakeDesk({
      "GET /api/agents": [
        { id: "fake", name: "Demo agent", ok: true, version: "1", reason: null, models: [] },
      ],
    });
    const asks = mine({
      id: "r-42",
      from: lady.id,
      title: "Fix the flaky checkout test",
      state: "needs-input",
      question: "Which branch should I use?",
      costUsd: 0.4211,
    });
    put([asks, mine({ from: bob.id, title: "free", costUsd: 0, state: "running" })]);
    render(<Dashboard />);
    const card = screen.getByRole("button", { name: /Fix the flaky checkout test/ });
    expect(card.className).toContain("card large");
    // The person is one unit on the first line, after the title: the face, the name under it.
    const unit = card.querySelector(".one > .person-unit") as HTMLElement;
    expect(unit.previousElementSibling?.className).toBe("title");
    expect(unit.querySelector(".face")).not.toBeNull();
    expect(unit.querySelector(".name")?.textContent).toBe("Lady Allady");
    expect(unit.getAttribute("title")).toBe("Lady Allady");
    expect(card.querySelector(".two")?.textContent).toBe("Which branch should I use?");
    expect(card.querySelector(".two")?.getAttribute("title")).toBe("Which branch should I use?");
    // The cost alone: no agent's name, no time on a run that waits for me.
    const facts = () => [...card.querySelectorAll(".fact")].map((fact) => fact.textContent);
    expect(facts()).toEqual(["$0.42"]);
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
    put([mine({ id: "r-7", title: "Rename the billing flags", from: bob.id, state: "failed" })]);
    render(<Dashboard />);

    fireEvent.click(screen.getByRole("button", { name: "Thumbnails" }));
    const square = screen.getByRole("button", { name: "Rename the billing flags · Bob" });
    expect(square.className).toContain("card thumb");
    expect(square.getAttribute("title")).toBe("Rename the billing flags · Bob");
    expect(square.textContent).toBe("");
    expect(square.querySelector(".pic .state.bad")).not.toBeNull();
    expect(square.querySelector(".pic .face")).not.toBeNull();
    fireEvent.click(square);
    expect(window.location.hash).toBe("#/run/r-7");

    window.location.hash = "#/dashboard";
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = screen.getByRole("button", { name: /Rename the billing flags/ });
    expect(row.className).toBe("card strip sticker press");
    expect(row.querySelector(".title")?.getAttribute("title")).toBe("Rename the billing flags");
    expect(row.querySelector(".person")?.textContent).toBe("Bob");
    // The cost and the time; no agent's.
    expect(row.querySelectorAll(".dim")).toHaveLength(2);
    // Failed: no time, no badge.
    expect(row.querySelector(".age")?.textContent).toBe("");
    expect(row.querySelector(".outcome")?.textContent).toBe("");
    // In List, the group's head line too.
    const lane = screen.getByRole("region", { name: "Todo" });
    expect(lane.querySelector(".group-head")?.textContent).toBe("Paused or failed1");
    // An empty lane is its head and one dashed row saying so.
    const running = screen.getByRole("region", { name: "Running" });
    expect(running.querySelector(".none.strip")?.textContent).toBe("No tasks");
    fireEvent.click(row);
    expect(window.location.hash).toBe("#/run/r-7");
  });

  it("with no runs, shows the four lanes, each saying No tasks", () => {
    render(<Dashboard />);
    const lanes = screen.getAllByRole("region");
    expect(lanes.map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Todo",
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
      mine({ title: "Halted", state: "stopped", usage: { ...usage, workMs: 800 } }),
      mine({ title: "Broken", state: "failed", usage }),
      mine({ title: "Asking", state: "needs-input", usage }),
    ]);
    render(<Dashboard />);
    const card = (title: string) => screen.getByRole("button", { name: new RegExp(title) });
    const factsOf = (title: string) =>
      [...card(title).querySelectorAll(".fact")].map((fact) => fact.textContent);
    expect(card("Going").querySelector(".fact .clock")?.textContent).toMatch(/^12:0[5-9]$/);
    expect(factsOf("Shipped")).toContain("4 min 5 s");
    for (const title of ["Halted", "Broken", "Asking"]) {
      expect(factsOf(title)).toEqual([]);
      expect(card(title).querySelector(".clock")).toBeNull();
    }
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
    expect(back.querySelector(".state")?.getAttribute("aria-label")).toBe("sent back");
    expect(back.querySelector(".person-unit .name")?.textContent).toBe("Bob");
    expect(back.querySelector(".two")?.textContent).toBe("Which flags? Name them.");
    expect(back.querySelectorAll(".fact")).toHaveLength(0);
    const badge = within(back).getByRole("img", { name: "Sent back" });
    expect(badge.className).toBe("badge sent-back");

    const passed = within(done).getByRole("button", { name: /Bump the SDK/ });
    expect(passed.querySelector(".state")?.getAttribute("aria-label")).toBe("forwarded");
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
    expect(within(done).getByRole("img", { name: "Done" })).toBeTruthy();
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
    expect(card.querySelector(".state")?.getAttribute("aria-label")).toBe("done by hand");
    expect(card.querySelector(".state")?.className).toBe("state ok");
    // A task of my own: from You.
    expect(card.querySelector(".person-unit .name")?.textContent).toBe("You");
    expect(card.querySelector(".two")?.textContent).toBe("Merged it after the review.");
    expect([...card.querySelectorAll(".fact")].map((fact) => fact.textContent)).toEqual([
      "by hand",
    ]);
    expect(within(card).getByRole("img", { name: "Done" }).className).toBe("badge done");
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
    const artifact = within(box).getByRole("link", { name: "link" });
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
    expect(within(box).getByRole("link", { name: "file" }).getAttribute("href")).toBe(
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
