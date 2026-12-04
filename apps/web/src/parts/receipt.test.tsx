import { noUsage } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { dayAndTime, duration, thousands } from "./ago.ts";
import { type Bill, costOf, Receipt, receiptLines } from "./Receipt.tsx";
import { runStamp, Stamp, type StampKind, taskStamp, useLanding } from "./Stamp.tsx";

/* The receipt (its lines, formats and note) and the stamp (when it shows, when it lands). */

/** A time of the viewer's own day, so the test reads the same in every time zone. */
const local = (hours: number, minutes: number, seconds = 0) =>
  new Date(2026, 11, 3, hours, minutes, seconds).toISOString();

const full: Bill = {
  title: "Write the release notes for 3.1",
  startedAt: local(13, 51),
  endedAt: local(14, 5),
  agent: "Claude Code",
  model: "haiku",
  usage: { workMs: 72_000, turns: 3, tokensIn: 48_210, tokensOut: 2_115 },
  proofs: [
    { kind: "file", value: "file-1", ok: true, name: "release-notes.md" },
    { kind: "pr-open", value: "", ok: false },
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

  it("says the day and time in the viewer's own time", () => {
    expect(dayAndTime(local(14, 5))).toBe("3 Dec 2026, 14:05");
    expect(dayAndTime(new Date(2027, 0, 9, 7, 3).toISOString())).toBe("9 Jan 2027, 07:03");
    expect(dayAndTime("not a time")).toBe("");
  });

  it("says the cost to the cent, or - when the agent gives none", () => {
    expect(costOf(0.06)).toBe("$0.06");
    expect(costOf(0)).toBe("$0.00");
    expect(costOf(0.0034)).toBe("<$0.01");
    expect(costOf(null)).toBe("-");
  });
});

describe("the receipt", () => {
  it("for a full result: the title, the end, each line, the proofs, the files, the cost", () => {
    render(<Receipt bill={full} />);
    const receipt = screen.getByRole("region", { name: "Receipt" });
    // The title as plain words: the screen it stands in has it as its heading already.
    expect(within(receipt).queryByRole("heading")).toBeNull();
    expect(receipt.querySelector(".what")?.textContent).toBe("Write the release notes for 3.1");
    expect(receipt.querySelector(".when")?.textContent).toBe("3 Dec 2026, 14:05");
    expect(read(receipt)).toEqual([
      ["Agent", "Claude Code"],
      ["Model", "haiku"],
      ["Worked", "1 min 12 s"],
      ["Start to end", "14 min"],
      ["Turns", "3"],
      ["Tokens in", "48,210"],
      ["Tokens out", "2,115"],
      ["pull request open", ""],
      ["file", ""],
      ["release-notes.md"],
      ["Cost", "$0.06"],
    ]);
    // A check when the proof held, a cross when it did not: in the chips' order.
    expect(within(receipt).getByRole("img", { name: "file: held" })).toBeTruthy();
    expect(
      within(receipt).getByRole("img", { name: "pull request open: did not hold" }),
    ).toBeTruthy();
    // A file handed back opens as the paperclip did.
    const file = within(receipt).getByRole("link", { name: "release-notes.md" });
    expect(file.getAttribute("href")).toBe("/api/files/file-1");
    expect(file.getAttribute("target")).toBe("_blank");
    expect(receipt.querySelectorAll(".rule")).toHaveLength(3);
    // No stamp unless one is given.
    expect(within(receipt).queryByRole("img", { name: "Done" })).toBeNull();
  });

  it("says - for tokens and cost the agent did not give, and leaves out a model not known", () => {
    const lines = receiptLines({
      ...full,
      model: null,
      usage: { workMs: 45_000, turns: 1, tokensIn: null, tokensOut: null },
      costUsd: null,
    });
    expect(lines).toEqual([
      { label: "Agent", value: "Claude Code" },
      { label: "Worked", value: "45 s" },
      { label: "Start to end", value: "14 min" },
      { label: "Turns", value: "1" },
      { label: "Tokens in", value: "-" },
      { label: "Tokens out", value: "-" },
    ]);
    render(<Receipt bill={{ ...full, proofs: [], costUsd: null }} />);
    const receipt = screen.getByRole("region", { name: "Receipt" });
    expect(read(receipt).at(-1)).toEqual(["Cost", "-"]);
    // No proofs, no files: their block is left out, with its rule.
    expect(receipt.querySelectorAll(".rule")).toHaveLength(2);
    expect(within(receipt).queryByRole("link")).toBeNull();
  });

  it("for a result kept before Spot measured: - for the agent, worked, turns and tokens", () => {
    expect(receiptLines({ ...full, agent: "", model: "opus", usage: noUsage() })).toEqual([
      { label: "Agent", value: "-" },
      { label: "Model", value: "opus" },
      { label: "Worked", value: "-" },
      { label: "Start to end", value: "14 min" },
      { label: "Turns", value: "-" },
      { label: "Tokens in", value: "-" },
      { label: "Tokens out", value: "-" },
    ]);
    // A file handed back before files had names in their proofs.
    render(<Receipt bill={{ ...full, proofs: [{ kind: "file", value: "f-9", ok: true }] }} />);
    expect(screen.getByRole("link", { name: "a file" }).getAttribute("href")).toBe(
      "/api/files/f-9",
    );
  });

  it("has the DONE stamp beside the cost when it is given one", () => {
    render(<Receipt bill={full} stamp={{ lands: false }} />);
    const stamp = screen.getByRole("img", { name: "Done" });
    expect(stamp.closest(".total")).not.toBeNull();
    expect(stamp.className).toBe("stamp large");
  });
});

