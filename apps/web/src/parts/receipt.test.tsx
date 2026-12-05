import { noUsage, RunState, TaskStatus } from "@spot/core";
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PR_OPEN } from "../test/github.ts";
import { ash, bob, fakeDesk, receipt, resetDesk, SPOT_KINDS } from "../testing.ts";
import { duration, thousands, when } from "./ago.ts";
import { Badge, type BadgeKind, runBadge, taskBadge, useLanding } from "./Badge.tsx";
import { FileChip } from "./Proofs.tsx";
import {
  type Bill,
  costOf,
  Numbers,
  proofLines,
  type Reader,
  ReceiptBox,
  receiptLines,
} from "./Receipt.tsx";

/* The receipt (its lines, formats and note) and the outcome badge (when it shows, when it lands). */

/** A time of the viewer's own day, so the test reads the same in every time zone. */
const local = (hours: number, minutes: number, seconds = 0) =>
  new Date(2026, 11, 3, hours, minutes, seconds).toISOString();

const full: Bill = {
  title: "Write the release notes for 3.1",
  startedAt: local(13, 51),
  endedAt: local(14, 5),
  agent: "Claude Code",
  model: "haiku",
  usage: { workMs: 72_000, tokensIn: 48_210, tokensOut: 2_115 },
  proofs: [
    { kind: "github:pr-open", value: "", ok: false, ask: "link", label: "Pull request · open" },
    { kind: "file", value: "file-1", ok: true, ask: "file", name: "release-notes.md" },
  ],
  costUsd: 0.06,
};

const read = (receipt: HTMLElement) =>
  [...receipt.querySelectorAll(".paper > .line, .total .line")].map((line) =>
    [...line.querySelectorAll(".k, .v")].map((part) => part.textContent ?? ""),
  );

describe("the receipt's formats", () => {
  it("says a length of time in seconds, minutes and hours", () => {
    // Under a second (the scripted agent's turns) never reads as nothing at all.
    expect(duration(0)).toBe("<1 s");
    expect(duration(400)).toBe("<1 s");
    expect(duration(999)).toBe("<1 s");
    expect(duration(1000)).toBe("1 s");
    expect(duration(1499)).toBe("1 s");
    expect(duration(45_000)).toBe("45 s");
    expect(duration(59_600)).toBe("1 min");
    expect(duration(72_000)).toBe("1 min 12 s");
    expect(duration(9 * 60_000 + 59_000)).toBe("9 min 59 s");
    expect(duration(10 * 60_000 + 30_000)).toBe("10 min");
    expect(duration(14 * 60_000)).toBe("14 min");
    expect(duration(60 * 60_000)).toBe("1 h");
    expect(duration(125 * 60_000)).toBe("2 h 5 min");
    expect(duration(-5)).toBe("<1 s");
  });

  it("puts thousands commas in numbers", () => {
    expect(thousands(0)).toBe("0");
    expect(thousands(999)).toBe("999");
    expect(thousands(1000)).toBe("1,000");
    expect(thousands(48_210)).toBe("48,210");
    expect(thousands(1_234_567)).toBe("1,234,567");
  });

  it("says the day and time in the viewer's own time, with the year", () => {
    expect(when(local(14, 5), true)).toBe("12/03/2026 14:05");
    expect(when(new Date(2027, 0, 9, 7, 3).toISOString(), true)).toBe("01/09/2027 07:03");
    expect(when("not a time", true)).toBe("");
  });

  it("says the cost to the cent, or - when the agent gives none", () => {
    expect(costOf(0.06)).toBe("$0.06");
    expect(costOf(0)).toBe("$0.00");
    expect(costOf(0.0034)).toBe("<$0.01");
    expect(costOf(null)).toBe("-");
  });
});

