import { describe, expect, it } from "vitest";
import { LEFT_OUT, MOST_WORDS, runsOf, shownWord, usedWords } from "./words.ts";

/** The text and count of each, in order. */
const pairs = (prompts: string[]) => usedWords(prompts).map((word) => [word.text, word.count]);
const texts = (prompts: string[]) => usedWords(prompts).map((word) => word.text);
/** The same prompt three times over: every word in it is in three prompts. */
const thrice = (prompt: string) => [prompt, prompt, prompt];

describe("what a word is", () => {
  it("is letters, read without regard to capitals", () => {
    expect(runsOf("Maybe MAYBE maybe")).toEqual([["maybe", "maybe", "maybe"]]);
  });

  it("keeps an apostrophe inside a word, as the typographic one, and drops one at its ends", () => {
    expect(runsOf("don't won’t 'quoted' users'")).toEqual([["don’t", "won’t", "quoted", "users"]]);
  });

  it("leaves out what stands in code marks", () => {
    expect(runsOf("run `pnpm check` then ```\nconst maybe = 1\n``` after")).toEqual([
      ["run"],
      ["then"],
      ["after"],
    ]);
  });

  it("leaves out addresses and paths, and anything with a digit, a slash, an underscore, an at sign or a dot inside it", () => {
    const words = runsOf(
      "see https://shop.example.test/a and www.example.test then src/app.ts feature/login MAX_RETRIES ash@shop.test v2 3.1 s3 notes.md e.g. ok",
    ).flat();
    expect(words).toEqual(["see", "and", "then", "ok"]);
  });

  it("breaks the words around what it leaves out: they are not in a row", () => {
    expect(runsOf("update src/app.ts now")).toEqual([["update"], ["now"]]);
  });

  it("ends a sentence at a full stop, a question or an exclamation mark, and a line's end", () => {
    expect(runsOf("one two. three? four! five\nsix, seven")).toEqual([
      ["one", "two"],
      ["three"],
      ["four"],
      ["five"],
      ["six", "seven"],
    ]);
  });

  it("splits words joined by a hyphen", () => {
    expect(runsOf("step-by-step")).toEqual([["step", "by", "step"]]);
  });
});

describe("the common words", () => {
  it("leaves out the articles, the pronouns, be, have, do, the commonest prepositions, and and or", () => {
    for (const word of ["a", "the", "i", "you", "their", "this", "those", "is", "were", "has"]) {
      expect(LEFT_OUT.has(word), word).toBe(true);
    }
    for (const word of ["do", "did", "done", "of", "to", "in", "for", "with", "by", "as", "and"]) {
      expect(LEFT_OUT.has(word), word).toBe(true);
    }
    const prompts = [
      "The cat sat in a box.",
      "Their box is by the cat.",
      "It has this cat and a box.",
    ];
    expect(pairs(prompts)).toEqual([
      ["box", 3],
      ["cat", 3],
    ]);
    expect(usedWords(thrice("It is. That is that. Or it was. Do it with them."))).toEqual([]);
  });

  it("keeps the words that carry a manner of asking", () => {
    const manner = ["but", "maybe", "also", "just", "should", "must", "only", "please"];
    for (const word of [...manner, "not", "never", "always"]) {
      expect(LEFT_OUT.has(word), word).toBe(false);
    }
    const prompt = "But. Maybe. Also. Just. Should. Must. Only. Please. Not. Never. Always.";
    expect(texts(thrice(prompt))).toEqual([
      "also",
      "always",
      "but",
      "just",
      "maybe",
      "must",
      "never",
      "not",
      "only",
      "please",
      "should",
    ]);
  });

  it("keeps a contraction as a word of its own", () => {
    expect(texts(thrice("Don't. It's. I'm."))).toEqual(["don\u2019t", "I\u2019m", "it\u2019s"]);
  });

  it("writes the pronoun I as a capital", () => {
    expect(shownWord("i guess")).toBe("I guess");
    expect(shownWord("i\u2019m")).toBe("I\u2019m");
    expect(shownWord("idea it")).toBe("idea it");
    expect(texts(["I guess so.", "Fine, I guess.", "I guess we wait."])).toEqual(["I guess"]);
  });
});

