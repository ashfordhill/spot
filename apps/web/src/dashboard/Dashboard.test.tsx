import { type Handled, type Proof, type Run, RunState, type Task, TaskStatus } from "@spot/core";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, lady, resetDesk, run, task } from "../testing.ts";
import { type BoardItem, Dashboard, dashboardLanes } from "./Dashboard.tsx";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 12, minute)).toISOString();

const titles = (lane: HTMLElement) =>
  [...lane.querySelectorAll(".card .title")].map((title) => title.textContent);

const titleOf = (item: BoardItem): string => ("run" in item ? item.run.title : item.handled.title);

/** A card, by its title: the frame round the button that opens it (unit S31). */
const cardOf = (title: string, where: HTMLElement = document.body) =>
  within(where).getByRole("button", { name: title }).closest(".card") as HTMLElement;

/** The words of the chips under a card's title. */
const chipsOf = (card: HTMLElement) =>
  [...card.querySelectorAll(".chips .chip")].map((chip) => chip.textContent);

/** What my desk keeps of a task I sent back, passed on or did by hand. */
const handled = (more: Partial<Handled> = {}): Handled => ({
  taskId: "t-handled",
  title: "Clean up the old feature flags",
  from: bob.id,
  what: "sent-back",
  to: null,
  via: [],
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
  "needs-look": "running",
  done: "done",
  failed: "failed",
  stopped: "stopped",
};

/** A run of mine and the task Bob sent me that it runs, as the hub has it. */
const mine = (more: Partial<Run> & { state: RunState }, task_: Partial<Task> = {}) => {
  const one = run(more);
  return {
    run: one,
    task: task({ id: one.taskId, title: one.title, status: statusOf[one.state], ...task_ }),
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
    me: ash.id,
    complete: true,
  });

const namesOf = (lanes: ReturnType<typeof dashboardLanes>) =>
  lanes.map((lane) => [lane.name, lane.items.map(titleOf)]);

/** A file my agent handed back, as the run keeps it. */
const file = (id: string, name: string): Proof => ({
  kind: "file",
  value: id,
  ok: true,
  ask: "file",
  label: "File",
  name,
});

/** Bob returned my work for changes (unit S22): its last event. */
const returnedEvent = { at: at(40), by: bob.id, kind: "returned" as const, text: "Shorter." };

describe("the Dashboard's lanes (unit S31: Running, Needs action, Done; my own work only)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("put a running run in Running; one stopped, failed or waiting for my look in Needs action, oldest first; a done one in Done", () => {
    const pairs = RunState.options.map((state, i) =>
      mine({ state, title: state, startedAt: at(i), since: at(20 - i), endedAt: at(20 + i) }),
    );
    const lanes = lanesOf(pairs);
    expect(lanes.map((lane) => lane.name)).toEqual(["Running", "Needs action", "Done"]);
    expect(namesOf(lanes)).toEqual([
      ["Running", ["running"]],
      // Oldest first, by when each came to its state.
      [
        "Needs action",
        ["stopped", "failed", "needs-look", "needs-proof", "needs-permission", "needs-input"],
      ],
      ["Done", ["done"]],
    ]);
  });

  it("put my done work that waits for its sender's sign-off in Done, Under review", () => {
    const done = mine({ state: "done", title: "for review", endedAt: at(4) });
    const review = { ...done, task: { ...done.task, status: "in-review" as const, review: true } };
    expect(namesOf(lanesOf([review]))).toEqual([
      ["Running", []],
      ["Needs action", []],
      ["Done", ["for review"]],
    ]);
  });

  it("hold no task that waits with me, none I sent and none of my own not started", () => {
    // Tasks I sent, in every status: Out's or In's, never the Dashboard's.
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

  it("put done runs and the tasks I did by hand in Done, newest first; what I sent back or passed on is In's, not here", () => {
    const newest = mine({ state: "done", title: "done, newest", endedAt: at(12) });
    const oldest = mine({ state: "done", title: "done, oldest", endedAt: at(4) });
    // A stopped run of a task I then sent back: the record speaks for it, on In.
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
      ["Needs action", []],
      ["Done", ["done, newest", "by hand", "done, oldest"]],
    ]);
  });

  it("let a done run go once its task is back in In, sent back or withdrawn", () => {
    const done = mine({ taskId: "t-d", title: "done", state: "done", endedAt: at(9) });
    const moved = (status: Task["status"]) =>
      namesOf(lanesOf([{ ...done, task: { ...done.task, status } }]))[2];
    expect(moved("done")).toEqual(["Done", ["done"]]);
    for (const status of ["waiting", "rejected", "withdrawn"] as const)
      expect(moved(status)).toEqual(["Done", []]);
  });

  it("are all shown, each head its name with its count at the right end, even at zero; no spot, no Todo", () => {
    const pairs = [
      mine({ title: "needs proof", state: "needs-proof", startedAt: at(6) }),
      mine({ title: "failed", state: "failed", startedAt: at(4), endedAt: at(5) }),
      mine({ title: "running", state: "running", startedAt: at(8) }),
      mine({ title: "done", state: "done", startedAt: at(9), endedAt: at(12) }),
    ];
    put(pairs, [task({ title: "waits for me" })]);
    render(<Dashboard />);
    expect(screen.getAllByRole("region").map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Running",
      "Needs action",
      "Done",
    ]);
    // Each head a band of its state (unit S38): the state's icon, its name, its count in a pill;
    // no dot, no note.
    const heads = [...document.querySelectorAll(".lane > .band")];
    expect(heads.map((head) => head.className)).toEqual([
      "band running head",
      "band action head",
      "band done head",
    ]);
    expect(heads.map((head) => head.textContent)).toEqual(["Running1", "Needs action2", "Done1"]);
    expect(
      heads.map((head) => [...head.children].map((child) => child.getAttribute("class"))),
    ).toEqual([
      [expect.stringMatching(/^i (still )?spot-running$/), "name", "count"],
      ["i spot-failed", "name", "count"],
      ["i spot-done", "name", "count"],
    ]);
    expect(titles(screen.getByRole("region", { name: "Running" }))).toEqual(["running"]);
    expect(titles(screen.getByRole("region", { name: "Needs action" }))).toEqual([
      "failed",
      "needs proof",
    ]);
    expect(titles(screen.getByRole("region", { name: "Done" }))).toEqual(["done"]);
    expect(document.querySelector(".mark, .group-head, .spot")).toBeNull();
    expect(document.body.textContent).not.toMatch(/Todo|Paused|In review/);
  });

  it("move a run stopped while I watch from Running to Needs action", () => {
    const going = mine({ title: "Going", state: "running" });
    put([going]);
    render(<Dashboard />);
    const lane = (name: string) => screen.getByRole("region", { name });
    expect(titles(lane("Running"))).toEqual(["Going"]);
    expect(cardOf("Going").querySelector(".clock")).not.toBeNull();
    act(() => {
      useDesk.getState().putRun({ ...going.run, state: "stopped", endedAt: at(50), since: at(50) });
      useDesk.getState().putTask({ ...going.task, status: "stopped", updatedAt: at(50) });
    });
    expect(titles(lane("Running"))).toEqual([]);
    expect(titles(lane("Needs action"))).toEqual(["Going"]);
    expect(chipsOf(cardOf("Going"))).toEqual(["Stopped by you"]);
    expect(cardOf("Going").querySelector(".clock")).toBeNull();
  });

  it("say No Spots in Running and Done with nothing in them, and Nothing needs action.", () => {
    put([mine({ state: "done" })]);
    render(<Dashboard />);
    const running = screen.getByRole("region", { name: "Running" });
    expect(running.querySelector(".head")?.textContent).toBe("Running0");
    expect(within(running).getByText("No Spots")).toBeTruthy();
    const action = screen.getByRole("region", { name: "Needs action" });
    expect(action.querySelector(".none")?.textContent).toBe("Nothing needs action.");
    expect(within(screen.getByRole("region", { name: "Done" })).queryByText("No Spots")).toBeNull();
  });
});

