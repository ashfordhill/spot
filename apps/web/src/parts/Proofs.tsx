import {
  type ArtifactAsk,
  type ArtifactKindInfo,
  checkedProof,
  type DefinitionOfDone,
  type ExtensionInfo,
  kindExtension,
  kindLabel,
  type Proof,
} from "@spot/core";
import { IconPaperclip, IconPuzzle } from "@tabler/icons-react";
import { type CSSProperties, Fragment, useState } from "react";
import { api } from "../api.ts";
import { useDesk } from "../store.ts";
import { I } from "./Icon.tsx";

/*
 * The kinds of artifact (the code's proofs) of The Definition of Done (unit S26): one chip for each,
 * an icon and its label, the same everywhere a kind is shown or chosen (the inbox's rows, the task
 * box, the new-task box's picker, the run's screen, the receipt, the review box).
 *
 * The screens know no kind (unit S27): every chip is drawn from the kinds the desk has (`GET
 * /api/artifact-kinds`: Spot's own File, Link and Email, and each installed extension's), its icon
 * the kind's own SVG. Since unit S38 each kind has its colour (the owner's C3): its icon sits on a
 * small square of the kind's hue, at the lightness and strength the theme gives every kind, the
 * chip itself neutral; a kind with no hue has its square in the dim words' colour. A kind a task
 * asks for that this desk does not have is drawn dim, uncoloured, in the label the task carries, with the puzzle piece and the title
 * "From an extension this desk does not have"; where it is one of an extension Spot ships, the
 * row of chips ends with a quiet "Install <name>" (the task box, the run's screen), and one press
 * installs it.
 *
 * Where a row or a box lists the kinds a task asks for, the list is labelled "Needs:" (unit S38;
 * "Requested artifact:" before); where it lists what came back, "Handed back:". A line of text handed back reads "<label> · <its
 * hint> <the text>" ("Email · sent to Dana"), and where an artifact's state is shown, one nobody
 * checked says "not checked".
 */

export const UNKNOWN_KIND = "From an extension this desk does not have";

/** A kind as a chip draws it. */
export type KindChip = {
  id: string;
  label: string;
  /** Its icon's address; null for a kind this desk does not have. */
  icon: string | null;
  /** Whether this desk has the kind. */
  known: boolean;
  /** What is handed back for it, when the desk knows. */
  ask: ArtifactAsk | null;
  hint: string;
  /** Its colour as a hue alone, 0 to 360 (unit S38); null for none, or a kind this desk lacks. */
  hue: number | null;
};

/** The kinds this desk has, as the desk lists them. */
export const useKinds = (): ArtifactKindInfo[] => useDesk((desk) => desk.kinds);

/** A kind's chip: the desk's kind, else one it does not have, in the first label given. */
export function chipOf(
  kind: string,
  kinds: readonly ArtifactKindInfo[],
  ...labels: (string | null | undefined)[]
): KindChip {
  const found = kinds.find((one) => one.id === kind);
  if (found) {
    const { id, label, icon, ask, hint } = found;
    return { id, label, icon, known: true, ask, hint, hue: found.hue ?? null };
  }
  return {
    id: kind,
    label: kindLabel(kind, ...labels),
    icon: null,
    known: false,
    ask: null,
    hint: "",
    hue: null,
  };
}

/** A kind's chip from the desk's kinds, with the labels to fall back on. */
export const useChip = (kind: string, ...labels: (string | null | undefined)[]): KindChip =>
  chipOf(kind, useKinds(), ...labels);

/** What is handed back for an artifact: as it says, else as its kind says, else a link. */
const askFor = (proof: Proof, chip: KindChip): ArtifactAsk => proof.ask ?? chip.ask ?? "link";

/**
 * The words of an artifact handed back: its kind's label; for a file, its name with its extension
 * ("checkout-p95.csv", unit S31); for a line of text, the hint and the text after it ("Email ·
 * sent to Dana").
 */
export function proofWords(proof: Proof, chip: KindChip): string {
  // A file handed back says its name (unit S31); one only asked for, its kind's ("File").
  if (askFor(proof, chip) === "file" && proof.name) return proof.name;
  if (askFor(proof, chip) !== "text" || proof.value.trim() === "") return chip.label;
  const hint = chip.hint.trim();
  const lead = hint === "" ? "" : `${hint[0]?.toLowerCase()}${hint.slice(1)} `;
  return `${chip.label} · ${lead}${proof.value}`;
}

