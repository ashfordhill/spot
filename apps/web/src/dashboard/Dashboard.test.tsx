import type { Handled, Run, RunState } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, fakeDesk, lady, resetDesk, run, task } from "../testing.ts";
import { Dashboard, dashboardOrder, runLanes, runLine, runTime } from "./Dashboard.tsx";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 12, minute)).toISOString();

const titles = (lane: HTMLElement) =>
  [...lane.querySelectorAll(".card .title")].map((title) => title.textContent);

const titlesOf = (lanes: ReturnType<typeof runLanes>) =>
  lanes.map((lane) => [
    lane.name,
    lane.items.map((item) => ("run" in item ? item.run.title : item.handled.title)),
  ]);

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

describe("the dashboard's lanes", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  // Done and stopped runs end in another order than they started in.
  const runs = [
    run({ title: "done, newest", state: "done", startedAt: at(9), endedAt: at(12) }),
    run({ title: "running", state: "running", startedAt: at(8) }),
    run({ title: "stopped", state: "stopped", startedAt: at(7), endedAt: at(20) }),
    run({ title: "needs proof", state: "needs-proof", startedAt: at(6) }),
    run({ title: "failed", state: "failed", startedAt: at(5), endedAt: at(6) }),
    run({ title: "needs input", state: "needs-input", startedAt: at(4) }),
    run({ title: "done, oldest", state: "done", startedAt: at(3), endedAt: at(4) }),
    run({ title: "needs permission", state: "needs-permission", startedAt: at(2) }),
  ];

  it("keep the dashboard's order: those that need me (failed among them), running, then ended", () => {
    expect(dashboardOrder(runs).map((r) => r.title)).toEqual([
      "needs proof",
      "failed",
      "needs input",
      "needs permission",
      "running",
      "done, newest",
      "stopped",
      "done, oldest",
    ]);
  });

  it("put each state in its lane: failed in Needs you; Done newest first by when each ended", () => {
    expect(titlesOf(runLanes(runs))).toEqual([
      ["Needs you", ["needs proof", "failed", "needs input", "needs permission"]],
      ["Running", ["running"]],
      ["Done", ["stopped", "done, newest", "done, oldest"]],
    ]);
    expect(runLanes(runs).map((lane) => lane.spot)).toEqual([true, false, false]);
  });

  it("hold the latest run of each task only", () => {
    const again = [
      run({ taskId: "t1", title: "again", state: "running", startedAt: at(5) }),
      run({ taskId: "t1", title: "first", state: "failed", startedAt: at(1) }),
    ];
    expect(titlesOf(runLanes(again)).map(([, items]) => items)).toEqual([[], ["again"], []]);
  });

  it("put the tasks I sent back or passed on in Done, by when I did it, in place of their runs", () => {
    const lanes = runLanes(
      [
        ...runs,
        // A stopped run of a task I then sent back: the record speaks for it.
        run({ taskId: "t-handled", title: "its run", state: "stopped", endedAt: at(25) }),
      ],
      [
        handled(),
        handled({
          taskId: "t-passed",
          title: "passed on",
          what: "forwarded",
          to: lady.id,
          reason: null,
          at: at(10),
        }),
      ],
    );
    expect(titlesOf(lanes)[2]).toEqual([
      "Done",
      ["Clean up the old feature flags", "stopped", "done, newest", "passed on", "done, oldest"],
    ]);
  });

  it("let an ended run go once its task has moved on, as the Dashboard's spot does", () => {
    const failed = run({ taskId: "t-f", title: "failed", state: "failed" });
    const stopped = run({ taskId: "t-s", title: "stopped", state: "stopped", endedAt: at(9) });
    const lanes = (statuses: Record<string, Parameters<typeof task>[0]>) =>
      titlesOf(
        runLanes(
          [failed, stopped],
          [],
          Object.fromEntries(
            Object.entries(statuses).map(([id, more]) => [id, task({ id, to: ash.id, ...more })]),
          ),
        ),
      ).map(([, items]) => items);
    // Unknown, or still standing failed (or started again): the failed run waits for me.
    expect(lanes({})).toEqual([["failed"], [], ["stopped"]]);
    expect(lanes({ "t-f": { status: "failed" }, "t-s": { status: "stopped" } })).toEqual([
      ["failed"],
      [],
      ["stopped"],
    ]);
    expect(lanes({ "t-f": { status: "running" } })[0]).toEqual(["failed"]);
    // Revised and back in my inbox, or withdrawn: it leaves the board.
    expect(lanes({ "t-f": { status: "waiting" }, "t-s": { status: "withdrawn" } })).toEqual([
      [],
      [],
      [],
    ]);
  });

  it("are all shown, with their counts, the spot on Needs you, and the cards in order", () => {
    useDesk.setState({ runs });
    render(<Dashboard />);
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(within(needs).getByRole("heading").textContent).toBe("Needs you4");
    expect(needs.querySelector(".head .mark")).not.toBeNull();
    expect(titles(needs)).toEqual(["needs proof", "failed", "needs input", "needs permission"]);
    const running = screen.getByRole("region", { name: "Running" });
    expect(within(running).getByRole("heading").textContent).toBe("Running1");
    expect(running.querySelector(".mark")).toBeNull();
    const done = screen.getByRole("region", { name: "Done" });
    expect(titles(done)).toEqual(["stopped", "done, newest", "done, oldest"]);
  });

  it("say No tasks when empty, with no count and no spot", () => {
    useDesk.setState({ runs: [run({ state: "done" })] });
    render(<Dashboard />);
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(within(needs).getByRole("heading").textContent).toBe("Needs you");
    expect(needs.querySelector(".mark")).toBeNull();
    expect(within(needs).getByText("No tasks")).toBeTruthy();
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
      [{ state: "needs-proof" }, "Waiting for proof"],
      [{ state: "running", folder: "/home/ash/projects/feed-service/" }, "feed-service"],
      [{ state: "done", summary: "Added GET /health." }, "Added GET /health."],
      [{ state: "failed", error: "The tests cannot pass." }, "The tests cannot pass."],
      [{ state: "stopped", summary: null }, ""],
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
      ["needs-proof", "you", "needs proof"],
      ["failed", "bad", "failed"],
      ["stopped", "paper", "stopped"],
      ["done", "ok", "done"],
    ];
    useDesk.setState({
      runs: tiles.map(([state], i) => run({ state, title: `the ${state} run`, startedAt: at(i) })),
    });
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

  it("draws the icon of the proof that is missing on a needs-proof tile", () => {
    useDesk.setState({
      runs: [
        run({
          state: "needs-proof",
          proofs: [
            { kind: "pr-open", value: "https://github.com/a/b/pull/1", ok: true },
            { kind: "link", value: "", ok: false },
          ],
        }),
      ],
    });
    render(<Dashboard />);
    const tile = screen.getByRole("img", { name: "needs proof" });
    expect(tile.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-link");
  });

  it("shows on a Large card the person at its top right, the second line, the agent's name and the cost", async () => {
    fakeDesk({
      "GET /api/agents": [
        { id: "fake", name: "Scripted agent", ok: true, version: "1", reason: null, models: [] },
      ],
    });
    const started = new Date(Date.now() - 125 * 60_000).toISOString();
    const mine = run({
      id: "r-42",
      from: lady.id,
      title: "Fix the flaky checkout test",
      state: "needs-input",
      question: "Which branch should I use?",
      costUsd: 0.4211,
      startedAt: started,
    });
    useDesk.setState({ runs: [mine, run({ from: bob.id, title: "free", costUsd: 0 })] });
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
    // The name is no longer a fact; a run that waits for me shows no time.
    const facts = () => [...card.querySelectorAll(".fact")].map((fact) => fact.textContent);
    await waitFor(() => expect(facts()).toEqual(["Scripted agent", "$0.42"]));
    // No cost above zero: no cost.
    const free = screen.getByRole("button", { name: /free/ });
    expect([...free.querySelectorAll(".fact")].map((fact) => fact.textContent)).not.toContain(
      "$0.00",
    );
    fireEvent.click(card);
    expect(window.location.hash).toBe("#/run/r-42");
  });

  it("shows squares in Thumbnails and rows in List, and each opens its run", () => {
    useDesk.setState({
      runs: [run({ id: "r-7", title: "Rename the billing flags", from: bob.id, state: "failed" })],
    });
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
    expect(row.className).toContain("card strip");
    expect(row.querySelector(".title")?.getAttribute("title")).toBe("Rename the billing flags");
    expect(row.querySelector(".person")?.textContent).toBe("Bob");
    expect(row.querySelectorAll(".dim")).toHaveLength(3);
    // Failed: no time, no badge.
    expect(row.querySelector(".age")?.textContent).toBe("");
    expect(row.querySelector(".outcome")?.textContent).toBe("");
    // An empty lane is its head and one dashed row saying so.
    const running = screen.getByRole("region", { name: "Running" });
    expect(running.querySelector(".none.strip")?.textContent).toBe("No tasks");
    fireEvent.click(row);
    expect(window.location.hash).toBe("#/run/r-7");
  });

  it("with no runs, shows the three lanes, each saying No tasks", () => {
    render(<Dashboard />);
    const lanes = screen.getAllByRole("region");
    expect(lanes.map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Needs you",
      "Running",
      "Done",
    ]);
    for (const lane of lanes) {
      expect(lane.className).toBe("lane");
      expect(within(lane).getByText("No tasks")).toBeTruthy();
      expect(lane.querySelector(".mark")).toBeNull();
    }
  });
});