describe("Needs action (unit S31)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
    window.location.hash = "#/dashboard";
  });

  it("holds every kind of stop and a failure, each with a chip that says why; no tile (unit S38)", () => {
    put([
      mine({ title: "asks", state: "needs-input", question: "Which branch?", since: at(1) }),
      mine({
        title: "wants a permission",
        state: "needs-permission",
        denied: [{ tool: "Bash", input: "git push" }],
        since: at(2),
      }),
      mine({ title: "wants an artifact", state: "needs-proof", since: at(3) }),
      mine({ title: "halted", state: "stopped", since: at(4), endedAt: at(4) }),
      mine(
        {
          title: "returned",
          state: "needs-input",
          question: "Bob wants changes: Shorter.",
          since: at(5),
        },
        { needs: "input", events: [returnedEvent] },
      ),
      mine({ title: "broke", state: "failed", error: "The tests fail.", since: at(6) }),
    ]);
    render(<Dashboard />);
    const lane = screen.getByRole("region", { name: "Needs action" });
    const expected: [string, string, string][] = [
      ["asks", "Stopped", "Has a question"],
      ["wants a permission", "Stopped", "Needs a permission"],
      ["wants an artifact", "Stopped", "Needs an artifact"],
      ["halted", "Stopped", "Stopped by you"],
      ["returned", "Stopped", "Wants changes"],
      ["broke", "Failed", "Failed"],
    ];
    expect(titles(lane)).toEqual(expected.map(([title]) => title));
    for (const [title, name, why] of expected) {
      const card = cardOf(title, lane);
      // The lane's head has the big dot with the exclamation mark (unit S32); the card no tile.
      expect([title, card.querySelector(".state")]).toEqual([title, null]);
      expect([name, chipsOf(card)]).toEqual([name, [why]]);
      // No line of text: the question, the error and the reason are the run's to say.
      expect(card.querySelector(".two")).toBeNull();
      expect(card.textContent).not.toMatch(/Which branch|The tests fail|Shorter/);
      expect(card.querySelector(".clock")).toBeNull();
    }
    // The square of a stop shows on no card, nor the warning triangle that was Failed's.
    expect(document.querySelector(".tabler-icon-player-stop-filled")).toBeNull();
    expect(document.querySelector(".tabler-icon-alert-triangle")).toBeNull();
    fireEvent.click(within(lane).getByRole("button", { name: "broke" }));
    expect(window.location.hash).toMatch(/^#\/run\/run-/);
  });

  it("holds a run waiting for my look: the chip Review (unit S38), then a chip for each file, with its name, that opens it", () => {
    const looking = mine({
      id: "r-look",
      title: "Write the runbook",
      state: "needs-look",
      summary: "The runbook is written.",
      proofs: [
        file("f-1", "runbook-api-keys.md"),
        file("f-2", "checkout-p95.csv"),
        { kind: "link", value: "https://example.test/pr/1", ok: true, ask: "link" },
      ],
    });
    put([looking]);
    render(<Dashboard />);
    const lane = screen.getByRole("region", { name: "Needs action" });
    const card = cardOf("Write the runbook", lane);
    expect(card.querySelector(".state")).toBeNull();
    const files = [...card.querySelectorAll(".chips a.chip")] as HTMLAnchorElement[];
    expect(files.map((chip) => chip.textContent)).toEqual([
      "runbook-api-keys.md",
      "checkout-p95.csv",
    ]);
    expect(files.map((chip) => chip.getAttribute("href"))).toEqual([
      "/api/files/f-1",
      "/api/files/f-2",
    ]);
    for (const chip of files) {
      expect(chip.getAttribute("target")).toBe("_blank");
      expect(chip.getAttribute("title")).toBe(`Open ${chip.textContent}`);
    }
    // "Review" first, then the files, each File's chip with its square; no clock, no line of text.
    expect(chipsOf(card)).toEqual(["Review", "runbook-api-keys.md", "checkout-p95.csv"]);
    expect(files.map((chip) => chip.className)).toEqual([
      "chip kind file press",
      "chip kind file press",
    ]);
    expect(card.querySelector(".clock")).toBeNull();
    expect(card.textContent).not.toContain("The runbook is written.");
    // The sender's face at the right.
    expect(card.querySelector(".face-at")?.getAttribute("aria-label")).toBe("Bob");
    fireEvent.click(within(card).getByRole("button", { name: "Write the runbook" }));
    expect(window.location.hash).toBe("#/run/r-look");
  });

  it("is not where a run goes that is passed on, sent back or withdrawn meanwhile", () => {
    const failed = mine({ title: "broke", state: "failed" });
    put([{ ...failed, task: { ...failed.task, status: "rejected" } }]);
    render(<Dashboard />);
    expect(titles(screen.getByRole("region", { name: "Needs action" }))).toEqual([]);
  });
});

