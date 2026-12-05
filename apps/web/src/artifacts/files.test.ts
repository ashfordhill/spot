import type { ArtifactFile } from "@spot/core";
import { describe, expect, it } from "vitest";
import {
  extensionOf,
  folderOf,
  foldersOf,
  handedBack,
  kindWords,
  sizeWords,
  typeOf,
} from "./files.ts";

/* What Artifacts says of a file (unit S39): its type, its kind and size in words, its folder. */

/** A time on the viewer's own clock. */
const local = (year: number, month: number, day: number, hour = 12, minute = 0) =>
  new Date(year, month - 1, day, hour, minute);

const file = (id: string, at: Date | string): ArtifactFile => ({
  id,
  name: `${id}.md`,
  size: 1,
  taskId: `t-${id}`,
  title: id,
  by: null,
  agent: null,
  byHand: true,
  at: typeof at === "string" ? at : at.toISOString(),
});

describe("a file's type and kind (unit S39)", () => {
  it("typeOf: pictures, tables, texts and documents by the end of the name; any other file", () => {
    for (const name of ["a.png", "a.jpg", "a.jpeg", "a.gif", "a.webp", "a.svg", "A.PNG"]) {
      expect(typeOf(name), name).toBe("picture");
    }
    for (const name of ["a.csv", "a.tsv", "a.xlsx"]) expect(typeOf(name), name).toBe("table");
    for (const name of ["a.md", "a.txt", "a.pdf", "a.docx", "a.html", "a.json"]) {
      expect(typeOf(name), name).toBe("text");
    }
    for (const name of ["a.zip", "Makefile", ".env", "a.", "a.parquet"]) {
      expect(typeOf(name), name).toBe("other");
    }
  });

  it("kindWords: the kind in words; one not known, its end in capitals and 'file'; none, 'File'", () => {
    expect(kindWords("shot.png")).toBe("PNG image");
    expect(kindWords("photo.JPG")).toBe("JPEG image");
    expect(kindWords("sales.csv")).toBe("CSV table");
    expect(kindWords("sheet.xlsx")).toBe("Excel table");
    expect(kindWords("report.pdf")).toBe("PDF document");
    expect(kindWords("notes.md")).toBe("Markdown text");
    expect(kindWords("readme.txt")).toBe("Plain text");
    expect(kindWords("data.json")).toBe("JSON text");
    expect(kindWords("archive.zip")).toBe("ZIP file");
    expect(kindWords("archive.tar.gz")).toBe("GZ file");
    expect(kindWords("Makefile")).toBe("File");
    expect(kindWords(".env")).toBe("File");
    expect(kindWords("notes.")).toBe("File");
    expect(extensionOf("Notes.MD")).toBe("md");
  });

  it("sizeWords: B, KB and MB, one place at most under ten; a dash when not known", () => {
    expect(sizeWords(820)).toBe("820 B");
    expect(sizeWords(14_000)).toBe("14 KB");
    expect(sizeWords(1_450)).toBe("1.5 KB");
    expect(sizeWords(1_400_000)).toBe("1.4 MB");
    expect(sizeWords(12_345_678)).toBe("12 MB");
    expect(sizeWords(null)).toBe("-");
  });
});