describe("a card's time", () => {
  it("running: since it started, kept current; done or stopped: how long the agent worked; else none", () => {
    const usage = { workMs: 245_000, turns: 2, tokensIn: null, tokensOut: null };
    expect(runTime(run({ state: "running", startedAt: at(3) }))).toEqual({ running: at(3) });
    expect(runTime(run({ state: "done", usage }))).toEqual({ worked: 245_000 });
    expect(runTime(run({ state: "stopped", usage }))).toEqual({ worked: 245_000 });
    for (const state of ["needs-input", "needs-permission", "needs-proof", "failed"] as const)
      expect(runTime(run({ state, usage }))).toBeNull();
  });

  it("reads on the cards as the receipt says it, and moves on while running", async () => {
    const usage = { workMs: 245_000, turns: 2, tokensIn: null, tokensOut: null };
    const started = new Date(Date.now() - 12 * 60_000 - 5_000).toISOString();
    useDesk.setState({
      runs: [
        run({ title: "Going", state: "running", startedAt: started }),
        run({ title: "Shipped", state: "done", usage, startedAt: at(1) }),
        run({ title: "Halted", state: "stopped", usage: { ...usage, workMs: 800 } }),
        run({ title: "Broken", state: "failed", usage }),
        run({ title: "Asking", state: "needs-input", usage }),
      ],
    });
    render(<Dashboard />);
    const factsOf = (title: string) =>
      [...screen.getByRole("button", { name: new RegExp(title) }).querySelectorAll(".fact")].map(
        (fact) => fact.textContent,
      );
    expect(factsOf("Going")).toContain("12 min");
    expect(factsOf("Shipped")).toContain("4 min 5 s");
    expect(factsOf("Halted")).toContain("<1 s");
    for (const title of ["Broken", "Asking"])
      expect(factsOf(title).some((fact) => /min|\d s/.test(fact ?? ""))).toBe(false);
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

  it("Done when done, Not done while waiting for a proof, Stopped when stopped; none else, failed included", () => {
    useDesk.setState({
      runs: [
        run({ title: "Shipped", state: "done", costUsd: 0.4 }),
        run({ title: "Unproven", state: "needs-proof" }),
        run({ title: "Halted", state: "stopped" }),
        run({ title: "Asking", state: "needs-input" }),
        run({ title: "Working", state: "running" }),
        run({ title: "Broken", state: "failed" }),
      ],
    });
    render(<Dashboard />);
    for (const view of ["Large", "List"]) {
      fireEvent.click(screen.getByRole("button", { name: view }));
      expect(badgeOn("Shipped")?.getAttribute("aria-label")).toBe("Done");
      expect(badgeOn("Shipped")?.className).toBe("badge done");
      expect(badgeOn("Unproven")?.getAttribute("aria-label")).toBe("Not done");
      expect(badgeOn("Unproven")?.className).toBe("badge not-done");
      expect(badgeOn("Halted")?.getAttribute("aria-label")).toBe("Stopped");
      expect(badgeOn("Halted")?.className).toBe("badge stopped");
      for (const title of ["Asking", "Working", "Broken"]) expect(badgeOn(title)).toBeNull();
    }
    // On a Large card, after the facts, the cost among them.
    fireEvent.click(screen.getByRole("button", { name: "Large" }));
    const tail = badgeOn("Shipped")?.parentElement as HTMLElement;
    expect(tail.firstElementChild?.className).toBe("facts");
    expect(tail.textContent).toContain("$0.40");
  });

  it("not in Thumbnails, where the state tile says it", () => {
    useDesk.setState({ runs: [run({ title: "Shipped", state: "done" })] });
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Thumbnails" }));
    expect(document.querySelectorAll(".badge")).toHaveLength(0);
  });

  it("lands on a card whose run turns done while the dashboard is open; one done before does not move", () => {
    const going = run({ id: "r-go", title: "Going", state: "running" });
    useDesk.setState({ runs: [going, run({ title: "Old news", state: "done" })] });
    render(<Dashboard />);
    expect(badgeOn("Old news")?.classList.contains("lands")).toBe(false);
    act(() => useDesk.getState().putRun({ ...going, state: "done" }));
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

  it("is a card in Done with the Done badge, and 'by hand' where a run's card names its agent", () => {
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