describe("Done (unit S31)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  it("holds my done work; under its sender's review, the chip Under review with their face; signed off, the chip goes", () => {
    const done = mine({ id: "r-review", state: "done", title: "Add the health endpoint" });
    const review = { ...done, task: { ...done.task, status: "in-review" as const, review: true } };
    put([review]);
    render(<Dashboard />);
    const card = cardOf("Add the health endpoint", screen.getByRole("region", { name: "Done" }));
    expect(card.querySelector(".state")).toBeNull();
    const chip = within(card).getByRole("img", { name: "Under review by Bob" });
    expect(chip.className).toBe("chip");
    expect(chip.textContent).toBe("Under review");
    expect(chip.querySelector(".face")).not.toBeNull();
    expect(card.querySelector(".clock")).toBeNull();
    expect(card.className).toContain("over");

    act(() => useDesk.getState().putTask({ ...review.task, status: "done", updatedAt: at(50) }));
    const signed = cardOf("Add the health endpoint", screen.getByRole("region", { name: "Done" }));
    expect(chipsOf(signed)).toEqual([]);
    expect(signed.querySelector(".chips")).toBeNull();
  });

  it("returned for changes, it leaves Done for Needs action, wanting changes", () => {
    const done = mine({ state: "done", title: "Add the health endpoint" });
    put([{ ...done, task: { ...done.task, status: "in-review", review: true } }]);
    render(<Dashboard />);
    act(() => {
      useDesk.getState().putRun({
        ...done.run,
        state: "needs-input",
        question: "Bob wants changes: Add a header.",
        endedAt: null,
        since: at(55),
      });
      useDesk.getState().putTask({
        ...done.task,
        status: "running",
        needs: "input",
        events: [returnedEvent],
        updatedAt: at(55),
      });
    });
    expect(titles(screen.getByRole("region", { name: "Done" }))).toEqual([]);
    const lane = screen.getByRole("region", { name: "Needs action" });
    expect(chipsOf(cardOf("Add the health endpoint", lane))).toEqual(["Wants changes"]);
  });

  it("a task I did by hand is a card in Done, dimmed; under review it has the chip too", () => {
    const record = handled({
      taskId: "t-hand",
      title: "Merge the hotfix branch",
      from: bob.id,
      what: "by-hand",
      reason: null,
      summary: "Merged it after the review.",
      artifact: { kind: "link", value: "https://git.example.test/shop-web/pull/482", ok: true },
    });
    useDesk.setState({
      state: deskState(ash, { handled: [record] }),
      tasks: { "t-hand": task({ id: "t-hand", status: "in-review", review: true }) },
    });
    render(<Dashboard />);
    const card = cardOf("Merge the hotfix branch", screen.getByRole("region", { name: "Done" }));
    expect(card.querySelector(".state")).toBeNull();
    expect(card.className).toContain("over");
    expect(card.textContent).not.toMatch(/Merged it|by hand/);
    expect(within(card).getByRole("img", { name: "Under review by Bob" })).toBeTruthy();
  });
});

