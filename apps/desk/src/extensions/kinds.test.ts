import { ArtifactKindInfo } from "@spot/core";
import { describe, expect, it } from "vitest";
import { givenProof } from "../proofs.ts";
import { ALWAYS } from "../spot-artifacts/main.ts";
import { testKinds } from "../test/kinds.ts";
import { type ArtifactKind, ArtifactKinds, CHECK_MS } from "./kinds.ts";

/*
 * The registry of kinds of artifact (unit S27): what `spot.artifacts.register` takes, the ids it
 * makes, taking one away, and the check: holds, does not hold, throws, takes too long, or is not
 * there ("not checked"). Spot's own File, Link and Email go through it as any extension's kind.
 */

const kind = (more: Partial<ArtifactKind> = {}): ArtifactKind => ({
  id: "deploy",
  label: "Deploy",
  ask: "link",
  hint: "The deploy's address",
  report: "This Spot asks for a deploy: give its address on a line DEPLOY: <its address>.",
  ...more,
});

const at = { task: null, folder: null };
const url = "https://ci.example.test/deploys/9";

describe("registering a kind", () => {
  it("names an extension's kind <extension>:<id>, Spot's own by its id alone, in the order registered", () => {
    let told = 0;
    const kinds = new ArtifactKinds(() => {
      told += 1;
    });
    kinds.register("spot", kind({ id: "note", ask: "text" }));
    kinds.register("acme", kind(), (file) => `/extensions/acme/${file}`);
    expect(kinds.list().map((one) => one.id)).toEqual(["note", "acme:deploy"]);
    expect(told).toBe(2);
    expect(kinds.get("acme:deploy")).toMatchObject({
      from: "acme",
      label: "Deploy",
      icon: null,
      hue: null,
      line: "DEPLOY",
      check: null,
    });
    expect(kinds.info()[1]).toEqual({
      id: "acme:deploy",
      label: "Deploy",
      icon: null,
      hue: null,
      ask: "link",
      hint: "The deploy's address",
      from: "acme",
    });
    expect(kinds.count("acme")).toBe(1);
  });

  it("gives its icon's address, and its own line's word when it names one", () => {
    const kinds = new ArtifactKinds();
    kinds.register("acme", kind({ icon: "deploy.svg", line: "SHIPPED" }), (file) => `/x/${file}`);
    expect(kinds.get("acme:deploy")).toMatchObject({ icon: "/x/deploy.svg", line: "SHIPPED" });
  });

  it("keeps its hue, 0 to 360, and gives it in the list; null when left out", () => {
    const kinds = new ArtifactKinds();
    kinds.register("acme", kind({ hue: 40 }));
    kinds.register("acme", kind({ id: "red", hue: 0 }));
    kinds.register("acme", kind({ id: "round", hue: 360 }));
    kinds.register("acme", kind({ id: "half", hue: 212.5 }));
    kinds.register("acme", kind({ id: "plain" }));
    expect(kinds.get("acme:deploy")?.hue).toBe(40);
    expect(kinds.info().map((one) => [one.id, one.hue])).toEqual([
      ["acme:deploy", 40],
      ["acme:red", 0],
      ["acme:round", 360],
      ["acme:half", 212.5],
      ["acme:plain", null],
    ]);
    for (const one of kinds.info()) expect(ArtifactKindInfo.parse(one)).toEqual(one);
  });

  it("refuses a hue that is not a number from 0 to 360: no colour by name or by hex, no lightness", () => {
    const kinds = new ArtifactKinds();
    const words = "spot.artifacts.register: hue is a number from 0 to 360, or left out.";
    for (const hue of ["150", "#9f0", "lime", Number.NaN, Infinity, -Infinity, -1, 361, null, {}]) {
      expect(() => kinds.register("acme", { ...kind(), hue } as unknown as ArtifactKind)).toThrow(
        words,
      );
    }
    expect(kinds.list()).toEqual([]);
  });

  it("refuses the same id twice", () => {
    const kinds = new ArtifactKinds();
    kinds.register("acme", kind());
    expect(() => kinds.register("acme", kind({ label: "Again" }))).toThrow(
      "spot.artifacts.register: acme:deploy is registered already.",
    );
    // Another extension's kind of the same name is its own.
    kinds.register("other", kind());
    expect(kinds.list().map((one) => one.id)).toEqual(["acme:deploy", "other:deploy"]);
  });

  it("refuses what is not a kind, saying why", () => {
    const kinds = new ArtifactKinds();
    const refused = (more: object) => () =>
      kinds.register("acme", { ...kind(), ...more } as ArtifactKind);
    expect(refused({ id: "Deploy" })).toThrow("id is lowercase letters, digits and dashes.");
    expect(refused({ id: "a:b" })).toThrow("id is lowercase letters, digits and dashes.");
    expect(refused({ label: " " })).toThrow("label is 1 to 80 characters.");
    expect(refused({ ask: "email" })).toThrow('ask is "link", "file" or "text".');
    expect(refused({ hint: 3 })).toThrow("hint is the field's words.");
    expect(refused({ report: "One.\nTwo." })).toThrow("report is one sentence, on one line.");
    expect(refused({ line: "SUMMARY" })).toThrow("line is a word in capitals");
    expect(refused({ line: "pr" })).toThrow("line is a word in capitals");
    expect(refused({ check: "yes" })).toThrow("check is a function, or left out.");
    expect(kinds.list()).toEqual([]);
  });

  it("gives back a function that takes it away, once", () => {
    let told = 0;
    const kinds = new ArtifactKinds(() => {
      told += 1;
    });
    const off = kinds.register("acme", kind());
    off();
    off();
    expect(kinds.list()).toEqual([]);
    expect(told).toBe(2);
    // Taken away, its id may be registered again.
    kinds.register("acme", kind());
    expect(kinds.get("acme:deploy")).not.toBeNull();
  });
});

