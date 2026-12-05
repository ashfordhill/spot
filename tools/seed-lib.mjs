/*
 * What the seeding scripts share (tools/seed-demo.mjs, tools/examples.mjs, tools/history.mjs):
 * calling a hub or a desk, and waiting for something to happen; since unit S40, a Spot's body as the
 * Create page sends it, and the small files the examples attach.
 */
import { crc32, deflateSync } from "node:zlib";

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * Calls `base` + `path`. `body` goes as JSON, `raw` as text (or as `type` says: a PDF's bytes,
 * unit S31); `token` as the hub's bearer token;
 * `at` as the time of what it does (x-spot-at: honoured only in seed mode, SPOT_SEED=1; unit S23).
 * Answers the JSON (null for 204); throws with the status and the answer otherwise.
 */
export async function call(base, path, { method = "GET", body, token, raw, type, at } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (at) headers["x-spot-at"] = at;
  if (body !== undefined && !raw) headers["content-type"] = "application/json";
  if (raw) headers["content-type"] = type ?? "text/plain";
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  if (!res.ok) throw new Error(`${method} ${base}${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

/** Reads until `ok` likes what `read` gives, and gives it; throws after `ms`. */
export async function until(what, read, ok, ms = 120_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() > end) throw new Error(`Gave up after ${ms / 1000} s waiting for ${what}.`);
    await sleep(250);
  }
}

// ── a Spot as the Create page makes one (unit S40) ─────────────────────────

/** Each kind's label, as a desk has it (unit S27): Spot's own three and GitHub's two. */
export const LABELS = {
  file: "File",
  link: "Link",
  email: "Email",
  "github:pr-open": "Pull request · open",
  "github:pr-merged": "Pull request · merged",
};

/**
 * The Definition of Done: its text and the kinds it needs. `labelled`: with each kind's label, as a
 * desk sends it on to the hub (unit S27), for someone with no desk who sends at the hub directly.
 */
export function definitionOf(text, proofs, labelled = false) {
  const labels = Object.fromEntries(proofs.map((kind) => [kind, LABELS[kind] ?? kind]));
  return { text, proofs, ...(labelled ? { labels } : {}) };
}

/**
 * The body of `POST /api/tasks` (the hub's `POST /tasks`) for a new Spot, the fields the Create page
 * sends (apps/web/src/create/Create.tsx, unit S39): `to`, `title`, `prompt`, the Definition of Done
 * (`done` its text, `proofs` the kinds it needs), the files attached by their ids (`fileIds`) and
 * Review before done (`review`). Every example has each part the page asks for, filled: one with
 * no title, no Definition of Done, no prompt or no kind is refused here, before it is sent.
 */
export function spotBody(to, spot, { labelled = false } = {}) {
  const { title, done = "", proofs = [], prompt = "", fileIds = [], review = false } = spot;
  const missing = [
    [title, "title"],
    [done, "Definition of Done"],
    [prompt, "prompt"],
  ].flatMap(([text, part]) => (String(text ?? "").trim() === "" ? [part] : []));
  if (proofs.length === 0) missing.push("kind of artifact");
  if (missing.length > 0)
    throw new Error(`The example "${title}" has no ${missing.join(", no ")}.`);
  return { to, title, prompt, done: definitionOf(done, proofs, labelled), fileIds, review };
}

// ── the small files the examples attach and hand back by hand (units S31, S40) ──

/** A file's type, by the extension of its name. */
export function typeOf(name) {
  const types = {
    png: "image/png",
    pdf: "application/pdf",
    csv: "text/csv",
    md: "text/markdown",
    log: "text/plain",
    sql: "text/plain",
  };
  return types[name.split(".").at(-1)?.toLowerCase() ?? ""] ?? "application/octet-stream";
}

/** A one-page PDF with the lines in Helvetica (a report done by hand, unit S31). */
export function pdfOf(lines) {
  const safe = (line) => line.replace(/[\\()]/g, (c) => `\\${c}`);
  const text = lines.map((line, i) => `BT /F1 11 Tf 56 ${780 - i * 18} Td (${safe(line)}) Tj ET`);
  const stream = text.join("\n");
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R >>",
    `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(out));
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = Buffer.byteLength(out);
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) out += `${String(offset).padStart(10, "0")} 00000 n \n`;
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

/** A PNG chunk: its length, its type, its data, its CRC. */
function chunk(type, data) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(body));
  return Buffer.concat([head, body, tail]);
}

/**
 * A small picture of a page (320 by 200), the same for the same name: a bar along its top, then
 * grey lines of text, one block in the spot's orange. Made here, never fetched.
 */
export function pngOf(name) {
  const width = 320;
  const height = 200;
  let seed = crc32(Buffer.from(name)) || 1;
  const random = () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
  const lines = Array.from({ length: 7 }, () => 80 + Math.round(random() * 180));
  const accent = Math.floor(random() * lines.length);
  const rows = [];
  for (let y = 0; y < height; y += 1) {
    const row = Buffer.alloc(1 + width * 3);
    const line = Math.floor((y - 44) / 20);
    const inLine = y >= 44 && (y - 44) % 20 < 9 && line < lines.length;
    for (let x = 0; x < width; x += 1) {
      let colour = [246, 241, 234];
      if (y < 28) colour = [58, 42, 66];
      else if (inLine && x >= 20 && x < 20 + (lines[line] ?? 0))
        colour = line === accent ? [232, 106, 51] : [196, 188, 180];
      row.writeUInt8(colour[0], 1 + x * 3);
      row.writeUInt8(colour[1], 2 + x * 3);
      row.writeUInt8(colour[2], 3 + x * 3);
    }
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.writeUInt8(8, 8);
  header.writeUInt8(2, 9);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

/**
 * A file named `name` with `lines` in it, as its name says: a picture for a PNG, a one-page PDF of
 * the lines, the lines as text for anything else (Markdown, CSV, a log). Gives its bytes and type.
 */
export function fileOf(name, lines = []) {
  const kind = name.split(".").at(-1)?.toLowerCase();
  const raw =
    kind === "png" ? pngOf(name) : kind === "pdf" ? pdfOf(lines) : `${lines.join("\n")}\n`;
  return { raw, type: typeOf(name) };
}