describe("a card (unit S31: a title, chips, a face)", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
    window.location.hash = "#/dashboard";
  });

  it("begins the screen with its bar: the name and the view switch, Large chosen", () => {
    render(<Dashboard />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Dashboard");
    const views = screen.getByRole("group", { name: "View" });
    expect(within(views).getByRole("button", { name: "Large" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(document.querySelectorAll(".card.large")).toHaveLength(0);
  });

  it("is one line: the title, and at the right the face, its name its title and label, not written beside it; no tile, no line of text, no cost, no badge", () => {
    put([
      mine({
        id: "r-42",
        from: lady.id,
        title: "Fix the flaky checkout test",
        state: "done",
        summary: "The test passes 50 runs in a row.",
        costUsd: 0.4211,
        usage: { workMs: 245_000, turns: 2, tokensIn: null, tokensOut: null },
      }),
    ]);
    render(<Dashboard />);
    const card = cardOf("Fix the flaky checkout test");
    expect(card.className).toBe("card sticker large over");
    expect([...card.children].map((child) => child.className)).toEqual([
      "open press",
      "lines",
      "face-at",
    ]);
    expect(card.querySelector(".lines")?.textContent).toBe("Fix the flaky checkout test");
    const face = card.querySelector(".face-at") as HTMLElement;
    expect(face.getAttribute("role")).toBe("img");
    expect(face.getAttribute("title")).toBe("Lady Allady");
    expect(face.getAttribute("aria-label")).toBe("Lady Allady");
    expect(face.querySelector(".face")).not.toBeNull();
    expect(card.textContent).toBe("Fix the flaky checkout test");
    expect(card.querySelector(".badge, .fact, .two, .person-unit")).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Fix the flaky checkout test" }));
    expect(window.location.hash).toBe("#/run/r-42");
  });

  it("has the clock in Running alone, before the face; my own task says You", () => {
    const started = new Date(Date.now() - 12 * 60_000 - 5_000).toISOString();
    put([
      mine({ title: "Going", state: "running", startedAt: started, from: ash.id }),
      mine({ title: "Shipped", state: "done", startedAt: at(1) }),
      mine({ title: "Asks", state: "needs-input" }),
    ]);
    render(<Dashboard />);
    const going = cardOf("Going");
    const clock = going.querySelector(".clock") as HTMLElement;
    expect(clock.textContent).toMatch(/^12:0[5-9]$/);
    expect(clock.nextElementSibling?.className).toBe("face-at");
    expect(going.querySelector(".face-at")?.getAttribute("aria-label")).toBe("You");
    for (const title of ["Shipped", "Asks"])
      expect(cardOf(title).querySelector(".clock")).toBeNull();
  });

  it("counts from the task's last start, as the sender's clock does (unit S25)", () => {
    const now = Date.now();
    const iso = (ago: number) => new Date(now - ago * 60_000).toISOString();
    const going = mine(
      { title: "Again", state: "running", startedAt: iso(30), since: iso(2) },
      {
        events: [
          { at: iso(30), by: ash.id, kind: "started", text: "" },
          { at: iso(20), by: ash.id, kind: "failed", text: "" },
          { at: iso(2), by: ash.id, kind: "started", text: "" },
        ],
      },
    );
    put([going]);
    render(<Dashboard />);
    expect(cardOf("Again").querySelector(".clock")?.textContent).toMatch(/^0[12]:\d\d$/);
  });

  it("puts its chips on a second line, under the title", () => {
    put([mine({ title: "Asks", state: "needs-input", question: "Which branch?" })]);
    render(<Dashboard />);
    const lines = cardOf("Asks").querySelector(".lines") as HTMLElement;
    expect([...lines.children].map((child) => child.className)).toEqual(["title", "chips"]);
    expect(lines.querySelector(".chips")?.textContent).toBe("Has a question");
  });

  it("shows squares in Thumbnails and rows in List, and each opens its run", () => {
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
    const row = cardOf("Rename the billing flags");
    expect(row.className).toBe("card sticker strip");
    // No tile on a row of the list (unit S38); the square of Thumbnails keeps it.
    expect([...row.children].map((child) => child.className)).toEqual([
      "open press",
      "title",
      "chips",
      "end",
    ]);
    // Running: the clock, then the face, named by its label alone.
    const end = row.querySelector(".end") as HTMLElement;
    expect([...end.children].map((child) => child.className)).toEqual(["clock clock", "face-at"]);
    expect(end.textContent).toMatch(/^(\d+:)?\d\d:\d\d$/);
    expect(end.querySelector(".face-at")?.getAttribute("aria-label")).toBe("Bob");
    // An empty lane is its head and one dashed row saying so.
    const done = screen.getByRole("region", { name: "Done" });
    expect(done.querySelector(".none.strip")?.textContent).toBe("No Spots");
    const action = screen.getByRole("region", { name: "Needs action" });
    expect(action.querySelector(".none.strip")?.textContent).toBe("Nothing needs action.");
    fireEvent.click(within(row).getByRole("button", { name: "Rename the billing flags" }));
    expect(window.location.hash).toBe("#/run/r-7");
  });

  it("in List, a run waiting for my look has its files in the chips column", () => {
    put([
      mine({
        title: "Write the runbook",
        state: "needs-look",
        proofs: [file("f-1", "runbook-api-keys.md")],
      }),
    ]);
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "List" }));
    const row = cardOf("Write the runbook");
    expect(row.querySelector(".chips a.chip")?.textContent).toBe("runbook-api-keys.md");
  });

  it("with no runs, shows the three lanes, Running and Done saying No Spots", () => {
    render(<Dashboard />);
    const lanes = screen.getAllByRole("region");
    expect(lanes.map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Running",
      "Needs action",
      "Done",
    ]);
    expect(lanes.map((lane) => lane.querySelector(".none")?.textContent)).toEqual([
      "No Spots",
      "Nothing needs action.",
      "No Spots",
    ]);
    for (const lane of lanes) {
      expect(lane.className).toBe("lane");
      expect(lane.querySelector(".mark")).toBeNull();
    }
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

  it("is a card in Done: the title, You at the right; no tile", () => {
    useDesk.setState({ state: deskState(ash, { handled: [byHand()] }) });
    render(<Dashboard />);
    const done = screen.getByRole("region", { name: "Done" });
    const card = cardOf("Merge the hotfix branch", done);
    expect(card.querySelector(".state")).toBeNull();
    // A task of my own: from You.
    expect(card.querySelector(".face-at")?.getAttribute("aria-label")).toBe("You");
    expect(card.textContent).toBe("Merge the hotfix branch");
    expect(card.querySelector(".badge")).toBeNull();
    expect(card.className).toContain("over");
  });

  it("opens the small box: what I did, when, and its artifact", () => {
    const record = byHand({ from: bob.id, at: new Date(2026, 11, 3, 14, 5).toISOString() });
    useDesk.setState({ state: deskState(ash, { handled: [record] }) });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Merge the hotfix branch" }));
    const box = screen.getByRole("dialog", { name: "Merge the hotfix branch" });
    expect(box.querySelector(".whom")?.textContent).toBe("fromBob");
    expect(within(box).getByText("I did it by hand")).toBeTruthy();
    expect(within(box).getByRole("img", { name: "Done" })).toBeTruthy();
    expect(box.querySelector("time")?.textContent).toBe("12/03/2026 14:05");
    expect(within(box).getByText("What I did")).toBeTruthy();
    expect(within(box).getByText("Merged it after the review.")).toBeTruthy();
    const artifact = within(box).getByRole("link", { name: "Link" });
    expect(artifact.getAttribute("href")).toBe("https://git.example.test/shop-web/pull/482");
    expect(within(box).getByText("https://git.example.test/shop-web/pull/482")).toBeTruthy();
    expect(within(box).queryByText("Why?")).toBeNull();
    expect(box.querySelectorAll("input, textarea")).toHaveLength(0);
    // The task comes back to me: its record goes, and its box with it.
    act(() => useDesk.setState({ state: deskState(ash, { handled: [] }) }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("under its sender's review, its small box says Under review by them", () => {
    const record = byHand({ from: bob.id });
    useDesk.setState({
      state: deskState(ash, { handled: [record] }),
      tasks: { "t-hand": task({ id: "t-hand", status: "in-review", review: true }) },
    });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Merge the hotfix branch" }));
    const box = screen.getByRole("dialog", { name: "Merge the hotfix branch" });
    expect(box.querySelector(".whom")?.textContent).toBe("Under review byBob");
    expect(within(box).getByRole("img", { name: "Under review" })).toBeTruthy();
  });

  it("a file as its artifact opens as an attachment does, by its name", () => {
    const record = byHand({
      summary: "",
      artifact: { kind: "file", value: "f-1", ok: true, name: "merged.png" },
    });
    useDesk.setState({ state: deskState(ash, { handled: [record] }) });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Merge the hotfix branch" }));
    const box = screen.getByRole("dialog");
    // The chip says the file's name (unit S31), and opens it.
    const link = within(box).getByRole("link", { name: "merged.png" });
    expect(link.getAttribute("href")).toBe("/api/files/f-1");
  });
});
