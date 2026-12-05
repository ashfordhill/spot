import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, cardOf, chooseFolder, countOn, go, open, region, tileOf } from "./helpers.ts";

/*
 * Tasks for myself, done by hand (unit S19), by mouse. Ash sends two tasks to "You" from "Send a
 * task" at the head of the menu (unit S30: the quick line is gone), and a third with a prompt: all
 * in Ash's In, under "Sent to you", from "You"; none on Out. One is finished by hand (a link as its
 * artifact): it is in Ash's Dashboard's Done with the Done tile and its title alone (unit S31).
 * Another gets its Definition of Done written and is run with the scripted agent. The pasted one is
 * passed to Bob, who finds it in Bob's In from Ash and does it by hand: Ash's Out has it in Done,
 * and its receipt says "Done by hand". A fourth is removed, asked once. Every test leaves nothing
 * new on either In and nothing sent back.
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

const plants = "Water the office plants";
const lunch = "Book the team lunch";
const load = "Re-run the load test after the cache fix";
const link = "https://git.example.test/shop-web/pull/482";

/** A task for myself, from "Send a task" at the head of the menu: to "You", a title, a prompt. */
async function forMe(title: string, prompt = "") {
  await ash.getByRole("navigation").getByRole("button", { name: "Send a task" }).click();
  const box = ash.getByRole("dialog", { name: "Send a task" });
  await box.getByRole("radio", { name: "You" }).click();
  await box.getByLabel("Title").fill(title);
  if (prompt) await box.getByLabel("Prompt").fill(prompt);
  // No Definition of Done is needed for myself.
  await box.getByRole("button", { name: "Send" }).click();
  await expect(box).toBeHidden();
}

test("two tasks sent to You from the menu are in my In from You, and neither is on Out", async () => {
  await go(ash, "In");
  // No line for a task for myself (unit S30).
  await expect(ash.getByRole("textbox", { name: "A task for myself" })).toHaveCount(0);

  await forMe(plants);
  await expect(card(ash, plants)).toBeVisible();
  await forMe(lunch);
  // The newest is last, under "Sent to you".
  const titles = region(ash, "Sent to you").locator(".task.card .title");
  await expect(titles).toHaveText([plants, lunch]);
  for (const title of [plants, lunch]) {
    await expect(card(ash, title).locator(".who .name")).toHaveText("You");
    await expect(card(ash, title).locator(".who .face")).toBeVisible();
  }

  await go(ash, "Out");
  await expect(ash.getByRole("heading", { name: "Out", exact: true })).toBeVisible();
  await expect(card(ash, plants)).toHaveCount(0);
  await expect(card(ash, lunch)).toHaveCount(0);
  await expect(countOn(ash, "Out")).toHaveCount(0);
});

test("a third with a prompt and no Definition of Done keeps its prompt; its Definition of Done is still to write", async () => {
  await go(ash, "In");
  await forMe(load, "The cache fix is merged.\nCompare p95 with last week's run.");
  await expect(region(ash, "Sent to you").locator(".task.card .title")).toHaveText([
    plants,
    lunch,
    load,
  ]);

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

test("one finished by hand, with a link, is in my Dashboard's Done, its title alone", async () => {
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
  const done = region(ash, "Done");
  const shown = cardOf(done, plants);
  await expect(tileOf(shown)).toHaveAttribute("aria-label", "Done");
  // No line under the title, no badge, no chip: what was done is one press away (unit S31).
  await expect(shown.locator(".lines")).toHaveText(plants);
  await expect(shown.locator(".badge, .chip")).toHaveCount(0);
  await expect(shown).not.toContainText("Watered them all");
  await expect(shown.getByRole("img", { name: "You", exact: true })).toBeVisible();
  await done.getByRole("button", { name: plants }).click();
  const what = ash.getByRole("dialog", { name: plants });
  await expect(what.getByText("I did it by hand")).toBeVisible();
  await expect(what.getByRole("link", { name: "Link" })).toHaveAttribute("href", link);
  await ash.keyboard.press("Escape");
  await expect(what).toBeHidden();
});

test("another is run with the scripted agent once its Definition of Done is written", async () => {
  await go(ash, "In");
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
  await expect(tileOf(cardOf(region(ash, "Done"), lunch))).toHaveAttribute("aria-label", "Done", {
    timeout: 20_000,
  });
});

test("one passed to Bob is in Bob's In from me; done by hand there, my Out has it in Done, and its receipt says so", async () => {
  await go(ash, "In");
  await card(ash, load).click();
  const box = ash.getByRole("dialog", { name: load });
  await box.getByLabel("The Definition of Done").fill("p95 is under 200 ms.");
  await box.getByRole("button", { name: "Pass it on" }).click();
  await box.getByRole("button", { name: "Pass it to Bob" }).click();
  await expect(box).toBeHidden();
  await expect(card(ash, load)).toHaveCount(0);

  // Bob: from Ash, as any task, with no "via".
  await go(bob, "In");
  const got = cardOf(region(bob, "Sent to you"), load);
  await expect(got.locator(".who .name")).toHaveText("Ash");
  await expect(got.locator(".via-words")).toHaveCount(0);
  await got.click();
  const bobs = bob.getByRole("dialog", { name: load });
  await expect(bobs.getByText("p95 is under 200 ms.")).toBeVisible();
  await expect(bobs.getByRole("button", { name: "Send back" })).toBeVisible();
  await bobs.getByRole("button", { name: "Done by hand" }).click();
  await bobs.getByPlaceholder("A link to what you did").fill(link);
  await bobs.getByPlaceholder("A link to what you did").press("Enter");
  await expect(bobs).toBeHidden();

  await go(ash, "Out");
  const done = region(ash, "Done");
  await expect(tileOf(cardOf(done, load))).toHaveAttribute("aria-label", "Done");
  await done.getByRole("button", { name: load }).click();
  const look = ash.getByRole("dialog", { name: load });
  await look.getByRole("button", { name: "Receipt", exact: true }).click();
  const numbers = ash.getByRole("region", { name: "The numbers" });
  await expect(numbers.getByText("Done by hand")).toBeVisible();
  await expect(numbers.getByText("Agent", { exact: true })).toHaveCount(0);
  await expect(numbers.getByText("Sent back")).toBeVisible();
  // No "Follow-ups" any more (unit S30).
  await expect(numbers.getByText("Follow-ups")).toHaveCount(0);
  await ash.keyboard.press("Escape");
  await ash.keyboard.press("Escape");
});

test("a task of my own is removed once asked", async () => {
  await go(ash, "In");
  await forMe("Throw this one away");
  await card(ash, "Throw this one away").click();
  const box = ash.getByRole("dialog", { name: "Throw this one away" });
  await box.getByRole("button", { name: "Remove" }).click();
  await expect(box.getByText("Remove this task?")).toBeVisible();
  await box.getByRole("button", { name: "Remove it" }).click();
  await expect(box).toBeHidden();
  await expect(card(ash, "Throw this one away")).toHaveCount(0);
  await expect(region(ash, "New").locator(".task.card")).toHaveCount(0);
  await expect(region(ash, "New").locator(".queue-none")).toHaveText("Nothing new.");
});
