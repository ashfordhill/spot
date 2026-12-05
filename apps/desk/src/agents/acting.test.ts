import { describe, expect, it } from "vitest";
import { askPrompt, runPrompt } from "../test/kinds.ts";
import {
  askAnswer,
  askFirstLine,
  askKind,
  type Brief,
  beyondGoOn,
  CHECK_HEAD,
  checkNoFolder,
  checkNoPrompt,
  checkProofsUnmentioned,
  checksText,
  checkUncheckableDone,
  checkVagueWords,
  clip,
  ending,
  handBackFile,
  holdsACheck,
  missing,
  NOTHING_MISSING,
  namesAPlace,
  noted,
  planLine,
  planOf,
  promptAlso,
  readBrief,
  refusalOf,
  titleWords,
  using,
} from "./acting.ts";

/*
 * The acted way's words (unit S18): what the scripted agent reads back from its message, the names
 * it makes from the title, and the checks it lists before running.
 */

const brief = (more: Partial<Brief> = {}): Brief => ({
  title: "Add the health endpoint",
  sender: "Bob",
  prompt: "Add GET /health next to /ready. It answers 200 with the version from package.json.",
  done: "GET /health answers 200 with the version.",
  asked: [],
  hands: [],
  always: [],
  attachments: [],
  outFolder: null,
  question: null,
  cwd: "/work/feed-service",
  folder: "feed-service",
  ...more,
});

const runMessage = (prompt: string, proofs: string[] = [], attachments: string[] = []) =>
  runPrompt(
    { title: "Write the release notes for 3.1", done: { text: "The notes are written.", proofs } },
    {
      senderName: "Mo",
      prompt,
      attachmentPaths: attachments,
      outFolder: "/home/a/.spot/tasks/t/out",
    },
  );

describe("reading the task back from its message", () => {
  it("finds the title, sender, prompt, Definition of Done, artifacts, attachments and out folder", () => {
    const read = readBrief(
      runMessage("Group them.\n\nFeatures first.", ["file", "link"], ["/in/a.log"]),
      "/work/shop-web",
    );
    expect(read).toEqual({
      title: "Write the release notes for 3.1",
      sender: "Mo",
      prompt: "Group them.\n\nFeatures first.",
      done: "The notes are written.",
      asked: ["File", "Link"],
      // Unit S27: the report line each kind's sentence names; it knows no kind.
      hands: [
        { word: "FILE", template: "<its path>", label: "File" },
        { word: "LINK", template: "<address>", label: "Link" },
      ],
      always: [
        { word: "LINK", template: "<address>", label: null },
        { word: "FILE", template: "<path>", label: null },
      ],
      attachments: ["/in/a.log"],
      outFolder: "/home/a/.spot/tasks/t/out",
      question: null,
      cwd: "/work/shop-web",
      folder: "shop-web",
    });
  });

  it("quotes a sentence of the prompt whole up to 160 characters, and a longer one as cut (unit S25)", () => {
    const also =
      "In shop-web, show it on the cart page under the total, as 'Arrives by' and the date, and show nothing when a quote has no estimate.";
    const plan = planOf(
      readBrief(runMessage(`The shipping service returns a date. ${also}`), "/w"),
    );
    expect(promptAlso(plan)?.text).toBe(`The prompt also says: ${also} Doing that as well.`);
    expect(planLine(plan).text).toContain("The shipping service returns a date.");
    const long = `${"Make it fast ".repeat(20).trim()}.`;
    const cut = planOf(readBrief(runMessage(long), "/w"));
    expect(planLine(cut).text).toMatch(/Make it fast…/);
  });

  it("leaves the scripted agent's marks out of the prompt it reads (unit S25)", () => {
    const read = readBrief(runMessage("[slow] [ask: Which store?] [noproof]\nGroup them."), "/w");
    expect(read.prompt).toBe("Group them.");
  });

  it("reads no prompt as none, and an ask's question", () => {
    expect(readBrief(runMessage(""), "/w").prompt).toBe("");
    const asked = askPrompt(
      { title: "Tidy", prompt: "", done: { text: "Tidy.", proofs: ["github:pr-open"] } },
      { senderName: "Mo", attachmentPaths: [], question: "what is unclear here?" },
    );
    expect(readBrief(asked, "/w")).toMatchObject({
      title: "Tidy",
      done: "Tidy.",
      asked: ["Pull request · open"],
      hands: [],
      question: "what is unclear here?",
    });
  });

  it("knows a message that is not a task", () => {
    expect(readBrief("Go on.", "/w")).toMatchObject({ title: "", prompt: "", done: "" });
  });
});

