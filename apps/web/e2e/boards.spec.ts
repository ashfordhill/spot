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
  open,
  region,
  tileOf,
} from "./helpers.ts";

/*
 * What the boards say (unit S16; the places of unit S31), by mouse. Ash sends a task of Bob's back:
 * it is in her In under "Sent back" with Bob's face, and in Bob's In under "Sent back to you"; on
 * no board. Bob sends it again, so its record goes from Ash's list and it is new with her again;
 * she passes it on to Cleo: it is in her In under "Forwarded" with the way in three faces, on no
 * other screen of hers, and in Bob's Out under "Waiting" with his way (unit S40: Out has no
 * "Forwarded"). A run that fails is in the
 * Dashboard's "Needs action" with the chip "Failed" (unit S38: no tile on a card), counted on the
 * Dashboard alone, while Bob's Out says only "In progress". Each test leaves nothing new on either
 * In and nothing sent back.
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

test("a task I send back is in my In under Sent back, and in its sender's under Sent back to you; one I pass on is under Forwarded with the way in three faces, and on its sender's Out in Waiting", async () => {
  const title = "Rotate the API keys";
  await compose(bob, { to: "Ash", title, done: "No key older than 90 days is in use." });

  // In says when it came (unit S38): the month and day, then the time on the 24-hour clock,
  // "12/05 16:10"; under "Sent to you", whose head says it is new.
  await go(ash, "In");
  const fresh = cardOf(region(ash, "Sent to you"), title);
  await expect(fresh.locator("time")).toHaveText(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
  await expect(fresh.locator("time")).toHaveAttribute(
    "title",
    /^Received \d{2}\/\d{2} \d{2}:\d{2}$/,
  );
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  await box.getByLabel("Why?").fill("Which keys? The payments ones are not mine.");
  await box.getByRole("button", { name: "Send it back" }).click();
  await expect(box).toBeHidden();

  // On Ash's In, under "Sent back" (its head has the spot-back icon; unit S38: the row no tile):
  // the title alone on one line, Bob's face at the right.
  const back = cardOf(region(ash, "Sent back"), title);
  await expect(back.locator(".r1 .title")).toHaveText(title);
  await expect(back.locator(".r2, .state")).toHaveCount(0);
  await expect(back.getByRole("img", { name: "Bob", exact: true })).toBeVisible();
  await expect(back.locator(".badge")).toHaveCount(0);
  await expect(cardOf(region(ash, "New"), title)).toHaveCount(0);
  // On no board of hers.
  await go(ash, "Dashboard");
  await expect(card(ash, title)).toHaveCount(0);
  await go(ash, "In");

  // Its box reads what I did, and nothing can be done in it.
  await back.click();
  const what = ash.getByRole("dialog", { name: title });
  await expect(what.locator(".whom")).toContainText("Bob");
  await expect(what.locator(".badge")).toHaveAttribute("aria-label", "Sent back");
  await expect(what.locator("time")).toHaveText(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/);
  await expect(what.getByText("Which keys? The payments ones are not mine.")).toBeVisible();
  await expect(what.getByRole("button")).toHaveCount(0);
  await ash.keyboard.press("Escape");
  await expect(what).toBeHidden();

  // Bob's In counts it, under "Sent back to you"; it is not on his Out.
  await expect(countOn(bob, "In")).toHaveText("1");
  await expect(countOn(bob, "Out")).toHaveCount(0);
  await go(bob, "Out");
  await expect(card(bob, title)).toHaveCount(0);
  await go(bob, "In");
  const returned = cardOf(region(bob, "Sent back to you"), title);
  await expect(returned).toBeVisible();
  // Bob sends it again: it is new with Ash, so its record leaves her "Sent back", at once.
  await returned.click();
  const revise = bob.getByRole("dialog", { name: title });
  await revise.getByLabel("Prompt").fill("Only the keys of the feed service.");
  await revise.getByRole("button", { name: "Send again" }).click();
  await expect(revise).toBeHidden();
  await expect(back).toHaveCount(0);
  await expect(cardOf(region(ash, "Sent to you"), title)).toBeVisible();

  // Ash passes it on to Cleo with the box's button.
  await card(ash, title).click();
  const again = ash.getByRole("dialog", { name: title });
  await again.getByRole("button", { name: "Pass it on" }).click();
  await again.getByRole("button", { name: "Pass it to Cleo" }).click();
  await expect(again).toBeHidden();

  // Ash's In, "Forwarded": the title, the way in three faces, named in words; no tile (unit S38).
  const passed = cardOf(region(ash, "Forwarded"), title);
  await expect(passed.locator(".r1 .title")).toHaveText(title);
  await expect(passed.locator(".r2, .state")).toHaveCount(0);
  const way = passed.getByRole("img", { name: "Bob sent it to you. You passed it to Cleo." });
  await expect(way).toBeVisible();
  await expect(way.locator(".face")).toHaveCount(3);
  await expect(passed.locator(".chip, .clock, .badge")).toHaveCount(0);
  await expect(cardOf(region(ash, "New"), title)).toHaveCount(0);
  // Pressing it opens my record: the way at its head (unit S40), forwarded to Cleo.
  await passed.click();
  const record = ash.getByRole("dialog", { name: title });
  await expect(record.locator(".top .way.large")).toHaveAttribute(
    "aria-label",
    "Bob sent it to you. You passed it to Cleo.",
  );
  await expect(record.locator(".badge")).toHaveAttribute("aria-label", "Forwarded to Cleo");
  await ash.keyboard.press("Escape");
  await expect(record).toBeHidden();
  // On no other screen of Ash's.
  for (const name of ["Dashboard", "Out"]) {
    await go(ash, name);
    await expect(card(ash, title)).toHaveCount(0);
  }

  // Bob's Out, "Waiting" (unit S40): his way, Bob → Ash ⤳ Cleo; no chip, no clock; in List too.
  await go(bob, "Out");
  await expect(bob.getByRole("region", { name: "Forwarded", exact: true })).toHaveCount(0);
  const his = cardOf(region(bob, "Waiting"), title);
  await expect(his.locator(".state")).toHaveCount(0);
  const hisWay = his.getByRole("img", { name: "You sent it to Ash. Ash passed it to Cleo." });
  await expect(hisWay.locator(".face")).toHaveCount(3);
  await expect(his.locator(".chip, .clock")).toHaveCount(0);
  await bob.getByRole("button", { name: "List" }).click();
  await expect(
    cardOf(region(bob, "Waiting"), title).getByRole("img", {
      name: "You sent it to Ash. Ash passed it to Cleo.",
    }),
  ).toBeVisible();
  await bob.getByRole("button", { name: "Large" }).click();

  // Bob withdraws it while it waits with Cleo: nothing is left waiting; Ash's record stays.
  await card(bob, title).click();
  await bob.getByRole("dialog", { name: title }).getByRole("button", { name: "Withdraw" }).click();
  await expect(card(bob, title)).toHaveCount(0);
  await go(ash, "In");
  await expect(passed).toBeVisible();
});

test("a run that fails is in the Dashboard's Needs action with the chip Failed, counted there alone; Bob's Out says In progress; saying something starts it again", async () => {
  const title = "Fix the flaky login test";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The login test passes ten times in a row.",
    prompt: "[fail]",
  });
  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();

  // Failed, it is in "Needs action": the chip "Failed" (unit S38: no tile), no clock, no line of
  // text.
  await go(ash, "Dashboard");
  const failed = cardOf(region(ash, "Needs action"), title);
  await expect(chipsOf(failed)).toHaveText(["Failed"]);
  await expect(failed.locator(".state")).toHaveCount(0);
  await expect(failed.locator(".clock")).toHaveCount(0);
  await expect(failed.getByRole("img", { name: "Bob", exact: true })).toBeVisible();
  await expect(cardOf(region(ash, "Running"), title)).toHaveCount(0);
  // Only the Dashboard counts it (unit S31).
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await expect(countOn(ash, "In")).toHaveCount(0);
  await go(ash, "In");
  await expect(card(ash, title)).toHaveCount(0);
  // Bob's Out has it waiting, "In progress", and nothing of how her run went.
  await go(bob, "Out");
  const waiting = cardOf(region(bob, "Waiting"), title);
  await expect(chipsOf(waiting)).toHaveText(["In progress"]);
  await expect(waiting.locator(".clock")).toHaveCount(0);

  // Ash says something: it runs again and ends done, in Done, with no chip.
  await go(ash, "Dashboard");
  await card(ash, title).click();
  const field = ash.getByLabel("Say something to the agent");
  await field.fill("Try once more.");
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done");
  await ash.getByRole("link", { name: "Back" }).click();
  const done = cardOf(region(ash, "Done"), title);
  await expect(done).toBeVisible();
  await expect(chipsOf(done)).toHaveCount(0);
  await expect(done.locator(".badge")).toHaveCount(0);
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);
  await expect(cardOf(region(bob, "Done"), title)).toBeVisible();
  await expect(cardOf(region(bob, "Waiting"), title)).toHaveCount(0);
});
