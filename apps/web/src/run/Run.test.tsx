import type { LogLine, Run } from "@spot/core";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, resetDesk, run, task } from "../testing.ts";
import { RunScreen } from "./Run.tsx";

const line = (seq: number, kind: LogLine["kind"], text: string): LogLine => ({
  seq,
  at: "2026-12-02T12:00:00.000Z",
  kind,
  text,
});

const theTask = () =>
  task({
    id: "t-run",
    from: bob.id,
    to: ash.id,
    title: "Fix the flaky checkout test",
    prompt: "It fails one run in ten.",
    runPrompt: "It fails one run in ten. Look at the clock.",
    status: "running",
    done: { text: "It passes 50 runs in a row.", proofs: ["pr-merged", "link"] },
  });

/** Shows the run, with its task known and its log answered by the desk. */
function show(more: Partial<Run>, lines: LogLine[] = [], answers: Record<string, unknown> = {}) {
  const mine = run({ id: "r1", taskId: "t-run", title: "Fix the flaky checkout test", ...more });
  useDesk.setState({ runs: [mine], tasks: { "t-run": theTask() } });
  const calls = fakeDesk({ "GET /api/runs/r1/log?after=0": lines, ...answers });
  render(<RunScreen id="r1" />);
  return { mine, calls };
}

