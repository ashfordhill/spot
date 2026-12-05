import type { Task } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Inbox } from "../inbox/Inbox.tsx";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, lady, resetDesk, task } from "../testing.ts";
import { Sent } from "./Sent.tsx";

/*
 * Bins give back (unit S36): each row of Out's bin ("Withdrawn") and of In's ("Removed") has
 * Restore at its right end, beside the row's own press; one press puts the Spot back where it was,
 * the row leaves, the box stays open, the count goes down. The box of a Spot opened from a row has
 * the same Restore. When the hub cannot be reached, the box says so and nothing moves.
 */

const ON = "2026-12-04T10:00:00.000Z";
const LATER = "2026-12-04T11:30:00.000Z";

/** A Spot that went in the bin at `at`, after `before` (sent, or sent back to me). */
const binned = (title: string, at: string, more: Partial<Task> = {}, before: Task["events"] = []) =>
  task({
    from: ash.id,
    to: bob.id,
    title,
    status: "withdrawn",
    updatedAt: at,
    events: [
      { at: "2026-12-04T09:00:00.000Z", by: ash.id, kind: "sent", text: "" },
      ...before,
      { at, by: ash.id, kind: "withdrawn", text: "" },
    ],
    ...more,
  });

/** One of my own, removed at `at`. */
const removed = (title: string, at: string) =>
  binned(title, at, { to: ash.id, done: { text: "", proofs: [] } });

/** As the desk answers a restore: back to `status`, a restored event at the end. */
const restoredAs = (one: Task, status: Task["status"]): Task => ({
  ...one,
  status,
  updatedAt: "2026-12-04T12:00:00.000Z",
  events: [
    ...one.events,
    { at: "2026-12-04T12:00:00.000Z", by: ash.id, kind: "restored", text: "" },
  ],
});

const tell = (...tasks: Task[]) =>
  act(() => {
    for (const one of tasks) useDesk.getState().putTask(one);
  });

const binButton = () => screen.getByRole("button", { name: /^The bin: / }) as HTMLButtonElement;
const box = (name: string) => screen.getByRole("dialog", { name });
const rowTitles = (where: HTMLElement) =>
  within(where)
    .queryAllByRole("listitem")
    .map((row) => row.querySelector(".title")?.textContent);

