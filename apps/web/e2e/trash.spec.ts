import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import {
  card,
  cardOf,
  chooseFolder,
  compose,
  countOn,
  go,
  open,
  region,
  tileOf,
} from "./helpers.ts";

/*
 * The bins give back (unit S36), by mouse, in two browsers at once. Ash sends Bob a Spot, withdraws
 * it and restores it from Out's bin with one press: the row leaves, the box stays open, the count
 * goes down; it waits in Ash's "Waiting" and in Bob's New again, the count up and beating, with no
 * reload, and Bob runs it. Ash removes a Spot of their own and restores it from In's bin, once from
 * its row and once from the box of the Spot opened from its row; it ends in the bin, so both In's
 * are as they were, and the Spot Bob ran is done. Bob's run costs what a run costs, so this runs
 * after settings.spec.ts, whose Tally adds up what Bob's runs of Ash's Spots cost (the specs run in
 * the order of their names).
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;

test.beforeAll(async ({ browser }) => {
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

/** A bin's button on a screen's bar: "The bin: 2 withdrawn Spots", "The bin: 1 removed Spot". */
const binOn = (page: Page, kind: "withdrawn" | "removed") =>
  page.getByRole("button", { name: new RegExp(`^The bin: \\d+ ${kind} Spots?$`) });

/** How many a bin holds, as its label says. */
const held = async (bin: Locator) =>
  Number(/\d+/.exec((await bin.getAttribute("aria-label")) ?? "")?.[0]);

const binWords = (count: number, kind: string) =>
  `The bin: ${count} ${kind} Spot${count === 1 ? "" : "s"}`;

/** A row of a bin's box, by its Spot's title: two buttons side by side. */
const rowOf = (box: Locator, title: string) =>
  box.locator(".binned").filter({ has: box.page().locator(".title", { hasText: title }) });

test("a Spot withdrawn on Out is restored from its bin with one press: Bob has it again and runs it", async () => {
  const title = "Pin the Node version in the build image";
  await compose(ash, { to: "Bob", title, done: "The image says which Node it runs." });
  await go(bob, "In");
  await expect(
    region(bob, "Sent to you").getByRole("button", { name: new RegExp(title) }),
  ).toBeVisible();
  const bobCount = Number((await countOn(bob, "In").textContent()) ?? "0");

  // Ash withdraws it: it leaves Bob's In with no reload.
  const bin = binOn(ash, "withdrawn");
  const before = await held(bin);
  await card(ash, title).click();
  const look = ash.getByRole("dialog", { name: title });
  await look.getByRole("button", { name: "Withdraw" }).click();
  await expect(look).toBeHidden();
  await expect(bin).toHaveAttribute("aria-label", binWords(before + 1, "withdrawn"));
  await expect(card(bob, title)).toHaveCount(0);

  // The row: the Spot's own press and Restore, two buttons side by side, neither in the other.
  await bin.click();
  const box = ash.getByRole("dialog", { name: "Withdrawn" });
  const row = rowOf(box, title);
  await expect(row.getByRole("button")).toHaveCount(2);
  const restore = row.getByRole("button", { name: "Restore: sends it to Bob again" });
  await expect(restore).toHaveAttribute("title", "Restore: sends it to Bob again");
  await expect(restore.locator("button")).toHaveCount(0);
  await expect(row.locator(".binned-open button")).toHaveCount(0);

  // One press, nothing asked: the row leaves, the box stays open, the count goes down.
  await restore.click();
  await expect(row).toHaveCount(0);
  await expect(box).toBeVisible();
  await expect(bin).toHaveAttribute("aria-label", binWords(before, "withdrawn"));
  await box.getByRole("button", { name: "Close" }).click();
  await expect(box).toBeHidden();

  // Ash's Out has it in "Waiting"; Bob's In has it in New again, the count up and beating.
  await expect(
    region(ash, "Waiting").getByRole("button", { name: new RegExp(title) }),
  ).toBeVisible();
  const again = region(bob, "Sent to you").getByRole("button", { name: new RegExp(title) });
  await expect(again).toBeVisible();
  await expect(countOn(bob, "In")).toHaveText(String(bobCount));
  await expect(countOn(bob, "In")).toHaveClass(/\blive\b/);

  // Bob runs it with the scripted agent: done on both sides.
  await again.click();
  const run = bob.getByRole("dialog", { name: title });
  await chooseFolder(bob, run);
  await run.getByRole("button", { name: "Run" }).click();
  await expect(run).toBeHidden();
  await expect(tileOf(cardOf(ash, title))).toHaveAttribute("aria-label", "Done");
});

test("a Spot of my own, removed, is restored from In's bin to New, from its row and from its box", async () => {
  const title = "Clear out the old feature branches";
  await go(ash, "In");
  await ash.getByRole("navigation").getByRole("button", { name: "Send a Spot" }).click();
  const write = ash.getByRole("dialog", { name: "Send a Spot" });
  await write.getByRole("radio", { name: "You" }).click();
  await write.getByLabel("Title").fill(title);
  await write.getByRole("button", { name: "Send" }).click();
  await expect(write).toBeHidden();
  const mine = region(ash, "Sent to you").getByRole("button", { name: new RegExp(title) });
  await expect(mine).toBeVisible();

  // The bin follows In's title and count.
  const bin = binOn(ash, "removed");
  const before = await held(bin);
  const remove = async () => {
    await mine.click();
    const look = ash.getByRole("dialog", { name: title });
    const button = look.getByRole("button", { name: "Remove" });
    await expect(button).toHaveAttribute("title", "Remove: moves it to the bin");
    await button.click();
    await expect(look.getByText("Remove this Spot?")).toBeVisible();
    await look.getByRole("button", { name: "Remove it" }).click();
    await expect(look).toBeHidden();
    await expect(mine).toHaveCount(0);
    await expect(bin).toHaveAttribute("aria-label", binWords(before + 1, "removed"));
  };
  await remove();

  // From its row: back in New, under "Sent to you"; the box stays open.
  await bin.click();
  const box = ash.getByRole("dialog", { name: "Removed" });
  const row = rowOf(box, title);
  await expect(row.locator("time")).toHaveAttribute("title", /^Removed /);
  await row.getByRole("button", { name: "Restore: back to your In" }).click();
  await expect(row).toHaveCount(0);
  await expect(box).toBeVisible();
  await expect(bin).toHaveAttribute("aria-label", binWords(before, "removed"));
  await box.getByRole("button", { name: "Close" }).click();
  await expect(box).toBeHidden();
  await expect(mine).toBeVisible();

  // Removed again; then from the box of the Spot opened from its row, which closes.
  await remove();
  await bin.click();
  await rowOf(box, title)
    .getByRole("button", { name: new RegExp(title) })
    .click();
  const read = ash.getByRole("dialog", { name: title });
  await read.getByRole("button", { name: "Restore: back to your In" }).click();
  await expect(read).toBeHidden();
  await expect(rowOf(box, title)).toHaveCount(0);
  await box.getByRole("button", { name: "Close" }).click();
  await expect(mine).toBeVisible();

  // It ends in the bin: nothing new on In of it.
  await remove();
});
