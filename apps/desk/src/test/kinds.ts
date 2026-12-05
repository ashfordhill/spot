import {
  type AskPromptInput,
  buildAskPrompt,
  buildRunPrompt,
  type RunPromptInput,
  type Task,
} from "@spot/core";
import type { Spot } from "../extensions/api.ts";
import { type ArtifactKind, ArtifactKinds } from "../extensions/kinds.ts";
import { askedKinds } from "../runs.ts";
import { ALWAYS, activate as spotArtifacts } from "../spot-artifacts/main.ts";

/*
 * For tests (unit S27): the kinds of artifact a desk has, made as the desk makes them: Spot's own
 * File, Link and Email through the registry, and, when asked, the GitHub extension's two from its
 * own main (extensions/github/main.js), with the pull request's state given by the test.
 */

type GitHubMain = {
  pullRequestKinds(state: (address: string) => Promise<string>): ArtifactKind[];
  activate(spot: Spot): void;
};

/** The GitHub extension's main, as the desk imports it. */
export const github: GitHubMain = await import(
  new URL("../../../../extensions/github/main.js", import.meta.url).href
);

/** The folder of the extensions Spot ships. */
export const shippedFolder = new URL("../../../../extensions", import.meta.url).pathname;

export type TestKinds = {
  /** Registers the GitHub extension's kinds too, the state of every pull request from `state`. */
  github?: boolean;
  state?: () => Promise<string>;
  checkMs?: number;
};

/** A registry with Spot's own kinds (and GitHub's, when asked). */
export function testKinds(options: TestKinds = {}): ArtifactKinds {
  const kinds = new ArtifactKinds(() => {}, options.checkMs);
  const icon = (from: string) => (file: string) => `/extensions/${from}/${file}`;
  spotArtifacts({
    artifacts: { register: (kind: ArtifactKind) => kinds.register("spot", kind, icon("spot")) },
  } as unknown as Spot);
  if (options.github) {
    const state = options.state ?? (async () => "OPEN");
    for (const kind of github.pullRequestKinds(state)) {
      kinds.register("github", kind, icon("github"));
    }
  }
  return kinds;
}

type PromptTask = Pick<Task, "title" | "done">;

/** A run's first message, as the desk writes it with these kinds. */
export function runPrompt(
  task: PromptTask,
  more: Omit<RunPromptInput, "task" | "kinds" | "always">,
  kinds: ArtifactKinds = testKinds({ github: true }),
): string {
  return buildRunPrompt({ task, ...more, kinds: askedKinds(kinds, task), always: ALWAYS });
}

/** An ask's first message, as the desk writes it with these kinds. */
export function askPrompt(
  task: PromptTask & Pick<Task, "prompt">,
  more: Omit<AskPromptInput, "task" | "labels">,
  kinds: ArtifactKinds = testKinds({ github: true }),
): string {
  return buildAskPrompt({
    task,
    ...more,
    labels: askedKinds(kinds, task).map((kind) => kind.label),
  });
}
