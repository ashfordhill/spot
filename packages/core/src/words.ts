/*
 * A person's most used words (unit S35): the words and short phrases that come back in the prompts
 * one person wrote, with how many times each was used. The owner asked for "the person's most used
 * non-common phrases": not words like "a" or "the", but words like "but", "maybe" and "also", which
 * carry a manner of asking. The whole rule is here, with its list of left-out words beside it, so
 * it can be tuned without touching the hub or the screen. English only.
 *
 * - A word is letters, with an apostrophe inside it or not ("don't"), read without regard to
 *   capitals. Before anything is counted, these are left out: whatever stands in code marks (`…`
 *   and ``` blocks); addresses (http, https, www); and any run of characters that holds a digit, a
 *   slash, an underscore, an at sign or a dot inside it, so the names of files, branches and keys
 *   and people's addresses never count. What is left out breaks the words around it: they are not
 *   in a row.
 * - The common words (`LEFT_OUT`) are not counted as words: the articles, the personal and pointing
 *   pronouns and their possessive forms, the forms of "be", "have" and "do", the commonest
 *   prepositions, and "and" and "or". A contraction ("don't", "it's") is a word of its own and
 *   stays.
 * - Phrases: two or three words in a row within one sentence (a sentence ends at ".", "!", "?" or a
 *   line's end) count as one phrase when the phrase holds at least one word that is not left out,
 *   does not begin or end with an article, is in at least three prompts, and is used at least half
 *   as often as the least used of its words that are not left out. A phrase that is kept takes its
 *   uses away from its words, and a longer kept phrase from a shorter one inside it: each place in a
 *   prompt is read once, the longest kept phrase there first.
 * - A word or phrase counts only if it is in at least three of the prompts (`MIN_PROMPTS`): one
 *   pasted text cannot put its words on the screen.
 * - The thirty most used (`MOST_WORDS`), most first, the same count in the order of the alphabet,
 *   each with its count.
 */

/** "a", "an", "the": no phrase begins or ends with one. */
export const ARTICLES: ReadonlySet<string> = new Set(["a", "an", "the"]);

/**
 * The words left out as too common. Anything not here stays, the words that carry a manner of
 * asking above all: "but", "maybe", "also", "just", "should", "must", "only", "please", "not",
 * "never", "always".
 */
export const LEFT_OUT: ReadonlySet<string> = new Set([
  // the articles
  ...ARTICLES,
  // the personal pronouns and their possessive forms
  ...["i", "me", "my", "mine", "myself", "you", "your", "yours", "yourself", "yourselves"],
  ...["he", "him", "his", "himself", "she", "her", "hers", "herself", "it", "its", "itself"],
  ...["we", "us", "our", "ours", "ourselves", "they", "them", "their", "theirs", "themselves"],
  // the pointing pronouns
  ...["this", "that", "these", "those"],
  // the forms of "be", "have" and "do"
  ...["be", "am", "is", "are", "was", "were", "been", "being"],
  ...["have", "has", "had", "having"],
  ...["do", "does", "did", "doing", "done"],
  // the commonest prepositions
  ...["of", "to", "in", "on", "at", "for", "with", "from", "by", "as"],
  "and",
  "or",
]);

/** A word or phrase must be in at least this many of the prompts to count. */
export const MIN_PROMPTS = 3;
/** How many words and phrases are given, most used first. */
export const MOST_WORDS = 30;
/** The longest phrase. */
const LONGEST = 3;

/** One word or short phrase and how many times it was used. */
export type UsedWord = { text: string; count: number };

/** The apostrophe a word is kept with (the typographic one); both kinds are read as it. */
const APOSTROPHE = "’";
const LETTER = /\p{L}/u;
/** What leaves a whole run of characters out: a digit, a slash, an underscore, an at sign, a dot. */
const NOT_A_WORD = /[\p{N}/\\_@.]/u;

