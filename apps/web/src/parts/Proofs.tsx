import type { Proof, ProofKind } from "@spot/core";
import {
  IconGitMerge,
  IconGitPullRequest,
  IconLink,
  IconPaperclip,
  type TablerIcon,
} from "@tabler/icons-react";
import { api } from "../api.ts";
import { I } from "./Icon.tsx";

/* The four proofs of The Definition of Done: their icons, words and names (design section 8). */

export type ProofChip = { kind: ProofKind; icon: TablerIcon; word: string | null; label: string };

/** The four proofs, in the order they are shown and sent. */
export const proofChips: ProofChip[] = [
  { kind: "pr-open", icon: IconGitPullRequest, word: "open", label: "pull request open" },
  { kind: "pr-merged", icon: IconGitMerge, word: "merged", label: "pull request merged" },
  { kind: "file", icon: IconPaperclip, word: null, label: "file" },
  { kind: "link", icon: IconLink, word: null, label: "link" },
];

export const proofChip = (kind: ProofKind): ProofChip =>
  proofChips.find((chip) => chip.kind === kind) ?? (proofChips[0] as ProofChip);

/** A chip's icon, and its word when it has one. */
export function ProofInside({ chip }: { chip: ProofChip }) {
  return (
    <>
      <I of={chip.icon} />
      {chip.word && <span>{chip.word}</span>}
    </>
  );
}

/** Where a proof opens: the pull request or link itself, or the file through the desk. */
export function proofHref(proof: Proof): string | null {
  if (!proof.value) return null;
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
