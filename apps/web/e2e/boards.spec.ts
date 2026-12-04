import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { badgeOf, card, chooseFolder, compose, countOn, open, tileOf } from "./helpers.ts";

/*
 * What the boards say (unit S16), by mouse. Ash sends a task of Bob's back and finds it in her
 * Dashboard's Done with "Sent back"; Bob sends it again, so it leaves her Done and is in her inbox;
 * she passes it on to Cleo and finds "Forwarded to" with Cleo's name. A run that fails is in the
 * inbox's right column, under "Failed" (unit S26), and on no board. Each test leaves both inboxes
 * empty and nothing sent back.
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

const lane = (page: Page, name: string) => page.getByRole("region", { name });

test("a task I send back is in my Dashboard's Done with Sent back, until it comes back to me; one I pass on says Forwarded to and the name", async () => {
  const title = "Rotate the API keys";
  await compose(bob, { to: "Ash", title, done: "No key older than 90 days is in use." });

  // The inbox says when it came: month, day, hour, minute and AM or PM.
  await ash.getByRole("link", { name: "Inbox" }).click();
  await expect(card(ash, title).locator("time")).toHaveText(
    /^[A-Z][a-z]{2} \d{1,2}, \d{1,2}:\d{2} (AM|PM)$/,
  );
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  await box.getByLabel("Why?").fill("Which keys? The payments ones are not mine.");
  await box.getByRole("button", { name: "Send it back" }).click();
  await expect(box).toBeHidden();

  // On Ash's Dashboard, in Done: the spot-back tile, Bob, the reason, "Sent back".
  await ash.getByRole("link", { name: "Dashboard" }).click();
  const back = lane(ash, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(back)).toHaveAttribute("aria-label", "Sent back");
  await expect(back.locator(".person-unit .name")).toHaveText("Bob");
  await expect(back.locator(".two")).toHaveText("Which keys? The payments ones are not mine.");
  await expect(badgeOf(back)).toHaveAttribute("aria-label", "Sent back");
  await expect(back.locator(".fact")).toHaveCount(0);

  // Its box reads what I did, and nothing can be done in it.
  await back.click();
  const what = ash.getByRole("dialog", { name: title });
  await expect(what.locator(".whom")).toContainText("Bob");
  await expect(badgeOf(what)).toHaveAttribute("aria-label", "Sent back");
  await expect(what.locator("time")).toHaveText(
    /^[A-Z][a-z]{2} \d{1,2}, \d{4}, \d{1,2}:\d{2} (AM|PM)$/,
  );
  await expect(what.getByText("Which keys? The payments ones are not mine.")).toBeVisible();
  await expect(what.getByRole("button")).toHaveCount(0);
  await ash.keyboard.press("Escape");
  await expect(what).toBeHidden();

  // Bob sends it again: it is live with Ash, so it leaves her Done, at once. Bob's Inbox counts
  // it, where the task he got back waits under "Sent back"; it is not on his Sent (unit S26).
  await expect(countOn(bob, "Inbox")).toHaveText("1");
  await expect(countOn(bob, "Sent")).toHaveCount(0);
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(card(bob, title)).toHaveCount(0);
  await bob.getByRole("link", { name: "Inbox" }).click();
  await card(bob, title).click();
  const revise = bob.getByRole("dialog", { name: title });
  await revise.getByLabel("Prompt").fill("Only the keys of the feed service.");
  await revise.getByRole("button", { name: "Send again" }).click();
  await expect(revise).toBeHidden();
  await expect(back).toHaveCount(0);

  // Ash passes it on to Cleo with the box's button.
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const again = ash.getByRole("dialog", { name: title });
  await again.getByRole("button", { name: "Pass it on" }).click();
  await again.getByRole("button", { name: "Pass it to Cleo" }).click();
  await expect(again).toBeHidden();
  await expect(card(ash, title)).toHaveCount(0);

  await ash.getByRole("link", { name: "Dashboard" }).click();
  const passed = lane(ash, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(passed)).toHaveAttribute("aria-label", "Forwarded");
  const badge = passed.getByRole("img", { name: "Forwarded to Cleo" });
  await expect(badge).toBeVisible();
  await expect(badge.locator(".to .name")).toHaveText("Cleo");
  await expect(badge.locator(".to .face")).toBeVisible();
  // In List too, in its own column.
  await ash.getByRole("button", { name: "List" }).click();
  await expect(
    lane(ash, "Done")
      .getByRole("button", { name: new RegExp(title) })
      .getByRole("img", { name: "Forwarded to Cleo" }),
  ).toBeVisible();
  await ash.getByRole("button", { name: "Large" }).click();

  // Bob withdraws it while it waits with Cleo: nothing is left sent back or waiting.
  await bob.getByRole("link", { name: "Sent" }).click();
  await card(bob, title).click();
  await bob.getByRole("dialog", { name: title }).getByRole("button", { name: "Withdraw" }).click();
  await expect(card(bob, title)).toHaveCount(0);
});

test("a run that fails is in the inbox under Failed, with its error and no time, on no board; saying something starts it again", async () => {
  const title = "Fix the flaky login test";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The login test passes ten times in a row.",
    prompt: "[fail]",
  });
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();

  // Running, it is on the Dashboard; failed, it leaves it for the inbox's right column.
  await ash.getByRole("link", { name: "Inbox" }).click();
  const failed = lane(ash, "Failed").getByRole("button", { name: new RegExp(title) });
  await expect(
    lane(ash, "Stopped or failed").getByRole("button", { name: new RegExp(title) }),
  ).toBeVisible();
  await expect(tileOf(failed)).toHaveAttribute("aria-label", "Failed");
  await expect(failed.locator(".two")).toHaveText("The tests cannot pass.");
  await expect(failed.locator(".badge")).toHaveCount(0);
  await ash.getByRole("link", { name: "Dashboard" }).click();
  await expect(card(ash, title)).toHaveCount(0);
  // Only the Inbox counts it (unit S26).
  await expect(countOn(ash, "Inbox")).toHaveText("1");
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);
  // Bob's Sent has it waiting for Ash, with the failed tile and why, in Ash's name.
  await bob.getByRole("link", { name: "Sent" }).click();
  const waiting = lane(bob, "Waiting").getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(waiting)).toHaveAttribute("aria-label", "Failed");
  await expect(waiting.locator(".two")).toHaveText("Ash's run failed: The tests cannot pass.");

  // Ash says something: it runs again and ends done, in Done with its badge.
  await ash.getByRole("link", { name: "Inbox" }).click();
  await failed.click();
  const field = ash.getByLabel("Say something to the agent");
  await field.fill("Try once more.");
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done");
  await ash.getByRole("link", { name: "Back" }).click();
  const done = lane(ash, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(badgeOf(done)).toHaveAttribute("aria-label", "Done");
  await expect(countOn(ash, "Inbox")).toHaveCount(0);
  await ash.getByRole("link", { name: "Inbox" }).click();
  await expect(card(ash, title)).toHaveCount(0);
});
