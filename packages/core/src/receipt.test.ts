import { describe, expect, it } from "vitest";
import {
  lastReturn,
  laterPrompts,
  outcomeOf,
  Receipt,
  receiptOf,
  returnedCount,
  sentBackCount,
} from "./receipt.ts";
import {
  addInput,
  cutInputText,
  FinishBody,
  Input,
  MAX_INPUT_TEXT,
  MAX_INPUTS,
  Run,
  type Task,
  type TaskResult,
} from "./schemas.ts";

const SENDER = "person-sender";
const RECEIVER = "person-receiver";

const input = (text: string, kind: Input["kind"] = "message", about: string | null = null) => ({
  at: "2026-12-03T14:02:00.000Z",
  by: RECEIVER,
  kind,
  text,
  about,
});

describe("an input (unit S17)", () => {
  it("is one of six kinds, with its text and what it was about", () => {
    for (const kind of ["message", "answer", "allow", "refuse", "by-hand", "stop"] as const) {
      expect(Input.safeParse(input("", kind)).success).toBe(true);
    }
    expect(Input.safeParse(input("", "say" as Input["kind"])).success).toBe(false);
    expect(Input.safeParse({ ...input("Use main."), about: undefined }).success).toBe(false);
  });

  it("keeps 20,000 characters of text and of `about` at most; longer is cut with ' …'", () => {
    const exact = "a".repeat(MAX_INPUT_TEXT);
    expect(cutInputText(exact)).toBe(exact);
    const long = "b".repeat(MAX_INPUT_TEXT + 5);
    const cut = cutInputText(long);
    expect(cut).toHaveLength(MAX_INPUT_TEXT);
    expect(cut.endsWith("b …")).toBe(true);
    expect(Input.safeParse(input(long)).success).toBe(false);
    expect(Input.safeParse(input(cut)).success).toBe(true);
    // A character of two code units at the cut is not split.
    const emoji = `${"c".repeat(MAX_INPUT_TEXT - 3)}😀😀`;
    expect(cutInputText(emoji).endsWith("c …")).toBe(true);

    const { inputs } = addInput([], false, input(long, "answer", long));
    expect(inputs[0]?.text).toBe(cut);
    expect(inputs[0]?.about).toBe(cut);
    expect(Input.safeParse(inputs[0]).success).toBe(true);
  });

  it("adds in order; past 500 an input is dropped and the run says so", () => {
    let kept: { inputs: Input[]; cut: boolean } = { inputs: [], cut: false };
    for (let i = 0; i < MAX_INPUTS; i++) kept = addInput(kept.inputs, kept.cut, input(`${i}`));
    expect(kept.inputs).toHaveLength(500);
    expect(kept.cut).toBe(false);
    expect(kept.inputs.map((one) => one.text).slice(0, 3)).toEqual(["0", "1", "2"]);
    kept = addInput(kept.inputs, kept.cut, input("the 501st"));
    expect(kept.inputs).toHaveLength(500);
    expect(kept.inputs.at(-1)?.text).toBe("499");
    expect(kept.cut).toBe(true);
    // A finish carries 500 at most.
    expect(FinishBody.safeParse({ outcome: "done", inputs: kept.inputs }).success).toBe(true);
    const more = [...kept.inputs, input("one more")];
    expect(FinishBody.safeParse({ outcome: "done", inputs: more }).success).toBe(false);
  });

  it("an old run reads with no inputs", () => {
    const old = {
      id: "run-1",
      taskId: "task-1",
      title: "Add the health endpoint",
      from: SENDER,
      folder: "/work",
      agent: "claude-code",
      model: null,
      permission: "edits",
      state: "done",
      question: null,
      denied: [],
      proofs: [],
      summary: "Added it.",
      error: null,
      costUsd: 0.06,
      startedAt: "2026-12-03T14:00:00.000Z",
      endedAt: "2026-12-03T14:05:00.000Z",
    };
    expect(Run.parse(old).inputs).toEqual([]);
  });
});

const RESULT: TaskResult = {
  summary: "GET /health answers 200 with the version.",
  proofs: [
    {
      kind: "github:pr-open",
      value: "https://example.com/pr/7",
      ok: true,
      ask: "link",
      checked: true,
      label: "Pull request · open",
    },
    { kind: "file", value: "file-1", ok: true, name: "notes.md", ask: "file", checked: true },
  ],
  costUsd: 0.06,
  model: "haiku",
  usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
  agent: "Claude Code",
  startedAt: "2026-12-03T14:00:01.000Z",
  endedAt: "2026-12-03T14:14:00.000Z",
  note: "Notes are in the file.",
  inputs: [input("Use main.", "answer", "Which branch should I use?")],
  inputsCut: false,
  byHand: false,
};