/**
 * A chip's title, so its words can be read whole however short the chip (S29's review): a file
 * says it opens ("Open checkout-p95.csv"), never its id; a link its address; a line of text all
 * its words ("Email · sent to the vendor's support desk").
 */
export function proofTitle(proof: Proof, chip: KindChip): string {
  const ask = askFor(proof, chip);
  if (ask === "file") return `Open ${proof.name ?? "the file"}`;
  if (ask === "text") return proofWords(proof, chip);
  return proof.value;
}

/**
 * A kind's icon: its SVG, drawn in the colour of the words around it; the puzzle piece for a kind
 * this desk does not have, or one without an icon.
 */
export function KindIcon({ chip }: { chip: KindChip }) {
  if (!chip.icon) return <I of={IconPuzzle} />;
  const style = { "--kind-icon": `url("${chip.icon}")` } as CSSProperties;
  return <span className="i kind-icon" aria-hidden="true" style={style} />;
}

/**
 * A kind's mark (unit S38): its icon on a square of the kind's colour, the hue it gives at the
 * theme's one lightness and strength, the icon in `--on-kind`; a square in the dim words' colour for
 * a kind with no hue. A kind this desk does not have keeps the puzzle piece alone, uncoloured.
 */
export function KindMark({ chip }: { chip: KindChip }) {
  if (!chip.known) return <I of={IconPuzzle} />;
  const style = chip.hue === null ? undefined : ({ "--hue": chip.hue } as CSSProperties);
  return (
    <span
      className={chip.hue === null ? "kind-square plain" : "kind-square"}
      aria-hidden="true"
      style={style}
    >
      <KindIcon chip={chip} />
    </span>
  );
}

/** A chip's mark and its words. */
export function ProofInside({ chip, words }: { chip: KindChip; words?: string }) {
  return (
    <>
      <KindMark chip={chip} />
      <span>{words ?? chip.label}</span>
    </>
  );
}

/** One kind asked for: its chip; dim, and saying so, when this desk does not have it. */
export function ArtifactChip({ chip }: { chip: KindChip }) {
  if (!chip.known) {
    return (
      <span className="chip kind unknown" title={UNKNOWN_KIND}>
        <ProofInside chip={chip} />
      </span>
    );
  }
  return (
    <span className="chip kind">
      <ProofInside chip={chip} />
    </span>
  );
}

type Done = Pick<DefinitionOfDone, "proofs" | "labels">;

/** The chips of the kinds a task asks for, in the order it asks for them. */
export function askedChips(done: Done, kinds: readonly ArtifactKindInfo[]): KindChip[] {
  return done.proofs.map((kind) => chipOf(kind, kinds, done.labels?.[kind]));
}

/**
 * The extensions Spot ships that would draw the kinds this desk does not have: one press installs
 * each (unit S27).
 */
export function toInstall(
  chips: KindChip[],
  extensions: readonly ExtensionInfo[],
): ExtensionInfo[] {
  const wanted = new Set(chips.filter((chip) => !chip.known).map((chip) => kindExtension(chip.id)));
  return extensions.filter((one) => one.shipped && !one.installed && wanted.has(one.id));
}

