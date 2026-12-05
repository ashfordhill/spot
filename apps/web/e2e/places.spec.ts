import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { badgeOf, card, chooseFolder, compose, countOn, install, open, tileOf } from "./helpers.ts";

/*
 * One place for each task (unit S26), by mouse, in two browsers at once. Bob sends Ash a task that
 * asks for an open pull request and an email: it is in Ash's Inbox under New, with "Requested
 * artifact:" and its two chips. Ash runs it: it leaves her Inbox for her Dashboard's Running. Its
 * run asks a question: it is in her Inbox's right column, under Stopped, while Bob's Sent has it
 * under Waiting, saying why in Ash's name. Ash answers; it runs again and ends; both see it Done.
 * A task sent with "Review before done" comes back to its sender's Inbox under Review, and is not
 * on Sent. At 420 wide the two columns stack, Requests first. The pull request is GitHub's kind:
 * both desks have the extension installed (unit S27).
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

const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const titles = (page: Page, name: string) => region(page, name).locator(".card .title");

test("a task asking for an open pull request and an email goes New, Running, Stopped, Done; Bob's Sent follows it", async () => {
  const title = "Tell Dana the import is fixed";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The importer reads the March file, a pull request is open and Dana has heard.",
    prompt:
      "Fix the importer for the March file. [pr: https://github.com/example/importer/pull/5] [ask: Which March file, the CSV or the XLSX?]",
    proofs: ["Email", "Pull request · open"],
  });

  // Ash's Inbox: under New, in the Requests column, with what it asks for.
  await ash.getByRole("link", { name: "Inbox" }).click();
  const row = region(ash, "New").getByRole("button", { name: new RegExp(title) });
  await expect(row).toBeVisible();
  await expect(tileOf(row)).toHaveAttribute("aria-label", "New");
  const asked = row.locator(".artifacts-row");
  await expect(asked.locator(".artifacts-label")).toHaveText("Requested artifact:");
  // In the order of the desk's kinds (unit S27): Spot's own, then each extension's.
  await expect(asked.locator(".chip")).toHaveText(["Email", "Pull request · open"]);
  await expect(row.locator(".clip")).toHaveCount(0);
  await expect(countOn(ash, "Inbox")).toHaveText("1");
  // On Bob's Sent: Waiting, not started.
  await bob.getByRole("link", { name: "Sent" }).click();
  const sent = region(bob, "Waiting").getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(sent)).toHaveAttribute("aria-label", "Awaiting");

  // Ash runs it: it leaves her Inbox for her Dashboard's Running.
  await row.click();
  const box = ash.getByRole("dialog", { name: title });
  await expect(box.getByText("Requested artifact:")).toBeVisible();
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await expect(card(ash, title)).toHaveCount(0);

  // The run asks: Ash's Inbox, right column, under Stopped, with the question.
  const stopped = region(ash, "Stopped").getByRole("button", { name: new RegExp(title) });
  await expect(stopped).toBeVisible();
  await expect(
    region(ash, "Stopped or failed").getByRole("button", { name: new RegExp(title) }),
  ).toBeVisible();
  await expect(tileOf(stopped)).toHaveAttribute("aria-label", "Stopped");
  await expect(stopped.locator(".sub .two")).toHaveText(
    "Has a question: Which March file, the CSV or the XLSX?",
  );
  await expect(countOn(ash, "Inbox")).toHaveText("1");
  await ash.getByRole("link", { name: "Dashboard" }).click();
  await expect(card(ash, title)).toHaveCount(0);
  // Bob's Sent: Waiting, not Running, and why, in Ash's name.
  const waits = region(bob, "Waiting").getByRole("button", { name: new RegExp(title) });
  await expect(waits.locator(".two")).toHaveText("Ash's run has a question");
  await expect(tileOf(waits)).toHaveAttribute("aria-label", "Awaiting");
  await expect(region(bob, "Running").getByRole("button", { name: new RegExp(title) })).toHaveCount(
    0,
  );

  // Ash answers from the Inbox's row: it runs again, and ends done.
  await ash.getByRole("link", { name: "Inbox" }).click();
  await stopped.click();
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
  const mine = region(ash, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(badgeOf(mine)).toHaveAttribute("aria-label", "Done");
  await expect(countOn(ash, "Inbox")).toHaveCount(0);
  const theirs = region(bob, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(badgeOf(theirs)).toHaveAttribute("aria-label", "Done");
  await expect(region(bob, "Waiting").getByRole("button", { name: new RegExp(title) })).toHaveCount(
    0,
  );
});

test("a task sent with Review before done comes back to its sender's Inbox under Review, and is not on Sent", async () => {
  const title = "Rename the cart badge";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The cart badge says Basket everywhere.",
    proofs: ["Link"],
    review: true,
  });
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Done by hand" }).click();
  // The field's words are the asked kind's hint (unit S27).
  await box.getByPlaceholder("A link that shows the work").fill("https://git.example.test/cart/12");
  await box.getByRole("button", { name: "Finish by hand" }).click();
  await expect(box).toBeHidden();

  // Ash's Dashboard: In review, the hourglass.
  await ash.getByRole("link", { name: "Dashboard" }).click();
  const doing = region(ash, "In review").getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(doing)).toHaveAttribute("aria-label", "Awaiting");

  // Bob's Inbox: under Review, with what was handed back; his Sent does not have it.
  await bob.getByRole("link", { name: "Inbox" }).click();
  const review = region(bob, "Review").getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(review)).toHaveAttribute("aria-label", "Review");
  await expect(review.locator(".artifacts-row")).toHaveText(/^Handed back:\s*Link$/);
  await expect(countOn(bob, "Inbox")).toHaveText("1");
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(card(bob, title)).toHaveCount(0);

  // Signed off: Done on both sides, out of Bob's Inbox.
  await bob.getByRole("link", { name: "Inbox" }).click();
  await review.click();
  await bob.getByRole("button", { name: "Sign off" }).click();
  await expect(card(bob, title)).toHaveCount(0);
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(
    badgeOf(region(bob, "Done").getByRole("button", { name: new RegExp(title) })),
  ).toHaveAttribute("aria-label", "Done");
  await expect(
    badgeOf(region(ash, "Done").getByRole("button", { name: new RegExp(title) })),
  ).toHaveAttribute("aria-label", "Done");
});

test("at 420 wide the two columns stack, Requests first; each keeps its rows' title, line, person and date", async ({
  browser,
}) => {
  const title = "Check the 420 inbox";
  await compose(bob, { to: "Ash", title, done: "It reads well at 420." });
  const narrow = await browser.newContext({ viewport: { width: 420, height: 800 } });
  const page = await narrow.newPage();
  await page.goto(`${ASH}/#/inbox`);
  const requests = region(page, "Requests");
  const stopped = region(page, "Stopped or failed");
  await expect(requests).toBeVisible();
  await expect(stopped).toBeVisible();
  const top = await requests.boundingBox();
  const below = await stopped.boundingBox();
  if (!top || !below) throw new Error("A column has no box.");
  // One under the other, as wide as each other.
  expect(below.y).toBeGreaterThanOrEqual(top.y + top.height);
  expect(Math.abs(below.x - top.x)).toBeLessThan(1);
  expect(Math.abs(below.width - top.width)).toBeLessThan(1);
  await expect(stopped.locator(".queue-none")).toHaveText(
    "None of your runs is stopped or failed.",
  );
  const row = requests.getByRole("button", { name: new RegExp(title) });
  await expect(row.locator(".title")).toHaveText(title);
  await expect(row.locator(".two")).toHaveText("It reads well at 420.");
  await expect(row.locator(".who .name")).toHaveText("Bob");
  await expect(row.locator("time")).toBeVisible();
  await expect(titles(page, "New")).toHaveText([title]);
  await narrow.close();

  // Ash sends it back, so nothing is left waiting.
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  await box.getByLabel("Why?").fill("Seen at 420.");
  await box.getByRole("button", { name: "Send it back" }).click();
  await expect(box).toBeHidden();
  // Bob withdraws it from his Inbox's Sent back.
  await bob.getByRole("link", { name: "Inbox" }).click();
  await card(bob, title).click();
  await bob.getByRole("dialog", { name: title }).getByRole("button", { name: "Withdraw" }).click();
  await expect(card(bob, title)).toHaveCount(0);
});