/** The desk cannot reach the hub: every move answers 502, as the desk says it. */
function hubAway() {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${String(input)}`);
      return Response.json(
        { error: "The hub at http://127.0.0.1:4500 cannot be reached." },
        { status: 502 },
      );
    }),
  );
  return calls;
}

beforeEach(() => {
  resetDesk(ash);
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the bin on Out (unit S36)", () => {
  const sentBack = () =>
    binned("Audit the bucket rules", ON, {}, [
      { at: "2026-12-04T09:30:00.000Z", by: bob.id, kind: "rejected", text: "Which bucket?" },
    ]);

  it("each row is two buttons side by side, the row's press and Restore; Restore says where it goes", () => {
    tell(sentBack(), binned("Move the cron jobs", LATER, { to: lady.id }));
    render(<Sent />);
    fireEvent.click(binButton());
    const rows = within(box("Withdrawn")).getAllByRole("listitem");
    for (const row of rows) {
      const [press, restore] = within(row).getAllByRole("button");
      expect(within(row).getAllByRole("button")).toHaveLength(2);
      // Side by side, never one inside the other.
      expect(press?.parentElement).toBe(row);
      expect(restore?.parentElement).toBe(row);
      expect(press?.contains(restore as Node)).toBe(false);
      // The icon alone, at the right end.
      expect(row.lastElementChild).toBe(restore);
      expect(restore?.textContent).toBe("");
      expect(restore?.querySelector("svg.restore")).not.toBeNull();
      expect(restore?.title).toBe(restore?.getAttribute("aria-label"));
    }
    expect(rows.map((row) => row.querySelector(".restore")?.getAttribute("title"))).toEqual([
      "Restore: sends it to Lady Allady again",
      "Restore: back to your In, to change and send again",
    ]);
  });

  it("one press restores, asking nothing: the row leaves, the box stays open, the count goes down", async () => {
    const one = binned("Rewrite the importer", ON);
    const two = binned("Move the cron jobs", LATER);
    const calls = fakeDesk({
      [`POST /api/tasks/${one.id}/restore`]: restoredAs(one, "waiting"),
    });
    tell(one, two);
    render(<Sent />);
    expect(binButton().title).toBe("The bin: 2 withdrawn Spots");
    fireEvent.click(binButton());
    const withdrawn = box("Withdrawn");
    fireEvent.click(
      within(withdrawn).getAllByRole("button", {
        name: "Restore: sends it to Bob again",
      })[1] as HTMLElement,
    );
    await waitFor(() => expect(rowTitles(withdrawn)).toEqual(["Move the cron jobs"]));
    expect(calls).toEqual([
      { method: "POST", path: `/api/tasks/${one.id}/restore`, body: undefined },
    ]);
    // Nothing was asked; the box is still open.
    expect(screen.queryByText(/Restore this Spot\?/)).toBeNull();
    expect(box("Withdrawn")).toBe(withdrawn);
    expect(binButton().title).toBe("The bin: 1 withdrawn Spot");
    expect(binButton().querySelector(".count")?.textContent).toBe("1");
    // Back in Out's Waiting, with Bob.
    const waiting = screen.getByRole("region", { name: "Waiting" });
    expect(within(waiting).getByRole("button", { name: "Rewrite the importer" })).toBeTruthy();
  });

  it("one that had been sent back to me goes back to my In, under Sent back to you", async () => {
    const back = sentBack();
    fakeDesk({ [`POST /api/tasks/${back.id}/restore`]: restoredAs(back, "rejected") });
    tell(back);
    render(
      <>
        <Sent />
        <Inbox />
      </>,
    );
    fireEvent.click(screen.getByRole("button", { name: /withdrawn Spot/ }));
    fireEvent.click(
      screen.getByRole("button", { name: "Restore: back to your In, to change and send again" }),
    );
    const group = await screen.findByRole("region", { name: "Sent back to you" });
    expect(within(group).getByRole("button", { name: /Audit the bucket rules/ })).toBeTruthy();
    expect(within(box("Withdrawn")).getByText("Nothing withdrawn.")).toBeTruthy();
  });

  it("when the hub cannot be reached, says so and nothing moves", async () => {
    const one = binned("Rewrite the importer", ON);
    tell(one);
    render(<Sent />);
    const calls = hubAway();
    fireEvent.click(binButton());
    const withdrawn = box("Withdrawn");
    fireEvent.click(
      within(withdrawn).getByRole("button", { name: "Restore: sends it to Bob again" }),
    );
    const slip = await within(withdrawn).findByRole("alert");
    expect(slip.textContent).toBe("The hub at http://127.0.0.1:4500 cannot be reached.");
    expect(calls).toEqual([`POST /api/tasks/${one.id}/restore`]);
    expect(rowTitles(withdrawn)).toEqual(["Rewrite the importer"]);
    expect(binButton().title).toBe("The bin: 1 withdrawn Spot");
    expect(useDesk.getState().tasks[one.id]?.status).toBe("withdrawn");
    // The button can be pressed again.
    expect(
      (
        within(withdrawn).getByRole("button", {
          name: "Restore: sends it to Bob again",
        }) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("pressing a row opens the Spot to read, with the same Restore among its buttons", async () => {
    const one = binned("Rewrite the importer", ON);
    fakeDesk({ [`POST /api/tasks/${one.id}/restore`]: restoredAs(one, "waiting") });
    tell(one);
    render(<Sent />);
    fireEvent.click(binButton());
    fireEvent.click(within(box("Withdrawn")).getAllByRole("button")[1] as HTMLElement);
    const look = box("Rewrite the importer");
    expect(look.className).toContain("look");
    const restore = within(look).getByRole("button", { name: "Restore: sends it to Bob again" });
    expect(restore.title).toBe("Restore: sends it to Bob again");
    expect(restore.querySelector("svg.restore")).not.toBeNull();
    expect(within(look).queryByRole("button", { name: "Withdraw" })).toBeNull();
    fireEvent.click(restore);
    // Restored: its box closes; the bin is still open, empty now.
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Rewrite the importer" })).toBeNull(),
    );
    expect(within(box("Withdrawn")).getByText("Nothing withdrawn.")).toBeTruthy();
  });

  it("the opened box says so too when the hub cannot be reached, and stays", async () => {
    const one = binned("Rewrite the importer", ON);
    tell(one);
    render(<Sent />);
    fireEvent.click(binButton());
    fireEvent.click(within(box("Withdrawn")).getAllByRole("button")[1] as HTMLElement);
    hubAway();
    const look = box("Rewrite the importer");
    fireEvent.click(within(look).getByRole("button", { name: "Restore: sends it to Bob again" }));
    expect((await within(look).findByRole("alert")).textContent).toMatch(/cannot be reached/);
    expect(box("Rewrite the importer")).toBe(look);
  });
});

describe("the bin on In, for a Spot of my own that I removed (unit S36)", () => {
  it("is on In's bar after the title and the count, drawn as Out's", () => {
    tell(
      task({ title: "Waiting for me" }),
      removed("Tidy the notes", ON),
      removed("Water the plants", LATER),
    );
    render(<Inbox />);
    const title = screen.getByRole("heading", { name: "In", level: 1 });
    const count = title.nextElementSibling as HTMLElement;
    expect(count.className).toBe("pill");
    const bin = count.nextElementSibling as HTMLButtonElement;
    expect(bin).toBe(binButton());
    expect(bin.className).toBe("bin press");
    expect(bin.title).toBe("The bin: 2 removed Spots");
    expect(bin.getAttribute("aria-label")).toBe("The bin: 2 removed Spots");
    expect(bin.querySelector(".count")?.textContent).toBe("2");
    // Removed Spots are in no group of New.
    expect(screen.queryByRole("button", { name: /Tidy the notes/ })).toBeNull();
  });

  it('opens "Removed": each title and when it was removed, newest first; "Nothing removed." when empty', () => {
    tell(removed("Tidy the notes", ON), removed("Water the plants", LATER));
    // Not mine to remove, or sent to someone: not here.
    tell(binned("Sent away", ON), binned("Bob's own", ON, { from: bob.id, to: bob.id }));
    render(<Inbox />);
    fireEvent.click(binButton());
    const list = box("Removed");
    expect(within(list).getByRole("heading", { name: "Removed" })).toBeTruthy();
    expect(rowTitles(list)).toEqual(["Water the plants", "Tidy the notes"]);
    const first = within(list).getAllByRole("listitem")[0] as HTMLElement;
    // No face: it is mine.
    expect(first.querySelector(".who")).toBeNull();
    const time = first.querySelector("time") as HTMLTimeElement;
    expect(time.dateTime).toBe(LATER);
    expect(time.title).toMatch(/^Removed /);
    expect(first.querySelector(".restore")?.getAttribute("title")).toBe("Restore: back to your In");
  });

  it("empty, it has no count and says so", () => {
    render(<Inbox />);
    expect(binButton().title).toBe("The bin: 0 removed Spots");
    expect(binButton().querySelector(".count")).toBeNull();
    fireEvent.click(binButton());
    expect(within(box("Removed")).getByText("Nothing removed.")).toBeTruthy();
    expect(within(box("Removed")).queryByRole("listitem")).toBeNull();
  });

  it("Restore puts it back in New, under Sent to you; the row leaves and the count goes down", async () => {
    const one = removed("Tidy the notes", ON);
    fakeDesk({ [`POST /api/tasks/${one.id}/restore`]: restoredAs(one, "waiting") });
    tell(one, removed("Water the plants", LATER));
    render(<Inbox />);
    fireEvent.click(binButton());
    const list = box("Removed");
    const restore = within(list).getAllByRole("button", { name: "Restore: back to your In" });
    fireEvent.click(restore[1] as HTMLElement);
    const group = await screen.findByRole("region", { name: "Sent to you" });
    expect(within(group).getByRole("button", { name: /Tidy the notes/ })).toBeTruthy();
    expect(rowTitles(list)).toEqual(["Water the plants"]);
    expect(binButton().title).toBe("The bin: 1 removed Spot");
    expect(box("Removed")).toBe(list);
  });

  it("a row opens the Spot to read, from You, with Restore; nothing moves when the hub cannot be reached", async () => {
    const one = removed("Tidy the notes", ON);
    tell(one);
    render(<Inbox />);
    fireEvent.click(binButton());
    fireEvent.click(within(box("Removed")).getAllByRole("button")[1] as HTMLElement);
    const look = box("Tidy the notes");
    expect(look.className).toContain("look");
    expect(look.querySelector(".whom .from")?.textContent).toBe("from");
    expect(look.querySelector(".whom .name")?.textContent).toBe("You");
    hubAway();
    fireEvent.click(within(look).getByRole("button", { name: "Restore: back to your In" }));
    expect((await within(look).findByRole("alert")).textContent).toMatch(/cannot be reached/);
    expect(binButton().title).toBe("The bin: 1 removed Spot");
    expect(screen.queryByRole("region", { name: "Sent to you" })).toBeNull();
  });
});
