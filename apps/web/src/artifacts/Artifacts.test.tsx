import type { ArtifactFile, Handled } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { bytes } from "../parts/ago.ts";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, fakeDesk, lady, resetDesk, run, task } from "../testing.ts";
import { Artifacts, madeBy, NO_FILES } from "./Artifacts.tsx";

/*
 * Artifacts (unit S31; a file manager's details view in folders, unit S39): every file handed back
 * as an artifact, as the desk gives it, seen on Friday 4 December 2026 at 18:00.
 */

/** A time on the viewer's own clock in December 2026 (or another month). */
const at = (day: number, hour: number, minute = 0, month = 11) =>
  new Date(2026, month, day, hour, minute).toISOString();
const NOW = new Date(2026, 11, 4, 18, 0);

const file = (more: Partial<ArtifactFile> & Pick<ArtifactFile, "id" | "name">): ArtifactFile => ({
  size: 820,
  taskId: `t-${more.id}`,
  title: `The task of ${more.name}`,
  by: bob.id,
  agent: "Claude Code",
  byHand: false,
  at: "2026-12-04T10:00:00.000Z",
  ...more,
});

/**
 * The desk's list: one of my runs (today), one by hand (yesterday), one I sent (Tuesday), one I
 * have not heard of (in November), a picture from last week and an archive from October. Not quite
 * in order: the screen puts the newest first.
 */
const files: ArtifactFile[] = [
  file({
    id: "f-1",
    name: "notes.md",
    size: 820,
    taskId: "t-run",
    title: "Write the notes",
    at: at(4, 10),
  }),
  file({
    id: "f-2",
    name: "sales.csv",
    size: 14_000,
    taskId: "t-hand",
    title: "Count the sales",
    agent: null,
    byHand: true,
    at: at(3, 9),
  }),
  file({
    id: "f-3",
    name: "report.pdf",
    size: 1_400_000,
    taskId: "t-sent",
    title: "Write the report",
    by: null,
    agent: null,
    at: at(1, 8),
  }),
  file({
    id: "f-4",
    name: "Makefile",
    size: null,
    taskId: "t-far",
    title: "Fix the build",
    by: "mo",
    agent: "Codex",
    at: at(20, 7, 0, 10),
  }),
  file({
    id: "f-5",
    name: "trace.png",
    size: 2_048,
    title: "Find the slow call",
    at: at(25, 16, 40, 10),
  }),
  file({
    id: "f-6",
    name: "build.zip",
    size: 3_000_000,
    title: "Pack the build",
    at: at(30, 12, 0, 9),
  }),
];

/** My record of the task I did by hand. */
const byHand: Handled = {
  taskId: "t-hand",
  title: "Count the sales",
  from: bob.id,
  what: "by-hand",
  to: null,
  via: [],
  reason: null,
  summary: "Counted them.",
  artifact: null,
  at: at(3, 9),
};

/** A task I sent Lady Allady, which the desk knows. */
const sent = task({
  id: "t-sent",
  from: ash.id,
  to: lady.id,
  title: "Write the report",
  status: "done",
});

/** A task the desk has not heard of yet: read when pressed. */
const far = task({
  id: "t-far",
  from: lady.id,
  to: bob.id,
  title: "Fix the build",
  status: "done",
});

/** Shows the screen with the desk's answers; my run of "Write the notes" is r-7. */
function show(list: ArtifactFile[] = files, answers: Record<string, unknown> = {}) {
  useDesk.setState({
    state: deskState(ash, { handled: [byHand] }),
    runs: [run({ id: "r-7", taskId: "t-run", title: "Write the notes", state: "done" })],
    tasks: { "t-sent": sent },
  });
  const calls = fakeDesk({ "GET /api/artifacts": list, ...answers });
  shown = render(<Artifacts />);
  return calls;
}

let shown: ReturnType<typeof render> | null = null;

const rows = () => [...document.querySelectorAll<HTMLElement>(".file-rows .file-row")];

