import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Metrics as Numbers, PersonMeasures, UsedWord } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { OTHERS, thirtyPeople } from "../../e2e/thirty.ts";
import { useDesk } from "../store.ts";
import { ash, bob, fakeDesk, lady, resetDesk } from "../testing.ts";
import { Cell, COLUMNS, GROUPS, Metrics, NOTHING, prompts, tokens } from "./Metrics.tsx";
import { cloudWords, fittedWord, HEAD, said, TOO_FEW, Words, wordTitle } from "./Words.tsx";

/* Prompt metrics (unit S35): the screen draws what the hub counted, for the period chosen. */

const measures = (
  person: { id: string; name: string },
  more: Partial<PersonMeasures> = {},
): PersonMeasures => {
  const base = {
    forwarded: 0,
    sentBack: 0,
    done: 0,
    tokensSpent: 0,
    promptsPerSpot: null,
    tokensPerSpot: null,
    sent: 0,
    cameBack: 0,
    promptChanged: 0,
    ...more,
  };
  return {
    id: person.id,
    name: person.name,
    handled: base.forwarded + base.sentBack + base.done,
    ...base,
  };
};

/** Thirty words, most used first: the k-th used 60 - k times. */
const thirty: UsedWord[] = Array.from({ length: 30 }, (_, k) => ({
  text: `word${String.fromCharCode(97 + k)}`,
  count: 60 - k,
}));

/** The last 30 days: Bob, then me, then Lady Allady, in the hub's order. */
const month: Numbers = {
  period: "30d",
  since: "2026-11-05T12:00:00.000Z",
  until: "2026-12-05T12:00:00.000Z",
  me: ash.id,
  people: [
    measures(bob, {
      forwarded: 7,
      sentBack: 3,
      done: 41,
      tokensSpent: 4_320_000,
      promptsPerSpot: 3.6,
      tokensPerSpot: 96_400,
      sent: 26,
      cameBack: 6,
      promptChanged: 11,
    }),
    measures(ash, {
      forwarded: 3,
      sentBack: 6,
      done: 34,
      tokensSpent: 2_460_000,
      promptsPerSpot: 2.44,
      tokensPerSpot: 64_200,
      sent: 21,
      cameBack: 2,
      promptChanged: 4,
    }),
    measures(lady, { sent: 3 }),
  ],
  words: thirty,
};

/** The last 7 days: fewer. */
const week: Numbers = {
  ...month,
  period: "7d",
  since: "2026-11-28T12:00:00.000Z",
  people: [
    measures(bob, { done: 2, tokensSpent: 120_000, promptsPerSpot: 1, tokensPerSpot: 60_000 }),
    measures(ash, {
      done: 1,
      sentBack: 1,
      tokensSpent: 800,
      promptsPerSpot: 3,
      tokensPerSpot: 800,
    }),
    measures(lady),
  ],
  words: thirty.slice(0, 4),
};

const empty: Numbers = {
  ...month,
  period: "all",
  since: null,
  people: [measures(bob), measures(ash), measures(lady)],
  words: [],
};

const answers = {
  "GET /api/metrics?period=30d": month,
  "GET /api/metrics?period=7d": week,
  "GET /api/metrics?period=all": empty,
};

/** Opens the screen and waits for the numbers. */
async function open() {
  const calls = fakeDesk(answers);
  render(<Metrics />);
  await screen.findByRole("region", { name: "You" });
  return calls;
}

const box = (name: string) => screen.getByRole("region", { name });
/** A box's rows: the name, then each cell's text. */
const rowsOf = (region: HTMLElement) =>
  [...region.querySelectorAll("tbody tr")].map((row) =>
    [...row.children].map((cell) => cell.textContent),
  );

beforeEach(() => resetDesk());

