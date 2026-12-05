import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, chooseFolder, compose, open } from "./helpers.ts";

/*
 * Unit S30, by mouse, in two browsers at once. "Send a Spot" at the head of the menu opens the
 * new-task box over In, the Dashboard and a run's screen, and changes no menu item; a task to
 * "You" from it lands in In. Choosing "You" or "Bob" in the box moves no field. A run gets what
 * Ash sends it on its side, newest last: pressing one goes to it in the conversation, and "Jump to
 * the latest" goes back down. A task Ash withdraws on Out is in the bin and in no lane. Everything
 * made is finished, removed or withdrawn: both In's are as they were (unit S31: In and Out).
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

const menu = (page: Page) => page.getByRole("navigation", { name: "Screens" });
const sendATask = (page: Page) => menu(page).getByRole("button", { name: "Send a Spot" });
const newTask = (page: Page) => page.getByRole("dialog", { name: "Send a Spot" });
/** The menu's items, the one lit marked. */
const lit = (page: Page) =>
  menu(page)
    .locator(".tile")
    .evaluateAll((tiles) =>
      tiles.map(
        (tile) => `${tile.getAttribute("aria-label")}${tile.classList.contains("on") ? " *" : ""}`,
      ),
    );

const STEPS = "[ask] [ask] [fail] [ask]";
const longAnswer = (n: number) =>
  [
    `Answer ${n}: use main, and keep these in mind.`,
    ...Array.from({ length: 11 }, (_, i) => `- point ${n}.${i + 1}`),
  ].join("\n");

