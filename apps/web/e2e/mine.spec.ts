import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { badgeOf, card, chooseFolder, countOn, open, tileOf } from "./helpers.ts";

/*
 * Tasks for myself, done by hand (unit S19), by mouse. Ash types two tasks into the quick line
 * and pastes a third of three lines: all in Ash's inbox from "You", none on Sent. One is finished
 * by hand (a link as its artifact): it is in Ash's Dashboard's Done, "by hand". Another gets its
 * Definition of Done written and is run with the scripted agent. The pasted one is passed to Bob,
 * who finds it in Bob's inbox from Ash and does it by hand: Ash's Sent has it in Done, and its
 * receipt says "Done by hand". A fourth is removed, asked once. Every test leaves both inboxes
 * empty and nothing sent back.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;

test.beforeAll(async ({ browser }) => {
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
  await ash.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: ASH });
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

const plants = "Water the office plants";
const lunch = "Book the team lunch";
const load = "Re-run the load test after the cache fix";
const link = "https://git.example.test/shop-web/pull/482";

const quick = () => ash.getByRole("textbox", { name: "A task for myself" });

test("two tasks typed into the quick line are in my inbox from You, and neither is on Sent", async () => {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await expect(quick()).toHaveAttribute("placeholder", "A task for myself");

  await quick().click();
  await quick().pressSequentially(plants);
  await quick().press("Enter");
  await expect(quick()).toHaveValue("");
  await expect(quick()).toBeFocused();
  await expect(card(ash, plants)).toBeVisible();

  await quick().pressSequentially(lunch);
  await ash.getByRole("button", { name: "Add a task for myself" }).click();
  await expect(quick()).toHaveValue("");
  await expect(quick()).toBeFocused();
  // The newest is last.
  const titles = ash.locator(".task.card .title");
  await expect(titles).toHaveText([plants, lunch]);
  for (const title of [plants, lunch]) {
    await expect(card(ash, title).locator(".who .name")).toHaveText("You");
    await expect(card(ash, title).locator(".who .face")).toBeVisible();
  }
  // An empty line adds nothing.
  await quick().press("Enter");
  await expect(titles).toHaveCount(2);

  await ash.getByRole("link", { name: "Sent" }).click();
  await expect(ash.getByRole("heading", { name: "Sent", exact: true })).toBeVisible();
  await expect(card(ash, plants)).toHaveCount(0);
  await expect(card(ash, lunch)).toHaveCount(0);
  await expect(countOn(ash, "Sent")).toHaveCount(0);
});

test("three lines pasted into the quick line add a task at once: the first its title, the rest its prompt", async () => {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await ash.evaluate(
    (text) => navigator.clipboard.writeText(text),
    `${load}\nThe cache fix is merged.\nCompare p95 with last week's run.`,
  );
  await quick().click();
  await quick().press("ControlOrMeta+V");
  await expect(quick()).toHaveValue("");
  await expect(ash.locator(".task.card .title")).toHaveText([plants, lunch, load]);

  await card(ash, load).click();
  const box = ash.getByRole("dialog", { name: load });
  await expect(box.getByLabel("Prompt")).toHaveValue(
    "The cache fix is merged.\nCompare p95 with last week's run.",
  );
  // Its Definition of Done is still to write: marked; there is no send back.
  await expect(box.getByLabel("The Definition of Done")).toHaveAttribute("aria-invalid", "true");
  await expect(box.getByRole("button", { name: "Send back" })).toHaveCount(0);
  await expect(box.getByRole("button", { name: "Remove" })).toBeVisible();
  await ash.keyboard.press("Escape");
  await expect(box).toBeHidden();
});

test("one finished by hand, with a link, is in my Dashboard's Done, 'by hand'", async () => {
  await card(ash, plants).click();
  const box = ash.getByRole("dialog", { name: plants });
  const hand = box.getByRole("button", { name: "Done by hand" });
  await expect(hand).toHaveAttribute("title", "Done by hand");
  await hand.click();
  const finish = box.getByRole("button", { name: "Finish by hand" });
  await expect(finish).toBeDisabled();
  await box.getByPlaceholder("A link to what you did").fill("not a link");
  await expect(finish).toBeDisabled();
  await box.getByPlaceholder("A link to what you did").fill(link);
  await box.getByPlaceholder("What you did (optional)").fill("Watered them all, the fern twice.");
  await expect(finish).toBeEnabled();
  await finish.click();
  await expect(box).toBeHidden();
  await expect(card(ash, plants)).toHaveCount(0);

  await ash.getByRole("link", { name: "Dashboard" }).click();
  const done = ash.getByRole("region", { name: "Done" });
  const shown = done.getByRole("button", { name: new RegExp(plants) });
  await expect(shown.locator(".fact", { hasText: "by hand" })).toBeVisible();
  await expect(badgeOf(shown)).toHaveAttribute("aria-label", "Done");
  await expect(tileOf(shown)).toHaveAttribute("aria-label", "Done");
  await expect(shown.locator(".two")).toHaveText("Watered them all, the fern twice.");
  await shown.click();
  const what = ash.getByRole("dialog", { name: plants });
  await expect(what.getByText("I did it by hand")).toBeVisible();
  await expect(what.getByRole("link", { name: "Link" })).toHaveAttribute("href", link);
  await ash.keyboard.press("Escape");
  await expect(what).toBeHidden();
});

test("another is run with the scripted agent once its Definition of Done is written", async () => {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, lunch).click();
  const box = ash.getByRole("dialog", { name: lunch });
  await chooseFolder(ash, box);
  const run = box.getByRole("button", { name: "Run" });
  await expect(run).toBeDisabled();
  await expect(box.getByRole("button", { name: "Pass it on" })).toBeDisabled();
  await box.getByLabel("The Definition of Done").fill("A table for eight is booked for Friday.");
  await expect(run).toBeEnabled();
  await run.click();
  await expect(box).toBeHidden();

  await ash.getByRole("link", { name: "Dashboard" }).click();
  const done = ash.getByRole("region", { name: "Done" });
  await expect(badgeOf(done.getByRole("button", { name: new RegExp(lunch) }))).toHaveAttribute(
    "aria-label",
    "Done",
    { timeout: 20_000 },
  );
});

test("one passed to Bob is in Bob's inbox from me; done by hand there, my Sent has it in Done, and its receipt says so", async () => {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, load).click();
  const box = ash.getByRole("dialog", { name: load });
  await box.getByLabel("The Definition of Done").fill("p95 is under 200 ms.");
  await box.getByRole("button", { name: "Pass it on" }).click();
  await box.getByRole("button", { name: "Pass it to Bob" }).click();
  await expect(box).toBeHidden();
  await expect(card(ash, load)).toHaveCount(0);

  // Bob: from Ash, as any task, with no "via".
  await bob.getByRole("link", { name: "Inbox" }).click();
  const got = card(bob, load);
  await expect(got.locator(".who .name")).toHaveText("Ash");
  await expect(got.locator(".passed")).toHaveCount(0);
  await got.click();
  const bobs = bob.getByRole("dialog", { name: load });
  await expect(bobs.getByText("p95 is under 200 ms.")).toBeVisible();
  await expect(bobs.getByRole("button", { name: "Send back" })).toBeVisible();
  await bobs.getByRole("button", { name: "Done by hand" }).click();
  await bobs.getByPlaceholder("A link to what you did").fill(link);
  await bobs.getByPlaceholder("A link to what you did").press("Enter");
  await expect(bobs).toBeHidden();

  await ash.getByRole("link", { name: "Sent" }).click();
  const done = ash.getByRole("region", { name: "Done" });
  const sent = done.getByRole("button", { name: new RegExp(load) });
  await expect(badgeOf(sent)).toHaveAttribute("aria-label", "Done");
  await sent.click();
  const look = ash.getByRole("dialog", { name: load });
  await look.getByRole("button", { name: "Receipt", exact: true }).click();
  const numbers = ash.getByRole("region", { name: "The numbers" });
  await expect(numbers.getByText("Done by hand")).toBeVisible();
  await expect(numbers.getByText("Agent", { exact: true })).toHaveCount(0);
  await expect(numbers.getByText("Sent back")).toBeVisible();
  await expect(numbers.getByText("Follow-ups")).toBeVisible();
  await ash.keyboard.press("Escape");
  await ash.keyboard.press("Escape");
});

test("a task of my own is removed once asked", async () => {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await quick().fill("Throw this one away");
  await quick().press("Enter");
  await card(ash, "Throw this one away").click();
  const box = ash.getByRole("dialog", { name: "Throw this one away" });
  await box.getByRole("button", { name: "Remove" }).click();
  await expect(box.getByText("Remove this task?")).toBeVisible();
  await box.getByRole("button", { name: "Remove it" }).click();
  await expect(box).toBeHidden();
  await expect(card(ash, "Throw this one away")).toHaveCount(0);
  await expect(ash.locator(".task.card")).toHaveCount(0);
});
