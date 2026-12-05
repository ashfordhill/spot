import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import {
  card,
  cardOf,
  chipsOf,
  chooseFolder,
  compose,
  countOn,
  go,
  install,
  open,
  region,
  tileOf,
} from "./helpers.ts";

/*
 * One place for each task (unit S26; the table of unit S31), by mouse, in two browsers at once. Bob
 * sends Ash a task that asks for an open pull request and an email: it is in Ash's In under "New",
 * "Sent to you", with "Needs:" and its two chips. Ash runs it: it leaves her In for her Dashboard's
 * Running. Its run asks a question: it is in her Dashboard's "Needs action", whose head has
 * Failed's icon, with the chip "Has a question" (unit S38: no tile on a card), counted on the
 * Dashboard, while Bob's Out has it under Waiting, "In progress", and nothing more. Ash answers; it
 * runs again and ends; both see it Done. A task sent with "Review before done" comes back to its
 * sender's In, in its "Review" column (unit S39; "To review" under New before), is not on Out, and
 * sits in its maker's Done with "Under review" and the sender's face until it is signed off. At 420
 * wide In's columns stack: New, then Review, then Forwarded, then Sent back. The pull request is GitHub's kind: both desks have the extension
 * installed (unit S27).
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

const titles = (page: Page, name: string) => region(page, name).locator(".card .title");

test("a task asking for an open pull request and an email goes New, Running, Needs action, Done; Bob's Out says only Waiting, then In progress", async () => {
  const title = "Tell Dana the import is fixed";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The importer reads the March file, a pull request is open and Dana has heard.",
    prompt:
      "Fix the importer for the March file. [pr: https://github.com/example/importer/pull/5] [ask: Which March file, the CSV or the XLSX?]",
    proofs: ["Email", "Pull request · open"],
  });

  // Ash's In: under New, "Sent to you", with what it asks for.
  await go(ash, "In");
  const row = cardOf(region(ash, "Sent to you"), title);
  await expect(row).toBeVisible();
  const group = region(ash, "Sent to you");
  await expect(group.locator(".queue-head")).toHaveText(/^Sent to you\s*1$/);
  const asked = row.locator(".artifacts-row");
  await expect(asked.locator(".artifacts-label")).toHaveText("Needs:");
  // In the order of the desk's kinds (unit S27): Spot's own, then each extension's.
  await expect(asked.locator(".chip")).toHaveText(["Email", "Pull request · open"]);
  await expect(row.locator(".clip")).toHaveCount(0);
  await expect(countOn(ash, "In")).toHaveText("1");
  await expect(region(ash, "New").locator(".queue-title .count")).toHaveText("1");
  // On Bob's Out: Waiting (its head has the hourglass), not started: no chip.
  await go(bob, "Out");
  const sent = cardOf(region(bob, "Waiting"), title);
  await expect(sent).toBeVisible();
  await expect(chipsOf(sent)).toHaveCount(0);

  // Ash runs it: it leaves her In for her Dashboard's Running.
  await row.click();
  const box = ash.getByRole("dialog", { name: title });
  await expect(box.getByText("Needs:")).toBeVisible();
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await expect(cardOf(region(ash, "New"), title)).toHaveCount(0);

  // The run asks: the Dashboard's "Needs action", its head in Failed's state; the chip says why.
  await go(ash, "Dashboard");
  const stopped = cardOf(region(ash, "Needs action"), title);
  await expect(region(ash, "Needs action").locator(".head")).toHaveAttribute(
    "data-state",
    "action",
  );
  await expect(chipsOf(stopped)).toHaveText(["Has a question"]);
  await expect(stopped.locator(".state")).toHaveCount(0);
  await expect(stopped.locator(".clock")).toHaveCount(0);
  await expect(stopped).not.toContainText("Which March file");
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await expect(countOn(ash, "In")).toHaveCount(0);
  await expect(region(ash, "Needs action").locator(".head .count")).toHaveText("1");
  // Bob's Out: Waiting, "In progress", nothing of the question; no Running lane.
  await expect(chipsOf(sent)).toHaveText(["In progress"]);
  await expect(sent.locator(".clock")).toHaveCount(0);
  await expect(sent).not.toContainText("question");
  await expect(region(bob, "Running")).toHaveCount(0);

  // Ash answers from the Dashboard's card: it runs again, and ends done.
  await card(ash, title).click();
  await expect(ash).toHaveURL(/#\/run\//);
  await ash.getByLabel("Say something to the agent").fill("The CSV.");
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done", {
    timeout: 20_000,
  });
  // What came back: the pull request, and the email, which Spot does not check.
  const rows = ash.locator(".side .proofrow");
  await expect(rows.locator(".chip")).toHaveText([/^Email · sent to .+/, "Pull request · open"]);
  await expect(rows.nth(0).locator(".not-checked")).toHaveText("not checked");

  // Both see it Done.
  await ash.getByRole("link", { name: "Back" }).click();
  await expect(cardOf(region(ash, "Done"), title)).toBeVisible();
  await expect(cardOf(region(ash, "Needs action"), title)).toHaveCount(0);
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);
  await expect(cardOf(region(bob, "Done"), title)).toBeVisible();
  await expect(cardOf(region(bob, "Waiting"), title)).toHaveCount(0);
});

test("a task sent with Review before done is in its sender's In's Review column, not on Out, and Under review in its maker's Done until signed off", async () => {
  const title = "Rename the cart badge";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The cart badge says Basket everywhere.",
    proofs: ["Link"],
    review: true,
  });
  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Done by hand" }).click();
  // The field's words are the asked kind's hint (unit S27).
  await box.getByPlaceholder("A link that shows the work").fill("https://git.example.test/cart/12");
  await box.getByRole("button", { name: "Finish by hand" }).click();
  await expect(box).toBeHidden();

  // Ash's Dashboard: in Done, the chip "Under review" with Bob's face.
  await go(ash, "Dashboard");
  await expect(region(ash, "In review")).toHaveCount(0);
  const doing = cardOf(region(ash, "Done"), title);
  await expect(chipsOf(doing)).toHaveText(["Under review"]);
  const chip = doing.locator(".chip", { hasText: "Under review" });
  await expect(chip).toHaveAttribute("aria-label", "Under review by Bob");
  await expect(chip.locator(".face")).toBeVisible();

  // Bob's In: in Review, with what was handed back, and not in New; his Out does not have it.
  await go(bob, "In");
  const review = cardOf(region(bob, "Review"), title);
  await expect(cardOf(region(bob, "New"), title)).toHaveCount(0);
  await expect(review).toBeVisible();
  await expect(review.locator(".artifacts-row")).toHaveText(/^Handed back:\s*Link$/);
  await expect(countOn(bob, "In")).toHaveText("1");
  await go(bob, "Out");
  await expect(card(bob, title)).toHaveCount(0);

  // Signed off: Done on both sides, out of Bob's In; the chip goes.
  await go(bob, "In");
  await review.click();
  await bob.getByRole("button", { name: "Sign off" }).click();
  await expect(cardOf(region(bob, "Review"), title)).toHaveCount(0);
  await go(bob, "Out");
  await expect(cardOf(region(bob, "Done"), title)).toBeVisible();
  await expect(doing).toBeVisible();
  await expect(doing.locator(".chip")).toHaveCount(0);
});

test("at 420 wide In's columns stack, New, then Review, then Forwarded, then Sent back; a row keeps its title, person and date, and no line", async ({
  browser,
}) => {
  const title = "Check the 420 inbox";
  await compose(bob, { to: "Ash", title, done: "It reads well at 420." });
  const narrow = await browser.newContext({ viewport: { width: 420, height: 800 } });
  const page = await narrow.newPage();
  await page.goto(`${ASH}/#/inbox`);
  const columns = ["New", "Review", "Forwarded", "Sent back"].map((name) => region(page, name));
  for (const column of columns) await expect(column).toBeVisible();
  const boxes = await Promise.all(columns.map((column) => column.boundingBox()));
  for (const [at, below] of boxes.entries()) {
    const top = boxes[at - 1];
    if (!below || (at > 0 && !top)) throw new Error("A column has no box.");
    if (!top) continue;
    // One under the other, as wide as each other.
    expect(below.y).toBeGreaterThanOrEqual(top.y + top.height);
    expect(Math.abs(below.x - top.x)).toBeLessThan(1);
    expect(Math.abs(below.width - top.width)).toBeLessThan(1);
  }
  // Two lines (unit S38): the title and the person, then the date at the right; no line of text.
  const row = cardOf(region(page, "Sent to you"), title);
  await expect(row.locator(".r1 .title")).toHaveText(title);
  await expect(row).not.toContainText("It reads well at 420.");
  await expect(row.locator(".r1 .who .name")).toHaveText("Bob");
  await expect(row.locator(".r2 .row-when time")).toBeVisible();
  await expect(titles(page, "New")).toHaveText([title]);
  await narrow.close();

  // Ash sends it back, so nothing is left waiting.
  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  await box.getByLabel("Why?").fill("Seen at 420.");
  await box.getByRole("button", { name: "Send it back" }).click();
  await expect(box).toBeHidden();
  // Bob withdraws it from his In's "Sent back to you".
  await go(bob, "In");
  await cardOf(region(bob, "Sent back to you"), title).click();
  await bob.getByRole("dialog", { name: title }).getByRole("button", { name: "Withdraw" }).click();
  await expect(cardOf(region(bob, "New"), title)).toHaveCount(0);
});