describe("names made from the title", () => {
  it("leave out the verb, small words and bare numbers", () => {
    expect(titleWords("Fix the flaky checkout test")).toEqual(["checkout", "test"]);
    expect(titleWords("Bump the SDK to 4.2")).toEqual(["sdk"]);
    expect(titleWords("Audit the S3 bucket rules")).toEqual(["s3", "bucket", "rules"]);
    expect(titleWords("Write the on-call notes")).toEqual(["on-call", "notes"]);
  });

  it("make a file of code with its test, or of Markdown for documents", () => {
    expect(planOf(brief({ title: "Rename the billing flags" }))).toMatchObject({
      word: "billing",
      name: "billing-flags",
      file: "src/billing-flags.ts",
      test: "src/billing-flags.test.ts",
      check: "pnpm test",
    });
    expect(planOf(brief({ title: "Write the release notes for 3.1" }))).toMatchObject({
      name: "release-notes",
      doc: true,
      file: "docs/release-notes.md",
      test: null,
      handBack: "release-notes.md",
    });
    expect(planOf(brief({ title: "Bump the SDK to 4.2" })).word).toBe("SDK");
  });

  it("make a migration for the database and the Dockerfile for the container image", () => {
    expect(planOf(brief({ title: "Add an index on orders.created_at" }))).toMatchObject({
      file: "migrations/index-orders.sql",
      test: "src/index-orders.test.ts",
    });
    expect(planOf(brief({ title: "Backfill the currency column on orders" })).file).toMatch(
      /^migrations\/.+\.sql$/,
    );
    const image = planOf(brief({ title: "Bump the Node image to 24 in shop-web" }));
    expect(image).toMatchObject({ file: "Dockerfile", test: null, check: "pnpm test" });
    // An image of something else is code: "the image proxy" is a service.
    expect(planOf(brief({ title: "Cut the image proxy's cold start" })).file).toBe(
      "src/image-proxy.ts",
    );
  });

  it("name the test after The Definition of Done's first clause", () => {
    expect(planOf(brief()).testName).toBe("GET /health answers 200 with the version");
    expect(
      planOf(brief({ done: "No billing flag has its old name, and the docs page lists them." }))
        .testName,
    ).toBe("no billing flag has its old name");
    // A colon inside a word does not end the clause.
    expect(
      planOf(brief({ done: "shop-web's Docker image is on node:24-slim, and the build passes." }))
        .testName,
    ).toBe("shop-web's Docker image is on node:24-slim");
  });

  it("are the same for the same title, whatever else is given", () => {
    expect(planOf(brief({ prompt: "" }))).toMatchObject({
      base: planOf(brief()).base,
      file: planOf(brief()).file,
    });
  });
});

describe("the tool a [deny] is refused", () => {
  it("fits the task's last step", () => {
    expect(refusalOf(planOf(brief({ title: "Push the orders migration branch" })))).toEqual({
      tool: "Bash",
      input: "git push origin orders-migration",
    });
    expect(refusalOf(planOf(brief({ title: "Tag the 2.8 release" })))).toEqual({
      tool: "Bash",
      input: "git push origin v2.8.0",
    });
    expect(refusalOf(planOf(brief({ title: "Bump the SDK to 4.2" })))).toEqual({
      tool: "Bash",
      input: "pnpm publish",
    });
    // Otherwise a push or a write outside the folder, by the seed.
    const other = refusalOf(planOf(brief()));
    expect([`git push origin health-endpoint`, "/work/shared/health-endpoint.json"]).toContain(
      other.input,
    );
  });
});

