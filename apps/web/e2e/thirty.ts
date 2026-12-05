/*
 * A hub's answer with thirty people (unit S37), for the tests and the pictures of Prompt metrics:
 * the desk's own person and twenty-nine others, each with numbers in all three boxes, and the
 * person's own most used words. Nothing in it is random: the same answer each time. The mouse
 * tests give it in place of the hub's answer (`page.route`), with the people in the desk's state,
 * so each row has its face; the unit tests read it as it is.
 */

const NAMES = [
  "Priya",
  "Mo",
  "Cleo",
  "Dev",
  "Hana",
  "Ines",
  "Jun",
  "Kofi",
  "Lena",
  "Marta",
  "Nico",
  "Oskar",
  "Pia",
  "Quinn",
  "Rafa",
  "Sami",
  "Tove",
  "Umar",
  "Vera",
  "Wes",
  "Xiu",
  "Yara",
  "Zeno",
  "Alba",
  "Bram",
  "Cyd",
  "Dina",
  "Eli",
  "Fen",
];

const COLOURS = ["lilac", "yellow", "pink", "peach", "aqua", "mint", "sky"] as const;

/** The others, as the hub knows them: an id, a name, a face. */
export const OTHERS = NAMES.map((name, i) => ({
  id: `thirty-${name.toLowerCase()}`,
  name,
  avatar: { seed: `${name} ${i}`, colour: COLOURS[i % COLOURS.length] as string },
  joinedAt: "2026-11-01T09:00:00.000Z",
}));

/** Words a person uses, most first. */
const WORDS = [
  "maybe",
  "also",
  "but",
  "just",
  "should",
  "make sure",
  "instead",
  "only",
  "keep",
  "I guess",
  "actually",
  "don’t",
  "for now",
  "like",
  "still",
  "same",
  "then",
  "small",
  "never",
  "every",
  "first",
  "before",
  "without",
  "simple",
  "kind of",
  "exactly",
  "already",
  "probably",
  "quickly",
  "no need",
];

type Who = { id: string; name: string };

/** One person's numbers, from their place in the list: no two people alike. */
function measures(who: Who, i: number) {
  const forwarded = (i * 7) % 9;
  const sentBack = (i * 5) % 7;
  const done = 6 + ((i * 11) % 37);
  return {
    id: who.id,
    name: who.name,
    handled: forwarded + sentBack + done,
    forwarded,
    sentBack,
    done,
    tokensSpent: 180_000 + ((i * 97_000) % 3_900_000),
    promptsPerSpot: 1 + ((i * 3) % 29) / 10,
    tokensPerSpot: 12_000 + ((i * 7_300) % 90_000),
    sent: 2 + ((i * 13) % 29),
    cameBack: (i * 3) % 6,
    promptChanged: (i * 7) % 11,
  };
}

/** The answer for `me` (the desk's own person, who asked) and the twenty-nine others. */
export function thirtyPeople(me: Who, period = "30d") {
  return {
    period,
    since: "2026-11-05T12:00:00.000Z",
    until: "2026-12-05T12:00:00.000Z",
    me: me.id,
    people: [me, ...OTHERS].map((who, i) => measures(who, i + 1)),
    words: WORDS.map((text, k) => ({ text, count: 60 - k * 2 })),
  };
}