function doneTask(more: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    from: SENDER,
    to: RECEIVER,
    title: "Add the health endpoint",
    prompt: "Add GET /health.",
    done: { text: "GET /health answers 200.", proofs: ["github:pr-open", "file"] },
    files: [],
    status: "done",
    needs: null,
    runPrompt: "Add GET /health, next to /ready.",
    result: RESULT,
    costUsd: 0.06,
    events: [
      { at: "2026-12-03T13:00:00.000Z", by: SENDER, kind: "sent", text: "" },
      { at: "2026-12-03T13:10:00.000Z", by: RECEIVER, kind: "rejected", text: "Which API?" },
      { at: "2026-12-03T13:20:00.000Z", by: SENDER, kind: "revised", text: "" },
      { at: "2026-12-03T14:00:00.000Z", by: RECEIVER, kind: "started", text: "" },
      { at: "2026-12-03T14:05:00.000Z", by: RECEIVER, kind: "failed", text: "No tests." },
      { at: "2026-12-03T14:06:00.000Z", by: RECEIVER, kind: "started", text: "" },
      { at: "2026-12-03T14:14:00.000Z", by: RECEIVER, kind: "done", text: "" },
    ],
    via: ["person-priya"],
    review: false,
    createdAt: "2026-12-03T13:00:00.000Z",
    updatedAt: "2026-12-03T14:14:00.000Z",
    ...more,
  };
}

describe("the receipt as data (unit S17)", () => {
  const FILES = [{ id: "file-1", name: "notes.md", size: 120, mime: "text/markdown" }];

  it("holds the task, both prompts, the inputs and the numbers", () => {
    const receipt = receiptOf(doneTask(), RESULT, FILES);
    expect(Receipt.parse(receipt)).toEqual(receipt);
    expect(receipt).toEqual({
      task: {
        id: "task-1",
        title: "Add the health endpoint",
        from: SENDER,
        to: RECEIVER,
        via: ["person-priya"],
        done: { text: "GET /health answers 200.", proofs: ["github:pr-open", "file"] },
      },
      status: "done",
      startedAt: RESULT.startedAt,
      endedAt: RESULT.endedAt,
      prompts: {
        // The prompt as last sent: the revise.
        sent: { at: "2026-12-03T13:20:00.000Z", by: SENDER, text: "Add GET /health." },
        // The prompt the receiver ran, when its run first started (it was started again later).
        run: {
          at: "2026-12-03T14:00:00.000Z",
          by: RECEIVER,
          text: "Add GET /health, next to /ready.",
        },
      },
      inputs: RESULT.inputs,
      inputsCut: false,
      agent: "Claude Code",
      model: "haiku",
      // The time and both token counts; not the turns (unit S30).
      usage: { workMs: 72_000, tokensIn: 48_210, tokensOut: 2_115 },
      costUsd: 0.06,
      proofs: RESULT.proofs,
      files: FILES,
      summary: "GET /health answers 200 with the version.",
      note: "Notes are in the file.",
      byHand: false,
      // One "rejected" event; no follow-ups (unit S30).
      sentBack: 1,
      returned: 0,
    });
    expect(receipt).not.toHaveProperty("followUps");
    expect(receipt.usage).not.toHaveProperty("turns");
  });

  it("an old receipt, with its follow-ups and turns, is read without them (unit S30)", () => {
    const now = receiptOf(doneTask(), RESULT, FILES);
    const old = { ...now, usage: { ...now.usage, turns: 3 }, followUps: 1 };
    const read = Receipt.parse(JSON.parse(JSON.stringify(old)));
    expect(read).toEqual(now);
    expect(read).not.toHaveProperty("followUps");
    expect(read.usage).toEqual({ workMs: 72_000, tokensIn: 48_210, tokensOut: 2_115 });
  });

  it("says how the run last ended, and the status may be given", () => {
    expect(outcomeOf(doneTask())).toBe("done");
    const again = doneTask({ status: "running", events: doneTask().events.slice(0, 6) });
    expect(outcomeOf(again)).toBe("failed");
    expect(receiptOf(again, RESULT, [], "stopped").status).toBe("stopped");
  });

  it("with the hub's clock ahead, the run's prompt is from the round's first start", () => {
    const ahead = { ...RESULT, startedAt: "2026-12-03T13:59:00.000Z" };
    expect(receiptOf(doneTask(), ahead, []).prompts.run?.at).toBe("2026-12-03T14:00:00.000Z");
  });

  it("a prompt left empty is kept empty", () => {
    const receipt = receiptOf(doneTask({ prompt: "", runPrompt: "" }), RESULT, []);
    expect(receipt.prompts.sent.text).toBe("");
    expect(receipt.prompts.run?.text).toBe("");
  });
});