/** A quiet button that installs an extension Spot ships, saying why it could not. */
export function InstallButton({ extension }: { extension: ExtensionInfo }) {
  const [busy, setBusy] = useState(false);
  const [trouble, setTrouble] = useState<string | null>(null);
  const install = async () => {
    setBusy(true);
    setTrouble(null);
    try {
      await api.installExtension(extension.id);
    } catch (error) {
      setTrouble(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <button
        type="button"
        className="install-kind"
        title={`Install ${extension.name}: ${extension.description || "an extension Spot ships"}`}
        disabled={busy}
        onClick={() => void install()}
      >
        Install {extension.name}
      </button>
      {trouble && <span className="install-trouble">{trouble}</span>}
    </>
  );
}

/**
 * The kinds a task asks for, labelled "Needs:" (unit S38), as chips in one row that wraps when
 * there are many; with `install`, ended by "Install <name>" for each extension Spot ships that would
 * draw one this desk does not have. Nothing when it asks for none.
 */
export function Requested({ done, install = false }: { done: Done; install?: boolean }) {
  const chips = askedChips(done, useKinds());
  const extensions = useDesk((desk) => desk.extensions);
  if (chips.length === 0) return null;
  return (
    <span className="artifacts-row">
      <span className="artifacts-label">Needs:</span>
      {chips.map((chip) => (
        <ArtifactChip key={chip.id} chip={chip} />
      ))}
      {install &&
        toInstall(chips, extensions).map((extension) => (
          <InstallButton key={extension.id} extension={extension} />
        ))}
    </span>
  );
}

/** What came back, labelled "Handed back:": a chip for each artifact that holds. */
export function HandedBack({ proofs }: { proofs: readonly Proof[] }) {
  const kinds = useKinds();
  const held = proofs.filter((proof) => proof.ok);
  if (held.length === 0) return null;
  return (
    <span className="artifacts-row">
      <span className="artifacts-label">Handed back:</span>
      {held.map((proof, i) => {
        const chip = chipOf(proof.kind, kinds, proof.label);
        return (
          // biome-ignore lint/suspicious/noArrayIndexKey: two files handed back are two chips.
          <span key={`${proof.kind}-${i}`} className="chip kind">
            <ProofInside chip={chip} words={proofWords(proof, chip)} />
          </span>
        );
      })}
    </span>
  );
}

/** Turns one kind on or off; the kinds stay in `order` (the desk's), others after them. */
export function toggleProof(proofs: string[], kind: string, order: readonly string[]): string[] {
  if (proofs.includes(kind)) return proofs.filter((one) => one !== kind);
  const next = [...proofs, kind];
  const at = (one: string) => {
    const i = order.indexOf(one);
    return i < 0 ? order.length + next.indexOf(one) : i;
  };
  return next.sort((a, b) => at(a) - at(b));
}

type PickerProps = {
  kinds: string[];
  /** The labels the Spot carries, for a kind it asks for that this desk does not have. */
  labels?: Record<string, string>;
  onChange: (kinds: string[]) => void;
  /** Each extension's name a small head over its line (the Create page, unit S39). */
  heads?: boolean;
  /** The id of the label that names the group (the Create page's "Needs"); left out, its own. */
  labelledBy?: string;
};

/** Where Spot's own kinds come from, in the registry (`ArtifactKindInfo.from`). */
const SPOT = "spot";

/**
 * One line of the picker (unit S33): Spot's own kinds; one extension's, under its icon and name; or
 * the kinds a Spot asks for already that this desk does not have.
 */
export type PickLine = {
  /** "spot", the extension's id, or "" for the kinds this desk does not have. */
  from: string;
  /** The extension whose kinds the line holds, for its head; null on Spot's line and the last. */
  extension: { name: string; icon: string | null } | null;
  chips: KindChip[];
};

/**
 * The picker's lines (unit S33; the owner: "the core ones should be on their own line and
 * additional types beneath that"): first Spot's own kinds alone, in the desk's order; then a line
 * for each installed extension that brings kinds, in the order the menu lists the extensions (the
 * order installed), each with its kinds in the desk's order; last, the kinds asked for already that
 * this desk does not have. A line with nothing is left out, so a desk with no extension's kinds has
 * the one line.
 */
export function pickLines(
  desk: readonly ArtifactKindInfo[],
  extensions: readonly ExtensionInfo[],
  asked: readonly string[],
  labels?: Record<string, string>,
): PickLine[] {
  const lines: PickLine[] = [];
  const own = desk.filter((kind) => kind.from === SPOT);
  if (own.length > 0) {
    lines.push({ from: SPOT, extension: null, chips: own.map((kind) => chipOf(kind.id, desk)) });
  }
  // The extensions in the menu's order; a kind from one the list does not hold yet comes after.
  const froms = [...extensions.map((one) => one.id), ...desk.map((kind) => kind.from)].filter(
    (from, i, all) => from !== SPOT && all.indexOf(from) === i,
  );
  for (const from of froms) {
    const theirs = desk.filter((kind) => kind.from === from);
    if (theirs.length === 0) continue;
    const extension = extensions.find((one) => one.id === from);
    lines.push({
      from,
      extension: { name: extension?.name ?? from, icon: extension?.icon ?? null },
      chips: theirs.map((kind) => chipOf(kind.id, desk)),
    });
  }
  const missing = asked
    .filter((kind) => !desk.some((one) => one.id === kind))
    .map((kind) => chipOf(kind, desk, labels?.[kind]));
  if (missing.length > 0) lines.push({ from: "", extension: null, chips: missing });
  return lines;
}

/** An extension's icon and name at the start of its line, in the label's dim type. */
function LineHead({ extension }: { extension: { name: string; icon: string | null } }) {
  const style = extension.icon
    ? ({ "--kind-icon": `url("${extension.icon}")` } as CSSProperties)
    : undefined;
  return (
    <span className="artifacts-label pick-from">
      {style ? (
        <span className="i kind-icon" aria-hidden="true" style={style} />
      ) : (
        <I of={IconPuzzle} />
      )}
      <span>{extension.name}</span>
    </span>
  );
}

/**
 * An extension's icon and name as a small head over its own line of kinds, in the small capitals of
 * a section's head (unit S39, the Create page; the owner wants an extension "as a sub header and
 * then its options under it, that way all the clickable icons are left-aligned").
 */
function SubHead({ extension }: { extension: { name: string; icon: string | null } }) {
  const style = extension.icon
    ? ({ "--kind-icon": `url("${extension.icon}")` } as CSSProperties)
    : undefined;
  return (
    <span className="pick-head">
      {style ? (
        <span className="i kind-icon" aria-hidden="true" style={style} />
      ) : (
        <I of={IconPuzzle} />
      )}
      <span>{extension.name}</span>
    </span>
  );
}

/**
 * The picker of a Definition of Done I write (unit S26; the box for a new Spot until unit S39, the
 * Create page since): labelled "Needs" (unit S38; "Requested artifact" before), each kind of this
 * desk a chip that turns on and off (unit S27: the desk's kinds alone), in lines (unit S33): Spot's
 * own, then each extension's under its icon and name. A kind asked for already that this desk does
 * not have stays, dim, on a last line of its own, until it is turned off. However the chips are laid
 * out, the kinds are kept in the desk's order.
 *
 * On the Create page (`heads`, unit S39) the page's own label says "Needs" (`labelledBy` is its
 * id), and each extension's icon and name is a small head over its line, so every line of chips
 * begins at the same left edge.
 */
export function ArtifactPicker({
  kinds,
  labels,
  onChange,
  heads = false,
  labelledBy,
}: PickerProps) {
  const desk = useKinds();
  const extensions = useDesk((state) => state.extensions);
  const order = desk.map((kind) => kind.id);
  const lines = pickLines(desk, extensions, kinds, labels);
  const named = labelledBy ? { "aria-labelledby": labelledBy } : { "aria-label": "Needs" };
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of toggles, labelled, not a form's fieldset.
    <div className={heads ? "artifacts-pick heads" : "artifacts-pick"} role="group" {...named}>
      {!labelledBy && <span className="artifacts-label">Needs</span>}
      {lines.map((line) => (
        <Fragment key={line.from}>
          {heads && line.extension && <SubHead extension={line.extension} />}
          <span
            className={line.from === "" ? "proofs pick-line unknown-line" : "proofs pick-line"}
            data-from={line.from}
          >
            {!heads && line.extension && <LineHead extension={line.extension} />}
            {line.chips.map((chip) => {
              const on = kinds.includes(chip.id);
              return (
                <button
                  key={chip.id}
                  type="button"
                  className="chip kind pick press"
                  title={chip.known ? chip.label : `${chip.label}: ${UNKNOWN_KIND}`}
                  aria-label={chip.label}
                  aria-pressed={on}
                  onClick={() => onChange(toggleProof(kinds, chip.id, order))}
                >
                  <ProofInside chip={chip} />
                </button>
              );
            })}
            {/* A kind of an extension Spot ships: one press installs it, here too (S29's review:
              my own Spot's box and the revise box draw this picker, not the read row). */}
            {line.from === "" &&
              toInstall(line.chips, extensions).map((extension) => (
                <InstallButton key={extension.id} extension={extension} />
              ))}
          </span>
        </Fragment>
      ))}
    </div>
  );
}

/** Where an artifact opens: a link itself, a file through the desk; a line of text nowhere. */
export function proofHref(proof: Proof, chip: KindChip): string | null {
  if (!proof.value) return null;
  const ask = askFor(proof, chip);
  if (ask === "text") return null;
  if (ask === "file") return api.fileUrl(proof.value);
  return /^https?:\/\//i.test(proof.value) ? proof.value : null;
}

/**
 * One row for each kind asked for, in the order asked: the artifacts given for it (one for each
 * file handed back), or one that is missing.
 */
export function proofRows(done: Done, given: Proof[]): Proof[] {
  return done.proofs.flatMap((kind) => {
    const mine = given.filter((proof) => proof.kind === kind);
    if (mine.length > 0) return mine;
    const label = done.labels?.[kind];
    return [{ kind, value: "", ok: false, ...(label ? { label } : {}) }];
  });
}

/**
 * An artifact handed back: a chip that opens the link or the file. A line of text opens nothing. The
 * chip is neutral, its kind's colour on its square (unit S38; mint or yellow before); what it is
 * stands beside it in dim words, as on the run's screen: "missing" when it does not hold, "not
 * checked" when nobody checked it.
 */
export function ProofLink({ proof }: { proof: Proof }) {
  const chip = useChip(proof.kind, proof.label);
  const words = proofWords(proof, chip);
  const href = proofHref(proof, chip);
  const inside = <ProofInside chip={chip} words={words} />;
  const shown = href ? (
    <a
      className="chip kind press"
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={proofTitle(proof, chip)}
    >
      {inside}
    </a>
  ) : (
    <span className="chip kind" title={proof.value ? proofTitle(proof, chip) : undefined}>
      {inside}
    </span>
  );
  const said = !proof.ok
    ? chip.known
      ? "missing"
      : "not checked"
    : checkedProof(proof)
      ? null
      : "not checked";
  if (!said) return shown;
  return (
    <span className="proof-email">
      {shown}
      <span className="not-checked">{said}</span>
    </span>
  );
}

/**
 * The kind a field of a hand-back row is for (unit S27): the first kind asked for of that form that
 * does not hold yet, else this desk's first of that form; null when the desk has none, and the
 * field is not drawn. Its hint is the field's words.
 */
export function fieldChip(
  ask: ArtifactAsk,
  done: Done | null,
  held: readonly Proof[],
  kinds: readonly ArtifactKindInfo[],
): KindChip | null {
  const asked = (done?.proofs ?? [])
    .filter((kind) => !held.some((proof) => proof.kind === kind && proof.ok))
    .map((kind) => kinds.find((one) => one.id === kind))
    .find((kind) => kind?.ask === ask);
  const found = asked ?? kinds.find((one) => one.ask === ask);
  return found ? chipOf(found.id, kinds) : null;
}

/** The fields of a hand-back row: a link, a line of text, a file, each when the desk has a kind. */
export function useHandFields(done: Done | null, held: readonly Proof[]) {
  const kinds = useKinds();
  return {
    link: fieldChip("link", done, held, kinds),
    text: fieldChip("text", done, held, kinds),
    file: fieldChip("file", done, held, kinds),
  };
}

/** Spot's own kind for a file: a file the agent made is drawn as File's chip (unit S38). */
const FILE = "file";

/**
 * A file the agent made, as a chip with its name (unit S31: on a "Needs action" card waiting for my
 * look, and on the run's screen): pressing it opens the file in a new tab. Since unit S38 it is File's
 * chip, its mark on File's colour; the paperclip when this desk has no File.
 */
export function FileChip({ proof }: { proof: Proof }) {
  const name = proof.name ?? "File";
  const chip = useChip(FILE);
  return (
    <a
      className="chip kind file press"
      href={api.fileUrl(proof.value)}
      target="_blank"
      rel="noopener noreferrer"
      title={`Open ${name}`}
    >
      {chip.known ? <KindMark chip={chip} /> : <I of={IconPaperclip} />}
      <span>{name}</span>
    </a>
  );
}
