/*
 * The one table that reads old stores (unit S27). Before S27 Spot knew five kinds of artifact by
 * name; since then a kind is whatever this desk's registry holds (Spot's own `file`, `link` and
 * `email`, and an extension's `<extension>:<name>`), and nothing in Spot names one. What was kept
 * before is read here, once, as the new shapes say:
 *
 *   - the two pull request kinds are the GitHub extension's now: `pr-open` reads as
 *     `github:pr-open`, `pr-merged` as `github:pr-merged`, with the labels they had;
 *   - an artifact kept before carries no `ask` (what was handed back: a link, a file or text) and
 *     no `checked`: a file was a file, an email was text and not checked, the rest were links;
 *   - an email kept with its subject apart reads as one line, "<who it went to> | <its subject>";
 *   - what a run's report named, kept by the desk to check again, was one list for each kind; it
 *     reads as the report's lines.
 *
 * Nothing new is written in these shapes: this file only reads.
 */

/** The old ids that are an extension's now, with the label they had. */
export const OLD_KINDS: Readonly<Record<string, { id: string; label: string }>> = {
  "pr-open": { id: "github:pr-open", label: "Pull request · open" },
  "pr-merged": { id: "github:pr-merged", label: "Pull request · merged" },
};

/** A kind as kept: an old id is read as its new one. */
export function readOldKind(value: unknown): unknown {
  return typeof value === "string" ? (OLD_KINDS[value]?.id ?? value) : value;
}

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** A Definition of Done as kept: old ids read as new, with the labels they had. */
export function readOldDone(value: unknown): unknown {
  if (!isObject(value) || !Array.isArray(value.proofs)) return value;
  const old = value.proofs.filter(
    (kind): kind is string => typeof kind === "string" && !!OLD_KINDS[kind],
  );
  if (old.length === 0) return value;
  const labels: Loose = isObject(value.labels) ? { ...value.labels } : {};
  for (const kind of old) {
    const now = OLD_KINDS[kind];
    if (now && labels[now.id] === undefined) labels[now.id] = now.label;
  }
  return { ...value, proofs: value.proofs.map(readOldKind), labels };
}

/** An artifact as kept: its kind read as new; what was handed back, its label and check filled. */
export function readOldProof(value: unknown): unknown {
  if (!isObject(value) || typeof value.kind !== "string") return value;
  const was = value.kind;
  const next: Loose = { ...value, kind: readOldKind(was) };
  // One kept before S27 has neither its form nor whether it was checked. A new one of a kind its
  // desk does not have has no form, and is read as it is.
  const old = next.ask === undefined && next.checked === undefined;
  if (old) next.ask = was === "file" ? "file" : was === "email" ? "text" : "link";
  if (next.checked === undefined) next.checked = was !== "email";
  if (next.label === undefined && OLD_KINDS[was]) next.label = OLD_KINDS[was].label;
  if (typeof value.subject === "string") {
    const subject = value.subject.trim();
    if (subject !== "" && typeof value.value === "string" && value.value.trim() !== "") {
      next.value = `${value.value} | ${subject}`;
    }
    delete next.subject;
  }
  return next;
}

/** One line of an agent's report: its word and what follows the colon. */
export type OldReportLine = { key: string; value: string };

/**
 * What a run's last report named, as the desk kept it to check again: the report's lines. Before
 * S27 it was `{ prs, files, links, emails }`; since, the lines as they were written.
 */
export function readOldNamed(value: unknown): OldReportLine[] | null {
  if (Array.isArray(value)) return value as OldReportLine[];
  if (!isObject(value)) return null;
  const lines: OldReportLine[] = [];
  const strings = (list: unknown): string[] =>
    Array.isArray(list) ? list.filter((one): one is string => typeof one === "string") : [];
  for (const value_ of strings(value.prs)) lines.push({ key: "PR", value: value_ });
  for (const value_ of strings(value.files)) lines.push({ key: "FILE", value: value_ });
  for (const value_ of strings(value.links)) lines.push({ key: "LINK", value: value_ });
  if (Array.isArray(value.emails)) {
    for (const email of value.emails) {
      if (!isObject(email) || typeof email.to !== "string") continue;
      const subject = typeof email.subject === "string" ? email.subject.trim() : "";
      lines.push({ key: "EMAIL", value: subject ? `${email.to} | ${subject}` : email.to });
    }
  }
  return lines;
}