describe("checking what is handed back", () => {
  it("holds when its check says so, with its note; not when it says not", async () => {
    const kinds = new ArtifactKinds();
    kinds.register(
      "acme",
      kind({
        check: ({ value }) =>
          value.includes("/deploys/")
            ? { holds: true, note: "Deployed." }
            : { holds: false, note: "Not a deploy." },
      }),
    );
    const deploy = kinds.get("acme:deploy");
    if (!deploy) throw new Error("not registered");
    expect(await kinds.check(deploy, { value: url }, at)).toEqual({
      ok: true,
      checked: true,
      note: "Deployed.",
    });
    expect(await kinds.check(deploy, { value: "https://ci.example.test/" }, at)).toEqual({
      ok: false,
      checked: true,
      note: "Not a deploy.",
    });
  });

  it("checks the form its ask names before its check: an address, a line of text, a file", async () => {
    const kinds = new ArtifactKinds();
    let asked = 0;
    const check = () => {
      asked += 1;
      return { holds: true };
    };
    kinds.register("acme", kind({ check }));
    kinds.register("acme", kind({ id: "words", ask: "text", check }));
    kinds.register("acme", kind({ id: "paper", ask: "file", check }));
    const [deploy, words, paper] = kinds.list();
    if (!deploy || !words || !paper) throw new Error("not registered");
    expect(await kinds.check(deploy, { value: "ci.example.test/deploys/9" }, at)).toEqual({
      ok: false,
      checked: true,
    });
    expect((await kinds.check(words, { value: "one\ntwo" }, at)).ok).toBe(false);
    expect((await kinds.check(paper, { value: "" }, at)).ok).toBe(false);
    expect(asked).toBe(0);
    expect((await kinds.check(words, { value: "Dana | Outage" }, at)).ok).toBe(true);
    expect(asked).toBe(1);
  });

  it("without a check it holds when it is given, not checked", async () => {
    const kinds = new ArtifactKinds();
    kinds.register("acme", kind());
    const deploy = kinds.get("acme:deploy");
    if (!deploy) throw new Error("not registered");
    expect(await kinds.check(deploy, { value: url }, at)).toEqual({ ok: true, checked: false });
    expect(await kinds.check(deploy, { value: "" }, at)).toEqual({ ok: false, checked: false });
  });

  it("a check that throws does not hold: not checked, with a note", async () => {
    const kinds = new ArtifactKinds();
    kinds.register(
      "acme",
      kind({
        check: () => {
          throw new Error("The CI cannot be reached.");
        },
      }),
    );
    kinds.register("acme", kind({ id: "rejects", check: () => Promise.reject(new Error("No.")) }));
    kinds.register("acme", kind({ id: "silent", check: () => undefined as never }));
    const [deploy, rejects, silent] = kinds.list();
    if (!deploy || !rejects || !silent) throw new Error("not registered");
    expect(await kinds.check(deploy, { value: url }, at)).toEqual({
      ok: false,
      checked: false,
      note: "Its check failed: The CI cannot be reached.",
    });
    expect((await kinds.check(rejects, { value: url }, at)).note).toBe("Its check failed: No.");
    expect(await kinds.check(silent, { value: url }, at)).toEqual({
      ok: false,
      checked: false,
      note: "Its check gave no answer.",
    });
  });

  it("a check that takes too long (10 s; here less) does not hold: not checked, with a note", async () => {
    expect(CHECK_MS).toBe(10_000);
    const kinds = new ArtifactKinds(() => {}, 50);
    kinds.register("acme", kind({ check: () => new Promise(() => {}) }));
    const deploy = kinds.get("acme:deploy");
    if (!deploy) throw new Error("not registered");
    expect(await kinds.check(deploy, { value: url }, at)).toEqual({
      ok: false,
      checked: false,
      note: "Its check took more than 0.05 s.",
    });
  });

  it("is told the task and the run's folder", async () => {
    const kinds = new ArtifactKinds();
    const seen: unknown[] = [];
    kinds.register(
      "acme",
      kind({
        check: (given, context) => {
          seen.push(given, context.folder);
          return { holds: true };
        },
      }),
    );
    const deploy = kinds.get("acme:deploy");
    if (!deploy) throw new Error("not registered");
    await kinds.check(deploy, { value: url }, { task: null, folder: "/work/shop" });
    expect(seen).toEqual([{ value: url }, "/work/shop"]);
  });
});

