import { checked, type Proof, type ProofKind } from "@spot/core";
import {
  IconBrandGithubFilled,
  IconLink,
  IconMail,
  IconPaperclip,
  type TablerIcon,
} from "@tabler/icons-react";
import { api } from "../api.ts";
import { Chip } from "./Chip.tsx";
import { I } from "./Icon.tsx";

/*
 * The kinds of artifact (the code's proofs) of The Definition of Done (unit S26): one chip for each,
 * an icon and its words, the same everywhere a kind is shown or chosen (the inbox's rows, the task
 * box, the new-task box's picker, the run's screen, the receipt, the review box):
 *   Pull request · open      the GitHub mark
 *   Pull request · merged    the GitHub mark
 *   File                     the paperclip
 *   Link                     the link
 *   Email                    the envelope
 * Where a row or a box lists the kinds a task asks for, the list is labelled "Requested artifact:";
 * where it lists what came back, "Handed back:". An email handed back reads "Email · sent to <who>",
 * and where an artifact's state is shown it says "not checked": Spot does not check it.
 */

export type ProofChip = { kind: ProofKind; icon: TablerIcon; words: string };

/** The kinds, in the order they are shown and sent. */
export const proofChips: ProofChip[] = [
  { kind: "pr-open", icon: IconBrandGithubFilled, words: "Pull request · open" },
  { kind: "pr-merged", icon: IconBrandGithubFilled, words: "Pull request · merged" },
  { kind: "file", icon: IconPaperclip, words: "File" },
  { kind: "link", icon: IconLink, words: "Link" },
  { kind: "email", icon: IconMail, words: "Email" },
];

export const proofChip = (kind: ProofKind): ProofChip =>
  proofChips.find((chip) => chip.kind === kind) ?? (proofChips[0] as ProofChip);

/** The words of an artifact handed back: its kind's, and for an email who it went to. */
export function proofWords(proof: Proof): string {
  const { words } = proofChip(proof.kind);
  return proof.kind === "email" && proof.value.trim() !== ""
    ? `${words} · sent to ${proof.value}`
    : words;
}

/** A chip's icon and its words. */
export function ProofInside({ chip, words }: { chip: ProofChip; words?: string }) {
  return (
    <>
      <I of={chip.icon} />
      <span>{words ?? chip.words}</span>
    </>
  );
}

/** One kind asked for: its chip. */
export function ArtifactChip({ kind }: { kind: ProofKind }) {
  return (
    <Chip>
      <ProofInside chip={proofChip(kind)} />
    </Chip>
  );
}

/** The kinds asked for, in the chips' order. */
export const askedKinds = (kinds: readonly ProofKind[]): ProofKind[] =>
  proofChips.map((chip) => chip.kind).filter((kind) => kinds.includes(kind));

/**
 * The kinds a task asks for, labelled "Requested artifact:", as chips in one row that wraps when
 * there are many. Nothing when it asks for none.
 */
export function Requested({ kinds }: { kinds: readonly ProofKind[] }) {
  const asked = askedKinds(kinds);
  if (asked.length === 0) return null;
  return (
    <span className="artifacts-row">
      <span className="artifacts-label">Requested artifact:</span>
      {asked.map((kind) => (
        <ArtifactChip key={kind} kind={kind} />
      ))}
    </span>
  );
}

/** What came back, labelled "Handed back:": a chip for each artifact that holds. */
export function HandedBack({ proofs }: { proofs: readonly Proof[] }) {
  const held = proofs.filter((proof) => proof.ok);
  if (held.length === 0) return null;
  return (
    <span className="artifacts-row">
      <span className="artifacts-label">Handed back:</span>
      {held.map((proof, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: two files handed back are two chips.
        <Chip key={`${proof.kind}-${i}`}>
          <ProofInside chip={proofChip(proof.kind)} words={proofWords(proof)} />
        </Chip>
      ))}
    </span>
  );
}

type PickerProps = {
  kinds: ProofKind[];
  onChange: (kinds: ProofKind[]) => void;
};

/** Turns one kind on or off. A pull request is asked for open or merged, never both. */
export function toggleProof(proofs: ProofKind[], kind: ProofKind): ProofKind[] {
  if (proofs.includes(kind)) return proofs.filter((k) => k !== kind);
  const other = kind === "pr-open" ? "pr-merged" : kind === "pr-merged" ? "pr-open" : null;
  return askedKinds([...proofs.filter((k) => k !== other), kind]);
}

/**
 * The picker of the new-task box and of a Definition of Done I write (unit S26): labelled
 * "Requested artifact", each kind a chip that turns on and off.
 */
export function ArtifactPicker({ kinds, onChange }: PickerProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a group of toggles, labelled, not a form's fieldset.
    <div className="artifacts-pick" role="group" aria-label="Requested artifact">
      <span className="artifacts-label">Requested artifact</span>
      <span className="proofs">
        {proofChips.map((chip) => {
          const on = kinds.includes(chip.kind);
          return (
            <Chip
              key={chip.kind}
              tone={on ? "sky" : null}
              label={chip.words}
              pressed={on}
              onPress={() => onChange(toggleProof(kinds, chip.kind))}
            >
              <ProofInside chip={chip} />
            </Chip>
          );
        })}
      </span>
    </div>
  );
}

/** Where a proof opens: the pull request or link itself, or the file through the desk. */
export function proofHref(proof: Proof): string | null {
  if (!proof.value || proof.kind === "email") return null;
  if (proof.kind === "file") return api.fileUrl(proof.value);
  return /^https?:\/\//i.test(proof.value) ? proof.value : null;
}

/**
 * One row for each proof asked for, in the chips' order: the proofs given for it (a file proof
 * for each file handed back), or one that is missing.
 */
export function proofRows(kinds: ProofKind[], given: Proof[]): Proof[] {
  return proofChips
    .filter((chip) => kinds.includes(chip.kind))
    .flatMap((chip) => {
      const mine = given.filter((proof) => proof.kind === chip.kind);
      return mine.length > 0 ? mine : [{ kind: chip.kind, value: "", ok: false }];
    });
}

/** "not checked", in dim words, for an artifact Spot does not check (an email, unit S26). */
export function NotChecked({ kind }: { kind: ProofKind }) {
  if (checked(kind)) return null;
  return <span className="not-checked">not checked</span>;
}

/**
 * An artifact handed back: a chip that opens the pull request, link or file; mint when it holds,
 * yellow when not. An email opens nothing: who it went to, and "not checked".
 */
export function ProofLink({ proof }: { proof: Proof }) {
  const chip = proofChip(proof.kind);
  const words = proofWords(proof);
  const href = proofHref(proof);
  const tone = proof.ok ? "mint" : "yellow";
  if (proof.kind === "email") {
    return (
      <span className="proof-email">
        <Chip tone={tone}>
          <ProofInside chip={chip} words={words} />
        </Chip>
        <NotChecked kind={proof.kind} />
      </span>
    );
  }
  if (!href) {
    return (
      <Chip tone={tone}>
        <ProofInside chip={chip} words={words} />
      </Chip>
    );
  }
  return (
    <a
      className={`chip ${tone} press`}
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      title={proof.value}
    >
      <ProofInside chip={chip} words={words} />
    </a>
  );
}