describe("phrases", () => {
  it("keeps two or three words used together, in place of their words", () => {
    const prompts = [
      "Make sure the tests pass.",
      "Please make sure nothing breaks.",
      "Make sure it ships.",
    ];
    expect(pairs(prompts)).toEqual([["make sure", 3]]);
  });

  it("takes only the phrase's own uses away from its words", () => {
    const prompts = [
      "Make sure it works. Make a list.",
      "Make sure the page loads.",
      "Make sure nothing breaks. Make a plan.",
    ];
    // "make": 5 uses; "make sure" took 3, and the 2 left are in two prompts: it does not count.
    expect(pairs(prompts)).toEqual([["make sure", 3]]);
    // In a fourth prompt too, the 3 left are in three prompts: it counts, with 3.
    expect(pairs([...prompts, "Make the button blue."])).toEqual([
      ["make", 3],
      ["make sure", 3],
    ]);
  });

  it("keeps a phrase with a common word in it: for now, kind of", () => {
    const prompts = [
      "Leave it for now.",
      "For now, skip the docs.",
      "It is kind of slow, but fine for now.",
      "Kind of a mess.",
      "That is kind of odd.",
    ];
    expect(pairs(prompts)).toEqual([
      ["for now", 3],
      ["kind of", 3],
    ]);
  });

  it("keeps no phrase of common words alone, and none that begins or ends with an article", () => {
    const prompts = ["Put it in the box.", "The box is in the hall.", "Leave the box in the hall."];
    // "in the" is in three prompts, but holds no word of its own; "the box" begins with "the".
    expect(pairs(prompts)).toEqual([["box", 3]]);
  });

  it("keeps a phrase used at least half as often as the least used of its words, and no other", () => {
    const apart = ["Tests green.", "Tests green.", "Tests green.", "Tests. Tests. Tests. Tests."];
    const greens = "Green. Green. Green. Green.";
    // "tests green": 3 uses; "tests" and "green" 7 each: under half, so the words count alone.
    expect(pairs([...apart, greens])).toEqual([
      ["green", 7],
      ["tests", 7],
    ]);
    // A fourth "tests green": 4 uses, the words 8 each: half, so it is kept, and takes its uses
    // from its words (what is left of each is in one prompt, and does not count).
    expect(pairs([...apart, greens, "Tests green."])).toEqual([["tests green", 4]]);
  });

  it("lets a longer kept phrase take its uses from a shorter one inside it", () => {
    const prompts = [
      "Kind of slow.",
      "Kind of slow.",
      "Kind of slow.",
      "Kind of odd.",
      "Kind of big.",
      "Kind of late.",
    ];
    // "kind of" is used 6 times, 3 of them inside "kind of slow".
    expect(pairs(prompts)).toEqual([
      ["kind of", 3],
      ["kind of slow", 3],
    ]);
  });

  it("keeps a phrase within one sentence", () => {
    expect(pairs(thrice("Ship. Maybe."))).toEqual([
      ["maybe", 3],
      ["ship", 3],
    ]);
  });
});

describe("the rule of three prompts", () => {
  it("counts a word only when it is in at least three prompts", () => {
    const pasted = "zebra zebra zebra zebra zebra zebra zebra zebra";
    expect(pairs([pasted, "maybe", "maybe", "maybe"])).toEqual([["maybe", 3]]);
    expect(pairs([pasted, "zebra", "zebra"])).toEqual([["zebra", 10]]);
    expect(usedWords(["maybe", "maybe"])).toEqual([]);
  });

  it("gives nothing for no prompts", () => {
    expect(usedWords([])).toEqual([]);
  });
});

describe("the order and the thirty", () => {
  it("gives the most used first, the same count in the order of the alphabet", () => {
    const prompts = [
      "Fig. Apple. Pear. Banana.",
      "Fig. Fig. Apple. Banana. Pear.",
      "Fig. Fig. Fig. Apple. Apple. Banana. Pear. Banana.",
    ];
    expect(pairs(prompts)).toEqual([
      ["fig", 6],
      ["apple", 4],
      ["banana", 4],
      ["pear", 3],
    ]);
  });

  it("gives thirty at most", () => {
    // Forty made-up words ("qaa", "qab", …), each a sentence of its own so none makes a phrase;
    // the k-th used k + 1 times.
    const letter = (n: number) => String.fromCharCode(97 + n);
    const words = Array.from(
      { length: 40 },
      (_, k) => `q${letter(Math.floor(k / 26))}${letter(k % 26)}`,
    );
    const prompt = words.map((word, k) => `${word}. `.repeat(k + 1)).join("");
    const out = usedWords(thrice(prompt));
    expect(out).toHaveLength(MOST_WORDS);
    expect(out[0]).toEqual({ text: words[39], count: 120 });
    expect(out.at(-1)).toEqual({ text: words[10], count: 33 });
  });
});