/** The run as the desk answers a move with it. */
const after = (state: Run["state"]) => run({ id: "r1", taskId: "t-run", state });

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("a run", () => {
  beforeEach(() => resetDesk(ash));

  it("loads the lines there are, then adds those the event stream brings", async () => {
    show({ state: "running" }, [
      line(1, "agent", "I'll start by running the test."),
      line(2, "tool", "Bash pnpm test checkout"),
      line(3, "me", "also check the coupon test"),
      line(4, "note", "Allowed: Bash."),
      line(5, "error", "The hub could not be reached."),
    ]);
    const log = screen.getByRole("log", { name: "Log" });
    await waitFor(() => expect(log.children).toHaveLength(5));
    expect([...log.children].map((child) => child.className)).toEqual([
      "agent",
      "tool",
      "me",
      "note",
      "error",
    ]);

    act(() =>
      useDesk.getState().take("log", {
        runId: "r1",
        line: line(6, "ask", "Which branch should I use?"),
      }),
    );
    // A line for another run is not this one's.
    act(() =>
      useDesk.getState().take("log", { runId: "r2", line: line(7, "agent", "Elsewhere.") }),
    );
    await waitFor(() => expect(log.children).toHaveLength(6));
    const ask = log.children[5] as HTMLElement;
    expect(ask.className).toBe("ask");
    expect(ask.textContent).toBe("Which branch should I use?");
    expect(ask.querySelector("svg")).not.toBeNull();
  });

  it("shows the agent's words without its report, which the screen shows in other places", async () => {
    // Found by use (unit S9): "SPOT: failed" stood in the log of a run that was only waiting for a
    // permission, and every done run ended in SPOT:, SUMMARY: and FILE: lines.
    show({ state: "done", summary: "Wrote hello.sh." }, [
      line(1, "agent", "Reading the notes first."),
      line(2, "agent", "SPOT: failed\nREASON: Writing was refused."),
      line(3, "note", "Allowed: Bash."),
      line(
        4,
        "agent",
        "It prints hello.\n\nSPOT: done\nSUMMARY: Wrote hello.sh.\nFILE: /out/hello.sh",
      ),
    ]);
    const log = screen.getByRole("log", { name: "Log" });
    await waitFor(() => expect(log.children).toHaveLength(3));
    expect([...log.children].map((child) => child.textContent)).toEqual([
      "Reading the notes first.",
      "Allowed: Bash.",
      "It prints hello.",
    ]);
    expect(log.textContent).not.toContain("SPOT:");
  });

  it("has the bar: back, the state, the title, folder, model and cost, the sender, and stop", async () => {
    const { calls } = show(
      { state: "needs-input", costUsd: 0.836, folder: "/home/ash/shop-web", model: "opus-5-5" },
      [],
      { "POST /api/runs/r1/stop": after("stopped") },
    );
    expect(screen.getByRole("link", { name: "Back" }).getAttribute("href")).toBe("#/dashboard");
    expect(screen.getByRole("img", { name: "needs input" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Fix the flaky checkout test" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Folder: /home/ash/shop-web" }).textContent).toBe(
      "shop-web",
    );
    expect(screen.getByRole("img", { name: "Model: opus-5-5" }).textContent).toBe("opus-5-5");
    expect(screen.getByRole("img", { name: "Cost: $0.84" }).textContent).toBe("$0.84");
    // The sender's face, with the name beside it.
    const sender = document.querySelector(".bar .sender") as HTMLElement;
    expect(sender.querySelector(".face.small")).not.toBeNull();
    expect(sender.querySelector(".name")?.textContent).toBe(bob.name);
    expect(sender.getAttribute("title")).toBe(bob.name);

    fireEvent.click(button("Stop"));
    await waitFor(() => expect(screen.getByRole("img", { name: "stopped" })).toBeTruthy());
    expect(calls.at(-1)).toMatchObject({ method: "POST", path: "/api/runs/r1/stop" });
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("leaves out the cost chip when the agent gives no cost", () => {
    show({ state: "running", costUsd: null });
    expect(screen.queryByRole("img", { name: /^Cost/ })).toBeNull();
  });

  it("has a row for each proof: yellow while missing, mint when met, a met one opening", async () => {
    const { calls } = show(
      {
        state: "needs-proof",
        summary: "Did it.",
        proofs: [
          { kind: "pr-merged", value: "https://github.com/a/b/pull/7", ok: false },
          { kind: "link", value: "https://example.com/result", ok: true },
        ],
      },
      [],
      {
        "POST /api/runs/r1/check": after("needs-proof"),
        "POST /api/runs/r1/done": after("done"),
      },
    );
    const rows = [...document.querySelectorAll(".side .proofrow")];
    // The words of the task box's chips: "merged"; the link's icon stands alone.
    expect(rows.map((row) => row.textContent)).toEqual(["merged", ""]);
    expect(rows.map((row) => row.querySelector(".state")?.getAttribute("aria-label"))).toEqual([
      "pull request merged: missing",
      "link: met",
    ]);
    expect(rows.map((row) => row.querySelector(".state")?.className)).toEqual([
      "state mini wait",
      "state mini ok",
    ]);
    expect(rows[0]?.tagName).toBe("DIV");
    expect(rows[1]?.getAttribute("href")).toBe("https://example.com/result");
    expect(rows[1]?.getAttribute("target")).toBe("_blank");

    fireEvent.click(button("Check again"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r1/check"));
    await waitFor(() => expect(button("Done by hand").disabled).toBe(false));
    fireEvent.click(button("Done by hand"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r1/done"));
    // Done: no more checking, and no field.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Check again" })).toBeNull());
    expect(screen.queryByLabelText("Say something to the agent")).toBeNull();
  });

  it("shows a missing row for a proof asked for that the agent has not given yet", () => {
    show({ state: "running", proofs: [] });
    const rows = [...document.querySelectorAll(".side .proofrow")];
    expect(rows.map((row) => row.querySelector(".state")?.getAttribute("aria-label"))).toEqual([
      "pull request merged: missing",
      "link: missing",
    ]);
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });

  it("opens a file handed back through the desk", () => {
    show({ state: "done", proofs: [{ kind: "file", value: "file-9", ok: true }] });
    act(() =>
      useDesk.setState({
        tasks: { "t-run": { ...theTask(), done: { text: "A file.", proofs: ["file"] } } },
      }),
    );
    expect(document.querySelector(".side a.proofrow")?.getAttribute("href")).toBe(
      "/api/files/file-9",
    );
  });

  it("shows the prompt that was run, the summary when done, and hides the field", () => {
    show({ state: "done", summary: "The clock is fixed in the test." });
    expect(screen.getByText("It fails one run in ten. Look at the clock.")).toBeTruthy();
    expect(screen.getByText("The clock is fixed in the test.")).toBeTruthy();
    expect(screen.queryByLabelText("Say something to the agent")).toBeNull();
    expect(screen.queryByRole("button", { name: "Say" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("shows the error on a red-edged slip when failed, and keeps the field", () => {
    show({ state: "failed", error: "The tests cannot pass." });
    expect(screen.getByRole("alert").textContent).toBe("The tests cannot pass.");
    expect(screen.getByRole("alert").className).toBe("slip bad");
    expect(screen.getByLabelText("Say something to the agent")).toBeTruthy();
  });

  it("lists what was refused in needs-permission, with ✓ to allow and ✕ to refuse", async () => {
    const { calls } = show(
      { state: "needs-permission", denied: [{ tool: "Bash", input: "git push" }] },
      [line(1, "note", "Refused: Bash git push")],
      { "POST /api/runs/r1/permit": after("running") },
    );
    const slip = await screen.findByText("git push");
    expect(slip.closest(".refused")).not.toBeNull();
    fireEvent.click(button("Allow"));
    await waitFor(() =>
      expect(calls.at(-1)).toEqual({
        method: "POST",
        path: "/api/runs/r1/permit",
        body: { allow: true },
      }),
    );
    await waitFor(() => expect(screen.queryByRole("button", { name: "Allow" })).toBeNull());
  });

  it("keeps a newer state the event stream brought before the desk answered", async () => {
    let answer: (value: Response) => void = () => {};
    fakeDesk({ "GET /api/runs/r1/log?after=0": [] });
    const mine = run({
      id: "r1",
      taskId: "t-run",
      state: "needs-permission",
      denied: [{ tool: "Bash", input: "git push" }],
    });
    useDesk.setState({ runs: [mine], tasks: { "t-run": theTask() } });
    const fetchNow = globalThis.fetch;
    vi.stubGlobal("fetch", (input: RequestInfo | URL, init?: RequestInit) =>
      String(input).endsWith("/permit")
        ? new Promise<Response>((resolve) => {
            answer = resolve;
          })
        : fetchNow(input, init),
    );
    render(<RunScreen id="r1" />);
    fireEvent.click(button("Allow"));
    // The run goes on and finishes; its events arrive before the answer to "allow".
    act(() => useDesk.getState().take("run", { ...mine, state: "running", denied: [] }));
    act(() => useDesk.getState().take("run", { ...mine, state: "done", denied: [] }));
    await act(async () => answer(Response.json(after("running"))));
    expect(screen.getByRole("img", { name: "done" })).toBeTruthy();
  });

  it("refuses with ✕", async () => {
    const { calls } = show(
      { state: "needs-permission", denied: [{ tool: "Bash", input: "git push" }] },
      [],
      { "POST /api/runs/r1/permit": after("running") },
    );
    fireEvent.click(button("Refuse"));
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ allow: false }));
  });

  it("says something with Enter or the button; Shift+Enter makes a new line", async () => {
    const { calls } = show({ state: "needs-input" }, [], { "POST /api/runs/r1/say": null });
    const field = screen.getByLabelText("Say something to the agent") as HTMLTextAreaElement;
    // Bright, as drawn, but with nothing written it sends nothing.
    expect(button("Say").disabled).toBe(false);
    fireEvent.click(button("Say"));
    fireEvent.keyDown(field, { key: "Enter" });

    fireEvent.change(field, { target: { value: "Use main." } });
    fireEvent.keyDown(field, { key: "Enter", shiftKey: true });
    expect(calls.filter((c) => c.method === "POST")).toEqual([]);

    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() =>
      expect(calls.at(-1)).toEqual({
        method: "POST",
        path: "/api/runs/r1/say",
        body: { text: "Use main." },
      }),
    );
    await waitFor(() => expect(field.value).toBe(""));

    fireEvent.change(field, { target: { value: "And the coupon test." } });
    fireEvent.click(button("Say"));
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ text: "And the coupon test." }));
  });

  it("keeps the words and says why when the desk refuses", async () => {
    show({ state: "stopped" }, [], {});
    const field = screen.getByLabelText("Say something to the agent") as HTMLTextAreaElement;
    fireEvent.change(field, { target: { value: "Carry on." } });
    fireEvent.click(button("Say"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("nothing for"));
    expect(field.value).toBe("Carry on.");
  });

  it("follows the run as its events arrive", () => {
    const { mine } = show({ state: "running" });
    act(() => useDesk.getState().take("run", { ...mine, state: "needs-input" }));
    expect(screen.getByRole("img", { name: "needs input" })).toBeTruthy();
  });
});

describe("a run's receipt and stamps", () => {
  beforeEach(() => resetDesk(ash));

  const local = (hours: number, minutes: number) =>
    new Date(2026, 11, 3, hours, minutes).toISOString();
  const measured = {
    agent: "claude-code",
    model: "haiku",
    costUsd: 0.06,
    usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
    startedAt: local(13, 51),
    endedAt: local(14, 5),
  };
  const agents = {
    "GET /api/agents": [
      { id: "claude-code", name: "Claude Code", ok: true, version: "2", reason: null, models: [] },
    ],
  };
  const receipt = () => screen.queryByRole("region", { name: "Receipt" });
  const lineOf = (label: string) =>
    [...(receipt()?.querySelectorAll(".line") ?? [])]
      .find((line) => line.querySelector(".k")?.textContent === label)
      ?.querySelector(".v")?.textContent;

  it("a done run: the receipt under the Prompt slip, its numbers, and DONE beside its cost", async () => {
    show(
      {
        ...measured,
        state: "done",
        summary: "The tests pass 50 runs in a row.",
        proofs: [{ kind: "file", value: "f-1", ok: true, name: "notes.md" }],
      },
      [],
      agents,
    );
    const slip = await screen.findByRole("region", { name: "Receipt" });
    const side = slip.closest(".side") as HTMLElement;
    const parts = [...side.children].map(
      (child) => child.querySelector(".cap")?.textContent ?? child.getAttribute("aria-label"),
    );
    expect(parts).toEqual(["The Definition of Done", "Prompt", "Receipt", "Summary"]);
    await waitFor(() => expect(lineOf("Agent")).toBe("Claude Code"));
    expect(lineOf("Model")).toBe("haiku");
    expect(lineOf("Worked")).toBe("1 min 12 s");
    expect(lineOf("Start to end")).toBe("14 min");
    expect(lineOf("Turns")).toBe("3");
    expect(lineOf("Tokens in")).toBe("48,210");
    expect(lineOf("Tokens out")).toBe("2,115");
    expect(lineOf("Cost")).toBe("$0.06");
    expect(slip.querySelector(".when")?.textContent).toBe("Dec 3, 2026, 2:05 PM");
    const stamp = within(slip).getByRole("img", { name: "Done" });
    // It was done when the screen opened: it does not move.
    expect(stamp.classList.contains("lands")).toBe(false);
    expect(screen.queryByRole("img", { name: "Not done" })).toBeNull();
  });

  it("while it runs or waits for me there is no receipt; waiting for a proof, NOT DONE on The Definition of Done", async () => {
    show({ ...measured, state: "running", endedAt: null });
    expect(receipt()).toBeNull();
    expect(screen.queryByRole("img", { name: "Not done" })).toBeNull();

    for (const state of ["needs-input", "needs-permission"] as const) {
      act(() => useDesk.getState().putRun(run({ id: "r1", taskId: "t-run", state })));
      expect(receipt()).toBeNull();
      expect(screen.queryByRole("img", { name: "Not done" })).toBeNull();
    }

    act(() => useDesk.getState().putRun(run({ id: "r1", taskId: "t-run", state: "needs-proof" })));
    const stamp = screen.getByRole("img", { name: "Not done" });
    // Over the slip's lower right corner, beside check again and done by hand.
    expect(stamp.closest(".checks")).not.toBeNull();
    expect(stamp.closest(".slot")?.querySelector(".cap")?.textContent).toBe(
      "The Definition of Done",
    );
    // It came while the screen was open: it lands.
    expect(stamp.classList.contains("lands")).toBe(true);
    expect(receipt()).toBeNull();
  });

  it("failed and stopped runs have the receipt too: failed with no badge, stopped with Stopped", () => {
    show({ ...measured, state: "failed", error: "The tests cannot pass." });
    expect(receipt()).not.toBeNull();
    expect(screen.queryByRole("img", { name: "Done" })).toBeNull();
    expect(receipt()?.querySelector(".badge")).toBeNull();
    act(() =>
      useDesk.getState().putRun(run({ ...measured, id: "r1", taskId: "t-run", state: "stopped" })),
    );
    expect(receipt()).not.toBeNull();
    expect(screen.queryByRole("img", { name: /done/i })).toBeNull();
    const stopped = within(receipt() as HTMLElement).getByRole("img", { name: "Stopped" });
    expect(stopped.closest(".total")).not.toBeNull();
  });

  it("DONE lands when the run turns done while the screen is open", () => {
    show({ ...measured, state: "running", endedAt: null });
    act(() =>
      useDesk.getState().putRun(run({ ...measured, id: "r1", taskId: "t-run", state: "done" })),
    );
    const stamp = screen.getByRole("img", { name: "Done" });
    expect(stamp.closest(".receipt")).not.toBeNull();
    expect(stamp.classList.contains("lands")).toBe(true);
  });
});

describe("the receipt's note on a run", () => {
  beforeEach(() => resetDesk(ash));

  const ended = (status: "done" | "running", note = "") =>
    task({
      id: "t-run",
      from: bob.id,
      to: ash.id,
      title: "Fix the flaky checkout test",
      status,
      result:
        status === "done"
          ? {
              summary: "Fixed.",
              proofs: [],
              costUsd: 0.06,
              model: "haiku",
              usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
              agent: "Scripted agent",
              startedAt: "2026-12-03T13:51:00.000Z",
              endedAt: "2026-12-03T14:05:00.000Z",
              note,
            }
          : null,
    });

  function open(status: "done" | "running", runs: ReturnType<typeof run>[] = []) {
    const mine = run({ id: "r1", taskId: "t-run", state: "done", endedAt: "2026-12-03T14:05:00Z" });
    useDesk.setState({ runs: [...runs, mine], tasks: { "t-run": ended(status) } });
    const calls = fakeDesk({
      "GET /api/runs/r1/log?after=0": [],
      "PUT /api/tasks/t-run/note": (body: unknown) =>
        ended("done", (body as { note: string }).note),
    });
    render(<RunScreen id="r1" />);
    return calls;
  }

  it("the receiver writes a line for the sender once the task has ended; Enter puts it on the task", async () => {
    const calls = open("done");
    const field = screen.getByLabelText("A line for Bob");
    fireEvent.change(field, { target: { value: "Notes are in the file." } });
    fireEvent.keyDown(field, { key: "Enter" });
    const said = await screen.findByText("Notes are in the file.");
    expect(said.closest(".receipt")).not.toBeNull();
    expect(calls.filter((c) => c.method === "PUT")).toEqual([
      { method: "PUT", path: "/api/tasks/t-run/note", body: { note: "Notes are in the file." } },
    ]);
    expect(useDesk.getState().tasks["t-run"]?.result?.note).toBe("Notes are in the file.");
    expect(screen.getByRole("button", { name: "Change the note" })).toBeTruthy();
  });

  it("no field until the hub has the task ended, nor on an older run of the task", () => {
    open("running");
    expect(screen.getByRole("region", { name: "Receipt" })).toBeTruthy();
    expect(screen.queryByLabelText("A line for Bob")).toBeNull();
    cleanup();

    // A later run of the same task speaks for it.
    const later = run({
      id: "r2",
      taskId: "t-run",
      state: "done",
      startedAt: "2026-12-04T10:00:00.000Z",
    });
    open("done", [later]);
    expect(screen.queryByLabelText("A line for Bob")).toBeNull();
  });
});