describe("the counts (unit S19)", () => {
  const back = (at: string) => ({ at, by: RECEIVER, kind: "rejected" as const, text: "Again." });
  const revised = (at: string) => ({ at, by: SENDER, kind: "revised" as const, text: "" });

  it("sent back counts the rejected events; the later prompts are what was said and answered", () => {
    const task = doneTask({
      events: [
        { at: "2026-12-03T13:00:00.000Z", by: SENDER, kind: "sent", text: "" },
        back("2026-12-03T13:01:00.000Z"),
        revised("2026-12-03T13:02:00.000Z"),
        back("2026-12-03T13:03:00.000Z"),
        revised("2026-12-03T13:04:00.000Z"),
        { at: "2026-12-03T14:00:00.000Z", by: RECEIVER, kind: "started", text: "" },
        { at: "2026-12-03T14:14:00.000Z", by: RECEIVER, kind: "done", text: "" },
      ],
    });
    const result: TaskResult = {
      ...RESULT,
      inputs: [
        input("Use main.", "answer", "Which branch should I use?"),
        input("Keep the old flag.", "message", null),
        input("", "allow", "Bash git push"),
        input("", "stop", null),
      ],
    };
    expect(sentBackCount(task)).toBe(2);
    expect(receiptOf(task, result, [])).toMatchObject({ sentBack: 2, inputs: result.inputs });
    // The prompts after the first, in order: the answer and the message (unit S30).
    expect(laterPrompts(result.inputs).map((one) => one.text)).toEqual([
      "Use main.",
      "Keep the old flag.",
    ]);
    // None is 0.
    const plain = doneTask({ events: doneTask().events.filter((e) => e.kind !== "rejected") });
    expect(receiptOf(plain, { ...RESULT, inputs: [] }, [])).toMatchObject({
      sentBack: 0,
      returned: 0,
    });
  });

  it("counts the times the work was returned for changes (unit S22)", () => {
    const at = "2026-12-03T15:00:00.000Z";
    const returned = (text: string) => ({ at, by: SENDER, kind: "returned" as const, text });
    const task = doneTask({
      review: true,
      events: [...doneTask().events, returned("Again."), returned("Once more.")],
    });
    expect(returnedCount(task)).toBe(2);
    expect(receiptOf(task, RESULT, [])).toMatchObject({ returned: 2, sentBack: 1 });
  });

  it("a task done by hand: no prompt as run, no inputs, byHand", () => {
    const byHand: TaskResult = {
      ...RESULT,
      proofs: [
        {
          kind: "link",
          value: "https://git.example.test/pull/482",
          ok: true,
          ask: "link",
          checked: true,
        },
      ],
      costUsd: null,
      model: null,
      agent: "",
      usage: { workMs: 0, turns: 0, tokensIn: null, tokensOut: null },
      inputs: [],
      byHand: true,
    };
    const receipt = receiptOf(doneTask({ runPrompt: null, result: byHand }), byHand, []);
    expect(Receipt.parse(receipt)).toEqual(receipt);
    expect(receipt).toMatchObject({ byHand: true, inputs: [], status: "done" });
    expect(receipt.prompts.run).toBeNull();
  });
});

describe("the sender's last return (unit S22)", () => {
  const event = (kind: Task["events"][number]["kind"], text = "") => ({
    at: "2026-12-03T14:02:00.000Z",
    by: SENDER,
    kind,
    text,
  });

  it("is the latest move's, and a trip to the bin and back (unit S36) does not hide it", () => {
    const returned = [event("sent"), event("done"), event("returned", "The last page is empty.")];
    expect(lastReturn({ events: returned })?.text).toBe("The last page is empty.");
    expect(lastReturn({ events: [...returned, event("withdrawn")] })).toBeNull();
    const back = [...returned, event("withdrawn"), event("restored")];
    expect(lastReturn({ events: back })?.text).toBe("The last page is empty.");
    expect(lastReturn({ events: [...back, event("withdrawn"), event("restored")] })?.text).toBe(
      "The last page is empty.",
    );
    expect(lastReturn({ events: [...back, event("revised")] })).toBeNull();
    expect(
      lastReturn({ events: [event("sent"), event("withdrawn"), event("restored")] }),
    ).toBeNull();
  });
});
