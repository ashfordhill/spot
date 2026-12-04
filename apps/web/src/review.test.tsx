import type { LogLine, Run, Task } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Dashboard } from "./dashboard/Dashboard.tsx";
import { HandledBox } from "./dashboard/HandledBox.tsx";
import { Inbox } from "./inbox/Inbox.tsx";
import { Lanes } from "./parts/Lanes.tsx";
import { ReceiptBox } from "./parts/Receipt.tsx";
import { RunScreen } from "./run/Run.tsx";
import { Sent } from "./sent/Sent.tsx";
import { useDesk } from "./store.ts";
import { TaskBox } from "./taskbox/TaskBox.tsx";
import { ash, bob, fakeDesk, receipt, resetDesk, result, run, task } from "./testing.ts";

/*
 * Review before done, and an artifact always (unit S22), on the screens: the review box, the
 * "To review" group, the "In review" lane, the run waiting for an artifact, the run asked for
 * changes; and no word "proof" on any screen.
 */

const at = (minute: number) => new Date(Date.UTC(2026, 11, 4, 9, minute)).toISOString();
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

/** Work Ash did on a task Bob sent, for Bob's review: as Bob's desk has it. */
const forReview = (more: Partial<Task> = {}): Task =>
  task({
    id: "t-review",
    from: bob.id,
    to: ash.id,
    title: "Add the health endpoint",
    prompt: "Add GET /health.",
    runPrompt: "Add GET /health, next to /ready.",
    status: "in-review",
    review: true,
    done: { text: "GET /health answers 200.", proofs: ["pr-open"] },
    result: result({
      summary: "GET /health answers 200 with the version.",
      proofs: [
        { kind: "pr-open", value: "https://github.com/a/b/pull/7", ok: true },
        { kind: "file", value: "file-9", ok: true, name: "notes.md" },
        { kind: "link", value: "https://preview.example.test/7", ok: true },
      ],
    }),
    events: [
      { at: at(0), by: bob.id, kind: "sent", text: "" },
      { at: at(1), by: ash.id, kind: "started", text: "" },
      { at: at(9), by: ash.id, kind: "done", text: "" },
    ],
    ...more,
  });

