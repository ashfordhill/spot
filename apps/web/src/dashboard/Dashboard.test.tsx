import type { RunState } from "@spot/core";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, lady, resetDesk, run } from "../testing.ts";
import { Dashboard, dashboardOrder } from "./Dashboard.tsx";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 2, 12, minute)).toISOString();

describe("the dashboard", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/dashboard";
  });

  it("orders runs: those that need me, then running, then failed and stopped, then done", () => {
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

    useDesk.setState({ runs });
    render(<Dashboard />);
    const titles = [...document.querySelectorAll(".grid .run .title")].map((t) => t.textContent);
    expect(titles).toEqual(dashboardOrder(runs).map((r) => r.title));
  });

  it("shows the latest run of each task only", () => {
    const runs = [
      run({ taskId: "t1", title: "again", state: "running", startedAt: at(5) }),
      run({ taskId: "t1", title: "first", state: "failed", startedAt: at(1) }),
    ];
    expect(dashboardOrder(runs).map((r) => r.title)).toEqual(["again"]);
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
      runs: tiles.map(([state], i) => run({ state, title: state, startedAt: at(i) })),
    });
    render(<Dashboard />);
    for (const [state, tone, label] of tiles) {
      const card = screen.getByRole("button", { name: new RegExp(`${state}$`) });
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

  it("shows the sender's face and opens the run when its card is pressed", () => {
    const mine = run({ id: "r-42", from: lady.id, title: "Fix the flaky checkout test" });
    useDesk.setState({ runs: [mine] });
    render(<Dashboard />);
    const card = screen.getByRole("button", { name: /Fix the flaky checkout test/ });
    expect(card.querySelector(".face.small")).not.toBeNull();
    fireEvent.click(card);
    expect(window.location.hash).toBe("#/run/r-42");
  });

  it("with no runs, holds one dashed card outline and no words", () => {
    render(<Dashboard />);
    const empty = screen.getByRole("img", { name: "No runs" });
    expect(empty.className).toBe("run empty");
    expect(empty.textContent).toBe("");
    expect(document.querySelector(".grid")?.children).toHaveLength(1);
  });
});