describe("the receipt's numbers", () => {
  beforeEach(() => resetDesk(ash));

  it("for a full result: the title, the end, each line, the proofs, the files, the cost", () => {
    render(<Numbers bill={full} />);
    const receipt = screen.getByRole("region", { name: "The numbers" });
    // The title as plain words: the screen it stands in has it as its heading already.
    expect(within(receipt).queryByRole("heading")).toBeNull();
    expect(receipt.querySelector(".what")?.textContent).toBe("Write the release notes for 3.1");
    expect(receipt.querySelector(".when")?.textContent).toBe("12/03/2026 14:05");
    expect(read(receipt)).toEqual([
      ["Agent", "Claude Code"],
      ["Model", "haiku"],
      ["Worked", "1 min 12 s"],
      ["Start to end", "14 min"],
      // One line for the tokens, their sum (unit S30): no turns, no tokens in and out.
      ["Tokens", "50,325"],
      ["Pull request · open", ""],
      // A file handed back says its name (unit S31).
      ["release-notes.md", ""],
      ["release-notes.md"],
      ["Cost", "$0.06"],
    ]);
    // A check when the proof held, a cross when it did not: in the order given.
    expect(within(receipt).getByRole("img", { name: "release-notes.md: held" })).toBeTruthy();
    expect(
      within(receipt).getByRole("img", { name: "Pull request · open: did not hold" }),
    ).toBeTruthy();
    // A file handed back opens as the paperclip did.
    const file = within(receipt).getByRole("link", { name: "release-notes.md" });
    expect(file.getAttribute("href")).toBe("/api/files/file-1");
    expect(file.getAttribute("target")).toBe("_blank");
    expect(receipt.querySelectorAll(".rule")).toHaveLength(3);
    // No badge unless one is given.
    expect(within(receipt).queryByRole("img", { name: "Done" })).toBeNull();
    // The tokens' title says what they are, each number.
    const tokens = [...receipt.querySelectorAll(".line")].find(
      (line) => line.querySelector(".k")?.textContent === "Tokens",
    );
    expect(tokens?.getAttribute("title")).toBe(
      "Everything the agent read and wrote: 48,210 read, 2,115 written.",
    );
    expect(receipt.textContent).not.toMatch(/Turns|Tokens in|Tokens out|Follow-ups/);
  });

  it("says - for tokens and cost the agent did not give, and leaves out a model not known", () => {
    const lines = receiptLines({
      ...full,
      model: null,
      usage: { workMs: 45_000, tokensIn: null, tokensOut: null },
      costUsd: null,
    });
    expect(lines).toEqual([
      { label: "Agent", value: "Claude Code" },
      { label: "Worked", value: "45 s" },
      { label: "Start to end", value: "14 min" },
      { label: "Tokens", value: "-" },
    ]);
    render(<Numbers bill={{ ...full, proofs: [], costUsd: null }} />);
    const receipt = screen.getByRole("region", { name: "The numbers" });
    expect(read(receipt).at(-1)).toEqual(["Cost", "-"]);
    // No proofs, no files: their block is left out, with its rule.
    expect(receipt.querySelectorAll(".rule")).toHaveLength(2);
    expect(within(receipt).queryByRole("link")).toBeNull();
  });

  it("for a result kept before Spot measured: - for the agent, worked and tokens", () => {
    expect(receiptLines({ ...full, agent: "", model: "opus", usage: noUsage() })).toEqual([
      { label: "Agent", value: "-" },
      { label: "Model", value: "opus" },
      { label: "Worked", value: "-" },
      { label: "Start to end", value: "14 min" },
      { label: "Tokens", value: "-" },
    ]);
    // A file handed back before files had names in their proofs.
    render(
      <Numbers
        bill={{ ...full, proofs: [{ kind: "file", value: "f-9", ok: true, ask: "file" }] }}
      />,
    );
    expect(screen.getByRole("link", { name: "a file" }).getAttribute("href")).toBe(
      "/api/files/f-9",
    );
  });

  it("has the outcome badge beside the cost when it is given one: Done", () => {
    render(<Numbers bill={full} badge={{ kind: "done", lands: false }} />);
    const badge = screen.getByRole("img", { name: "Done" });
    expect(badge.closest(".total")).not.toBeNull();
    expect(badge.className).toBe("badge done");
  });
});

