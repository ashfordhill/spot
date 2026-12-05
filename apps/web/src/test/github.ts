import type { ArtifactKindInfo, ExtensionInfo } from "@spot/core";
import { useDesk } from "../store.ts";
import { extensionInfo } from "../testing.ts";

/*
 * The GitHub extension, as a desk lists it, for the tests that need a kind of an extension (unit
 * S27): its two kinds of artifact, their labels as a task carries them, and the extension itself as
 * Spot ships it (not installed). The screens name no kind; only the tests may.
 */

const kind = (name: string, label: string, hue: number): ArtifactKindInfo => ({
  id: `github:${name}`,
  label,
  icon: "/extensions/github/github.svg",
  hue,
  ask: "link",
  hint: "The pull request's address",
  from: "github",
});

/** Their colours (unit S38): open a green, merged a purple, as the extension gives them. */
export const PR_OPEN = kind("pr-open", "Pull request · open", 150);
export const PR_MERGED = kind("pr-merged", "Pull request · merged", 310);

/** GitHub's two kinds, in the order the extension registers them. */
export const GITHUB_KINDS: ArtifactKindInfo[] = [PR_OPEN, PR_MERGED];

/** The labels a task asking for GitHub's kinds carries (`done.labels`). */
export const GITHUB_LABELS: Record<string, string> = {
  [PR_OPEN.id]: PR_OPEN.label,
  [PR_MERGED.id]: PR_MERGED.label,
};

/** The GitHub extension as Spot ships it: there to install, not installed. */
export const github = (more: Partial<ExtensionInfo> = {}): ExtensionInfo =>
  extensionInfo("github", {
    name: "GitHub",
    description: "Pull requests as artifacts.",
    path: "/home/ash/github/spot/extensions/github",
    shipped: true,
    installed: false,
    enabled: false,
    icon: "/extensions/github/github.svg",
    view: null,
    adds: { kinds: 2, agents: 0, routes: 0 },
    ...more,
  });

/** Puts GitHub's kinds into the store, after the desk's own, as once it is installed. */
export function withGithubKinds(): void {
  useDesk.setState((desk) => ({ kinds: [...desk.kinds, ...GITHUB_KINDS] }));
}