describe("the review box (unit S22)", () => {
  beforeEach(() => resetDesk(bob));

  it("reads as a done task's box, every artifact opening, with the Receipt button", () => {
    fakeDesk({});
    render(<TaskBox use="review" task={forReview()} onClose={() => {}} />);
    const box = screen.getByRole("dialog");
    expect(within(box).getByText("GET /health answers 200.")).toBeTruthy();
    expect(within(box).getByText("Add GET /health, next to /ready.")).toBeTruthy();
    expect(within(box).getByText("GET /health answers 200 with the version.")).toBeTruthy();
    expect(within(box).getByRole("button", { name: "Receipt" })).toBeTruthy();
    const opens = [...box.querySelectorAll(".artifacts a")].map((a) => a.getAttribute("href"));
    expect(opens).toEqual([
      "https://github.com/a/b/pull/7",
      "/api/files/file-9",
      "https://preview.example.test/7",
    ]);
    expect(within(box).getByText("notes.md")).toBeTruthy();
    // Sign off and Send back; nothing else to do.
    expect(
      [...box.querySelectorAll(".acts button")].map((b) => b.getAttribute("aria-label")),
    ).toEqual(["Send back", "Sign off"]);
  });

  it("signs the work off, and closes", async () => {
    const calls = fakeDesk({
      "POST /api/tasks/t-review/sign-off": forReview({ status: "done" }),
    });
    const onClose = vi.fn();
    render(<TaskBox use="review" task={forReview()} onClose={onClose} />);
    fireEvent.click(button("Sign off"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toMatchObject({ method: "POST", path: "/api/tasks/t-review/sign-off" });
    expect(useDesk.getState().tasks["t-review"]?.status).toBe("done");
  });

  it("sends it back with what should change, once there are words", async () => {
    const calls = fakeDesk({
      "POST /api/tasks/t-review/return": forReview({ status: "running", needs: "input" }),
    });
    const onClose = vi.fn();
    render(<TaskBox use="review" task={forReview()} onClose={onClose} />);
    expect(screen.queryByLabelText("What should change?")).toBeNull();
    fireEvent.click(button("Send back"));
    const field = screen.getByLabelText("What should change?") as HTMLTextAreaElement;
    expect(button("Send it back").disabled).toBe(true);
    fireEvent.change(field, { target: { value: "   " } });
    expect(button("Send it back").disabled).toBe(true);
    fireEvent.change(field, { target: { value: "Add a Retry-After header. " } });
    fireEvent.click(button("Send it back"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/tasks/t-review/return",
      body: { reason: "Add a Retry-After header." },
    });
  });

  it("Keep it puts the slot away; Sign off comes back", () => {
    fakeDesk({});
    render(<TaskBox use="review" task={forReview()} onClose={() => {}} />);
    fireEvent.click(button("Send back"));
    fireEvent.click(button("Keep it"));
    expect(screen.queryByLabelText("What should change?")).toBeNull();
    expect(button("Sign off")).toBeTruthy();
  });
});

describe("To review, for the sender (unit S22)", () => {
  beforeEach(() => resetDesk(bob));

  it("is a group of the inbox before Sent back: the tile, the summary, who did it, when it came", () => {
    fakeDesk({});
    const back = task({
      id: "t-back",
      from: bob.id,
      to: ash.id,
      title: "Rotate the keys",
      status: "rejected",
      events: [{ at: at(20), by: ash.id, kind: "rejected", text: "Which keys?" }],
    });
    useDesk.setState({ sent: [forReview(), back] });
    render(<Inbox />);
    const groups = screen.getAllByRole("region").map((group) => group.getAttribute("aria-label"));
    expect(groups).toEqual(["To review", "Sent back"]);
    const group = screen.getByRole("region", { name: "To review" });
    expect(
      [...group.querySelectorAll(".queue-head .column")].map((column) => column.textContent),
    ).toEqual(["From", "Received"]);
    const row = within(group).getByRole("button", { name: /Add the health endpoint/ });
    expect(row.querySelector(".state")?.getAttribute("aria-label")).toBe("in review");
    expect(row.querySelector(".sub .two")?.textContent).toBe(
      "GET /health answers 200 with the version.",
    );
    expect(row.querySelector(".who .name")?.textContent).toBe("Ash");
    expect(row.querySelector("time.ago")?.getAttribute("datetime")).toBe(at(9));
    fireEvent.click(row);
    expect(screen.getByRole("button", { name: "Sign off" })).toBeTruthy();
  });

  it("is in the Todo lane of Sent and of the Dashboard; a card opens the review box", () => {
    fakeDesk({});
    useDesk.setState({ sent: [forReview()] });
    const { unmount } = render(<Sent />);
    const todo = screen.getByRole("region", { name: "Todo" });
    expect(within(todo).getByRole("region", { name: "To review" })).toBeTruthy();
    fireEvent.click(within(todo).getByRole("button", { name: /Add the health endpoint/ }));
    expect(screen.getByRole("button", { name: "Sign off" })).toBeTruthy();
    unmount();

    render(<Dashboard />);
    const lane = screen.getByRole("region", { name: "Todo" });
    const card = within(lane).getByRole("button", { name: /Add the health endpoint/ });
    expect(card.querySelector(".two")?.textContent).toBe(
      "GET /health answers 200 with the version.",
    );
    expect(card.querySelector(".person-unit .name")?.textContent).toBe("Ash");
    fireEvent.click(card);
    expect(screen.getByRole("button", { name: "Sign off" })).toBeTruthy();
  });
});

describe("In review, for the receiver (unit S22)", () => {
  beforeEach(() => resetDesk(ash));

  const mine = (status: Task["status"], more: Partial<Run> = {}) => {
    const done = run({
      id: "r-review",
      taskId: "t-review",
      title: "Add the health endpoint",
      state: "done",
      summary: "GET /health answers 200 with the version.",
      costUsd: 0.06,
      usage: { workMs: 72_000, turns: 3, tokensIn: null, tokensOut: null },
      endedAt: at(9),
      ...more,
    });
    useDesk.setState({ runs: [done], tasks: { "t-review": forReview({ status }) } });
    return done;
  };

  it("is a lane between Running and Done: the review tile, the summary, the badge, no time", () => {
    fakeDesk({});
    mine("in-review");
    render(<Dashboard />);
    const lanes = screen.getAllByRole("region").filter((r) => r.classList.contains("lane"));
    expect(lanes.map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Todo",
      "Running",
      "In review",
      "Done",
    ]);
    const lane = screen.getByRole("region", { name: "In review" });
    const card = within(lane).getByRole("button", { name: /Add the health endpoint/ });
    expect(card.querySelector(".state")?.getAttribute("aria-label")).toBe("in review");
    expect(card.querySelector(".state")?.className).toBe("state review");
    expect(card.querySelector(".two")?.textContent).toBe(
      "GET /health answers 200 with the version.",
    );
    const badge = within(card).getByRole("img", { name: "In review" });
    expect(badge.className).toBe("badge in-review");
    // No time: neither a clock nor the time worked.
    expect(card.textContent).not.toContain("1 min");
    expect(card.querySelector(".clock")).toBeNull();
    // Not in my todo set.
    expect(within(screen.getByRole("region", { name: "Todo" })).getByText("No tasks")).toBeTruthy();
    fireEvent.click(card);
    expect(window.location.hash).toBe("#/run/r-review");
  });

  it("signed off, it is Done with the Done badge; returned, the run is in Todo", () => {
    fakeDesk({});
    mine("done");
    const { unmount } = render(<Dashboard />);
    const done = screen.getByRole("region", { name: "Done" });
    expect(within(done).getByRole("img", { name: "Done" })).toBeTruthy();
    expect(within(screen.getByRole("region", { name: "In review" })).getByText("No tasks"));
    unmount();

    mine("running", { state: "needs-input", question: "Bob wants changes: Add a header." });
    render(<Dashboard />);
    const todo = screen.getByRole("region", { name: "Todo" });
    expect(within(todo).getByRole("region", { name: "Paused or failed" })).toBeTruthy();
    expect(within(todo).getByText("Bob wants changes: Add a header.")).toBeTruthy();
  });

  it("the run's head says In review by the sender; its receipt has the In review badge", async () => {
    fakeDesk({
      "GET /api/runs/r-review/log?after=0": [],
      "GET /api/tasks/t-review/receipt": receipt({ task: { ...receipt().task, id: "t-review" } }),
    });
    mine("in-review");
    render(<RunScreen id="r-review" />);
    const head = document.querySelector(".run-meta .sender") as HTMLElement;
    expect(head.textContent).toBe("In review byBob");
    expect(head.getAttribute("title")).toBe("In review by Bob");
    // The bar's tile is the review tile, as on its card.
    expect(document.querySelector(".bar > .state")?.getAttribute("aria-label")).toBe("in review");
    fireEvent.click(screen.getByRole("button", { name: "Receipt" }));
    const box = await screen.findByRole("dialog", { name: "Receipt" });
    expect(await within(box).findByRole("img", { name: "In review" })).toBeTruthy();
    expect(within(box).queryByRole("img", { name: "Done" })).toBeNull();
    // Nothing else is done to work in review: no note is written on it while it waits.
    expect(within(box).queryByLabelText("A line for Bob")).toBeNull();
  });

  it("done by hand, its small box says In review by the sender", () => {
    useDesk.setState({ tasks: { "t-review": forReview() } });
    render(
      <HandledBox
        record={{
          taskId: "t-review",
          title: "Add the health endpoint",
          from: bob.id,
          what: "by-hand",
          to: null,
          reason: null,
          summary: "Done in the gateway.",
          artifact: { kind: "link", value: "https://git.example.test/pull/1", ok: true },
          at: at(9),
        }}
        onClose={() => {}}
      />,
    );
    expect(document.querySelector(".whom")?.textContent).toBe("In review byBob");
    expect(screen.getByRole("img", { name: "In review" })).toBeTruthy();
  });

  it("returned by hand: the task box says what the sender wants changed, above the Definition of Done", () => {
    fakeDesk({ "GET /api/settings": {}, "GET /api/agents": [] });
    const back = forReview({
      status: "waiting",
      result: result({ byHand: true }),
      events: [
        ...forReview().events,
        { at: at(12), by: bob.id, kind: "returned", text: "Link the issue too." },
      ],
    });
    render(<TaskBox use="receive" task={back} onClose={() => {}} />);
    const wants = document.querySelector(".middle .slip.wants") as HTMLElement;
    expect(wants.textContent).toBe("Bob wants changes: Link the issue too.");
    const caption = screen.getByText("The Definition of Done");
    expect(wants.compareDocumentPosition(caption) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("a card returned twice or more says so: 'returned ×2'", () => {
    render(
      <Lanes
        view="large"
        lanes={[
          {
            name: "Done",
            spot: false,
            items: [
              {
                id: "x",
                title: "It",
                tile: null,
                line: "",
                person: null,
                cost: null,
                time: null,
                over: true,
                returned: 2,
                open: () => {},
              },
              {
                id: "y",
                title: "Once",
                tile: null,
                line: "",
                person: null,
                cost: null,
                time: null,
                over: true,
                returned: 1,
                open: () => {},
              },
            ],
          },
        ]}
      />,
    );
    expect(screen.getByText("returned ×2")).toBeTruthy();
    expect(screen.queryByText("returned ×1")).toBeNull();
  });
});

describe("a run waiting for an artifact (unit S22)", () => {
  beforeEach(() => resetDesk(ash));

  const waiting = (proofs: Run["proofs"], kinds: Task["done"]["proofs"] = []) => {
    const one = run({
      id: "r-wait",
      taskId: "t-wait",
      title: "Bump the node image",
      state: "needs-proof",
      summary: "Bumped it.",
      proofs,
    });
    useDesk.setState({
      runs: [one],
      tasks: {
        "t-wait": task({
          id: "t-wait",
          title: "Bump the node image",
          status: "running",
          needs: "proof",
          done: { text: "The image is node 24.", proofs: kinds },
        }),
      },
    });
    return one;
  };

  it("with none held, Accept is off until a good link is given; it is sent with the link", async () => {
    const calls = fakeDesk({
      "GET /api/runs/r-wait/log?after=0": [],
      "POST /api/runs/r-wait/done": run({ id: "r-wait", taskId: "t-wait", state: "done" }),
    });
    waiting([]);
    render(<RunScreen id="r-wait" />);
    expect(screen.getByRole("img", { name: "needs an artifact" })).toBeTruthy();
    const link = screen.getByLabelText("A link that shows the work") as HTMLInputElement;
    expect(button("Accept").disabled).toBe(true);
    fireEvent.change(link, { target: { value: "not a link" } });
    expect(button("Accept").disabled).toBe(true);
    fireEvent.change(link, { target: { value: "https://ci.example.test/build/24" } });
    expect(button("Accept").disabled).toBe(false);
    fireEvent.click(button("Accept"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r-wait/done"));
    expect(calls.at(-1)?.body).toEqual({ link: "https://ci.example.test/build/24" });
  });

  it("a file by the paperclip in the link's place: Accept once it is at the hub", async () => {
    const calls = fakeDesk({
      "GET /api/runs/r-wait/log?after=0": [],
      "POST /api/files?name=build.log": {
        id: "file-b",
        name: "build.log",
        size: 3,
        mime: "text/plain",
      },
      "POST /api/runs/r-wait/done": run({ id: "r-wait", taskId: "t-wait", state: "done" }),
    });
    waiting([]);
    render(<RunScreen id="r-wait" />);
    fireEvent.click(button("Hand back a file instead"));
    const picker = screen.getByLabelText("A file that shows the work") as HTMLInputElement;
    fireEvent.change(picker, { target: { files: [new File(["ok\n"], "build.log")] } });
    expect(screen.queryByLabelText("A link that shows the work")).toBeNull();
    await waitFor(() => expect(button("Accept").disabled).toBe(false));
    fireEvent.click(button("Accept"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r-wait/done"));
    expect(calls.at(-1)?.body).toEqual({ fileId: "file-b" });
  });

  it("a kind asked for that failed is accepted beside another that holds", async () => {
    const calls = fakeDesk({
      "GET /api/runs/r-wait/log?after=0": [],
      "POST /api/runs/r-wait/done": run({ id: "r-wait", taskId: "t-wait", state: "done" }),
    });
    waiting(
      [
        { kind: "pr-merged", value: "https://github.com/a/b/pull/7", ok: false },
        { kind: "link", value: "https://preview.example.test/7", ok: true },
      ],
      ["pr-merged"],
    );
    render(<RunScreen id="r-wait" />);
    expect(button("Accept").disabled).toBe(false);
    fireEvent.click(button("Accept"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r-wait/done"));
    expect(calls.at(-1)?.body).toEqual({});
  });
});

describe("a run returned for changes (unit S22)", () => {
  beforeEach(() => resetDesk(ash));

  it("asks what the sender wants changed; the answer field holds their words", async () => {
    const reason = "The 429 needs a Retry-After header.";
    const question = `Bob wants changes: ${reason}`;
    const lines: LogLine[] = [{ seq: 1, at: at(12), kind: "ask", text: question }];
    const calls = fakeDesk({
      "GET /api/runs/r-back/log?after=0": lines,
      "POST /api/runs/r-back/say": {},
    });
    useDesk.setState({
      runs: [
        run({
          id: "r-back",
          taskId: "t-review",
          title: "Add the health endpoint",
          state: "needs-input",
          question,
        }),
      ],
      tasks: {
        "t-review": forReview({
          status: "running",
          needs: "input",
          events: [
            ...forReview().events,
            { at: at(12), by: bob.id, kind: "returned", text: reason },
          ],
        }),
      },
    });
    render(<RunScreen id="r-back" />);
    expect(await screen.findByText(question)).toBeTruthy();
    const field = screen.getByLabelText("Say something to the agent") as HTMLTextAreaElement;
    expect(field.value).toBe(reason);
    fireEvent.click(button("Say"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r-back/say"));
    expect(calls.at(-1)?.body).toEqual({ text: reason });
  });

  it("any other question leaves the field empty", () => {
    fakeDesk({ "GET /api/runs/r-q/log?after=0": [] });
    useDesk.setState({
      runs: [run({ id: "r-q", taskId: "t-q", state: "needs-input", question: "Which branch?" })],
      tasks: { "t-q": task({ id: "t-q", status: "running", needs: "input" }) },
    });
    render(<RunScreen id="r-q" />);
    const field = screen.getByLabelText("Say something to the agent") as HTMLTextAreaElement;
    expect(field.value).toBe("");
  });
});

/** Every word a person can read or hear: the text, and titles, labels and placeholders. */
function words(): string {
  const said = [...document.querySelectorAll("[title], [aria-label], [placeholder]")].flatMap(
    (element) => [
      element.getAttribute("title") ?? "",
      element.getAttribute("aria-label") ?? "",
      element.getAttribute("placeholder") ?? "",
    ],
  );
  return [document.body.textContent ?? "", ...said].join("\n");
}

describe("the word on the screens is artifact (unit S22)", () => {
  it("no screen says proof", async () => {
    resetDesk(ash);
    fakeDesk({
      "GET /api/settings": {},
      "GET /api/agents": [],
      "GET /api/runs/r-p/log?after=0": [],
      "GET /api/tasks/t-p/receipt": receipt({ task: { ...receipt().task, id: "t-p" } }),
    });
    const kinds: Task["done"]["proofs"] = ["pr-merged", "file", "link"];
    const sent = task({
      id: "t-s",
      from: ash.id,
      to: bob.id,
      status: "running",
      needs: "proof",
      done: { text: "Done.", proofs: kinds },
    });
    const waits = run({
      id: "r-p",
      taskId: "t-p",
      state: "needs-proof",
      proofs: [{ kind: "pr-merged", value: "https://github.com/a/b/pull/7", ok: false }],
    });
    useDesk.setState({
      runs: [waits],
      sent: [sent, forReview({ from: ash.id, to: bob.id, id: "t-r" })],
      inbox: [task({ id: "t-in", done: { text: "Done.", proofs: kinds } })],
      tasks: {
        "t-p": task({
          id: "t-p",
          status: "running",
          needs: "proof",
          done: { text: "D", proofs: kinds },
        }),
      },
    });
    for (const screenOf of [
      () => <Dashboard />,
      () => <Inbox />,
      () => <Sent />,
      () => <RunScreen id="r-p" />,
      () => <TaskBox use="compose" onClose={() => {}} />,
      () => <TaskBox use="look" task={sent} onClose={() => {}} />,
      () => <TaskBox use="review" task={forReview()} onClose={() => {}} />,
      () => <ReceiptBox taskId="t-p" reader={null} onClose={() => {}} />,
    ]) {
      const { unmount } = render(screenOf());
      await act(async () => {});
      expect(words()).not.toMatch(/proof/i);
      unmount();
    }
  });
});