describe("the receipt's note", () => {
  it("the receiver, with no note: a field for the sender, saved with Enter", async () => {
    const onSave = vi.fn(async () => {});
    render(<Receipt bill={full} note={{ side: "receiver", to: "Mo", note: "", onSave }} />);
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
        <Receipt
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
      throw new Error("A note is written once the run has ended: it is running.");
    });
    render(<Receipt bill={full} note={{ side: "receiver", to: "Mo", note: "", onSave }} />);
    const field = screen.getByLabelText("A line for Mo") as HTMLInputElement;
    fireEvent.change(field, { target: { value: "Too soon." } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect((await screen.findByRole("alert")).textContent).toContain("once the run has ended");
    expect(field.value).toBe("Too soon.");
  });

  it("the sender: the note under the words from <receiver>; nothing when there is none", () => {
    const { rerender } = render(
      <Receipt
        bill={full}
        note={{ side: "sender", from: "Ash", note: "Notes are in the file." }}
      />,
    );
    const receipt = screen.getByRole("region", { name: "Receipt" });
    expect(receipt.querySelector(".by")?.textContent).toBe("from Ash");
    expect(receipt.querySelector(".said")?.textContent).toBe("Notes are in the file.");
    expect(within(receipt).queryByRole("textbox")).toBeNull();
    expect(within(receipt).queryByRole("button")).toBeNull();

    rerender(<Receipt bill={full} note={{ side: "sender", from: "Ash", note: "" }} />);
    expect(receipt.querySelector(".by")).toBeNull();
    expect(receipt.querySelector(".said")).toBeNull();
  });
});

describe("the stamp", () => {
  it("shows DONE on a done run or task, NOT DONE while a run waits for a proof, else nothing", () => {
    const states = [
      "running",
      "needs-input",
      "needs-permission",
      "needs-proof",
      "done",
      "failed",
      "stopped",
    ] as const;
    expect(states.map((state) => runStamp({ state }))).toEqual([
      null,
      null,
      null,
      "not-done",
      "done",
      null,
      null,
    ]);
    expect(taskStamp({ status: "done", needs: null })).toBe("done");
    expect(taskStamp({ status: "running", needs: "proof" })).toBe("not-done");
    for (const needs of [null, "input", "permission"] as const) {
      expect(taskStamp({ status: "running", needs })).toBeNull();
    }
    for (const status of ["waiting", "rejected", "withdrawn", "failed", "stopped"] as const) {
      expect(taskStamp({ status, needs: null })).toBeNull();
    }
  });

  it("is DONE in mint or NOT DONE in red, large or small", () => {
    const { rerender } = render(<Stamp kind="done" />);
    expect(screen.getByRole("img", { name: "Done" }).className).toBe("stamp large");
    rerender(<Stamp kind="not-done" size="small" />);
    const stamp = screen.getByRole("img", { name: "Not done" });
    expect(stamp.className).toBe("stamp small not");
    expect(stamp.textContent).toBe("Not done");
  });

  /** A screen that shows one task's stamp, as its state changes. */
  function Screen({ kind }: { kind: StampKind | null }) {
    const landing = useLanding();
    const lands = landing.lands("t-1", kind);
    return kind ? (
      <Stamp kind={kind} lands={lands} onLanded={() => landing.landed("t-1", kind)} />
    ) : null;
  }

  it("lands when it comes while the screen is open, not when it was there as it opened", () => {
    const opened = render(<Screen kind="done" />);
    expect(screen.getByRole("img", { name: "Done" }).classList.contains("lands")).toBe(false);
    opened.unmount();

    const { rerender } = render(<Screen kind={null} />);
    rerender(<Screen kind="not-done" />);
    expect(screen.getByRole("img", { name: "Not done" }).classList.contains("lands")).toBe(true);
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
