import { execFile } from "node:child_process";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { Link, type Proof, type ProofKind, type ReportedEmail, SentTo } from "@spot/core";

/*
 * The artifacts (the code's proofs) of The Definition of Done (design section 7, "Artifacts"): what
 * the agent's report names is checked before a task counts as done.
 *
 * - pr-open, pr-merged: the first `PR:` address, asked of the checker. pr-open is met by OPEN or
 *   MERGED, and by any address the checker cannot tell about (UNKNOWN: no `gh`, or another host);
 *   pr-merged only by MERGED.
 * - file: every `FILE:` path that exists inside the run's folder or the task's `out/` is uploaded
 *   to the hub; met when at least one was.
 * - link: the first `LINK:` address that is an http or https address (its form only; never
 *   fetched).
 * - email (unit S26): the first `EMAIL:` line that says who it went to (one line of 1 to 200
 *   characters), with its subject when given. Spot does not check it: the statement is the artifact.
 *
 * An artifact always (unit S22): what the report names beyond the kinds asked for is checked too,
 * and kept when it holds (a pull request as pr-open would be), so a task that asks for no kind
 * has one, and a kind that did not hold may be accepted by hand beside another that did.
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

/**
 * What a `SPOT: done` report names. `emails` (unit S26) is left out of what was kept before it, and
 * read as none.
 */
export type Named = { prs: string[]; files: string[]; links: string[]; emails?: ReportedEmail[] };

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

/** A pull request's state, asked of the checker; UNKNOWN when it cannot say. */
async function stateOf(checker: ProofChecker, address: string): Promise<PullRequestState> {
  try {
    return await checker.checkPullRequest(address);
  } catch {
    return "UNKNOWN";
  }
}

/** Uploads each file named that is inside the roots; a held file proof for each one uploaded. */
async function handBack(paths: string[], context: ProofContext): Promise<Proof[]> {
  const uploaded: Proof[] = [];
  for (const path of paths) {
    const full = inside(resolve(context.folder, path), context.roots);
    if (!full) {
      context.note(`Not handed back: ${path} is not a file in the run's folder or out/.`);
      continue;
    }
    const file = await context.upload(full);
    if (file) uploaded.push({ kind: "file", value: file.id, ok: true, name: file.name });
  }
  return uploaded;
}

/** The first link named that is an http or https address. */
const goodLink = (links: string[]): string | undefined =>
  links.find((link) => Link.safeParse(link).success);

/** An email reported as an artifact: who it went to, and its subject when it has one. */
const emailProof = (email: ReportedEmail): Proof => {
  const ok = SentTo.safeParse(email.to).success;
  return {
    kind: "email",
    value: email.to.trim(),
    ok,
    ...(email.subject ? { subject: email.subject } : {}),
  };
};

/** The first email named that says who it went to. */
const goodEmail = (emails: ReportedEmail[] = []): ReportedEmail | undefined =>
  emails.find((email) => SentTo.safeParse(email.to).success);

/**
 * The proofs, one for each kind asked for (a file proof for each file handed back), then what the
 * report named beyond those kinds that holds (unit S22). Proofs met before (`previous`) are kept as
 * they are and not checked again.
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
        const state = await stateOf(context.checker, address);
        const ok =
          kind === "pr-merged"
            ? state === "MERGED"
            : state === "OPEN" || state === "MERGED" || state === "UNKNOWN";
        proofs.push({ kind, value: address, ok });
        break;
      }
      case "file": {
        const uploaded = await handBack(named.files, context);
        proofs.push(...(uploaded.length > 0 ? uploaded : [{ kind, value: "", ok: false }]));
        break;
      }
      case "link": {
        const address = goodLink(named.links);
        proofs.push({ kind, value: address ?? named.links[0] ?? "", ok: address !== undefined });
        break;
      }
      case "email": {
        const email = goodEmail(named.emails) ?? named.emails?.[0];
        proofs.push(email ? emailProof(email) : { kind, value: "", ok: false });
        break;
      }
    }
  }
  return [...proofs, ...(await beyond(kinds, named, previous, context))];
}

/**
 * What the report named beyond the kinds asked for, when it holds (unit S22): a pull request (as
 * pr-open is checked), the files handed back, a link, an email (unit S26). Those held before are
 * kept as they are; one that does not hold is left out, for nobody asked for it.
 */
async function beyond(
  kinds: ProofKind[],
  named: Named,
  previous: Proof[],
  context: ProofContext,
): Promise<Proof[]> {
  const asked = new Set<ProofKind>(kinds);
  const kept = previous.filter((proof) => proof.ok && !asked.has(proof.kind));
  const has = (...some: ProofKind[]) => kept.some((proof) => some.includes(proof.kind));
  const more: Proof[] = [...kept];
  const pr = named.prs[0];
  if (pr && !asked.has("pr-open") && !asked.has("pr-merged") && !has("pr-open", "pr-merged")) {
    const state = await stateOf(context.checker, pr);
    if (state !== "CLOSED") more.push({ kind: "pr-open", value: pr, ok: true });
  }
  if (!asked.has("file") && !has("file")) more.push(...(await handBack(named.files, context)));
  const link = goodLink(named.links);
  if (link && !asked.has("link") && !has("link"))
    more.push({ kind: "link", value: link, ok: true });
  const email = goodEmail(named.emails);
  if (email && !asked.has("email") && !has("email")) more.push(emailProof(email));
  return more;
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
