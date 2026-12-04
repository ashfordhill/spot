import { Link, type Proof, type ProofKind, SentTo } from "./schemas.ts";

/*
 * An artifact always (unit S22): no task becomes done, or goes to review, without at least one
 * artifact that holds: something handed back that shows the work. The screens call it an
 * artifact; the code, the stored data and the routes keep the older name, a proof (`Proof`,
 * `proofs`, `needs-proof`).
 *
 *   a link          an http or https address, checked for its form only and never fetched;
 *   a file          handed back to the hub (the hub checks it is there);
 *   a pull request  as the desk checked it (open or merged, as asked), with its address;
 *   an email        a statement that it was sent (unit S26): who it went to, one line of 1 to 200
 *                   characters, and maybe its subject. Spot does not check it ("not checked").
 *
 * The sender may name the kinds they want (The Definition of Done's proofs); then each of those
 * must hold too. When they name none, any one artifact will do.
 */

/**
 * Does this artifact hold? Its own check said so, and it is there: a link of the right form, a
 * file's id, a pull request's address (checked as ever: by the desk, from what its checker says),
 * which is an http or https address as a link is: "#12" or "none" is no pull request.
 */
export function artifactHolds(proof: Proof): boolean {
  if (!proof.ok) return false;
  if (proof.kind === "file") return proof.value.trim() !== "";
  if (proof.kind === "email") return SentTo.safeParse(proof.value).success;
  return Link.safeParse(proof.value).success;
}

/**
 * Is this artifact one Spot checks? An email is not (unit S26): it holds when the statement that it
 * was sent is there, and where an artifact's state is shown it says "not checked".
 */
export const checked = (kind: ProofKind): boolean => kind !== "email";

/** At least one artifact holds. */
export const anyArtifact = (proofs: readonly Proof[]): boolean => proofs.some(artifactHolds);

/** The kinds asked for that do not hold, in the order asked. */
export const unheldKinds = (kinds: readonly ProofKind[], proofs: readonly Proof[]): ProofKind[] =>
  kinds.filter((kind) => !proofs.some((proof) => proof.kind === kind && artifactHolds(proof)));

/** Why a task is not done, or sent to review, without one. */
export const ARTIFACT_MISSING =
  "Hand back an artifact first: a link, a file, a pull request or an email that shows the work.";
