import type { LogLine, Run } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDesk } from "../store.ts";
import { GITHUB_LABELS, github, withGithubKinds } from "../test/github.ts";
import { ash, bob, fakeDesk, lady, receipt, resetDesk, result, run, task } from "../testing.ts";
import { MARK_MS, RunScreen } from "./Run.tsx";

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
    done: {
      text: "It passes 50 runs in a row.",
      proofs: ["github:pr-merged", "link"],
      labels: GITHUB_LABELS,
    },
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

  it("shows what a tool gave back under its line, as a line of its own kind (unit S18)", async () => {
    show({ state: "running" }, [
      line(1, "tool", "Bash pnpm test"),
      line(2, "out", "1 failed: GET /health answers 200\n12 passed"),
      line(3, "tool", "Read README.md"),
    ]);
    const log = screen.getByRole("log", { name: "Log" });
    await waitFor(() => expect(log.children).toHaveLength(3));
    const out = log.children[1] as HTMLElement;
    expect(out.className).toBe("out");
    expect(out.textContent).toBe("1 failed: GET /health answers 200\n12 passed");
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
    // The state's tile, its one icon (unit S26): a question is a stop.
    expect(document.querySelector(".bar .state")?.getAttribute("aria-label")).toBe("Stopped");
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
    // A stop wears Failed's tile, named "Stopped" (unit S31).
    await waitFor(() =>
      expect(document.querySelector(".bar .state")?.getAttribute("data-kind")).toBe("stopped"),
    );
    expect(document.querySelector(".bar .state")?.className).toBe("state failed");
    expect(document.querySelector(".bar .state")?.getAttribute("aria-label")).toBe("Stopped");
    expect(calls.at(-1)).toMatchObject({ method: "POST", path: "/api/runs/r1/stop" });
    expect(screen.queryByRole("button", { name: "Stop" })).toBeNull();
  });

  it("leaves out the cost chip when the agent gives no cost", () => {
    show({ state: "running", costUsd: null });
    expect(screen.queryByRole("img", { name: /^Cost/ })).toBeNull();
  });

  it("has a row for each artifact asked for: its kind's chip, neutral (unit S38), its state in a word, a met one opening", async () => {
    withGithubKinds();
    const proofs = [
      {
        kind: "github:pr-merged",
        value: "https://github.com/a/b/pull/7",
        ok: false,
        ask: "link",
        label: "Pull request · merged",
      },
      { kind: "link", value: "https://example.com/result", ok: true, ask: "link" },
    ] as const;
    const { calls } = show({ state: "needs-proof", summary: "Did it.", proofs: [...proofs] }, [], {
      "POST /api/runs/r1/check": { ...after("needs-proof"), proofs },
      "POST /api/runs/r1/done": after("done"),
    });
    const rows = [...document.querySelectorAll(".side .proofrow")];
    // The chips of the task box (unit S26): the icon and its words, then the state in a word.
    expect(rows.map((row) => row.querySelector(".chip")?.textContent)).toEqual([
      "Pull request · merged",
      "Link",
    ]);
    expect(rows.map((row) => row.lastElementChild?.textContent)).toEqual(["missing", "met"]);
    expect(rows.map((row) => row.querySelector(".chip")?.className)).toEqual([
      "chip kind",
      "chip kind press",
    ]);
    const met = rows[1]?.querySelector("a.chip");
    expect(rows[0]?.querySelector("a")).toBeNull();
    expect(met?.getAttribute("href")).toBe("https://example.com/result");
    expect(met?.getAttribute("target")).toBe("_blank");

    fireEvent.click(button("Check again"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r1/check"));
    // The link holds: the merged pull request may be accepted by hand without (unit S22).
    await waitFor(() => expect(button("Accept").disabled).toBe(false));
    fireEvent.click(button("Accept"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r1/done"));
    expect(calls.at(-1)?.body).toEqual({});
    // Done: no more checking, and no field.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Check again" })).toBeNull());
    expect(screen.queryByLabelText("Say something to the agent")).toBeNull();
  });

  it("shows a missing row for a proof asked for that the agent has not given yet", () => {
    withGithubKinds();
    show({ state: "running", proofs: [] });
    const rows = [...document.querySelectorAll(".side .proofrow")];
    expect(rows.map((row) => row.textContent)).toEqual([
      "Pull request · mergedmissing",
      "Linkmissing",
    ]);
    expect(screen.queryByRole("button", { name: "Check again" })).toBeNull();
  });

  it("draws a kind this desk does not have dim, 'not checked', and offers to install the extension Spot ships for it (unit S27)", async () => {
    useDesk.setState({ extensions: [github()] });
    const { calls } = show({ state: "running", proofs: [] }, [], {
      "POST /api/extensions": github({ installed: true, enabled: true }),
    });
    const rows = () => [...document.querySelectorAll(".side .proofrow")];
    const merged = rows()[0]?.querySelector(".chip");
    expect(merged?.className).toBe("chip kind unknown");
    expect(merged?.textContent).toBe("Pull request · merged");
    expect(merged?.getAttribute("title")).toBe("From an extension this desk does not have");
    expect(merged?.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-puzzle");
    expect(rows().map((row) => row.lastElementChild?.textContent)).toEqual([
      "not checked",
      "missing",
    ]);

    const install = within(document.querySelector(".side .install-row") as HTMLElement).getByRole(
      "button",
      { name: "Install GitHub" },
    );
    fireEvent.click(install);
    await waitFor(() =>
      expect(calls.filter((call) => call.path === "/api/extensions")).toEqual([
        { method: "POST", path: "/api/extensions", body: { id: "github" } },
      ]),
    );

    // Once the desk's kinds have it: drawn as any kind, missing, and nothing to install.
    act(() => withGithubKinds());
    const now = rows()[0]?.querySelector(".chip");
    expect(now?.className).toBe("chip kind");
    expect(now?.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/github/github.svg",
    );
    expect(rows().map((row) => row.lastElementChild?.textContent)).toEqual(["missing", "missing"]);
    expect(document.querySelector(".side .install-row")).toBeNull();
    expect(screen.queryByRole("button", { name: "Install GitHub" })).toBeNull();
  });

  it("opens a file handed back through the desk", () => {
    show({ state: "done", proofs: [{ kind: "file", value: "file-9", ok: true }] });
    act(() =>
      useDesk.setState({
        tasks: { "t-run": { ...theTask(), done: { text: "A file.", proofs: ["file"] } } },
      }),
    );
    expect(document.querySelector(".side .proofrow a.chip")?.getAttribute("href")).toBe(
      "/api/files/file-9",
    );
  });

  it("titles a file's chip with what it opens, never the file's id (S29's review)", () => {
    show({
      state: "done",
      proofs: [{ kind: "file", value: "2b7d92e0-file", ok: true, name: "p95-by-hour.csv" }],
    });
    act(() =>
      useDesk.setState({
        tasks: { "t-run": { ...theTask(), done: { text: "A file.", proofs: ["file"] } } },
      }),
    );
    const chip = document.querySelector(".side .proofrow a.chip");
    expect(chip?.textContent).toBe("p95-by-hour.csv");
    expect(chip?.getAttribute("title")).toBe("Open p95-by-hour.csv");
  });

  it("keeps an artifact that was checked 'met' after its extension is switched off: dim, but met (S29's review)", () => {
    show({
      state: "done",
      proofs: [
        {
          kind: "github:pr-merged",
          value: "https://github.com/shop/shop-web/pull/41",
          ok: true,
          label: "Pull request · merged",
        },
        { kind: "link", value: "https://example.test/notes", ok: true },
      ],
    });
    const rows = [...document.querySelectorAll(".side .proofrow")];
    expect(rows[0]?.querySelector(".chip")?.className).toContain("unknown");
    expect(rows.map((row) => row.lastElementChild?.textContent)).toEqual(["met", "met"]);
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
    expect(document.querySelector(".bar .state")?.getAttribute("aria-label")).toBe("Done");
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
    expect(document.querySelector(".bar .state")?.getAttribute("aria-label")).toBe("Running");
    act(() => useDesk.getState().take("run", { ...mine, state: "needs-input" }));
    expect(document.querySelector(".bar .state")?.getAttribute("aria-label")).toBe("Stopped");
  });
});

describe("Under review, and what the task asks for (unit S31)", () => {
  beforeEach(() => resetDesk(ash));

  /** The Definition of Done's card on the side. */
  const doneCard = () =>
    [...document.querySelectorAll(".side .slot")].find(
      (slot) => slot.querySelector(".cap")?.textContent === "The Definition of Done",
    ) as HTMLElement;

  it("a Spot that was passed on has the way it came at the head, in faces, in place of the sender's face and name (unit S40)", () => {
    show({ state: "running" });
    act(() => useDesk.setState({ tasks: { "t-run": { ...theTask(), via: [lady.id] } } }));
    expect(document.querySelector(".bar .sender")).toBeNull();
    const way = document.querySelector(".bar .run-meta > .way") as HTMLElement;
    expect(way.className).toBe("way large");
    expect(way.getAttribute("aria-label")).toBe(
      "Bob sent it to Lady Allady. Lady Allady passed it to you.",
    );
    expect([...way.querySelectorAll(".face")].map((face) => face.className)).toEqual([
      "face mini",
      "face mini",
      "face mini",
    ]);
  });

  it("done work waiting for its sender's sign-off says Under review by them at the head", () => {
    show({ state: "done", summary: "Fixed." });
    act(() => useDesk.setState({ tasks: { "t-run": { ...theTask(), status: "in-review" } } }));
    const sender = document.querySelector(".bar .sender") as HTMLElement;
    expect(sender.getAttribute("title")).toBe(`Under review by ${bob.name}`);
    expect(sender.querySelector(".by")?.textContent).toBe("Under review by");
    expect(sender.querySelector(".name")?.textContent).toBe(bob.name);
    // Signed off: the sender's name alone.
    act(() => useDesk.setState({ tasks: { "t-run": { ...theTask(), status: "done" } } }));
    expect(sender.getAttribute("title")).toBe(bob.name);
    expect(sender.querySelector(".by")).toBeNull();
    expect(document.body.textContent).not.toMatch(/In review/);
  });

  it("is not under review while it runs, even when the task waits on it", () => {
    show({ state: "running" });
    act(() => useDesk.setState({ tasks: { "t-run": { ...theTask(), status: "in-review" } } }));
    expect(document.querySelector(".bar .sender .by")).toBeNull();
  });

  it("ends The Definition of Done with Needs: and the chips of what the task asks for", () => {
    withGithubKinds();
    show({ state: "running" });
    const card = doneCard();
    const row = card.lastElementChild as HTMLElement;
    expect(row.className).toBe("artifacts-row");
    expect(row.querySelector(".artifacts-label")?.textContent).toBe("Needs:");
    expect([...row.querySelectorAll(".chip")].map((chip) => chip.textContent)).toEqual([
      "Pull request · merged",
      "Link",
    ]);
  });

  it("has no Needs: when the task asks for none", () => {
    show({ state: "running" });
    act(() =>
      useDesk.setState({
        tasks: { "t-run": { ...theTask(), done: { text: "It passes.", proofs: [] } } },
      }),
    );
    expect(doneCard().querySelector(".artifacts-row")).toBeNull();
    expect(screen.queryByText("Needs:")).toBeNull();
  });
});

describe("my own look at what my agent made (unit S31)", () => {
  beforeEach(() => resetDesk(ash));

  const made = [
    { kind: "file", value: "file-7", ok: true, ask: "file", name: "notes.md" },
    { kind: "file", value: "file-8", ok: true, ask: "file", name: "table.csv" },
    // Not files the agent made: a link, and a file that did not hold.
    { kind: "link", value: "https://example.com/result", ok: true, ask: "link" },
    { kind: "file", value: "", ok: false, ask: "file" },
  ] as const;

  /** A run whose agent is done and handed back files, waiting for my look. */
  const looking = (answers: Record<string, unknown> = {}) =>
    show({ state: "needs-look", summary: "Wrote the notes.", proofs: [...made] }, [], answers);

  it("has the Review tile, the look's line under the title, and the summary", () => {
    looking();
    const tile = document.querySelector(".bar .state") as HTMLElement;
    expect(tile.getAttribute("data-kind")).toBe("review");
    expect(tile.getAttribute("aria-label")).toBe("Review");
    expect(document.querySelector(".bar .run-title .look-line")?.textContent).toBe(
      "Look at what the agent made",
    );
    expect(screen.getByText("Wrote the notes.")).toBeTruthy();
  });

  it("shows the files the agent made as chips that open them, kept under Artifacts", () => {
    looking();
    const section = screen.getByRole("region", { name: "The agent made" });
    expect(section.querySelector(".cap")?.textContent).toBe("The agent made:");
    const chips = within(section).getAllByRole("link");
    expect(chips.map((chip) => chip.textContent)).toEqual(["notes.md", "table.csv"]);
    expect(chips.map((chip) => chip.getAttribute("href"))).toEqual([
      "/api/files/file-7",
      "/api/files/file-8",
    ]);
    expect(chips.every((chip) => chip.getAttribute("target") === "_blank")).toBe(true);
    // File's chips (unit S38): its mark on File's colour.
    expect(chips.map((chip) => chip.className)).toEqual([
      "chip kind file press",
      "chip kind file press",
    ]);
    expect(chips.map((chip) => chip.querySelector(".kind-square")?.getAttribute("style"))).toEqual([
      "--hue: 262;",
      "--hue: 262;",
    ]);
    expect(section.querySelector(".kept")?.textContent).toBe("Kept under Artifacts.");
  });

  it("has no field until Ask for changes is pressed", () => {
    looking();
    expect(screen.queryByLabelText("Say something to the agent")).toBeNull();
    expect(screen.queryByLabelText("What should the agent change?")).toBeNull();
    expect(screen.queryByRole("button", { name: "Say" })).toBeNull();
    expect(button("Ask for changes").getAttribute("aria-expanded")).toBe("false");
  });

  it("Accept is the main button: the task goes on as at the run's end", async () => {
    const { calls } = looking({ "POST /api/runs/r1/done": after("done") });
    const accept = button("Accept");
    expect(accept.className).toBe("btn primary press");
    expect(button("Ask for changes").className).toBe("btn press");
    // Ask for changes first, then Accept.
    expect(accept.previousElementSibling).toBe(button("Ask for changes"));
    fireEvent.click(accept);
    await waitFor(() =>
      expect(calls.at(-1)).toEqual({ method: "POST", path: "/api/runs/r1/done", body: {} }),
    );
    // Done: no look, no buttons, no files section.
    await waitFor(() => expect(screen.queryByRole("button", { name: "Accept" })).toBeNull());
    expect(screen.queryByRole("button", { name: "Ask for changes" })).toBeNull();
    expect(screen.queryByRole("region", { name: "The agent made" })).toBeNull();
    expect(document.querySelector(".look-line")).toBeNull();
  });

  it("Ask for changes opens the field; what is typed goes to the agent in the same session", async () => {
    const { calls } = looking({ "POST /api/runs/r1/say": null });
    fireEvent.click(button("Ask for changes"));
    expect(button("Ask for changes").getAttribute("aria-expanded")).toBe("true");
    const field = screen.getByLabelText("What should the agent change?") as HTMLTextAreaElement;
    expect(field.getAttribute("placeholder")).toBe("What should the agent change?");
    expect(field.value).toBe("");
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Add the dates." } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() =>
      expect(calls.at(-1)).toEqual({
        method: "POST",
        path: "/api/runs/r1/say",
        body: { text: "Add the dates." },
      }),
    );
    await waitFor(() => expect(field.value).toBe(""));

    // The run goes on: the field becomes the usual one, and a later look starts with it closed.
    act(() => useDesk.getState().take("run", { ...after("running"), proofs: [] }));
    expect(screen.getByLabelText("Say something to the agent")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Ask for changes" })).toBeNull();
    act(() => useDesk.getState().take("run", { ...after("needs-look"), proofs: [...made] }));
    expect(screen.queryByLabelText("What should the agent change?")).toBeNull();
    expect(button("Ask for changes").getAttribute("aria-expanded")).toBe("false");
  });
});

describe("what I sent, on the side and in the conversation (unit S30)", () => {
  beforeEach(() => resetDesk(ash));

  const at = (minute: number) => new Date(Date.UTC(2026, 11, 4, 14, minute)).toISOString();
  const said = (seq: number, text: string, minute: number): LogLine => ({
    seq,
    at: at(minute),
    kind: "me",
    text,
  });
  const told = [
    line(1, "agent", "I'll run the checkout test a few times."),
    // A follow-up while it works.
    said(2, "also check the coupon test, it flakes the same way", 2),
    line(3, "ask", "Which branch should I use?"),
    // An answer to its question.
    said(4, "Use main.", 5),
    line(5, "ask", "Bob wants changes: Keep the old cache for a week."),
    // The change its sender asked for, passed on.
    said(6, "Keep the old cache for a week.\nAnd say so in the summary.", 9),
  ];
  const prompts = () => screen.queryByRole("region", { name: "Your prompts" });
  const bubbles = () => [...(prompts()?.querySelectorAll<HTMLElement>(".said-bubble") ?? [])];
  const wordsOf = () => bubbles().map((bubble) => bubble.querySelector(".words")?.textContent);
  /** Adds a line to the run's log, as the event stream does. */
  const add = (one: LogLine) =>
    act(() =>
      useDesk.setState((desk) => ({ logs: { ...desk.logs, r1: [...(desk.logs.r1 ?? []), one] } })),
    );

  it("sets what I sent in its bubble, as a line of the log like the agent's", async () => {
    show({ state: "running" }, told);
    await waitFor(() => expect(document.querySelectorAll(".log .me")).toHaveLength(3));
    const mine = document.querySelector('.log .me[data-seq="2"]') as HTMLElement;
    expect(mine.textContent).toBe("also check the coupon test, it flakes the same way");
    // A line of the log, as the agent's are: the log's type, the bubble its own (theme.test.ts).
    expect(mine.parentElement?.className).toBe("log well");
    expect(mine.className).toBe("me");
  });

  it("shows nothing, not even a heading, before the first; the first prompt is the Prompt card's", async () => {
    show({ state: "running" }, [line(1, "agent", "Looking.")]);
    await screen.findByText("Looking.");
    expect(prompts()).toBeNull();
    expect(screen.queryByText("Your prompts")).toBeNull();
    const caps = [...document.querySelectorAll(".side .cap")].map((cap) => cap.textContent);
    expect(caps).toEqual(["The Definition of Done", "Prompt"]);
  });

  it("lists each follow-up, answer and change passed on, newest last, each its words and time; under the cards", async () => {
    show({ state: "running" }, told);
    await waitFor(() => expect(bubbles()).toHaveLength(3));
    expect(wordsOf()).toEqual([
      "also check the coupon test, it flakes the same way",
      "Use main.",
      "Keep the old cache for a week.\nAnd say so in the summary.",
    ]);
    const times = bubbles().map((bubble) => bubble.querySelector("time")?.getAttribute("datetime"));
    expect(times).toEqual([at(2), at(5), at(9)]);
    // Under The Definition of Done and the Prompt, in the side.
    const side = document.querySelector(".side") as HTMLElement;
    expect(side.lastElementChild).toBe(prompts());
    // Its words are three lines at most (theme.test.ts); the whole is still there to read.
    expect(bubbles()[2]?.querySelector(".words")?.className).toBe("words");

    // One more, sent now: it joins at the end.
    add(said(7, "Thanks, that is it.", 12));
    expect(wordsOf().at(-1)).toBe("Thanks, that is it.");
  });

  it("keeps the newest in view as one is added", async () => {
    show({ state: "running" }, told);
    await waitFor(() => expect(bubbles()).toHaveLength(3));
    const list = prompts()?.querySelector(".said-list") as HTMLElement;
    Object.defineProperty(list, "scrollHeight", { configurable: true, value: 900 });
    add(said(7, "One more.", 12));
    expect(list.scrollTop).toBe(900);
  });

  it("goes to a prompt in the conversation when pressed, and marks it for a moment", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const went: Element[] = [];
    const scrollIntoView = vi.fn(function (this: Element) {
      went.push(this);
    });
    Element.prototype.scrollIntoView = scrollIntoView;
    try {
      show({ state: "running" }, told);
      await waitFor(() => expect(bubbles()).toHaveLength(3));
      const target = document.querySelector('.log .me[data-seq="4"]') as HTMLElement;
      fireEvent.click(bubbles()[1] as HTMLElement);
      expect(went).toEqual([target]);
      expect(scrollIntoView).toHaveBeenCalledWith({ block: "center" });
      expect(target.classList.contains("lit")).toBe(true);
      act(() => vi.advanceTimersByTime(MARK_MS));
      expect(target.classList.contains("lit")).toBe(false);
      expect(bubbles()[1]?.title).toBe("Go to it in the conversation");
    } finally {
      vi.useRealTimers();
      // biome-ignore lint/suspicious/noExplicitAny: taking back what the test put on jsdom.
      delete (Element.prototype as any).scrollIntoView;
    }
  });
});

describe("back to the latest (unit S30)", () => {
  beforeEach(() => resetDesk(ash));

  /** Gives the log a height to scroll: 3000px of lines in 600px. */
  function measure(log: HTMLElement) {
    let top = 2400;
    let height = 3000;
    Object.defineProperty(log, "scrollHeight", { configurable: true, get: () => height });
    Object.defineProperty(log, "clientHeight", { configurable: true, get: () => 600 });
    Object.defineProperty(log, "scrollTop", {
      configurable: true,
      get: () => top,
      set: (value: number) => {
        top = Math.max(0, Math.min(value, height - 600));
      },
    });
    return {
      to: (value: number) => {
        top = value;
        fireEvent.scroll(log);
      },
      top: () => top,
      grow: (by: number) => {
        height += by;
      },
    };
  }
  const jump = () => screen.queryByRole("button", { name: "Jump to the latest" });

  it("shows once the conversation is scrolled up by more than a third of its height; it goes to the end and goes", async () => {
    show({ state: "running" }, [line(1, "agent", "Looking.")]);
    await screen.findByText("Looking.");
    const log = screen.getByRole("log");
    const scroll = measure(log);
    expect(jump()).toBeNull();
    // 150px from the end: not yet (a third is 200px).
    scroll.to(2250);
    expect(jump()).toBeNull();
    scroll.to(2100);
    const button = jump() as HTMLButtonElement;
    expect(button.title).toBe("Jump to the latest");
    expect(button.querySelector("svg")).not.toBeNull();
    // At the conversation's foot, above the field.
    expect(button.parentElement?.className).toBe("convo");
    expect(screen.queryByRole("img", { name: "Something new" })).toBeNull();
    fireEvent.click(button);
    expect(scroll.top()).toBe(2400);
    expect(jump()).toBeNull();
    // Scrolled back down by hand, it goes too.
    scroll.to(0);
    expect(jump()).not.toBeNull();
    scroll.to(2400);
    expect(jump()).toBeNull();
  });

  it("does not pull the view down while scrolled up: the button carries a small dot until the end", async () => {
    show({ state: "running" }, [line(1, "agent", "Looking.")]);
    await screen.findByText("Looking.");
    const log = screen.getByRole("log");
    const scroll = measure(log);
    scroll.to(1000);
    scroll.grow(200);
    act(() =>
      useDesk.setState((desk) => ({
        logs: { ...desk.logs, r1: [...(desk.logs.r1 ?? []), line(2, "agent", "Found it.")] },
      })),
    );
    expect(scroll.top()).toBe(1000);
    const dot = within(jump() as HTMLElement).getByRole("img", { name: "Something new" });
    expect(dot.className).toBe("new");
    fireEvent.click(jump() as HTMLElement);
    expect(scroll.top()).toBe(2600);
    expect(jump()).toBeNull();

    // At the end, what comes is followed, and there is no button.
    scroll.grow(200);
    act(() =>
      useDesk.setState((desk) => ({
        logs: { ...desk.logs, r1: [...(desk.logs.r1 ?? []), line(3, "agent", "Fixed.")] },
      })),
    );
    expect(scroll.top()).toBe(2800);
    expect(jump()).toBeNull();
  });
});

describe("a run's receipt (unit S17: a button and a pop-up) and badges", () => {
  beforeEach(() => resetDesk(ash));

  const measured = {
    agent: "claude-code",
    model: "haiku",
    costUsd: 0.06,
    usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
    startedAt: "2026-12-03T13:51:00.000Z",
    endedAt: "2026-12-03T14:05:00.000Z",
  };
  const opener = () => screen.queryByRole("button", { name: "Receipt" });
  const dialog = () => screen.queryByRole("dialog", { name: "Receipt" });
  const lineOf = (box: HTMLElement, label: string) =>
    [...box.querySelectorAll(".line")]
      .find((line) => line.querySelector(".k")?.textContent === label)
      ?.querySelector(".v")?.textContent;

  it("a done run: no receipt on the screen, the button among the chips; it opens the pop-up", async () => {
    const { calls } = show(
      { ...measured, state: "done", summary: "The tests pass 50 runs in a row." },
      [],
      { "GET /api/tasks/t-run/receipt": receipt() },
    );
    const side = document.querySelector(".side") as HTMLElement;
    const parts = [...side.children].map((child) => child.querySelector(".cap")?.textContent);
    expect(parts).toEqual(["The Definition of Done", "Prompt", "Summary"]);
    expect(screen.queryByRole("region", { name: "The numbers" })).toBeNull();
    const button = opener() as HTMLElement;
    // In the head, with the chips for folder, agent and cost: its icon and the word.
    expect(button.closest(".run-meta")).not.toBeNull();
    expect(button.textContent).toBe("Receipt");
    expect(button.querySelector("svg")).not.toBeNull();

    fireEvent.click(button);
    const box = await screen.findByRole("dialog", { name: "Receipt" });
    await waitFor(() => expect(lineOf(box, "Agent")).toBe("Claude Code"));
    expect(calls.some((c) => c.path === "/api/tasks/t-run/receipt")).toBe(true);
    expect(lineOf(box, "Worked")).toBe("1 min 12 s");
    expect(lineOf(box, "Cost")).toBe("$0.06");
    // The outcome badge, still: it was opened, nothing came.
    const badge = within(box).getByRole("img", { name: "Done" });
    expect(badge.classList.contains("lands")).toBe(false);
    expect(within(box).getByRole("region", { name: "Prompts" })).toBeTruthy();
  });

  it("while it runs or waits for me there is no button, and no Not done badge anywhere (unit S21)", () => {
    show({ ...measured, state: "running", endedAt: null });
    expect(opener()).toBeNull();

    for (const state of ["needs-input", "needs-permission", "needs-proof"] as const) {
      act(() => useDesk.getState().putRun(run({ id: "r1", taskId: "t-run", state })));
      expect(opener()).toBeNull();
      expect(document.querySelector(".badge")).toBeNull();
      expect(document.body.textContent).not.toContain("Not done");
    }
    // Waiting for an artifact: the paperclip, check again and Accept, and nothing else.
    const checks = document.querySelector(".side .checks") as HTMLElement;
    expect([...checks.querySelectorAll("button")].map((b) => b.getAttribute("aria-label"))).toEqual(
      ["Hand back a file instead", "Check again", "Accept"],
    );

    // Accepted by hand while the screen is open: the button comes.
    act(() =>
      useDesk.getState().putRun(run({ ...measured, id: "r1", taskId: "t-run", state: "done" })),
    );
    expect(opener()).not.toBeNull();
  });

  it("failed and stopped runs have the button too, with no badge in their receipt", async () => {
    show({ ...measured, state: "failed", error: "The tests cannot pass." }, [], {
      "GET /api/tasks/t-run/receipt": receipt({ status: "failed", summary: "" }),
    });
    fireEvent.click(opener() as HTMLElement);
    const failed = await screen.findByRole("region", { name: "The numbers" });
    expect(failed.querySelector(".badge")).toBeNull();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(dialog()).toBeNull();

    fakeDesk({ "GET /api/tasks/t-run/receipt": receipt({ status: "stopped", summary: "" }) });
    act(() =>
      useDesk.getState().putRun(run({ ...measured, id: "r1", taskId: "t-run", state: "stopped" })),
    );
    fireEvent.click(opener() as HTMLElement);
    const stopped = await screen.findByRole("region", { name: "The numbers" });
    await waitFor(() => expect(lineOf(dialog() as HTMLElement, "Agent")).toBe("Claude Code"));
    expect(stopped.querySelector(".badge")).toBeNull();
    expect(stopped.querySelector('[aria-label="Stopped"]')).toBeNull();
  });

  it("shows a counting clock in its head while it runs, and none once it stops (unit S21)", () => {
    const started = new Date(Date.now() - 2 * 60_000 - 41_000).toISOString();
    show({ state: "running", startedAt: started });
    const clock = document.querySelector(".run-meta .clock") as HTMLElement;
    expect(clock.textContent).toMatch(/^02:4[1-5]$/);
    expect(clock.getAttribute("dateTime")).toBe(started);
    act(() =>
      useDesk
        .getState()
        .putRun(run({ id: "r1", taskId: "t-run", state: "needs-input", startedAt: started })),
    );
    expect(document.querySelector(".clock")).toBeNull();
  });

  it("an older run of the task has no button: the receipt is the task's latest run's", () => {
    const later = run({ id: "r2", taskId: "t-run", state: "running" });
    const mine = run({ ...measured, id: "r1", taskId: "t-run", state: "done" });
    useDesk.setState({ runs: [later, mine], tasks: { "t-run": theTask() } });
    fakeDesk({ "GET /api/runs/r1/log?after=0": [] });
    render(<RunScreen id="r1" />);
    expect(opener()).toBeNull();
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
      result: status === "done" ? result({ note }) : null,
    });

  function open(status: "done" | "running", note = "") {
    const mine = run({ id: "r1", taskId: "t-run", state: "done", endedAt: "2026-12-03T14:05:00Z" });
    useDesk.setState({ runs: [mine], tasks: { "t-run": ended(status, note) } });
    const calls = fakeDesk({
      "GET /api/runs/r1/log?after=0": [],
      "GET /api/tasks/t-run/receipt": receipt({ note }),
      "PUT /api/tasks/t-run/note": (body: unknown) =>
        ended("done", (body as { note: string }).note),
    });
    render(<RunScreen id="r1" />);
    fireEvent.click(screen.getByRole("button", { name: "Receipt" }));
    return calls;
  }

  it("the receiver writes a line for the sender in the pop-up; Enter puts it on the task", async () => {
    const calls = open("done");
    const field = await screen.findByLabelText("A line for Bob");
    fireEvent.change(field, { target: { value: "Notes are in the file." } });
    fireEvent.keyDown(field, { key: "Enter" });
    const said = await screen.findByText("Notes are in the file.");
    expect(said.closest(".receipt")).not.toBeNull();
    expect(calls.filter((c) => c.method === "PUT")).toEqual([
      { method: "PUT", path: "/api/tasks/t-run/note", body: { note: "Notes are in the file." } },
    ]);
    expect(useDesk.getState().tasks["t-run"]?.result?.note).toBe("Notes are in the file.");
    expect(screen.getByRole("button", { name: "Change the note" })).toBeTruthy();
    // Escape in the field does not close the pop-up while the note is being changed.
    fireEvent.click(screen.getByRole("button", { name: "Change the note" }));
    fireEvent.keyDown(screen.getByLabelText("A line for Bob"), { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Receipt" })).toBeTruthy();
  });

  it("no field once the task has moved on: the note is read, from me", async () => {
    open("running", "Notes are in the file.");
    const numbers = await screen.findByRole("region", { name: "The numbers" });
    expect(screen.queryByLabelText("A line for Bob")).toBeNull();
    // Mine: "from you", not my name (unit S37).
    expect(numbers.querySelector(".by")?.textContent).toBe("from you");
    expect(numbers.querySelector(".said")?.textContent).toBe("Notes are in the file.");
  });
});