test("Send a Spot, at the head of the menu, opens the box over In, the Dashboard and a run, changing no menu item", async () => {
  // A run to stand on: one of Ash's own, done by the scripted agent.
  await sendATask(ash).click();
  let box = newTask(ash);
  await box.getByRole("radio", { name: "You" }).click();
  await box.getByLabel("Title").fill("Sort the release checklist");
  await box.getByLabel("The Definition of Done").fill("The checklist is in order.");
  await box.getByRole("button", { name: "Send" }).click();
  await expect(box).toBeHidden();
  await menu(ash).getByRole("link", { name: "In", exact: true }).click();
  await card(ash, "Sort the release checklist").click();
  const run = ash.getByRole("dialog", { name: "Sort the release checklist" });
  await chooseFolder(ash, run);
  await run.getByRole("button", { name: "Run" }).click();
  await expect(run).toBeHidden();
  await menu(ash).getByRole("link", { name: "Dashboard" }).click();
  await card(ash, "Sort the release checklist").first().click();
  await expect(ash).toHaveURL(/#\/run\//);
  const runAt = ash.url();

  for (const [where, url] of [
    ["In", `${ASH}/#/inbox`],
    ["Dashboard", `${ASH}/#/dashboard`],
    ["a run", runAt],
  ] as const) {
    if (where === "a run") {
      await menu(ash).getByRole("link", { name: "Dashboard" }).click();
      await card(ash, "Sort the release checklist").first().click();
    } else await menu(ash).getByRole("link", { name: where, exact: true }).click();
    await expect(ash).toHaveURL(url);
    // A run's screen lights the Dashboard, as it always has.
    await expect(menu(ash).locator(".tile.on")).toHaveAttribute(
      "aria-label",
      where === "In" ? "In" : "Dashboard",
    );
    const before = await lit(ash);
    // The first thing in the menu.
    expect(before[0], where).toBe("Send a Spot");
    await sendATask(ash).click();
    box = newTask(ash);
    await expect(box).toBeVisible();
    await expect(ash).toHaveURL(url);
    expect(await lit(ash), where).toEqual(before);

    if (where === "a run") {
      // A task to "You", from over a run's screen: it lands in In.
      await box.getByRole("radio", { name: "You" }).click();
      await box.getByLabel("Title").fill("Water the plants on the fourth floor");
      await box.getByRole("button", { name: "Send" }).click();
      await expect(box).toBeHidden();
      await expect(ash).toHaveURL(url);
      await menu(ash).getByRole("link", { name: "In", exact: true }).click();
      const mine = card(ash, "Water the plants on the fourth floor");
      await expect(mine.locator(".who .name")).toHaveText("You");
      // Removed again, as a task of my own is.
      await mine.click();
      const own = ash.getByRole("dialog", { name: "Water the plants on the fourth floor" });
      await own.getByRole("button", { name: "Remove" }).click();
      await own.getByRole("button", { name: "Remove it" }).click();
      await expect(own).toBeHidden();
    } else {
      await box.press("Escape");
      await expect(box).toBeHidden();
    }
  }
});

test("choosing You or Bob in the new-task box moves no field; for You the switch stays, off and fixed", async () => {
  await menu(ash).getByRole("link", { name: "In", exact: true }).click();
  await sendATask(ash).click();
  const box = newTask(ash);
  const parts: Locator[] = [
    box.getByLabel("Title"),
    box.locator(".files"),
    box.getByLabel("The Definition of Done"),
    box.getByRole("group", { name: "Requested artifact" }),
    box.getByLabel("Prompt"),
    box.getByRole("switch", { name: "Review before done" }),
    box.getByRole("button", { name: "Send" }),
    box,
  ];
  const where = async () =>
    Promise.all(parts.map(async (part) => JSON.stringify(await part.boundingBox())));

  await box.getByRole("radio", { name: "Bob", exact: true }).click();
  const review = box.getByRole("switch", { name: "Review before done" });
  await review.click();
  await expect(review).toHaveAttribute("aria-checked", "true");
  const forBob = await where();
  // At the foot: the last thing above the buttons.
  const switchAt = await review.boundingBox();
  const promptAt = await box.getByLabel("Prompt").boundingBox();
  expect(switchAt?.y ?? 0).toBeGreaterThan((promptAt?.y ?? 0) + (promptAt?.height ?? 0));

  await box.getByRole("radio", { name: "You" }).click();
  await expect(review).toHaveAttribute("aria-checked", "false");
  await expect(review).toBeDisabled();
  await expect(box.getByText("Not for a Spot to yourself.")).toBeVisible();
  expect(await where()).toEqual(forBob);

  await box.getByRole("radio", { name: "Bob", exact: true }).click();
  await expect(review).toHaveAttribute("aria-checked", "true");
  expect(await where()).toEqual(forBob);
  await box.press("Escape");
  await expect(box).toBeHidden();
});

test("what Ash sends a run joins its side; a prompt pressed is found in the conversation; Jump to the latest goes back down", async () => {
  const title = "Cut the branch for the spring release";
  await compose(bob, { to: "Ash", title, done: "The branch is cut.", prompt: `Cut it. ${STEPS}` });
  await menu(ash).getByRole("link", { name: "In", exact: true }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  // Unit S31: the run is on the Dashboard (Running, then Needs action), not on In.
  await menu(ash).getByRole("link", { name: "Dashboard" }).click();
  await card(ash, title).click();
  await expect(ash).toHaveURL(/#\/run\//);

  const log = ash.getByRole("log");
  const prompts = ash.getByRole("region", { name: "Your prompts" });
  const bubbles = prompts.locator(".said-bubble");
  const jump = ash.getByRole("button", { name: "Jump to the latest" });
  const field = ash.getByLabel("Say something to the agent");
  const say = async (text: string) => {
    await field.click();
    await field.fill(text);
    await ash.getByRole("button", { name: "Say", exact: true }).click();
    await expect(field).toHaveValue("");
  };

  // Nothing on the side before the first.
  await expect(log.locator(".ask")).toHaveCount(1);
  await expect(prompts).toHaveCount(0);
  await expect(ash.getByText("Your prompts")).toHaveCount(0);

  await say(longAnswer(1));
  await expect(bubbles).toHaveCount(1);
  await expect(log.locator(".ask")).toHaveCount(2);
  await say(longAnswer(2));
  await expect(bubbles).toHaveCount(2);
  // It fails; a follow-up starts it again.
  await expect(ash.locator(".bar .state")).toHaveAttribute("aria-label", "Failed");
  await say("Try once more, from main.");
  await expect(bubbles).toHaveCount(3);
  await expect(bubbles.locator(".words")).toHaveText([
    /^Answer 1: use main/,
    /^Answer 2: use main/,
    "Try once more, from main.",
  ]);
  await expect(bubbles.locator("time")).toHaveCount(3);
  // Three lines at most each: the long ones are cut.
  const cut = await bubbles
    .first()
    .locator(".words")
    .evaluate((words) => words.scrollHeight > words.clientHeight);
  expect(cut).toBe(true);

  // Scrolled up by the wheel, the button shows.
  await expect(log.locator(".ask")).toHaveCount(3);
  await expect(jump).toHaveCount(0);
  await log.hover();
  await ash.mouse.wheel(0, -5_000);
  await expect(jump).toBeVisible();
  await expect(jump).toHaveAttribute("title", "Jump to the latest");

  // The first prompt, pressed on the side: the conversation goes to it, and marks it.
  await ash.mouse.wheel(0, 5_000);
  await expect(jump).toHaveCount(0);
  await bubbles.first().click();
  const first = log.locator(".me").first();
  await expect(first).toHaveClass(/\blit\b/);
  await expect(first).toBeInViewport();
  const logBox = await log.boundingBox();
  const firstBox = await first.boundingBox();
  expect(firstBox?.y ?? 0).toBeGreaterThanOrEqual((logBox?.y ?? 0) - 1);
  await expect(jump).toBeVisible();
  await jump.click();
  await expect(jump).toHaveCount(0);
  await expect
    .poll(() => log.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThan(2);

  // Scrolled up, what comes does not pull the view down: the button gets its dot.
  await log.hover();
  await ash.mouse.wheel(0, -5_000);
  await expect(jump).toBeVisible();
  const top = await log.evaluate((el) => el.scrollTop);
  await say(longAnswer(4));
  await expect(bubbles).toHaveCount(4);
  await expect(jump.getByRole("img", { name: "Something new" })).toBeVisible();
  expect(await log.evaluate((el) => el.scrollTop)).toBe(top);
  await jump.click();
  await expect(jump).toHaveCount(0);
  await expect(ash.locator(".bar .state")).toHaveAttribute("aria-label", "Done");
});

test("a task withdrawn on Out is in the bin, and in no lane", async () => {
  const title = "Rename the staging bucket";
  await compose(ash, { to: "Bob", title, done: "The bucket has its new name." });
  const bin = ash.getByRole("button", { name: /^The bin: \d+ withdrawn Spots?$/ });
  const before = Number(/\d+/.exec((await bin.getAttribute("aria-label")) ?? "")?.[0]);
  // Bob has it.
  await menu(bob).getByRole("link", { name: "In", exact: true }).click();
  await expect(card(bob, title)).toBeVisible();

  await card(ash, title).click();
  const look = ash.getByRole("dialog", { name: title });
  const withdraw = look.getByRole("button", { name: "Withdraw" });
  await expect(withdraw).toHaveAttribute("title", "Withdraw: moves it to the bin");
  await withdraw.click();
  await expect(look).toBeHidden();
  await expect(bin).toHaveAttribute(
    "aria-label",
    `The bin: ${before + 1} withdrawn Spot${before === 0 ? "" : "s"}`,
  );
  await expect(bin.locator(".count")).toHaveText(String(before + 1));
  // In no lane, in any view; gone from Bob's In.
  await expect(ash.locator(".lanes").getByText(title)).toHaveCount(0);
  await expect(card(bob, title)).toHaveCount(0);

  await bin.click();
  const withdrawn = ash.getByRole("dialog", { name: "Withdrawn" });
  const row = withdrawn.getByRole("button", { name: new RegExp(title) });
  // The newest first.
  await expect(withdrawn.locator(".binned").first()).toContainText(title);
  await expect(row.locator(".who .name")).toHaveText("Bob");
  await expect(row.locator("time")).toHaveAttribute("title", /^Withdrawn /);
  await row.click();
  const read = ash.getByRole("dialog", { name: title });
  await expect(read).toBeVisible();
  await expect(read.getByRole("button", { name: "Withdraw" })).toHaveCount(0);
  await ash.keyboard.press("Escape");
  await expect(read).toBeHidden();
  await expect(withdrawn).toBeVisible();
  await withdrawn.getByRole("button", { name: "Close" }).click();
  await expect(withdrawn).toBeHidden();
  // Nowhere else: not on Ash's Dashboard or in her In.
  for (const name of ["Dashboard", "In"]) {
    await menu(ash).getByRole("link", { name, exact: true }).click();
    await expect(ash.getByRole("main").getByText(title)).toHaveCount(0);
  }
});
