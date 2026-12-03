import type { Run, RunState } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, lady, resetDesk, run } from "../testing.ts";
import { Dashboard, dashboardOrder, runLanes, runLine } from "./Dashboard.tsx";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 12, minute)).toISOString();

const titles = (lane: HTMLElement) =>
  [...lane.querySelectorAll(".card .title")].map((title) => title.textContent);

describe("the dashboard's lanes", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const runs = [
    run({ title: "done, newest", state: "done", startedAt: at(9) }),
    run({ title: "running", state: "running", startedAt: at(8) }),
    run({ title: "stopped", state: "stopped", startedAt: at(7) }),
    run({ title: "needs proof", state: "needs-proof", startedAt: at(6) }),
    run({ title: "failed", state: "failed", startedAt: at(5) }),
    run({ title: "needs input", state: "needs-input", startedAt: at(4) }),
    run({ title: "done, oldest", state: "done", startedAt: at(3) }),
    run({ title: "needs permission", state: "needs-permission", startedAt: at(2) }),
  ];

  it("keep the dashboard's order: those that need me, running, failed and stopped, then done", () => {
    expect(dashboardOrder(runs).map((r) => r.title)).toEqual([
      "needs proof",
      "needs input",
      "needs permission",
      "running",
      "stopped",
      "failed",
      "done, newest",
      "done, oldest",
    ]);
  });

  it("put each state in its lane, newest first, failed and stopped before done", () => {
    expect(runLanes(runs).map((lane) => [lane.name, lane.items.map((r) => r.title)])).toEqual([
      ["Needs you", ["needs proof", "needs input", "needs permission"]],
      ["Running", ["running"]],
      ["Finished", ["stopped", "failed", "done, newest", "done, oldest"]],
    ]);
    expect(runLanes(runs).map((lane) => lane.spot)).toEqual([true, false, false]);
  });

  it("hold the latest run of each task only", () => {
    const again = [
      run({ taskId: "t1", title: "again", state: "running", startedAt: at(5) }),
      run({ taskId: "t1", title: "first", state: "failed", startedAt: at(1) }),
    ];
    expect(runLanes(again).map((lane) => lane.items.map((r) => r.title))).toEqual([
      [],
      ["again"],
      [],
    ]);
  });

  it("are all shown, with their counts, the spot on Needs you, and the cards in order", () => {
    useDesk.setState({ runs });
    render(<Dashboard />);
    const needs = screen.getByRole("region", { name: "Needs you" });
    expect(within(needs).getByRole("heading").textContent).toBe("Needs you3");
    expect(needs.querySelector(".head .mark")).not.toBeNull();
    expect(titles(needs)).toEqual(["needs proof", "needs input", "needs permission"]);
    const running = screen.getByRole("region", { name: "Running" });
    expect(within(running).getByRole("heading").textContent).toBe("Running1");
    expect(running.querySelector(".mark")).toBeNull();
    const finished = screen.getByRole("region", { name: "Finished" });
    expect(titles(finished)).toEqual(["stopped", "failed", "done, newest", "done, oldest"]);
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
    expect(
      within(screen.getByRole("region", { name: "Finished" })).queryByText("No tasks"),
    ).toBeNull();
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

  it("shows on a Large card the face, the second line, the sender, the agent's name, the cost and how long ago", async () => {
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
    expect(card.querySelector(".face.small")).not.toBeNull();
    expect(card.querySelector(".two")?.textContent).toBe("Which branch should I use?");
    expect(card.querySelector(".two")?.getAttribute("title")).toBe("Which branch should I use?");
    const facts = () => [...card.querySelectorAll(".fact")].map((fact) => fact.textContent);
    await waitFor(() => expect(facts()).toEqual(["Lady Allady", "Scripted agent", "$0.42", "2 h"]));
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
    const square = screen.getByRole("button", { name: "Rename the billing flags" });
    expect(square.className).toContain("card thumb");
    expect(square.getAttribute("title")).toBe("Rename the billing flags");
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
      "Finished",
    ]);
    for (const lane of lanes) {
      expect(lane.className).toBe("lane");
      expect(within(lane).getByText("No tasks")).toBeTruthy();
      expect(lane.querySelector(".mark")).toBeNull();
    }
  });
});

describe("the dashboard's stamps", () => {
  beforeEach(() => {
    resetDesk(ash);
    localStorage.clear();
  });

  const stampOn = (title: string) =>
    screen
      .getByRole("button", { name: new RegExp(title) })
      .querySelector(".tail .stamp") as HTMLElement | null;

  it("a Large card has DONE when done, NOT DONE while waiting for a proof, at the end of its facts", () => {
    useDesk.setState({
      runs: [
        run({ title: "Shipped", state: "done", costUsd: 0.4 }),
        run({ title: "Unproven", state: "needs-proof" }),
        run({ title: "Asking", state: "needs-input" }),
        run({ title: "Working", state: "running" }),
        run({ title: "Broken", state: "failed" }),
        run({ title: "Halted", state: "stopped" }),
      ],
    });
    render(<Dashboard />);
    expect(stampOn("Shipped")?.getAttribute("aria-label")).toBe("Done");
    expect(stampOn("Shipped")?.className).toBe("stamp small");
    expect(stampOn("Unproven")?.getAttribute("aria-label")).toBe("Not done");
    expect(stampOn("Unproven")?.className).toBe("stamp small not");
    for (const title of ["Asking", "Working", "Broken", "Halted"])
      expect(stampOn(title)).toBeNull();
    // After the facts, the cost among them.
    const tail = stampOn("Shipped")?.parentElement as HTMLElement;
    expect(tail.firstElementChild?.className).toBe("facts");
    expect(tail.textContent).toContain("$0.40");
  });

  it("not in Thumbnails or List, where the state tile says it", () => {
    useDesk.setState({ runs: [run({ title: "Shipped", state: "done" })] });
    render(<Dashboard />);
    for (const view of ["Thumbnails", "List"]) {
      fireEvent.click(screen.getByRole("button", { name: view }));
      expect(document.querySelectorAll(".stamp")).toHaveLength(0);
    }
  });

  it("lands on a card whose run turns done while the dashboard is open; one done before does not move", () => {
    const going = run({ id: "r-go", title: "Going", state: "running" });
    useDesk.setState({ runs: [going, run({ title: "Old news", state: "done" })] });
    render(<Dashboard />);
    expect(stampOn("Old news")?.classList.contains("lands")).toBe(false);
    act(() => useDesk.getState().putRun({ ...going, state: "done" }));
    expect(stampOn("Going")?.classList.contains("lands")).toBe(true);
  });
});