describe("the head", () => {
  it("is the name, the line under it, and the period at its right end, opening at the last 30 days", async () => {
    const calls = await open();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Prompt metrics");
    expect(
      screen.getByText(
        "How prompts are working, for you and the people you work with. Counts and single words: nobody’s prompts are shown.",
      ),
    ).toBeTruthy();
    const period = screen.getByRole("group", { name: "Period" });
    const pills = within(period).getAllByRole("button");
    expect(pills.map((pill) => pill.textContent)).toEqual([
      "Last 7 days",
      "Last 30 days",
      "All time",
    ]);
    expect(pills.map((pill) => pill.getAttribute("aria-pressed"))).toEqual([
      "false",
      "true",
      "false",
    ]);
    expect(calls.map((call) => call.path)).toEqual(["/api/metrics?period=30d"]);
    // No filter by person: the period is the only choice.
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("scopes everything to the period, and holds the choice while the app is open", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Last 7 days" }));
    await waitFor(() =>
      expect(within(box("You")).getByText("2").closest(".big")?.getAttribute("title")).toBe(
        "You handled 2 Spots in the last 7 days: 1 done, 1 sent back, 0 forwarded",
      ),
    );
    expect(useDesk.getState().period).toBe("7d");
    // Fewer than five words in the week.
    expect(within(box(HEAD)).getByText(TOO_FEW)).toBeTruthy();
    // Away and back: still the last 7 days.
    const calls = fakeDesk(answers);
    act(() => {
      document.body.innerHTML = "";
    });
    render(<Metrics />);
    await screen.findByRole("region", { name: "You" });
    expect(calls.map((call) => call.path)).toEqual(["/api/metrics?period=7d"]);
    expect(screen.getByRole("button", { name: "Last 7 days" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
  });
});

describe("You", () => {
  it("shows my face, “You”, and my three numbers, the first being the sum", async () => {
    await open();
    const you = box("You");
    expect(you.querySelector(".you-who .face")).not.toBeNull();
    expect(you.querySelector(".you-name")?.textContent).toBe("You");
    const numbers = [...you.querySelectorAll(".big")];
    expect(numbers.map((one) => one.querySelector(".value")?.textContent)).toEqual([
      "43",
      "21",
      "2.5M",
    ]);
    expect(numbers.map((one) => one.querySelector(".says")?.textContent)).toEqual([
      "handled",
      "sent",
      "Tokens spent",
    ]);
    // The dot before "handled" and "sent", not before "Tokens spent".
    expect(numbers.map((one) => one.querySelector(".says .dot") !== null)).toEqual([
      true,
      true,
      false,
    ]);
    expect(numbers.map((one) => one.getAttribute("title"))).toEqual([
      "You handled 43 Spots in the last 30 days: 34 done, 6 sent back, 3 forwarded",
      "You sent 21 Spots to others in the last 30 days",
      "Your agents read and wrote 2.5M tokens in the last 30 days",
    ]);
  });
});

describe("the three boxes", () => {
  it("are handled, for each Spot ran, and sent, in order, with their columns and a row for each person, me first", async () => {
    await open();
    const boxes = [...document.querySelectorAll(".measures")];
    expect(boxes.map((one) => one.getAttribute("aria-label"))).toEqual([
      "Spots handled",
      "For each Spot ran",
      "Of the Spots sent",
    ]);
    const heads = (one: Element) =>
      [...one.querySelectorAll("thead th")].map((th) => [
        th.textContent,
        th.getAttribute("aria-label"),
      ]);
    expect(boxes.map(heads)).toEqual([
      [
        ["Forwarded", "Forwarded"],
        ["Sent back", "Sent back"],
        ["Done", "Done"],
      ],
      [
        ["Prompts/", "Prompts per Spot"],
        ["Tokens/", "Tokens per Spot"],
      ],
      [
        ["Came back", "Came back"],
        ["Prompt changed", "Prompt changed"],
      ],
    ]);
    expect(rowsOf(box("Spots handled"))).toEqual([
      ["You", "3", "6", "34"],
      ["Bob", "7", "3", "41"],
      ["Lady Allady", "0", "0", "0"],
    ]);
    expect(rowsOf(box("For each Spot ran"))).toEqual([
      ["You", "2.4", "64K"],
      ["Bob", "3.6", "96K"],
      ["Lady Allady", "-", "-"],
    ]);
    expect(rowsOf(box("Of the Spots sent"))).toEqual([
      ["You", "2", "4"],
      ["Bob", "6", "11"],
      ["Lady Allady", "0", "0"],
    ]);
    // Each row with the person's face.
    for (const row of document.querySelectorAll(".measures tbody tr")) {
      expect(row.querySelector("th .face")).not.toBeNull();
    }
    // No other name, line or key over the boxes.
    expect(document.querySelector(".metrics-measures")?.firstElementChild).toBe(boxes[0]);
  });

  it("puts the dot with its words in each head, and says each head and column in words", async () => {
    await open();
    const heads = [...document.querySelectorAll(".measures h2")];
    expect(
      heads.map((head) =>
        [...head.children].map((part) => (part.classList.contains("dot") ? "•" : part.textContent)),
      ),
    ).toEqual([
      ["•", "handled"],
      ["For each", "•", "ran"],
      ["Sent", "•"],
    ]);
    expect(
      heads.map((head) => [head.getAttribute("title"), head.getAttribute("aria-label")]),
    ).toEqual([
      ["Spots handled", "Spots handled"],
      ["For each Spot ran", "For each Spot ran"],
      ["Of the Spots sent", "Of the Spots sent"],
    ]);
    // The dot after "Prompts/" and "Tokens/"; each column's title says what it counts.
    const prompted = screen.getByRole("columnheader", { name: "Prompts per Spot" });
    expect(prompted.querySelector(".dot")).not.toBeNull();
    expect(prompted.getAttribute("title")).toBe(`Prompts per Spot: ${COLUMNS.promptsPerSpot.note}`);
    for (const group of GROUPS) {
      for (const column of group.columns) {
        const th = screen.getByRole("columnheader", { name: column.say });
        expect(th.getAttribute("title")).toBe(`${column.say}: ${column.note}`);
      }
    }
  });

  it("gives every cell a title: who, which measure, the number", async () => {
    await open();
    const titles = [...box("For each Spot ran").querySelectorAll("td.cell")].map((cell) =>
      cell.getAttribute("title"),
    );
    expect(titles).toEqual([
      "You · Prompts per Spot: 2.4",
      "You · Tokens per Spot: 64K",
      "Bob · Prompts per Spot: 3.6",
      "Bob · Tokens per Spot: 96K",
      "Lady Allady · Prompts per Spot: none",
      "Lady Allady · Tokens per Spot: none",
    ]);
  });
});

describe("thirty people (unit S37)", () => {
  it("each box holds every row under its columns' names, in a part of its own that scrolls", async () => {
    fakeDesk({ "GET /api/metrics?period=30d": thirtyPeople(ash) });
    render(<Metrics />);
    await screen.findByRole("region", { name: "You" });
    for (const group of GROUPS) {
      const region = box(group.say);
      // The head of the box, then the part that scrolls: the table, its names first.
      expect([...region.children].map((child) => child.className)).toEqual(["lbl", "rows"]);
      const rows = region.querySelector(".rows") as HTMLElement;
      expect(rows.children).toHaveLength(1);
      expect(rows.querySelector("table > thead + tbody")).not.toBeNull();
      // Me first, as "You", then the twenty-nine others by name.
      const names = rowsOf(region).map((row) => row[0]);
      expect(names).toHaveLength(30);
      expect(names[0]).toBe("You");
      expect(names.slice(1)).toEqual(
        OTHERS.map((one) => one.name).sort((a, b) => a.localeCompare(b, "en")),
      );
    }
    // The columns' names stay at the top of the part that scrolls: app.css holds them there.
    const css = readFileSync(join(import.meta.dirname, "../theme/app.css"), "utf8");
    expect(css).toMatch(/\.measures thead > tr > \* \{\s*position: sticky;\s*top: 0;/);
    expect(css).toMatch(
      /\.measures \.rows \{\s*flex: 0 1 auto;\s*min-height: 0;\s*overflow-y: auto;/,
    );
  });
});

describe("a cell", () => {
  const cell = (props: Parameters<typeof Cell>[0]) => {
    render(
      <table>
        <tbody>
          <tr>
            <Cell {...props} />
          </tr>
        </tbody>
      </table>,
    );
    return document.querySelector("td.cell") as HTMLElement;
  };

  it("is the number, then its bar, the number over the column's largest", () => {
    const td = cell({ who: "Bob", column: COLUMNS.done, value: 41, top: 41, mine: false });
    expect(td.querySelector(".v")?.textContent).toBe("41");
    expect(td.querySelector<HTMLElement>(".t i")?.style.width).toBe("100%");
    document.body.innerHTML = "";
    const mine = cell({ who: "You", column: COLUMNS.done, value: 34, top: 41, mine: true });
    expect(
      Number.parseFloat(mine.querySelector<HTMLElement>(".t i")?.style.width ?? ""),
    ).toBeCloseTo((34 / 41) * 100);
    // The number comes first, then the bar.
    expect([...(mine.querySelector(".in")?.children ?? [])].map((part) => part.className)).toEqual([
      "v",
      "t",
    ]);
  });

  it("draws number and bar in one colour: the accent in my row, the rest's colour elsewhere", () => {
    const mine = cell({ who: "You", column: COLUMNS.done, value: 3, top: 4, mine: true });
    expect(mine.className).toBe("cell me");
    document.body.innerHTML = "";
    const theirs = cell({ who: "Bob", column: COLUMNS.done, value: 4, top: 4, mine: false });
    expect(theirs.className).toBe("cell");
    // The colour is the cell's: the number takes it, the bar is drawn in it.
    const theme = (name: string) =>
      readFileSync(join(import.meta.dirname, "../theme", name), "utf8");
    const css = theme("app.css");
    const tokensCss = theme("tokens.css");
    const rule = (selector: string) => {
      const at = css.indexOf(`\n${selector} {`);
      expect(at, selector).toBeGreaterThan(-1);
      return css.slice(at, css.indexOf("}", at));
    };
    expect(rule(".measures .cell")).toContain("color: var(--rest);");
    expect(rule(".measures .cell.me")).toContain("color: var(--accent);");
    expect(rule(".cell .t i")).toContain("background: currentColor;");
    expect(rule(".cell .t i")).toContain("height: 4px;");
    expect(rule(".cell .t i")).toContain("border-radius: 0 2px 2px 0;");
    expect(rule(".cell .v")).not.toContain("color");
    expect(rule(".cell .v")).toContain("flex: 0 0 44px;");
    expect(rule(".cell .v")).toContain("text-align: right;");
    // The two colours are tokens, in both themes.
    expect(tokensCss).toContain("--rest: #7e7e8b;");
    expect(tokensCss).toContain("--rest: #6b7488;");
  });

  it("has no bar at 0, and reads “-” with no bar for a mean or median with nothing under it", () => {
    const zero = cell({ who: "Bob", column: COLUMNS.done, value: 0, top: 4, mine: false });
    expect(zero.querySelector(".v")?.textContent).toBe("0");
    expect(zero.className).toBe("cell z");
    expect(zero.querySelector<HTMLElement>(".t i")?.style.width).toBe("0%");
    document.body.innerHTML = "";
    const none = cell({
      who: "Bob",
      column: COLUMNS.promptsPerSpot,
      value: null,
      top: 3,
      mine: false,
    });
    expect(none.querySelector(".v")?.textContent).toBe("-");
    expect(none.className).toBe("cell z");
    expect(none.getAttribute("title")).toBe("Bob · Prompts per Spot: none");
  });
});

describe("the numbers' forms", () => {
  it("writes tokens as they are under 1000, in thousands with no decimals, and from a million with one", () => {
    expect(tokens(0)).toBe("0");
    expect(tokens(999)).toBe("999");
    expect(tokens(1000)).toBe("1K");
    expect(tokens(64_400)).toBe("64K");
    expect(tokens(999_499)).toBe("999K");
    expect(tokens(999_500)).toBe("1.0M");
    expect(tokens(2_460_000)).toBe("2.5M");
    expect(tokens(12_345_678)).toBe("12.3M");
  });

  it("writes prompts per Spot with one decimal", () => {
    expect(prompts(1)).toBe("1.0");
    expect(prompts(2.44)).toBe("2.4");
    expect(prompts(2.25)).toBe("2.3");
  });
});

describe("Your most used words", () => {
  it("is the four words as its head, alone, and the cloud", async () => {
    await open();
    const words = box(HEAD);
    expect(words.querySelector("h2")?.textContent).toBe("Your most used words");
    expect(words.children[0]?.tagName).toBe("H2");
    expect(words.children).toHaveLength(2);
    const cloud = within(words).getByRole("img");
    expect(cloud.getAttribute("aria-label")).toBe(
      `Your most used words, the most used largest and in the middle: ${thirty
        .slice(0, 8)
        .map((word) => word.text)
        .join(", ")} and more`,
    );
    const texts = [...cloud.querySelectorAll("text")];
    expect(texts).toHaveLength(30);
    expect(texts[0]?.querySelector("title")?.textContent).toBe(
      "“worda”: 60 times in your prompts in the last 30 days",
    );
  });

  it("runs from 15 px to 54 px in even steps of the count, at 600 from 22 px, in three colours", () => {
    const words = cloudWords(thirty, false);
    expect(words.map((word) => word.size)).toEqual(
      thirty.map((word) => Math.round(15 + ((word.count - 31) / 29) * 39)),
    );
    expect(words[0]?.size).toBe(54);
    expect(words.at(-1)?.size).toBe(15);
    for (const word of words) expect(word.weight).toBe(word.size >= 22 ? 600 : 500);
    expect(words.map((word) => word.ink)).toEqual([
      ...Array(5).fill("var(--accent)"),
      ...Array(11).fill("var(--text)"),
      ...Array(14).fill("var(--text-dim)"),
    ]);
    // The drawing: each word at its size, weight and colour.
    render(<Words words={thirty} span="in the last 30 days" />);
    const first = document.querySelector<SVGTextElement>(".cloud text");
    expect(first?.style.fontSize).toBe("54px");
    expect(first?.style.fontWeight).toBe("600");
    expect(first?.style.fill).toBe("var(--accent)");
  });

  it("draws a fitted word at its scaled size, at 600 from 22 px (unit S37)", () => {
    const [top] = cloudWords(thirty, false);
    if (!top) throw new Error("no word");
    expect(fittedWord(top, 0.5)).toMatchObject({ size: 27, weight: 600 });
    expect(fittedWord(top, 0.4)).toMatchObject({ size: 21.6, weight: 500 });
    expect(fittedWord(top, 1)).toEqual(top);
  });

  it("holds the top 18 where it is narrow, from 15 px to 54 px over them", () => {
    const words = cloudWords(thirty, true);
    expect(words.map((word) => word.text)).toEqual(thirty.slice(0, 18).map((word) => word.text));
    expect(words[0]?.size).toBe(54);
    expect(words.at(-1)?.size).toBe(15);
  });

  it("says “Not enough prompts yet.” with fewer than five words", () => {
    render(<Words words={thirty.slice(0, 4)} span="in the last 30 days" />);
    expect(screen.getByText("Not enough prompts yet.")).toBeTruthy();
    expect(document.querySelector(".cloud")).toBeNull();
    document.body.innerHTML = "";
    render(<Words words={thirty.slice(0, 5)} span="in the last 30 days" />);
    expect(document.querySelectorAll(".cloud text")).toHaveLength(5);
  });

  it("names the top words in its label, and each word's count in its title", () => {
    expect(said(thirty.slice(0, 5))).toBe(
      "Your most used words, the most used largest and in the middle: worda, wordb, wordc, wordd, worde",
    );
    expect(wordTitle({ text: "maybe", count: 41 }, "in the last 30 days")).toBe(
      "“maybe”: 41 times in your prompts in the last 30 days",
    );
  });
});

describe("nothing in the period", () => {
  it("says so under the head, and shows none of the parts", async () => {
    resetDesk();
    useDesk.setState({ period: "all" });
    fakeDesk(answers);
    render(<Metrics />);
    expect(await screen.findByText(NOTHING)).toBeTruthy();
    expect(NOTHING).toBe("Nothing to count in this period yet.");
    expect(screen.queryByRole("region", { name: "You" })).toBeNull();
    expect(document.querySelector(".measures")).toBeNull();
    expect(screen.queryByRole("region", { name: HEAD })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Prompt metrics");
  });
});

describe("the words a person reads", () => {
  it("never says “Completed”", async () => {
    await open();
    const said = [
      document.body.textContent ?? "",
      ...[...document.querySelectorAll("[title], [aria-label]")].flatMap((element) => [
        element.getAttribute("title") ?? "",
        element.getAttribute("aria-label") ?? "",
      ]),
      ...[...document.querySelectorAll("title")].map((title) => title.textContent ?? ""),
    ].join("\n");
    expect(said).toContain("Done");
    expect(said).not.toMatch(/complet/i);
  });
});