describe("what it says of what it was told", () => {
  it("takes in a message and an answer, up to 120 characters", () => {
    expect(noted("use the staging bucket instead")).toBe("Noted: use the staging bucket instead.");
    expect(using("Main.")).toBe("Using main.");
    expect(using("GET first")).toBe("Using GET first.");
    expect(using("Rename both, and change shop-web in the same pull request.")).toBe(
      "Will do: rename both, and change shop-web in the same pull request.",
    );
    const long = "a ".repeat(90);
    expect(noted(long).length).toBeLessThanOrEqual("Noted: ".length + 120);
    expect(clip("one two three four", 10)).toBe("one two…");
  });

  it("reads what a message says beyond carrying on (unit S25)", () => {
    expect(beyondGoOn("Carry on.")).toBe("");
    expect(beyondGoOn("continue")).toBe("");
    expect(beyondGoOn("Carry on, and keep the wait under ten seconds in all.")).toBe(
      "keep the wait under ten seconds in all.",
    );
    expect(beyondGoOn("Go on, then use the eu store.")).toBe("use the eu store.");
    expect(beyondGoOn("Use the eu store.")).toBe("Use the eu store.");
    expect(beyondGoOn("Continuous builds are failing.")).toBe("Continuous builds are failing.");
  });

  it("says a message whole up to 120 characters, and a cut one as cut (unit S25)", () => {
    const told =
      "The two failing tests sort by relevance; keep the old order for ties and run them again.";
    expect(noted(told)).toBe(`Noted: ${told}`);
    const longer = `${told} Then look at the facets too, they were slow on the benchmark last week as well.`;
    const said = noted(longer);
    expect(said.endsWith("…")).toBe(true);
    expect(said).not.toMatch(/\.$/);
    expect(ending("one two three four", 10)).toBe("one two…");
    expect(ending("one two.", 10)).toBe("one two.");
  });
});

describe("before running I would check", () => {
  it("says when there is no prompt", () => {
    expect(checkNoPrompt(brief({ prompt: "  " }))).toMatch(/^There is no prompt/);
    expect(checkNoPrompt(brief())).toBeNull();
  });

  it("says when the prompt names no folder or file", () => {
    expect(namesAPlace("Rewrite tools/import in Go.")).toBe(true);
    expect(namesAPlace("The version is in package.json.")).toBe(true);
    expect(namesAPlace("Look in src/ first.")).toBe(true);
    expect(namesAPlace("Every route under /feed, see https://example.com/a/b.")).toBe(false);
    expect(checkNoFolder(brief({ prompt: "Make it faster." }), "health")).toBe(
      'The prompt names no folder or file, so I would have to find where "health" lives in feed-service myself.',
    );
    expect(checkNoFolder(brief(), "health")).toBeNull();
    // With no prompt at all, that is said once, by the first check.
    expect(checkNoFolder(brief({ prompt: "" }), "health")).toBeNull();
  });

  it("says which artifact asked for the prompt does not mention, by its label", () => {
    const asked = ["Pull request · merged", "File", "Link"];
    expect(checkProofsUnmentioned(brief({ asked }))).toEqual([
      'The Definition of Done asks for "Pull request · merged", and the prompt does not mention it.',
      'The Definition of Done asks for "File", and the prompt does not mention it.',
      'The Definition of Done asks for "Link", and the prompt does not mention it.',
    ]);
    const said = "Open a pull request, hand the notes back as files and give me the link.";
    expect(checkProofsUnmentioned(brief({ prompt: said, asked }))).toEqual([]);
    expect(checkProofsUnmentioned(brief({ prompt: "", asked: ["File"] }))).toEqual([]);
  });

  it("says when The Definition of Done has no number or name to check it by", () => {
    expect(holdsACheck("GET /health answers 200.")).toBe(true);
    expect(holdsACheck("The importer reads every file the old one read, in Go.")).toBe(true);
    expect(holdsACheck("It loads in under a second.")).toBe(true);
    expect(holdsACheck("Every page of the docs reads well in the dark.")).toBe(false);
    expect(checkUncheckableDone(brief({ done: "Every page of the docs reads well." }))).toBe(
      'The Definition of Done has no number or name to check it by: "Every page of the docs reads well."',
    );
    expect(checkUncheckableDone(brief())).toBeNull();
  });

  it('says when words such as "fast", "better" or "clean" have no measure', () => {
    expect(
      checkVagueWords(
        brief({ title: "Make the search faster", prompt: "Clean it up.", done: "It is better." }),
      ),
    ).toEqual([
      '"faster" has no measure: how much faster?',
      '"clean" has no measure: what counts as clean?',
      '"better" has no measure: better by what?',
    ]);
    // A measure in The Definition of Done, or in the word's own sentence, is enough.
    expect(checkVagueWords(brief({ title: "Make it fast", done: "It loads in 200 ms." }))).toEqual(
      [],
    );
    expect(
      checkVagueWords(brief({ title: "Make it twice as fast", done: "It is quick." })),
    ).toEqual(['"quick" has no measure: how quick is quick enough?']);
  });

  it('lists them under its head, or says "Nothing is missing that I can see."', () => {
    const vague = planOf(brief({ prompt: "", done: "Every page reads well.", title: "Tidy it" }));
    expect(missing(vague)).toHaveLength(3);
    expect(checksText(vague).split("\n")[0]).toBe(CHECK_HEAD);
    expect(checksText(vague).split("\n").slice(1)).toEqual(
      missing(vague).map((line) => `- ${line}`),
    );
    expect(checksText(planOf(brief()))).toBe(`${CHECK_HEAD}\n${NOTHING_MISSING}`);
  });
});