/** Leaves the screen and comes back to it, the store as it was. */
function cleanupAndShow() {
  shown?.unmount();
  shown = render(<Artifacts />);
}
const part = (row: HTMLElement | undefined, selector: string) =>
  row?.querySelector(selector)?.textContent;
/** Closes the open box by pressing the shade around it. */
const closeBox = () => fireEvent.click(document.querySelector(".shade") as HTMLElement);
const taskButton = (title: string) =>
  screen.getByRole("button", { name: title }) as HTMLButtonElement;

describe("Artifacts (unit S31; unit S39)", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/artifacts";
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(NOW);
  });
  afterEach(() => vi.useRealTimers());

  /** The folders as shown: each one's name, its head's count, and its rows' files. */
  const folders = () =>
    [...document.querySelectorAll<HTMLElement>(".file-folder")].map((folder) => ({
      name: folder.getAttribute("aria-label"),
      count: folder.querySelector(".queue-head .count")?.textContent,
      files: [...folder.querySelectorAll(".file-row")].map((row) => row.getAttribute("data-file")),
    }));

  it("puts the files in folders, the newest first: Today, Yesterday, Earlier this week, Last week, then each month; the newest file first in each; no empty folder", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    expect(folders()).toEqual([
      { name: "Today", count: "1", files: ["f-1"] },
      { name: "Yesterday", count: "1", files: ["f-2"] },
      { name: "Earlier this week", count: "1", files: ["f-3"] },
      { name: "Last week", count: "1", files: ["f-5"] },
      { name: "November 2026", count: "1", files: ["f-4"] },
      { name: "October 2026", count: "1", files: ["f-6"] },
    ]);
    // Each folder's head is a section's head: the chevron, the name, the count; all open at first.
    const heads = screen.getAllByRole("button", { expanded: true });
    expect(heads.map((head) => head.textContent)).toEqual([
      "Today1",
      "Yesterday1",
      "Earlier this week1",
      "Last week1",
      "November 20261",
      "October 20261",
    ]);
    expect(heads[0]?.querySelector("svg")?.getAttribute("class")).toContain("chevron");
    expect(heads[0]?.closest("h3")?.className).toBe("queue-fold");
  });

  it("says of each file its type, name, Spot, kind, size, who made it and when it was handed back", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    expect(rows().map((row) => part(row, ".file-name .name"))).toEqual([
      "notes.md",
      "sales.csv",
      "report.pdf",
      "trace.png",
      "Makefile",
      "build.zip",
    ]);
    // The type's icon, tinted by its type; another file's is dim, with no hue of its own.
    const icons = rows().map((row) => row.querySelector(".file-name svg"));
    expect(icons.map((icon) => icon?.getAttribute("class"))).toEqual([
      "i type text file-text",
      "i type table file-table",
      "i type text file-text",
      "i type picture file-picture",
      "i type other file-other",
      "i type other file-other",
    ]);
    expect(icons.map((icon) => icon?.getAttribute("style") ?? null)).toEqual([
      "--hue: 262;",
      "--hue: 150;",
      "--hue: 262;",
      "--hue: 310;",
      null,
      null,
    ]);
    expect(rows().map((row) => part(row, ".file-task"))).toEqual([
      "Write the notes",
      "Count the sales",
      "Write the report",
      "Find the slow call",
      "Fix the build",
      "Pack the build",
    ]);
    expect(rows().map((row) => part(row, ".kind"))).toEqual([
      "Markdown text",
      "CSV table",
      "PDF document",
      "PNG image",
      "File",
      "ZIP file",
    ]);
    expect(rows().map((row) => part(row, ".size"))).toEqual([
      "820 B",
      "14 KB",
      "1.4 MB",
      "2 KB",
      "-",
      "3 MB",
    ]);
    expect(rows().map((row) => part(row, ".maker .name"))).toEqual([
      "Bob, with Claude Code",
      "Bob",
      "Someone",
      "Bob, with Claude Code",
      "Someone, with Codex",
      "Bob, with Claude Code",
    ]);
    // The time of day in Today and Yesterday, else the day; the whole of it in the title.
    expect(rows().map((row) => part(row, "time.when"))).toEqual([
      "10:00",
      "09:00",
      "12/01",
      "11/25",
      "11/20",
      "10/30",
    ]);
    const first = rows()[0];
    expect(first?.querySelector("time")?.getAttribute("dateTime")).toBe(at(4, 10));
    expect(first?.querySelector("time")?.getAttribute("title")).toBe(
      "Handed back 12/04/2026 10:00",
    );
    // The face of the one who made it; a blank face when nobody is known.
    const third = rows()[2];
    expect(first?.querySelector(".maker .face.tiny")?.getAttribute("style")).toContain("lilac");
    expect(third?.querySelector(".maker .face.tiny")?.getAttribute("style")).toBeNull();
    expect(first?.querySelector(".maker")?.getAttribute("title")).toBe("Bob, with Claude Code");
    // The Spot's whole title in its title, for when the column cuts it short.
    expect(first?.querySelector(".file-task")?.getAttribute("title")).toBe(
      "Open the Spot: Write the notes",
    );
  });

  it("has its name and the count of files in its bar, no words under them, and the columns' names at the listing's head", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Artifacts");
    // Its bar has the title and the count only (unit S37): nothing in the words' place.
    expect(screen.queryByText("Every file handed back, newest first.")).toBeNull();
    expect(document.querySelector(".topbar p")).toBeNull();
    const pill = document.querySelector(".topbar .pill") as HTMLElement;
    expect(pill.textContent).toBe("6");
    expect(pill.getAttribute("title")).toBe("6 files");
    const head = document.querySelector(".files-head") as HTMLElement;
    expect(head.getAttribute("aria-hidden")).toBe("true");
    expect([...head.children].map((cell) => cell.textContent)).toEqual([
      "Name",
      "Spot",
      "Kind",
      "Size",
      "From",
      "Handed back",
    ]);
    // One panel: the head, then the folders.
    const listing = screen.getByRole("region", { name: "Files" });
    expect(listing.firstElementChild).toBe(head);
  });

  it("folds a folder by its head and opens it again; folded, it stays so while the app is open", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    const today = () => screen.getByRole("button", { name: /^Today/ });
    expect(today().getAttribute("title")).toBe("Fold Today");
    fireEvent.click(today());
    expect(today().getAttribute("aria-expanded")).toBe("false");
    expect(today().getAttribute("title")).toBe("Unfold Today");
    // Its rows are gone, its count stays; the others are open.
    const folder = screen.getByRole("region", { name: "Today" });
    expect(folder.className).toContain("shut");
    expect(within(folder).queryByRole("link")).toBeNull();
    expect(folders()[0]).toEqual({ name: "Today", count: "1", files: [] });
    expect(rows()).toHaveLength(5);
    expect(useDesk.getState().filesFolded).toEqual(["today"]);

    // Away and back: still folded.
    cleanupAndShow();
    await waitFor(() => expect(rows()).toHaveLength(5));
    expect(today().getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(today());
    expect(today().getAttribute("aria-expanded")).toBe("true");
    expect(rows()).toHaveLength(6);
    expect(useDesk.getState().filesFolded).toEqual([]);
  });

  it("opens a file and its Spot by two presses of their own: the name and the title", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    const row = rows()[0] as HTMLElement;
    const name = row.querySelector("a.file-name");
    const spot = row.querySelector("button.file-task");
    expect(name).not.toBeNull();
    expect(spot).not.toBeNull();
    expect(name?.contains(spot as Node)).toBe(false);
    expect(spot?.contains(name as Node)).toBe(false);
  });

  it("opens a file by its name in a new tab, through the desk", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    const link = rows()[0]?.querySelector("a.file-name") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/api/files/f-1");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("title")).toBe("Open notes.md");
  });

  it("a task of mine opens my run of it", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    const button = taskButton("Write the notes");
    expect(button.getAttribute("title")).toBe("Open the Spot: Write the notes");
    fireEvent.click(button);
    await waitFor(() => expect(window.location.hash).toBe("#/run/r-7"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a task I did by hand opens my record of it", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    fireEvent.click(taskButton("Count the sales"));
    const box = await screen.findByRole("dialog", { name: "Count the sales" });
    expect(box.className).toContain("handled");
    expect(window.location.hash).toBe("#/artifacts");
    closeBox();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("any other task opens its box: the one the desk knows, else read from the desk", async () => {
    const calls = show(files, { "GET /api/tasks/t-far": far });
    await waitFor(() => expect(rows()).toHaveLength(6));
    fireEvent.click(taskButton("Write the report"));
    const mine = await screen.findByRole("dialog", { name: "Write the report" });
    expect(mine.className).toContain("look");
    expect(calls.some((call) => call.path === "/api/tasks/t-sent")).toBe(false);
    closeBox();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    fireEvent.click(taskButton("Fix the build"));
    const read = await screen.findByRole("dialog", { name: "Fix the build" });
    expect(read.className).toContain("look");
    expect(calls).toContainEqual({ method: "GET", path: "/api/tasks/t-far", body: undefined });
  });

  it("says why when a task cannot be read", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(6));
    fireEvent.click(taskButton("Fix the build"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("nothing for"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says so when there are no files yet, with no count and no folder", async () => {
    show([]);
    await waitFor(() => expect(screen.getByText(NO_FILES)).toBeTruthy());
    expect(NO_FILES).toBe("No files yet. A file handed back as an artifact shows here.");
    expect(document.querySelector(".file-rows")).toBeNull();
    expect(document.querySelector(".file-folder")).toBeNull();
    expect(document.querySelector(".topbar .pill")).toBeNull();
  });

  it("says why when the desk cannot list them", async () => {
    useDesk.setState({ state: deskState(ash) });
    fakeDesk({});
    render(<Artifacts />);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("nothing for"));
    expect(screen.queryByText(NO_FILES)).toBeNull();
  });

  it("reads the list again when a task or a run changes", async () => {
    const calls = show([]);
    const reads = () => calls.filter((call) => call.path === "/api/artifacts").length;
    await waitFor(() => expect(reads()).toBe(1));
    act(() => useDesk.getState().putTask(task({ id: "t-new", title: "Something new" })));
    await waitFor(() => expect(reads()).toBe(2));
    act(() => useDesk.getState().putRun(run({ id: "r-8", taskId: "t-new" })));
    await waitFor(() => expect(reads()).toBe(3));
  });
});

describe("Artifacts' words (unit S31)", () => {
  it("bytes: a file's size in B, KB, MB and GB, nothing when not known", () => {
    expect(bytes(0)).toBe("0 B");
    expect(bytes(820)).toBe("820 B");
    expect(bytes(999)).toBe("999 B");
    expect(bytes(1000)).toBe("1 KB");
    expect(bytes(1450)).toBe("1.5 KB");
    expect(bytes(14_000)).toBe("14 KB");
    expect(bytes(999_000)).toBe("999 KB");
    expect(bytes(1_400_000)).toBe("1.4 MB");
    expect(bytes(2_500_000_000)).toBe("2.5 GB");
    expect(bytes(null)).toBe("");
    expect(bytes(-1)).toBe("");
  });

  it("madeBy: the person with the agent, the person alone by hand, Someone when nobody is known", () => {
    expect(madeBy({ agent: "Claude Code", byHand: false }, bob)).toBe("Bob, with Claude Code");
    expect(madeBy({ agent: null, byHand: true }, bob)).toBe("Bob");
    expect(madeBy({ agent: "Claude Code", byHand: true }, bob)).toBe("Bob");
    expect(madeBy({ agent: null, byHand: false }, bob)).toBe("Bob");
    expect(madeBy({ agent: null, byHand: false }, null)).toBe("Someone");
    expect(madeBy({ agent: "Codex", byHand: false }, null)).toBe("Someone, with Codex");
  });
});
