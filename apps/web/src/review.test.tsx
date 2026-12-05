import type { LogLine, Run, Task } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Create } from "./create/Create.tsx";
import { Dashboard } from "./dashboard/Dashboard.tsx";
import { HandledBox } from "./dashboard/HandledBox.tsx";
import { Inbox } from "./inbox/Inbox.tsx";
import { ReceiptBox } from "./parts/Receipt.tsx";
import { RunScreen } from "./run/Run.tsx";
import { Sent } from "./sent/Sent.tsx";
import { useDesk } from "./store.ts";
import { TaskBox } from "./taskbox/TaskBox.tsx";
import { GITHUB_LABELS, withGithubKinds } from "./test/github.ts";
import {
  ash,
  bob,
  fakeDesk,
  receipt,
  resetDesk,
  result,
  run,
  SPOT_KINDS,
  task,
} from "./testing.ts";

/*
 * Review before done, and an artifact always (unit S22), on the screens: the review box, In's
 * Review column (unit S39; New's "To review" group before), "Under review" on the Dashboard's Done (unit S31; "In review" and a lane of its
 * own before), the run waiting for an artifact, the run asked for changes; and no word "proof" on
 * any screen.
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
    done: { text: "GET /health answers 200.", proofs: ["github:pr-open"], labels: GITHUB_LABELS },
    result: result({
      summary: "GET /health answers 200 with the version.",
      proofs: [
        {
          kind: "github:pr-open",
          value: "https://github.com/a/b/pull/7",
          ok: true,
          ask: "link",
          label: "Pull request · open",
        },
        { kind: "file", value: "file-9", ok: true, ask: "file", name: "notes.md" },
        { kind: "link", value: "https://preview.example.test/7", ok: true, ask: "link" },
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
    // A file's chip says its name (unit S31).
    const file = box.querySelector('.artifacts a[href="/api/files/file-9"]') as HTMLElement;
    expect(file.textContent).toBe("notes.md");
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

describe("Review, for the sender (unit S22; In's column of its own since S39)", () => {
  beforeEach(() => resetDesk(bob));

  it("is In's Review column, beside New (unit S39; a group of New before): the title, what came back, who did it, when it came; no summary", () => {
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
    const fresh = screen.getByRole("region", { name: "New" });
    const groups = [...fresh.querySelectorAll(".queue-group")].map((group) =>
      group.getAttribute("aria-label"),
    );
    expect(groups).toEqual(["Sent back to you"]);
    expect(within(fresh).queryByRole("button", { name: /Add the health endpoint/ })).toBeNull();
    const group = screen.getByRole("region", { name: "Review" });
    const row = within(group).getByRole("button", { name: /Add the health endpoint/ });
    // No tile (unit S38). The title, and under it what came back and when: no line of text (unit
    // S31).
    expect(row.querySelector(".state")).toBeNull();
    expect([...(row.querySelector(".r2")?.children ?? [])].map((c) => c.className)).toEqual([
      "artifacts-row",
      "row-when",
    ]);
    expect(row.textContent).not.toContain("GET /health answers 200 with the version.");
    // A file handed back says its name (unit S31).
    expect(
      [...(row.querySelector(".artifacts-row")?.children ?? [])].map((c) => c.textContent),
    ).toEqual(["Handed back:", "Pull request · open", "notes.md", "Link"]);
    expect(row.querySelector(".who .name")?.textContent).toBe("Ash");
    expect(row.querySelector("time.ago")?.getAttribute("datetime")).toBe(at(9));
    fireEvent.click(row);
    expect(screen.getByRole("button", { name: "Sign off" })).toBeTruthy();
  });

  it("is on neither Out nor the Dashboard: it needs me, so it is on In alone (unit S26)", () => {
    fakeDesk({});
    useDesk.setState({ sent: [forReview()] });
    const { unmount } = render(<Sent />);
    expect(screen.queryByRole("button", { name: /Add the health endpoint/ })).toBeNull();
    unmount();
    render(<Dashboard />);
    expect(screen.queryByRole("button", { name: /Add the health endpoint/ })).toBeNull();
  });
});

describe("Under review, for the receiver (unit S22; the words since S31)", () => {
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

  it("is in Done with the chip Under review and the sender's face (unit S31): no lane of its own, no summary, no time", () => {
    fakeDesk({});
    mine("in-review");
    render(<Dashboard />);
    const lanes = screen.getAllByRole("region").filter((r) => r.classList.contains("lane"));
    expect(lanes.map((lane) => lane.getAttribute("aria-label"))).toEqual([
      "Running",
      "Needs action",
      "Done",
    ]);
    const lane = screen.getByRole("region", { name: "Done" });
    const card = within(lane)
      .getByRole("button", { name: "Add the health endpoint" })
      .closest(".card") as HTMLElement;
    // No tile on the card (unit S38): the lane's head says Done.
    expect(card.querySelector(".state")).toBeNull();
    const chip = within(card).getByRole("img", { name: "Under review by Bob" });
    expect(chip.className).toBe("chip");
    expect(chip.textContent).toBe("Under review");
    expect(chip.querySelector(".face")).not.toBeNull();
    // No summary, no badge, no time: neither a clock nor the time worked.
    expect(card.textContent).toBe("Add the health endpointUnder review");
    expect(card.querySelector(".badge, .clock, .two")).toBeNull();
    fireEvent.click(within(card).getByRole("button", { name: "Add the health endpoint" }));
    expect(window.location.hash).toBe("#/run/r-review");
  });

  it("signed off, it is Done with no chip; returned, the run needs action: 'Wants changes'", () => {
    fakeDesk({});
    mine("done");
    const { unmount } = render(<Dashboard />);
    const done = screen.getByRole("region", { name: "Done" });
    const card = within(done)
      .getByRole("button", { name: "Add the health endpoint" })
      .closest(".card") as HTMLElement;
    expect(card.querySelector(".chips")).toBeNull();
    expect(screen.queryByText("Under review")).toBeNull();
    expect(document.querySelector(".badge")).toBeNull();
    unmount();

    mine("running", {
      state: "needs-input",
      question: "Bob wants changes: Add a header.",
      endedAt: at(12),
    });
    const returned = forReview({ status: "running", needs: "input" });
    returned.events.push({ at: at(12), by: bob.id, kind: "returned", text: "Add a header." });
    useDesk.setState({ tasks: { "t-review": returned } });
    render(<Dashboard />);
    const action = screen.getByRole("region", { name: "Needs action" });
    const back = within(action)
      .getByRole("button", { name: "Add the health endpoint" })
      .closest(".card") as HTMLElement;
    expect(back.querySelector(".state")).toBeNull();
    expect(back.querySelector(".chips")?.textContent).toBe("Wants changes");
    expect(within(screen.getByRole("region", { name: "Done" })).getByText("No Spots")).toBeTruthy();
  });

  it("the run's head says Under review by the sender; its receipt has the Under review badge", async () => {
    fakeDesk({
      "GET /api/runs/r-review/log?after=0": [],
      "GET /api/tasks/t-review/receipt": receipt({ task: { ...receipt().task, id: "t-review" } }),
    });
    mine("in-review");
    render(<RunScreen id="r-review" />);
    const head = document.querySelector(".run-meta .sender") as HTMLElement;
    expect(head.textContent).toBe("Under review byBob");
    expect(head.getAttribute("title")).toBe("Under review by Bob");
    // The bar's tile is the Done tile, as on its card (unit S31).
    expect(document.querySelector(".bar > .state")?.getAttribute("aria-label")).toBe("Done");
    fireEvent.click(screen.getByRole("button", { name: "Receipt" }));
    const box = await screen.findByRole("dialog", { name: "Receipt" });
    expect(await within(box).findByRole("img", { name: "Under review" })).toBeTruthy();
    expect(within(box).queryByRole("img", { name: "In review" })).toBeNull();
    expect(within(box).queryByRole("img", { name: "Done" })).toBeNull();
    // Nothing else is done to work in review: no note is written on it while it waits.
    expect(within(box).queryByLabelText("A line for Bob")).toBeNull();
  });

  it("done by hand, its small box says Under review by the sender", () => {
    useDesk.setState({ tasks: { "t-review": forReview() } });
    render(
      <HandledBox
        record={{
          taskId: "t-review",
          title: "Add the health endpoint",
          from: bob.id,
          what: "by-hand",
          to: null,
          via: [],
          reason: null,
          summary: "Done in the gateway.",
          artifact: { kind: "link", value: "https://git.example.test/pull/1", ok: true },
          at: at(9),
        }}
        onClose={() => {}}
      />,
    );
    expect(document.querySelector(".whom")?.textContent).toBe("Under review byBob");
    expect(screen.getByRole("img", { name: "Under review" })).toBeTruthy();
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
});

describe("a run waiting for an artifact (unit S22)", () => {
  beforeEach(() => resetDesk(ash));

  const waiting = (
    proofs: Run["proofs"],
    kinds: Task["done"]["proofs"] = [],
    labels: Task["done"]["labels"] = undefined,
  ) => {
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
          done: { text: "The image is node 24.", proofs: kinds, ...(labels ? { labels } : {}) },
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
    expect(document.querySelector(".bar > .state")?.getAttribute("aria-label")).toBe("Stopped");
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

  it("who an email went to, in 'Sent to' beside the link (unit S26, S27): Accept once it is written, sent with it as text; not with a link too", async () => {
    const calls = fakeDesk({
      "GET /api/runs/r-wait/log?after=0": [],
      "POST /api/runs/r-wait/done": run({ id: "r-wait", taskId: "t-wait", state: "done" }),
    });
    waiting([], ["email"]);
    render(<RunScreen id="r-wait" />);
    // The row asked for: the email chip, missing.
    const row = document.querySelector(".side .proofrow") as HTMLElement;
    expect(row.textContent).toBe("Emailmissing");
    const link = screen.getByLabelText("A link that shows the work") as HTMLInputElement;
    const sentTo = screen.getByLabelText("Sent to") as HTMLInputElement;
    expect(sentTo.placeholder).toBe("Sent to");
    expect(sentTo.title).toBe("Email · Sent to");
    expect(link.nextElementSibling).toBe(sentTo);
    expect(sentTo.nextElementSibling).toBe(button("Hand back a file instead"));
    expect(button("Accept").disabled).toBe(true);
    fireEvent.change(sentTo, { target: { value: "Dana <dana@shop.example.test> | Outage" } });
    expect(button("Accept").disabled).toBe(false);
    fireEvent.change(link, { target: { value: "https://ci.example.test/build/24" } });
    expect(button("Accept").disabled).toBe(true);
    fireEvent.change(link, { target: { value: "" } });
    fireEvent.click(button("Accept"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r-wait/done"));
    expect(calls.at(-1)?.body).toEqual({ text: "Dana <dana@shop.example.test> | Outage" });
  });

  it("an email handed back reads 'Email · sent to <who> | <subject>', and 'not checked' where its state is shown (unit S26, S27)", () => {
    fakeDesk({ "GET /api/runs/r-wait/log?after=0": [] });
    waiting(
      [
        {
          kind: "email",
          value: "Dana | Outage",
          ok: true,
          ask: "text",
          label: "Email",
          checked: false,
        },
      ],
      ["email"],
    );
    render(<RunScreen id="r-wait" />);
    const row = document.querySelector(".side .proofrow") as HTMLElement;
    expect(row.querySelector(".chip")?.textContent).toBe("Email · sent to Dana | Outage");
    // Neutral, its kind's colour on its square (unit S38); its state the words beside it.
    expect(row.querySelector(".chip")?.className).toBe("chip kind");
    // Its words whole in its title, however short the chip (S29's review).
    expect(row.querySelector(".chip")?.getAttribute("title")).toBe("Email · sent to Dana | Outage");
    expect(row.querySelector("a")).toBeNull();
    expect(row.lastElementChild?.textContent).toBe("not checked");
    expect(row.lastElementChild?.className).toBe("not-checked");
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
        {
          kind: "github:pr-merged",
          value: "https://github.com/a/b/pull/7",
          ok: false,
          ask: "link",
          label: "Pull request · merged",
        },
        { kind: "link", value: "https://preview.example.test/7", ok: true, ask: "link" },
      ],
      ["github:pr-merged"],
      GITHUB_LABELS,
    );
    render(<RunScreen id="r-wait" />);
    expect(button("Accept").disabled).toBe(false);
    fireEvent.click(button("Accept"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/runs/r-wait/done"));
    expect(calls.at(-1)?.body).toEqual({});
  });

  it("says the asked kind's hint in the link field while it does not hold, the usual words once it does (unit S27)", () => {
    withGithubKinds();
    fakeDesk({ "GET /api/runs/r-wait/log?after=0": [] });
    waiting([], ["github:pr-merged"], GITHUB_LABELS);
    const { unmount } = render(<RunScreen id="r-wait" />);
    const field = screen.getByLabelText("The pull request's address") as HTMLInputElement;
    expect(field.placeholder).toBe("The pull request's address");
    expect(screen.queryByLabelText("A link that shows the work")).toBeNull();
    unmount();

    const merged = {
      kind: "github:pr-merged",
      value: "https://github.com/a/b/pull/7",
      ok: true,
      ask: "link" as const,
      label: "Pull request · merged",
    };
    waiting([merged], ["github:pr-merged"], GITHUB_LABELS);
    render(<RunScreen id="r-wait" />);
    expect(screen.getByLabelText("A link that shows the work")).toBeTruthy();
    expect(screen.queryByLabelText("The pull request's address")).toBeNull();
  });

  it("draws 'Sent to' only when the desk has a text kind, the paperclip only when it has a file kind (unit S27)", () => {
    useDesk.setState({ kinds: SPOT_KINDS.filter((kind) => kind.ask === "link") });
    fakeDesk({ "GET /api/runs/r-wait/log?after=0": [] });
    waiting([]);
    render(<RunScreen id="r-wait" />);
    expect(screen.getByLabelText("A link that shows the work")).toBeTruthy();
    expect(screen.queryByLabelText("Sent to")).toBeNull();
    expect(screen.queryByRole("button", { name: "Hand back a file instead" })).toBeNull();

    act(() => useDesk.setState({ kinds: SPOT_KINDS }));
    expect(screen.getByLabelText("Sent to")).toBeTruthy();
    expect(button("Hand back a file instead")).toBeTruthy();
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
    const kinds: Task["done"]["proofs"] = ["github:pr-merged", "file", "link"];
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
      proofs: [
        {
          kind: "github:pr-merged",
          value: "https://github.com/a/b/pull/7",
          ok: false,
          ask: "link",
          label: "Pull request · merged",
        },
      ],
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
      () => <Create />,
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
