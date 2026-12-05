import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, cardOf, go, install, open, region } from "./helpers.ts";

/*
 * The kinds' chips (unit S38), by mouse, in two browsers at once. A kind is drawn as its icon on a
 * square of its own colour, the square's `--hue`: File 262, GitHub's "Pull request · merged" 310;
 * the two squares are painted apart.
 * Ash opens the box for a new Spot and presses File and "Pull request · merged" in the picker: both
 * pressed, each on its square; Ash sends it to Bob. Bob's In has it under "Sent to you" with
 * "Needs:" and the two chips on their squares; its box has the same under The Definition of Done,
 * and so has the box of Ash's Out. Both desks have GitHub installed: a kind a desk does not have
 * keeps the puzzle piece and no square (unit S27). Ash withdraws it at the end, so Bob's In is as
 * it was.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;

test.beforeAll(async ({ browser }) => {
  await install(ASH, "github");
  await install(BOB, "github");
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

const title = "Ship the import fix with its sample file";

/** The kinds asked for, in the desk's order (Spot's own, then GitHub's), with their hues. */
const ASKED = [
  { name: "File", hue: 262 },
  { name: "Pull request · merged", hue: 310 },
];

/** The square a kind's chip carries, of the kind's colour. */
const squareOf = (chip: Locator) => chip.locator(".kind-square");

/** The colour a square is painted, as the browser has it. */
const paintOf = (square: Locator) =>
  square.evaluate((element) => getComputedStyle(element).backgroundColor);

/**
 * The squares are painted in colours of their own: the hue reaches the colour (a colour made where
 * the hue is not set paints every square alike).
 */
async function paintedApart(squares: Locator[]) {
  const paints = await Promise.all(squares.map(paintOf));
  expect(new Set(paints).size).toBe(squares.length);
}

/**
 * A chip drawn in one line: its square beside its words, both inside the chip (the faces' `.pick`
 * tile, a column 76px wide, would put the words under the square and cut them).
 */
async function inOneLine(chip: Locator) {
  const [box, square, words] = await Promise.all([
    chip.boundingBox(),
    squareOf(chip).boundingBox(),
    chip.locator(":scope > span:last-child").boundingBox(),
  ]);
  if (!box || !square || !words) throw new Error("The chip is not drawn.");
  const middle = (part: { y: number; height: number }) => part.y + part.height / 2;
  expect(Math.abs(middle(square) - middle(words))).toBeLessThan(2);
  expect(words.x).toBeGreaterThan(square.x + square.width);
  expect(words.y + words.height).toBeLessThanOrEqual(box.y + box.height);
  expect(words.x + words.width).toBeLessThanOrEqual(box.x + box.width);
}

/** "Needs:", then a chip for each kind asked for, each `chip kind` on its square of its hue. */
async function needsBoth(row: Locator) {
  await expect(row.locator(".artifacts-label")).toHaveText("Needs:");
  const chips = row.locator(".chip");
  await expect(chips).toHaveText(ASKED.map((kind) => kind.name));
  for (const [at, kind] of ASKED.entries()) {
    const chip = chips.nth(at);
    await expect(chip).toHaveClass(/^chip kind$/);
    await expect(squareOf(chip)).toHaveCount(1);
    await expect(squareOf(chip)).toHaveAttribute("style", `--hue: ${kind.hue};`);
    await inOneLine(chip);
  }
  await paintedApart(ASKED.map((_, at) => squareOf(chips.nth(at))));
}

/** A box's Definition of Done: its slot, by its caption. */
const doneOf = (box: Locator) =>
  box
    .locator("section.slot")
    .filter({ has: box.page().locator(".cap", { hasText: /^The Definition of Done$/ }) });

test("a new Spot asking for a File and a merged pull request shows both chips with their squares on both desks", async () => {
  // Ash's box for a new Spot: the picker's two chips pressed, each on its square.
  await go(ash, "Out");
  await ash.getByRole("navigation").getByRole("button", { name: "Send a Spot" }).click();
  const write = ash.getByRole("dialog", { name: "Send a Spot" });
  await write.getByRole("radio", { name: "Bob" }).click();
  await write.getByLabel("Title").fill(title);
  await write.getByLabel("The Definition of Done").fill("The fix is merged; the sample reads.");
  const picker = write.getByRole("group", { name: "Needs" });
  for (const kind of ASKED) {
    const chip = picker.getByRole("button", { name: kind.name, exact: true });
    await expect(chip).toHaveAttribute("aria-pressed", "false");
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
    await expect(chip).toHaveClass(/^chip kind pick press$/);
    await expect(squareOf(chip)).toHaveAttribute("style", `--hue: ${kind.hue};`);
    await inOneLine(chip);
  }
  await paintedApart(
    ASKED.map((kind) => squareOf(picker.getByRole("button", { name: kind.name, exact: true }))),
  );
  await write.getByRole("button", { name: "Send" }).click();
  await expect(write).toBeHidden();

  // Bob's In, under "Sent to you": "Needs:" and the two chips on their squares.
  await go(bob, "In");
  const row = cardOf(region(bob, "Sent to you"), title);
  await needsBoth(row.locator(".artifacts-row"));

  // Its box: the same under The Definition of Done; nothing to install.
  await row.click();
  const got = bob.getByRole("dialog", { name: title });
  await needsBoth(doneOf(got).locator(".artifacts-row"));
  await expect(got.getByRole("button", { name: /^Install / })).toHaveCount(0);
  await got.press("Escape");
  await expect(got).toBeHidden();

  // Ash's Out: under Waiting; its box the same.
  await expect(cardOf(region(ash, "Waiting"), title)).toBeVisible();
  await card(ash, title).click();
  const look = ash.getByRole("dialog", { name: title });
  await needsBoth(doneOf(look).locator(".artifacts-row"));

  // Ash withdraws it, so Bob's In is as it was.
  await look.getByRole("button", { name: "Withdraw" }).click();
  await expect(look).toBeHidden();
  await expect(cardOf(region(bob, "Sent to you"), title)).toHaveCount(0);
});