describe("answering a question about a task (the ask panel)", () => {
  const plan = planOf(brief({ asked: ["Pull request · open"] }));

  it("knows the kind of question", () => {
    expect(askKind("what is unclear here?")).toBe("unclear");
    expect(askKind("Is anything missing?")).toBe("unclear");
    expect(askKind("How long will this take?")).toBe("effort");
    expect(askKind("how hard is it")).toBe("effort");
    expect(askKind("What does this task want?")).toBe("want");
    expect(askKind("Can you explain it?")).toBe("want");
    expect(askKind("Is it safe to run on Friday?")).toBe("other");
  });

  it("answers each kind from the task", () => {
    expect(askFirstLine(plan, "what is unclear here?")).toBe(
      'Some things in "Add the health endpoint" are not said; the list is below.',
    );
    expect(askFirstLine(planOf(brief()), "what is unclear here?")).toBe(
      '"Add the health endpoint" reads clearly to me.',
    );
    expect(askFirstLine(plan, "what does it want?")).toBe(
      "It asks me to add the health endpoint, and it is done when GET /health answers 200 with the version.",
    );
    expect(askFirstLine(plan, "how long?")).toBe(
      'About 6 steps: read the README, find where "health" is used, change src/health-endpoint.ts, add a test in src/health-endpoint.test.ts, run pnpm test and hand back the pull request · open. Most of the time would go on pnpm test.',
    );
    expect(askFirstLine(plan, "Is it safe on Friday?")).toBe(
      'You asked: Is it safe on Friday? If I ran it now, I would read the README, find where "health" is used, change src/health-endpoint.ts, add a test in src/health-endpoint.test.ts, run pnpm test and hand back the pull request · open.',
    );
  });

  it("always ends with what it would check", () => {
    for (const question of ["what is unclear here?", "how long?", "what does it want?", "why?"]) {
      expect(askAnswer(plan, question).checks).toBe(
        `${CHECK_HEAD}\n- The Definition of Done asks for "Pull request · open", and the prompt does not mention it.`,
      );
    }
  });
});

describe("the file it hands back (unit S31)", () => {
  const plan = planOf(readBrief(runMessage("Find out why checkout p95 doubled."), "/w"));

  it("holds what its name says: a CSV, a PNG, a PDF; text for anything else", () => {
    const csv = String(handBackFile(plan, [], "/w/out/checkout-p95.csv"));
    expect(csv.split("\n")[0]).toBe("hour,p95_ms,requests,errors");
    expect(csv.trimEnd().split("\n")).toHaveLength(25);
    const png = handBackFile(plan, [], "cart-estimate.png") as Buffer;
    expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const pdf = (handBackFile(plan, [], "load-test-report.pdf") as Buffer).toString("latin1");
    expect(pdf.startsWith("%PDF-1.4")).toBe(true);
    expect(pdf.trimEnd().endsWith("%%EOF")).toBe(true);
    expect(pdf).toContain("(# Write the release notes for 3.1) Tj");
    const md = handBackFile(plan, ["src/notes.ts"], "notes.md");
    expect(String(md)).toContain("- src/notes.ts changed");
    // The same task gives the same file.
    expect(handBackFile(plan, [], "a.png")).toEqual(handBackFile(plan, [], "b.png"));
  });
});