describe("the receipt's counts and a task done by hand (unit S19)", () => {
  beforeEach(() => resetDesk(ash));

  it("ends the numbers with Sent back and Returned, 0 as 0; no Follow-ups (unit S30)", () => {
    const lines = receiptLines({ ...full, sentBack: 0 });
    expect(lines.slice(-3)).toEqual([
      expect.objectContaining({ label: "Tokens", value: "50,325" }),
      { label: "Sent back", value: "0" },
      { label: "Returned", value: "0" },
    ]);
    render(<Numbers bill={{ ...full, sentBack: 2, returned: 3 }} />);
    const receipt = screen.getByRole("region", { name: "The numbers" });
    expect(read(receipt).slice(4, 7)).toEqual([
      ["Tokens", "50,325"],
      ["Sent back", "2"],
      // How often the work was returned for changes, under Sent back (unit S22).
      ["Returned", "3"],
    ]);
    expect(receipt.textContent).not.toContain("Follow-ups");
  });

  it("done by hand: 'Done by hand' and what was done in the place of the agent's lines", () => {
    const hand: Bill = {
      ...full,
      byHand: true,
      summary: "Merged it after the review.",
      agent: "",
      model: null,
      usage: noUsage(),
      costUsd: null,
      proofs: [
        {
          kind: "link",
          value: "https://git.example.test/shop-web/pull/482",
          ok: true,
          ask: "link",
        },
      ],
      sentBack: 1,
    };
    expect(receiptLines(hand)).toEqual([
      { label: "Done by hand", value: "" },
      { label: "Sent back", value: "1" },
      { label: "Returned", value: "0" },
    ]);
    render(<Numbers bill={hand} />);
    const receipt = screen.getByRole("region", { name: "The numbers" });
    expect(read(receipt)).toEqual([
      ["Done by hand"],
      ["Sent back", "1"],
      ["Returned", "0"],
      ["Link", ""],
      ["Cost", "-"],
    ]);
    expect(receipt.querySelector(".what-done")?.textContent).toBe("Merged it after the review.");
    // The artifact, held.
    expect(within(receipt).getByRole("img", { name: "Link: held" })).toBeTruthy();
  });

  it("an email handed back: who it went to, and 'not checked' in the place of the check (unit S26)", () => {
    const emailed: Bill = {
      ...full,
      proofs: [
        {
          kind: "email",
          value: "Dana <dana@shop.example.test> | Outage",
          ok: true,
          ask: "text",
          label: "Email",
          checked: false,
        },
      ],
    };
    render(<Numbers bill={emailed} />);
    const receipt = screen.getByRole("region", { name: "The numbers" });
    const line = receipt.querySelector(".line.proof") as HTMLElement;
    expect(line.querySelector(".k")?.textContent).toBe(
      "Email · sent to Dana <dana@shop.example.test> | Outage",
    );
    expect(line.querySelector(".v")?.textContent).toBe("not checked");
    expect(line.querySelector(".v")?.className).toBe("v not-checked");
    expect(within(receipt).queryByRole("img", { name: /Email.*held/ })).toBeNull();
  });

  it("proofLines: one line for each kind, in the order given, held when any of it held (unit S27)", () => {
    const lines = proofLines(
      [
        { kind: "link", value: "https://example.com/a", ok: false, ask: "link" },
        { kind: "file", value: "f-1", ok: true, ask: "file", name: "a.md" },
        { kind: "link", value: "https://example.com/b", ok: true, ask: "link" },
        { kind: "acme:ticket", value: "", ok: false, label: "Ticket" },
        { kind: "github:pr-open", value: "https://example.com/pr", ok: true, ask: "link" },
      ],
      [...SPOT_KINDS, PR_OPEN],
    );
    expect(lines.map(({ kind, ok, checked, words }) => ({ kind, ok, checked, words }))).toEqual([
      { kind: "link", ok: true, checked: true, words: "Link" },
      // A file handed back says its name (unit S31).
      { kind: "file", ok: true, checked: true, words: "a.md" },
      { kind: "acme:ticket", ok: false, checked: true, words: "Ticket" },
      { kind: "github:pr-open", ok: true, checked: true, words: "Pull request · open" },
    ]);
    // A kind this desk does not have: its chip has no icon (the puzzle is drawn).
    expect(lines[2]?.chip).toMatchObject({ known: false, icon: null, label: "Ticket" });
    expect(lines[3]?.chip).toMatchObject({ known: true, icon: "/extensions/github/github.svg" });
  });

  it("a file handed back is a chip with its name that opens it in a new tab (unit S31)", () => {
    const { rerender } = render(
      <FileChip proof={{ kind: "file", value: "f-1", ok: true, ask: "file", name: "a.md" }} />,
    );
    const chip = screen.getByRole("link", { name: "a.md" });
    expect(chip.className).toBe("chip kind file press");
    expect(chip.getAttribute("href")).toBe("/api/files/f-1");
    expect(chip.getAttribute("target")).toBe("_blank");
    expect(chip.getAttribute("title")).toBe("Open a.md");
    // File's own icon on File's colour (unit S38).
    expect(chip.querySelector(".kind-square")?.getAttribute("style")).toBe("--hue: 262;");
    expect(chip.querySelector(".kind-square .kind-icon")).not.toBeNull();
    // One with no name says "File".
    rerender(<FileChip proof={{ kind: "file", value: "f-2", ok: true, ask: "file" }} />);
    expect(screen.getByRole("link", { name: "File" }).getAttribute("title")).toBe("Open File");
  });

  it("draws each kind's own icon on its line, the puzzle for one this desk does not have", () => {
    const bill: Bill = {
      ...full,
      proofs: [
        { kind: "file", value: "f-1", ok: true, ask: "file", name: "a.md" },
        { kind: "acme:ticket", value: "", ok: false, label: "Ticket" },
      ],
    };
    render(<Numbers bill={bill} />);
    const lines = [...document.querySelectorAll(".line.proof .k")];
    expect(lines[0]?.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/spot/file.svg",
    );
    expect(lines[1]?.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-puzzle");
  });
});

describe("the receipt's note", () => {
  it("the receiver, with no note: a field for the sender, saved with Enter", async () => {
    const onSave = vi.fn(async () => {});
    render(<Numbers bill={full} note={{ side: "receiver", to: "Mo", note: "", onSave }} />);
    const field = screen.getByLabelText("A line for Mo") as HTMLInputElement;
    expect(field.placeholder).toBe("A line for Mo");
    expect(field.maxLength).toBe(200);
    // Nothing written: nothing to save.
    expect(
      (screen.getByRole("button", { name: "Save the note" }) as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(field, { target: { value: "  Notes are in the file.  " } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("Notes are in the file."));
  });

  it("the receiver: the arrow saves it; once written, the note and the edit tile, which brings the field back", async () => {
    function Holder() {
      const [note, setNote] = useState("");
      return (
        <Numbers
          bill={full}
          note={{ side: "receiver", to: "Mo", note, onSave: async (text) => setNote(text) }}
        />
      );
    }
    render(<Holder />);
    fireEvent.change(screen.getByLabelText("A line for Mo"), {
      target: { value: "The upgrade guide still needs a human." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save the note" }));
    const said = await screen.findByText("The upgrade guide still needs a human.");
    expect(said.closest(".said")).not.toBeNull();
    expect(screen.queryByLabelText("A line for Mo")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Change the note" }));
    const field = screen.getByLabelText("A line for Mo") as HTMLInputElement;
    expect(field.value).toBe("The upgrade guide still needs a human.");
    // Escape goes back to the note as it was.
    fireEvent.keyDown(field, { key: "Escape" });
    expect(screen.getByText("The upgrade guide still needs a human.")).toBeTruthy();
  });

  it("the receiver: what went wrong is said, and the words stay", async () => {
    const onSave = vi.fn(async () => {
      throw new Error("You cannot write a note on this Spot now: it is running.");
    });
    render(<Numbers bill={full} note={{ side: "receiver", to: "Mo", note: "", onSave }} />);
    const field = screen.getByLabelText("A line for Mo") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "Too soon." } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toContain("now: it is running");
    expect(field.value).toBe("Too soon.");
  });

  it("the sender: the note under the words from <receiver>; nothing when there is none", () => {
    const { rerender } = render(
      <Numbers
        bill={full}
        note={{ side: "sender", from: "Ash", note: "Notes are in the file." }}
      />,
    );
    const receipt = screen.getByRole("region", { name: "The numbers" });
    expect(receipt.querySelector(".by")?.textContent).toBe("from Ash");
    expect(receipt.querySelector(".said")?.textContent).toBe("Notes are in the file.");
    expect(within(receipt).queryByRole("textbox")).toBeNull();
    expect(within(receipt).queryByRole("button")).toBeNull();

    rerender(<Numbers bill={full} note={{ side: "sender", from: "Ash", note: "" }} />);
    expect(receipt.querySelector(".by")).toBeNull();
    expect(receipt.querySelector(".said")).toBeNull();
  });
});

describe("the outcome badge", () => {
  it("is Done on a done run or task and nothing else (unit S21: no Not done, no Stopped)", () => {
    expect(RunState.options.map((state) => [state, runBadge({ state })])).toEqual(
      RunState.options.map((state) => [state, state === "done" ? "done" : null]),
    );
    expect(TaskStatus.options.map((status) => [status, taskBadge({ status })])).toEqual(
      TaskStatus.options.map((status) => [status, status === "done" ? "done" : null]),
    );
  });

  it("is one part: its words, the spot icons before Sent back and Forwarded, and for a pass the person", () => {
    const { rerender } = render(<Badge kind="done" />);
    const done = screen.getByRole("img", { name: "Done" });
    expect(done.className).toBe("badge done");
    expect(done.querySelector("svg")).toBeNull();
    rerender(<Badge kind="sent-back" />);
    const back = screen.getByRole("img", { name: "Sent back" });
    expect(back.className).toBe("badge sent-back");
    expect(back.textContent).toBe("Sent back");
    expect(back.getAttribute("title")).toBe("Sent back");
    expect(back.firstElementChild?.getAttribute("class")).toBe("i spot-back");
    rerender(<Badge kind="forwarded" to={bob} />);
    const passed = screen.getByRole("img", { name: "Forwarded to Bob" });
    expect(passed.className).toBe("badge forwarded");
    expect(passed.firstElementChild?.getAttribute("class")).toBe("i spot-forward");
    expect(passed.querySelector(".words")?.textContent).toBe("Forwarded to");
    expect(passed.querySelector(".to .face")).not.toBeNull();
    expect(passed.querySelector(".to .name")?.textContent).toBe("Bob");
    // Work that waits for its sender's sign-off is "Under review" ("In review" before unit S31).
    rerender(<Badge kind="in-review" />);
    const review = screen.getByRole("img", { name: "Under review" });
    expect(review.className).toBe("badge in-review");
    expect(review.textContent).toBe("Under review");
    expect(screen.queryByText("In review")).toBeNull();
  });

  /** A screen that shows one task's badge, as its state changes. */
  function Screen({ kind }: { kind: BadgeKind | null }) {
    const landing = useLanding();
    const lands = landing.lands("t-1", kind);
    return kind ? (
      <Badge kind={kind} lands={lands} onLanded={() => landing.landed("t-1", kind)} />
    ) : null;
  }

  it("lands when it comes while the screen is open, not when it was there as it opened", () => {
    const opened = render(<Screen kind="done" />);
    expect(screen.getByRole("img", { name: "Done" }).classList.contains("lands")).toBe(false);
    opened.unmount();

    const { rerender } = render(<Screen kind={null} />);
    rerender(<Screen kind="done" />);
    const done = screen.getByRole("img", { name: "Done" });
    expect(done.classList.contains("lands")).toBe(true);
    // Once it has come down it stays where it is, even when drawn again.
    act(() => {
      // jsdom has no AnimationEvent, so React listens for the prefixed name there.
      fireEvent.animationEnd(done);
      fireEvent(done, new Event("webkitAnimationEnd", { bubbles: true }));
    });
    rerender(<Screen kind="done" />);
    expect(screen.getByRole("img", { name: "Done" }).classList.contains("lands")).toBe(false);
  });
});

describe("the receipt's pop-up (unit S17)", () => {
  beforeEach(() => resetDesk(ash));

  /** The receipt of a run Ash ran for Bob: a prompt changed, an answer, a message, an allow… */
  const given = receipt({
    inputs: [
      {
        at: local(14, 1),
        by: ash.id,
        kind: "answer",
        text: "Use main.",
        about: "Which branch should I use?",
      },
      { at: local(14, 2), by: ash.id, kind: "message", text: "Also the coupon test.", about: null },
      { at: local(14, 3), by: ash.id, kind: "allow", text: "", about: "Bash git push" },
      {
        at: local(14, 4),
        by: ash.id,
        kind: "refuse",
        text: "",
        about: "Bash rm -rf dist\nWrite x",
      },
      { at: local(14, 4), by: ash.id, kind: "by-hand", text: "", about: "a merged pull request" },
      { at: local(14, 5), by: ash.id, kind: "stop", text: "", about: null },
    ],
  });

  function open(found = given, reader: Reader | null = { side: "sender", from: "Ash" }) {
    const calls = fakeDesk({ "GET /api/tasks/t-run/receipt": found });
    const onClose = vi.fn();
    render(<ReceiptBox taskId="t-run" reader={reader} onClose={onClose} />);
    return { calls, onClose };
  }
  const entries = async () => {
    const part = await screen.findByRole("region", { name: "Prompts" });
    return [...part.querySelectorAll(".entry")].map((entry) => ({
      head: entry.querySelector(".kind")?.textContent,
      by: entry.querySelector(".by .name")?.textContent,
      at: entry.querySelector("time")?.textContent,
      asked: entry.querySelector(".asked")?.textContent ?? null,
      words: entry.querySelector(".words p:last-child")?.textContent ?? null,
    }));
  };

  it("Prompts (unit S30), in order: the two prompts, then each prompt sent and each input in words", async () => {
    open();
    // Mine are by "You" (unit S37).
    expect(await entries()).toEqual([
      {
        head: "Prompt as sent",
        by: "Bob",
        at: when(given.prompts.sent.at, true),
        asked: null,
        words: "It fails one run in ten.",
      },
      {
        head: "Prompt as run",
        by: "You",
        at: when(given.prompts.run?.at ?? "", true),
        asked: null,
        words: "It fails one run in ten. Look at the clock.",
      },
      {
        head: "Answered",
        by: "You",
        at: "12/03/2026 14:01",
        asked: "Which branch should I use?",
        words: "Use main.",
      },
      {
        head: "Said",
        by: "You",
        at: "12/03/2026 14:02",
        asked: null,
        words: "Also the coupon test.",
      },
      {
        head: "Allowed",
        by: "You",
        at: "12/03/2026 14:03",
        asked: null,
        words: "Bash git push",
      },
      {
        head: "Refused",
        by: "You",
        at: "12/03/2026 14:04",
        asked: null,
        words: "Bash rm -rf dist\nWrite x",
      },
      {
        head: "Accepted by hand",
        by: "You",
        at: "12/03/2026 14:04",
        asked: null,
        words: "a merged pull request",
      },
      // A stop gives no words.
      { head: "Stopped", by: "You", at: "12/03/2026 14:05", asked: null, words: null },
    ]);
    // Each person's small face.
    const part = screen.getByRole("region", { name: "Prompts" });
    expect(part.querySelectorAll(".entry .by .face.tiny")).toHaveLength(8);
    // No cut line.
    expect(part.querySelector(".cut")).toBeNull();
    // The numbers beside it: the title and its lines.
    const numbers = screen.getByRole("region", { name: "The numbers" });
    expect(numbers.querySelector(".what")?.textContent).toBe("Fix the flaky checkout test");
    expect(within(numbers).getByRole("img", { name: "Done" })).toBeTruthy();
  });

  it("one entry when the prompt was run as sent; No prompt when it is empty; no inputs, no more", async () => {
    const sentAt = "2026-12-03T13:40:00.000Z";
    const same = receipt({
      prompts: {
        sent: { at: sentAt, by: bob.id, text: "Fix it." },
        run: { at: "2026-12-03T13:51:00.000Z", by: ash.id, text: "Fix it." },
      },
    });
    open(same);
    expect(await entries()).toEqual([
      {
        head: "Prompt, run as sent",
        by: "Bob",
        at: when(sentAt, true),
        asked: null,
        words: "Fix it.",
      },
    ]);
    cleanup();

    open(
      receipt({
        prompts: {
          sent: { at: sentAt, by: bob.id, text: "" },
          run: { at: "2026-12-03T13:51:00.000Z", by: ash.id, text: "" },
        },
      }),
    );
    const [empty] = await entries();
    expect(empty).toMatchObject({ head: "Prompt, run as sent", words: "No prompt" });
    const none = screen.getByText("No prompt");
    expect(none.className).toBe("none");
  });

  it("done by hand (unit S19): what was asked, the prompt as sent alone; the counts in the numbers", async () => {
    open(
      receipt({
        byHand: true,
        agent: "",
        model: null,
        usage: noUsage(),
        costUsd: null,
        summary: "Merged it after the review.",
        prompts: { sent: given.prompts.sent, run: null },
        sentBack: 2,
      }),
    );
    const part = await screen.findByRole("region", { name: "What was asked" });
    expect([...part.querySelectorAll(".entry .kind")].map((kind) => kind.textContent)).toEqual([
      "Prompt as sent",
    ]);
    const numbers = screen.getByRole("region", { name: "The numbers" });
    expect(within(numbers).getByText("Done by hand")).toBeTruthy();
    expect(within(numbers).queryByText("Agent")).toBeNull();
    expect(within(numbers).getByText("Sent back")).toBeTruthy();
  });

  it("each prompt's words in full: a long one shows its first lines and opens with a press (unit S30)", async () => {
    const long = Array.from({ length: 30 }, (_, i) => `Line ${i + 1} of what to change.`).join(
      "\n",
    );
    open(
      receipt({
        inputs: [
          { at: local(14, 1), by: ash.id, kind: "message", text: long, about: null },
          { at: local(14, 2), by: ash.id, kind: "message", text: "Short.", about: null },
        ],
      }),
    );
    const part = await screen.findByRole("region", { name: "Prompts" });
    const [, , first, second] = [...part.querySelectorAll(".entry .words")];
    // The whole text is there; the well shows its first lines until it is pressed.
    expect(first?.querySelector("p")?.textContent).toBe(long);
    expect(first?.tagName).toBe("BUTTON");
    expect(first?.getAttribute("aria-expanded")).toBe("false");
    expect(first?.getAttribute("title")).toBe("Show all of it");
    fireEvent.click(first as HTMLElement);
    expect(first?.getAttribute("aria-expanded")).toBe("true");
    expect(first?.className).toContain("open");
    expect(first?.getAttribute("title")).toBe("Show less");
    fireEvent.click(first as HTMLElement);
    expect(first?.getAttribute("aria-expanded")).toBe("false");
    // A short one is just its words.
    expect(second?.tagName).toBe("DIV");
    expect(second?.textContent).toBe("Short.");
  });

  it("an old receipt with Follow-ups and turns is read and copied without them (unit S30)", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    const old = { ...given, followUps: 6, usage: { ...given.usage, turns: 3 } };
    open(old as typeof given);
    const numbers = await screen.findByRole("region", { name: "The numbers" });
    expect(numbers.textContent).not.toMatch(/Follow-ups|Turns/);
    fireEvent.click(screen.getByRole("button", { name: "Copy as JSON" }));
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const copied = JSON.parse(writeText.mock.calls[0]?.[0] ?? "{}");
    expect(copied).not.toHaveProperty("followUps");
    expect(copied.usage).toEqual({ workMs: 72_000, tokensIn: 48_210, tokensOut: 2_115 });
  });

  it("past 500 inputs, a last dim line says the rest were not kept", async () => {
    open(receipt({ inputsCut: true }));
    const part = await screen.findByRole("region", { name: "Prompts" });
    expect(part.lastElementChild?.textContent).toBe(
      "More than 500 inputs: the rest were not kept.",
    );
    expect(part.lastElementChild?.className).toBe("cut");
  });

  it("closes by Escape, by the shade and by its close button", async () => {
    const { onClose } = open();
    await screen.findByRole("region", { name: "The numbers" });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(document.querySelector(".shade") as HTMLElement);
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it("Copy as JSON copies the receipt's JSON, indented by two spaces, and shows a check for a second", async () => {
    const writeText = vi.fn(async (_text: string) => {});
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    open();
    const copy = screen.getByRole("button", { name: "Copy as JSON" }) as HTMLButtonElement;
    expect(copy.title).toBe("Copy as JSON");
    await screen.findByRole("region", { name: "The numbers" });
    const icon = () => copy.querySelector("svg")?.getAttribute("class") ?? "";
    expect(icon()).toContain("copy");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(copy);
      await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
      const text = writeText.mock.calls[0]?.[0] ?? "";
      expect(text).toBe(JSON.stringify(given, null, 2));
      expect(JSON.parse(text)).toEqual(given);
      await waitFor(() => expect(icon()).toContain("check"));
      act(() => vi.advanceTimersByTime(1000));
      await waitFor(() => expect(icon()).toContain("copy"));
    } finally {
      vi.useRealTimers();
    }
  });

  it("the receiver writes the note in it; what the desk could not give is said", async () => {
    const onSave = vi.fn(async () => {});
    open(given, { side: "receiver", to: "Bob", onSave });
    const field = await screen.findByLabelText("A line for Bob");
    fireEvent.change(field, { target: { value: "Rebuilt first." } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() => expect(onSave).toHaveBeenCalledWith("Rebuilt first."));
    expect((await screen.findByText("Rebuilt first.")).closest(".said")).not.toBeNull();
    cleanup();

    fakeDesk({});
    render(<ReceiptBox taskId="t-gone" reader={null} onClose={() => {}} />);
    expect((await screen.findByRole("alert")).textContent).toContain("nothing for");
    expect(screen.getByRole("button", { name: "Copy as JSON" })).toHaveProperty("disabled", true);
  });
});
