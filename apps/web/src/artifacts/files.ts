import type { ArtifactFile } from "@spot/core";
import { bytes, day, timeOfDay } from "../parts/ago.ts";

/*
 * What Artifacts says of a file (unit S39): its type (for its icon and its tint), its kind in words,
 * its size in words, the folder it is in and when it was handed back. Plain functions of the file
 * and of now, so the folders can be tried at any day of the year.
 */

/** A file's type, by the end of its name: a picture, a table, a text or document, or another. */
export type FileType = "picture" | "table" | "text" | "other";

/** The hue of each type's icon (oklch, as a kind's square, unit S38); another file is dim. */
export const TYPE_HUES: Record<Exclude<FileType, "other">, number> = {
  picture: 310,
  table: 150,
  text: 262,
};

/** Each end of a name Artifacts knows: its type and its kind in words. */
const KNOWN: Record<string, { type: FileType; words: string }> = {
  png: { type: "picture", words: "PNG image" },
  jpg: { type: "picture", words: "JPEG image" },
  jpeg: { type: "picture", words: "JPEG image" },
  gif: { type: "picture", words: "GIF image" },
  webp: { type: "picture", words: "WebP image" },
  svg: { type: "picture", words: "SVG image" },
  csv: { type: "table", words: "CSV table" },
  tsv: { type: "table", words: "TSV table" },
  xlsx: { type: "table", words: "Excel table" },
  xls: { type: "table", words: "Excel table" },
  md: { type: "text", words: "Markdown text" },
  markdown: { type: "text", words: "Markdown text" },
  txt: { type: "text", words: "Plain text" },
  log: { type: "text", words: "Log text" },
  pdf: { type: "text", words: "PDF document" },
  doc: { type: "text", words: "Word document" },
  docx: { type: "text", words: "Word document" },
  rtf: { type: "text", words: "RTF document" },
  html: { type: "text", words: "HTML document" },
  htm: { type: "text", words: "HTML document" },
  json: { type: "text", words: "JSON text" },
  xml: { type: "text", words: "XML text" },
  yaml: { type: "text", words: "YAML text" },
  yml: { type: "text", words: "YAML text" },
};

/** The end of a file's name after its last dot, in small letters; "" when it has none. */
export function extensionOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 && dot < name.length - 1 ? name.slice(dot + 1).toLowerCase() : "";
}

/** A file's type: "picture" for a PNG, "table" for a CSV, "text" for Markdown or a PDF, else "other". */
export function typeOf(name: string): FileType {
  return KNOWN[extensionOf(name)]?.type ?? "other";
}

/**
 * A file's kind in words: "PNG image", "CSV table", "PDF document", "Markdown text"; one Artifacts
 * does not know by its end in capitals, "ZIP file"; one with no end, "File".
 */
export function kindWords(name: string): string {
  const end = extensionOf(name);
  if (end === "") return "File";
  return KNOWN[end]?.words ?? `${end.toUpperCase()} file`;
}

/** A file's size in words: "820 B", "14 KB", "1.4 MB"; "-" when it is not known. */
export function sizeWords(size: number | null): string {
  return bytes(size) || "-";
}

/** A folder of Artifacts: its key (kept when folded), its name, its files, newest first. */
export type Folder = { key: string; name: string; files: ArtifactFile[] };

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const dayStart = (d: Date, back = 0) => new Date(d.getFullYear(), d.getMonth(), d.getDate() - back);

/**
 * The folder a time belongs in, seen at `now`, by the viewer's own calendar: "Today", "Yesterday",
 * "Earlier this week" (from Monday), "Last week" (the Monday to Sunday before), then its month,
 * "November 2026". Yesterday is Yesterday even on a Monday, when it was last week. A time after now
 * (a clock a little ahead) is Today.
 */
export function folderOf(at: Date, now: Date): { key: string; name: string } {
  const today = dayStart(now);
  if (at >= today) return { key: "today", name: "Today" };
  if (at >= dayStart(now, 1)) return { key: "yesterday", name: "Yesterday" };
  // Monday is the week's first day.
  const sinceMonday = (now.getDay() + 6) % 7;
  if (at >= dayStart(now, sinceMonday)) return { key: "this-week", name: "Earlier this week" };
  if (at >= dayStart(now, sinceMonday + 7)) return { key: "last-week", name: "Last week" };
  const month = at.getMonth();
  return {
    key: `${at.getFullYear()}-${String(month + 1).padStart(2, "0")}`,
    name: `${MONTHS[month]} ${at.getFullYear()}`,
  };
}

/**
 * The files in their folders, newest folder first and the newest file first in each; a folder with
 * nothing in it is not there. A file whose time is not one goes with the oldest.
 */
export function foldersOf(files: ArtifactFile[], now: Date): Folder[] {
  const time = (file: ArtifactFile) => {
    const t = new Date(file.at).getTime();
    return Number.isNaN(t) ? Number.NEGATIVE_INFINITY : t;
  };
  const newestFirst = [...files].sort((a, b) => time(b) - time(a));
  const folders: Folder[] = [];
  for (const file of newestFirst) {
    const at = new Date(time(file));
    const { key, name } = Number.isFinite(at.getTime())
      ? folderOf(at, now)
      : { key: "unknown", name: "Earlier" };
    const last = folders.at(-1);
    if (last?.key === key) last.files.push(file);
    else folders.push({ key, name, files: [file] });
  }
  return folders;
}

/**
 * When a file was handed back, as its row says it: the time of day in Today and Yesterday ("16:40"),
 * else the day ("12/02"). "" for a time that is not one.
 */
export function handedBack(at: string, now: Date): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "";
  return d >= dayStart(now, 1) ? timeOfDay(d) : day(d);
}
