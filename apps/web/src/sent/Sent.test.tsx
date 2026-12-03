import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, resetDesk, task } from "../testing.ts";
import { Sent } from "./Sent.tsx";

describe("Sent", () => {
  beforeEach(() => resetDesk(ash));

  const mine = (title: string, more: Parameters<typeof task>[0] = {}) =>
    task({ from: ash.id, to: bob.id, title, ...more });

  it("opens a sent-back card to revise it, and any other to look at it", () => {
    fakeDesk({});
    const back = mine("Move the cron jobs", {
      status: "rejected",
      events: [
        { at: "2026-12-02T10:05:00.000Z", by: bob.id, kind: "rejected", text: "Which queue?" },
      ],
    });
    const waiting = mine("Audit the bucket rules");
    act(() => useDesk.setState({ sent: [back, waiting] }));
    render(<Sent />);

    fireEvent.click(screen.getByRole("button", { name: /Move the cron jobs/ }));
    const revise = screen.getByRole("dialog", { name: "Move the cron jobs" });
    expect(revise.className).toContain("revise");
    expect(screen.getByText("Which queue?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send again" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });

    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
    expect(screen.getByRole("dialog", { name: "Audit the bucket rules" }).className).toContain(
      "look",
    );
    expect(screen.getByRole("button", { name: "Withdraw" })).toBeTruthy();
  });

  it("puts the small spot on a running card's tile while its run needs its receiver", () => {
    const running = mine("Speed up the search page", { status: "running", needs: null });
    act(() => useDesk.setState({ sent: [running] }));
    render(<Sent />);
    expect(screen.getByRole("img", { name: "running" }).querySelector(".dot")).toBeNull();

    act(() =>
      useDesk.getState().putTask({
        ...running,
        needs: "input",
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    const tile = screen.getByRole("img", { name: "running: needs input" });
    expect(tile.querySelector(".dot")).not.toBeNull();
    expect(tile.querySelectorAll(".dots b")).toHaveLength(3);
  });

  it("closes the box of a task withdrawn", () => {
    fakeDesk({});
    const waiting = mine("Audit the bucket rules");
    act(() => useDesk.setState({ sent: [waiting] }));
    render(<Sent />);
    fireEvent.click(screen.getByRole("button", { name: /Audit the bucket rules/ }));
    expect(screen.getByRole("dialog")).toBeTruthy();
    act(() =>
      useDesk.getState().putTask({
        ...waiting,
        status: "withdrawn",
        updatedAt: "2026-12-02T13:00:00.000Z",
      }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
