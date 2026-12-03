import { execFile } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import type { Proof, ProofKind } from "@spot/core";

/*
 * The proofs of The Definition of Done (design section 7, "Proofs"): what the agent's report
 * names is checked before a task counts as done.
 *
 * - pr-open, pr-merged: the first `PR:` address, asked of the checker. pr-open is met by OPEN or
 *   MERGED, and by any address the checker cannot tell about (UNKNOWN: no `gh`, or another host);
 *   pr-merged only by MERGED.
 * - file: every `FILE:` path that exists inside the run's folder or the task's `out/` is uploaded
 *   to the hub; met when at least one was.
 * - link: the first `LINK:` address that starts with http:// or https://.
 */

export type PullRequestState = "OPEN" | "MERGED" | "CLOSED" | "UNKNOWN";

export type ProofChecker = {
  checkPullRequest(address: string): Promise<PullRequestState>;
};

const states: readonly PullRequestState[] = ["OPEN", "MERGED", "CLOSED", "UNKNOWN"];
const asState = (text: string): PullRequestState => {
  const word = text.trim().toUpperCase();
  return (states as readonly string[]).includes(word) ? (word as PullRequestState) : "UNKNOWN";
};

export const githubPullRequest = /^https:\/\/github\.com\/[^/\s]+\/[^/\s]+\/pull\/\d+\/?$/;

/** Asks `gh pr view <address> --json state`; UNKNOWN without `gh`, or for another host. */
export function ghChecker(command = "gh"): ProofChecker {
  return {
    checkPullRequest(address) {
      if (!githubPullRequest.test(address)) return Promise.resolve("UNKNOWN");
      return new Promise((done) => {
        execFile(
          command,
          ["pr", "view", address, "--json", "state"],
          { timeout: 30_000 },
          (error, out) => {
            if (error) return done("UNKNOWN");
            try {
              done(asState(String(JSON.parse(String(out)).state ?? "")));
            } catch {
              done("UNKNOWN");
            }
          },
        );
      });
    },
  };
}

/** For the scripted agent: the text of `<home>/fake-pr-state`, or OPEN when there is none. */
export function fileChecker(path: string): ProofChecker {
  return {
    async checkPullRequest() {
      try {
        return asState(readFileSync(path, "utf8"));
      } catch {
        return "OPEN";
      }
    },
  };
}

/**
 * The desk's own checker: the file `<home>/fake-pr-state` with SPOT_FAKE_AGENT=1, `gh` otherwise.
 * SPOT_SCRIPTED_AGENT=1 changes nothing here: it only adds the scripted agent.
 */
export function deskChecker(home: string, env: NodeJS.ProcessEnv = process.env): ProofChecker {
  return env.SPOT_FAKE_AGENT === "1" ? fileChecker(join(home, "fake-pr-state")) : ghChecker();
}

/** What a `SPOT: done` report names. */
export type Named = { prs: string[]; files: string[]; links: string[] };

export type ProofContext = {
  checker: ProofChecker;
  /** The run's folder: a relative `FILE:` path is read from here. */
  folder: string;
  /** Folders a handed-back file may be in. */
  roots: string[];
  /** Uploads the file to the hub; its id and name, or null when it could not be. */
  upload(path: string): Promise<{ id: string; name: string } | null>;
  /** Says something about a proof in the run's log. */
  note(text: string): void;
};

/**
 * The proofs, one for each kind asked for (a file proof for each file handed back). Proofs met
 * before (`previous`) are kept as they are and not checked again.
 */
export async function checkProofs(
  kinds: ProofKind[],
  named: Named,
  previous: Proof[],
  context: ProofContext,
): Promise<Proof[]> {
  const proofs: Proof[] = [];
  for (const kind of kinds) {
    const met = previous.filter((proof) => proof.kind === kind && proof.ok);
    if (met.length > 0) {
      proofs.push(...met);
      continue;
    }
    switch (kind) {
      case "pr-open":
      case "pr-merged": {
        const address = named.prs[0] ?? "";
        if (address === "") {
          proofs.push({ kind, value: "", ok: false });
          break;
        }
        let state: PullRequestState;
        try {
          state = await context.checker.checkPullRequest(address);
        } catch {
          state = "UNKNOWN";
        }
        const ok =
          kind === "pr-merged"
            ? state === "MERGED"
            : state === "OPEN" || state === "MERGED" || state === "UNKNOWN";
        proofs.push({ kind, value: address, ok });
        break;
      }
      case "file": {
        const uploaded: Proof[] = [];
        for (const path of named.files) {
          const full = inside(resolve(context.folder, path), context.roots);
          if (!full) {
            context.note(`Not handed back: ${path} is not a file in the run's folder or out/.`);
            continue;
          }
          const file = await context.upload(full);
          if (file) uploaded.push({ kind, value: file.id, ok: true, name: file.name });
        }
        proofs.push(...(uploaded.length > 0 ? uploaded : [{ kind, value: "", ok: false }]));
        break;
      }
      case "link": {
        const address = named.links.find((link) => /^https?:\/\//i.test(link));
        proofs.push({ kind, value: address ?? named.links[0] ?? "", ok: address !== undefined });
        break;
      }
    }
  }
  return proofs;
}

/** The file's real path when it is a file inside one of the roots; null otherwise. */
function inside(path: string, roots: string[]): string | null {
  let real: string;
  try {
    real = realpathSync(path);
    if (!statSync(real).isFile()) return null;
  } catch {
    return null;
  }
  for (const root of roots) {
    let base: string;
    try {
      base = realpathSync(root);
    } catch {
      continue;
    }
    const rel = relative(base, real);
    if (rel !== "" && !rel.startsWith(`..${sep}`) && rel !== ".." && !isAbsolute(rel)) return real;
  }
  return null;
}
