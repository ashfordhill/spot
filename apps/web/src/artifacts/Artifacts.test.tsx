import type { ArtifactFile, Handled } from "@spot/core";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { bytes } from "../parts/ago.ts";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, fakeDesk, lady, resetDesk, run, task } from "../testing.ts";
import { Artifacts, madeBy, NO_FILES, typeMark } from "./Artifacts.tsx";

/* Artifacts (unit S31): every file handed back as an artifact, newest first, as the desk gives it. */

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

/** The desk's list, newest first: one of my runs, one by hand, one I sent, one I have not heard of. */
const files: ArtifactFile[] = [
  file({ id: "f-1", name: "notes.md", size: 820, taskId: "t-run", title: "Write the notes" }),
  file({
    id: "f-2",
    name: "sales.csv",
    size: 14_000,
    taskId: "t-hand",
    title: "Count the sales",
    agent: null,
    byHand: true,
    at: "2026-12-04T09:00:00.000Z",
  }),
  file({
    id: "f-3",
    name: "report.pdf",
    size: 1_400_000,
    taskId: "t-sent",
    title: "Write the report",
    by: null,
    agent: null,
    at: "2026-12-04T08:00:00.000Z",
  }),
  file({
    id: "f-4",
    name: "Makefile",
    size: null,
    taskId: "t-far",
    title: "Fix the build",
    by: "mo",
    agent: "Codex",
    at: "2026-12-04T07:00:00.000Z",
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
  at: "2026-12-04T09:00:00.000Z",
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
  render(<Artifacts />);
  return calls;
}

const rows = () => [...document.querySelectorAll<HTMLElement>(".file-rows .file-row")];
const part = (row: HTMLElement | undefined, selector: string) =>
  row?.querySelector(selector)?.textContent;
/** Closes the open box by pressing the shade around it. */
const closeBox = () => fireEvent.click(document.querySelector(".shade") as HTMLElement);
const taskButton = (title: string) =>
  screen.getByRole("button", { name: title }) as HTMLButtonElement;

describe("Artifacts (unit S31)", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/artifacts";
  });

  it("lists each file in the order the desk gives it: the type, the name, the size, the task, who made it, when", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(rows().map((row) => row.getAttribute("data-file"))).toEqual([
      "f-1",
      "f-2",
      "f-3",
      "f-4",
    ]);
    expect(rows().map((row) => part(row, ".file-name .ext"))).toEqual(["MD", "CSV", "PDF", "FILE"]);
    expect(rows().map((row) => part(row, ".file-name .name"))).toEqual([
      "notes.md",
      "sales.csv",
      "report.pdf",
      "Makefile",
    ]);
    expect(rows().map((row) => part(row, ".size"))).toEqual(["820 B", "14 KB", "1.4 MB", ""]);
    expect(rows().map((row) => part(row, ".file-task"))).toEqual([
      "Write the notes",
      "Count the sales",
      "Write the report",
      "Fix the build",
    ]);
    expect(rows().map((row) => part(row, ".maker .name"))).toEqual([
      "Bob, with Claude Code",
      "Bob",
      "Someone",
      "Someone, with Codex",
    ]);
    expect(rows().map((row) => row.querySelector("time")?.getAttribute("dateTime"))).toEqual(
      files.map((one) => one.at),
    );
    // The face of the one who made it; a blank face when nobody is known.
    const [first, , third] = rows();
    expect(first?.querySelector(".maker .face.tiny")?.getAttribute("style")).toContain("lilac");
    expect(third?.querySelector(".maker .face.tiny")?.getAttribute("style")).toBeNull();
    expect(first?.querySelector(".maker")?.getAttribute("title")).toBe("Bob, with Claude Code");
  });

  it("has its name and the count of files in its bar, no words under them, and the heads of the columns", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(4));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Artifacts");
    // Its bar has the title and the count only (unit S37): nothing in the words' place.
    expect(screen.queryByText("Every file handed back, newest first.")).toBeNull();
    expect(document.querySelector(".topbar p")).toBeNull();
    const pill = document.querySelector(".topbar .pill") as HTMLElement;
    expect(pill.textContent).toBe("4");
    expect(pill.getAttribute("title")).toBe("4 files");
    const head = document.querySelector(".files-head") as HTMLElement;
    expect(head.getAttribute("aria-hidden")).toBe("true");
    expect([...head.children].map((cell) => cell.textContent)).toEqual([
      "File",
      "Size",
      "Spot",
      "Made by",
      "When",
    ]);
    expect(screen.getByRole("region", { name: "Files" })).toBeTruthy();
  });

  it("opens a file by its name in a new tab, through the desk", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(4));
    const link = rows()[0]?.querySelector("a.file-name") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/api/files/f-1");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.getAttribute("title")).toBe("Open notes.md");
  });

  it("a task of mine opens my run of it", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(4));
    const button = taskButton("Write the notes");
    expect(button.getAttribute("title")).toBe("Open the Spot: Write the notes");
    fireEvent.click(button);
    await waitFor(() => expect(window.location.hash).toBe("#/run/r-7"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("a task I did by hand opens my record of it", async () => {
    show();
    await waitFor(() => expect(rows()).toHaveLength(4));
    fireEvent.click(taskButton("Count the sales"));
    const box = await screen.findByRole("dialog", { name: "Count the sales" });
    expect(box.className).toContain("handled");
    expect(window.location.hash).toBe("#/artifacts");
    closeBox();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("any other task opens its box: the one the desk knows, else read from the desk", async () => {
    const calls = show(files, { "GET /api/tasks/t-far": far });
    await waitFor(() => expect(rows()).toHaveLength(4));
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
    await waitFor(() => expect(rows()).toHaveLength(4));
    fireEvent.click(taskButton("Fix the build"));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("nothing for"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("says so when there are no files yet, with no count", async () => {
    show([]);
    await waitFor(() => expect(screen.getByText(NO_FILES)).toBeTruthy());
    expect(NO_FILES).toBe("No files yet. A file handed back as an artifact shows here.");
    expect(document.querySelector(".file-rows")).toBeNull();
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

  it("typeMark: the extension in capitals, FILE with none or one too long to be a type", () => {
    expect(typeMark("notes.md")).toBe("MD");
    expect(typeMark("sales.csv")).toBe("CSV");
    expect(typeMark("report.PDF")).toBe("PDF");
    expect(typeMark("archive.tar.gz")).toBe("GZ");
    expect(typeMark("page.html")).toBe("HTML");
    expect(typeMark("Makefile")).toBe("FILE");
    expect(typeMark(".env")).toBe("FILE");
    expect(typeMark("notes.")).toBe("FILE");
    expect(typeMark("data.parquet")).toBe("FILE");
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