describe("Spot's own kinds, through the same registry", () => {
  const kinds = testKinds();

  it("are File, Link and Email, with no prefix", () => {
    expect(kinds.list().map((one) => [one.id, one.from, one.label, one.ask, one.line])).toEqual([
      ["file", "spot", "File", "file", "FILE"],
      ["link", "spot", "Link", "link", "LINK"],
      ["email", "spot", "Email", "text", "EMAIL"],
    ]);
    expect(kinds.list().map((one) => one.icon)).toEqual([
      "/extensions/spot/file.svg",
      "/extensions/spot/link.svg",
      "/extensions/spot/email.svg",
    ]);
  });

  it("each has its hue, and GitHub's two theirs", () => {
    expect(kinds.info().map((one) => one.hue)).toEqual([262, 195, 75]);
    const github = testKinds({ github: true }).info().slice(3);
    expect(github.map((one) => [one.id, one.hue])).toEqual([
      ["github:pr-open", 150],
      ["github:pr-merged", 310],
    ]);
  });

  it("a link holds by its form, never fetched; a file once it is at the hub; an email is not checked", async () => {
    const [file, link, email] = kinds.list();
    if (!file || !link || !email) throw new Error("not registered");
    expect(await kinds.check(link, { value: "https://shop.example.test/x" }, at)).toEqual({
      ok: true,
      checked: true,
    });
    expect((await kinds.check(link, { value: "javascript:alert(1)" }, at)).ok).toBe(false);
    expect(await kinds.check(file, { value: "a-file-id", name: "notes.md" }, at)).toEqual({
      ok: true,
      checked: true,
    });
    expect(await kinds.check(email, { value: "Dana | Outage" }, at)).toEqual({
      ok: true,
      checked: false,
    });
  });

  it("each says how an agent hands it back; and the sentence asked of every task names two", () => {
    expect(kinds.list().map((one) => one.report)).toEqual([
      "This Spot asks for a file: hand each one back on a line of its own, FILE: <its path>.",
      "This Spot asks for a link: give it on a line LINK: <address> (http or https).",
      "This Spot asks for an email: once it is sent, say so with EMAIL: <who it went to> | <its subject> (the subject may be left out).",
    ]);
    expect(ALWAYS).toContain("LINK: <address>");
    expect(ALWAYS).toContain("FILE: <path>");
  });
});

describe("what a person hands back by hand, as a kind", () => {
  const kinds = testKinds({ github: true, state: async () => "MERGED" });

  it("is the first kind asked for of that form that holds, then this desk's in order", async () => {
    const pr = "https://github.com/acme/shop/pull/3";
    const asked = ["github:pr-merged", "link"];
    expect(await givenProof("link", { value: pr }, asked, [], kinds, at)).toMatchObject({
      kind: "github:pr-merged",
      ok: true,
      label: "Pull request · merged",
    });
    // Held already: the next kind of that form.
    const held = [{ kind: "github:pr-merged", value: pr, ok: true }];
    expect(await givenProof("link", { value: pr }, asked, held, kinds, at)).toMatchObject({
      kind: "link",
      ok: true,
    });
    // Asked for nothing: the desk's own first kind of that form.
    expect(await givenProof("text", { value: "Dana" }, [], [], kinds, at)).toMatchObject({
      kind: "email",
      ok: true,
      checked: false,
    });
  });

  it("is of the first kind tried, not holding, when it holds for none", async () => {
    const open = testKinds({ github: true, state: async () => "OPEN" });
    const proof = await givenProof("link", { value: "nope" }, ["github:pr-merged"], [], open, at);
    expect(proof).toMatchObject({ kind: "github:pr-merged", ok: false, checked: true });
  });

  it("is nothing when the desk has no kind of that form", async () => {
    const none = new ArtifactKinds();
    expect(await givenProof("text", { value: "Dana" }, [], [], none, at)).toBeNull();
  });
});