/** The text with code marks and addresses taken out, each leaving a break behind. */
function plain(text: string): string {
  return text
    .replace(/```[\s\S]*?(?:```|$)/g, "\n")
    .replace(/`[^`\n]*`/g, "\n")
    .replace(/\b(?:https?:\/\/|www\.)\S*/gi, "\n");
}

/**
 * The prompt as runs of words: each run is words in a row within one sentence, read without
 * regard to capitals. A sentence ends at ".", "!", "?" and a line's end; anything left out ends a
 * run too.
 */
export function runsOf(text: string): string[][] {
  const runs: string[][] = [];
  let run: string[] = [];
  const end = () => {
    if (run.length > 0) runs.push(run);
    run = [];
  };
  for (const line of plain(text).split(/\r?\n/)) {
    for (const piece of line.split(/\s+/)) {
      if (piece === "") continue;
      // The run of characters, less what stands around it (quotes, brackets, a full stop).
      const lead = /^[^\p{L}\p{N}]*/u.exec(piece)?.[0].length ?? 0;
      const core = piece.slice(lead).replace(/[^\p{L}\p{N}]+$/u, "");
      const tail = piece.slice(lead + core.length);
      if (core === "" || NOT_A_WORD.test(core)) {
        end();
        continue;
      }
      for (const part of core.split(/[^\p{L}'’]+/u)) {
        const word = part
          .replace(/^['’]+|['’]+$/g, "")
          .replace(/'/g, APOSTROPHE)
          .toLocaleLowerCase("en");
        if (LETTER.test(word)) run.push(word);
      }
      if (/[.!?]/.test(tail)) end();
    }
    end();
  }
  return runs;
}

/** May these words in a row be a phrase: one word that is not left out, no article at an end. */
const phraseLike = (words: readonly string[]): boolean =>
  words.some((word) => !LEFT_OUT.has(word)) &&
  !ARTICLES.has(words[0] ?? "") &&
  !ARTICLES.has(words.at(-1) ?? "");

/** A count of each key, and the prompts each is in. */
class Tally {
  readonly uses = new Map<string, number>();
  readonly prompts = new Map<string, Set<number>>();
  add(key: string, prompt: number): void {
    this.uses.set(key, (this.uses.get(key) ?? 0) + 1);
    const seen = this.prompts.get(key) ?? new Set<number>();
    seen.add(prompt);
    this.prompts.set(key, seen);
  }
  inPrompts(key: string): number {
    return this.prompts.get(key)?.size ?? 0;
  }
}

/** The words as a reader writes them: "I" as a capital, alone or in "I'm", "I guess". */
export function shownWord(text: string): string {
  return text.replace(/(^| )i(?= |$|’)/g, "$1I");
}

/**
 * A person's most used words and phrases in these prompts, by the rule above: at most thirty, most
 * used first, the same count in the order of the alphabet.
 */
export function usedWords(prompts: readonly string[]): UsedWord[] {
  const read = prompts.map(runsOf);

  // What each word and each phrase that may be one is used, everywhere.
  const words = new Tally();
  const grams = new Tally();
  read.forEach((runs, prompt) => {
    for (const run of runs) {
      run.forEach((word, at) => {
        if (!LEFT_OUT.has(word)) words.add(word, prompt);
        for (let n = 2; n <= LONGEST && at + n <= run.length; n += 1) {
          const gram = run.slice(at, at + n);
          if (phraseLike(gram)) grams.add(gram.join(" "), prompt);
        }
      });
    }
  });

  // The phrases kept: in three prompts or more, and used at least half as often as the least used
  // of their words that are not left out.
  const kept = new Set<string>();
  for (const [gram, uses] of grams.uses) {
    if (grams.inPrompts(gram) < MIN_PROMPTS) continue;
    const least = Math.min(
      ...gram
        .split(" ")
        .filter((word) => !LEFT_OUT.has(word))
        .map((word) => words.uses.get(word) ?? 0),
    );
    if (uses * 2 >= least) kept.add(gram);
  }

  // Each place read once: the longest kept phrase there takes it, else its word.
  const final = new Tally();
  read.forEach((runs, prompt) => {
    for (const run of runs) {
      let at = 0;
      while (at < run.length) {
        let taken = 1;
        for (let n = Math.min(LONGEST, run.length - at); n >= 2; n -= 1) {
          const gram = run.slice(at, at + n).join(" ");
          if (kept.has(gram)) {
            final.add(gram, prompt);
            taken = n;
            break;
          }
        }
        const word = run[at] ?? "";
        if (taken === 1 && !LEFT_OUT.has(word)) final.add(word, prompt);
        at += taken;
      }
    }
  });

  return [...final.uses]
    .filter(([key]) => final.inPrompts(key) >= MIN_PROMPTS)
    .sort(([a, n], [b, m]) => m - n || a.localeCompare(b, "en"))
    .slice(0, MOST_WORDS)
    .map(([key, count]) => ({ text: shownWord(key), count }));
}