describe("the folders of Artifacts (unit S39)", () => {
  it("folderOf: Today, Yesterday, Earlier this week from Monday, Last week, then the month", () => {
    // Friday 4 December 2026.
    const now = local(2026, 12, 4, 18);
    const named = (at: Date) => folderOf(at, now).name;
    expect(named(local(2026, 12, 4, 0, 0))).toBe("Today");
    expect(named(local(2026, 12, 4, 17, 59))).toBe("Today");
    expect(named(local(2026, 12, 3, 23, 59))).toBe("Yesterday");
    expect(named(local(2026, 12, 3, 0, 0))).toBe("Yesterday");
    expect(named(local(2026, 12, 2, 9))).toBe("Earlier this week");
    expect(named(local(2026, 11, 30, 0, 0))).toBe("Earlier this week");
    expect(named(local(2026, 11, 29, 23, 59))).toBe("Last week");
    expect(named(local(2026, 11, 23, 0, 0))).toBe("Last week");
    expect(named(local(2026, 11, 22, 23, 59))).toBe("November 2026");
    expect(named(local(2026, 10, 31))).toBe("October 2026");
    expect(named(local(2025, 12, 31))).toBe("December 2025");
    // A clock a little ahead: still today.
    expect(named(local(2026, 12, 4, 19))).toBe("Today");
    expect(folderOf(local(2026, 11, 22), now).key).toBe("2026-11");
    expect(folderOf(local(2026, 12, 2), now).key).toBe("this-week");
  });

  it("folderOf across the year's end: the week that holds New Year's Day is one week", () => {
    // Saturday 2 January 2027: its week began on Monday 28 December 2026.
    const saturday = local(2027, 1, 2, 10);
    const named = (at: Date) => folderOf(at, saturday).name;
    expect(named(local(2027, 1, 2, 8))).toBe("Today");
    expect(named(local(2027, 1, 1, 8))).toBe("Yesterday");
    expect(named(local(2026, 12, 31, 8))).toBe("Earlier this week");
    expect(named(local(2026, 12, 28, 0, 0))).toBe("Earlier this week");
    expect(named(local(2026, 12, 27, 23))).toBe("Last week");
    expect(named(local(2026, 12, 21, 8))).toBe("Last week");
    expect(named(local(2026, 12, 20, 8))).toBe("December 2026");
    expect(named(local(2026, 11, 30, 8))).toBe("November 2026");
    // Monday 4 January 2027: yesterday was Sunday, last week's; New Year's Day is last week.
    const monday = local(2027, 1, 4, 9);
    expect(folderOf(local(2027, 1, 3, 20), monday).name).toBe("Yesterday");
    expect(folderOf(local(2027, 1, 1, 8), monday).name).toBe("Last week");
    expect(folderOf(local(2026, 12, 28, 8), monday).name).toBe("Last week");
    expect(folderOf(local(2026, 12, 27, 8), monday).name).toBe("December 2026");
  });

  it("foldersOf: the newest folder first, the newest file first in each, none empty", () => {
    const now = local(2026, 12, 4, 18);
    const list = [
      file("old", local(2026, 10, 2)),
      file("monday", local(2026, 11, 30, 9)),
      file("morning", local(2026, 12, 4, 9)),
      file("evening", local(2026, 12, 4, 17)),
      file("november", local(2026, 11, 2)),
      file("late-november", local(2026, 11, 20)),
    ];
    expect(
      foldersOf(list, now).map((folder) => [folder.name, ...folder.files.map((one) => one.id)]),
    ).toEqual([
      ["Today", "evening", "morning"],
      ["Earlier this week", "monday"],
      ["November 2026", "late-november", "november"],
      ["October 2026", "old"],
    ]);
    expect(foldersOf([], now)).toEqual([]);
    // A time that is not one goes last.
    expect(
      foldersOf([file("odd", "never"), file("morning", local(2026, 12, 4, 9))], now).map(
        (folder) => folder.name,
      ),
    ).toEqual(["Today", "Earlier"]);
  });

  it("handedBack: the time of day in Today and Yesterday, else the day", () => {
    const now = local(2026, 12, 4, 18);
    expect(handedBack(local(2026, 12, 4, 16, 40).toISOString(), now)).toBe("16:40");
    expect(handedBack(local(2026, 12, 3, 9, 5).toISOString(), now)).toBe("09:05");
    expect(handedBack(local(2026, 12, 2, 9, 5).toISOString(), now)).toBe("12/02");
    expect(handedBack(local(2026, 11, 20, 9).toISOString(), now)).toBe("11/20");
    expect(handedBack("never", now)).toBe("");
  });
});
