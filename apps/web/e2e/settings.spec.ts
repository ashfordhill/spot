import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import {
  card,
  cardOf,
  chooseFolder,
  compose,
  go,
  open,
  openCreate,
  region,
  uninstall,
} from "./helpers.ts";

/*
 * Settings and extensions, by mouse: Bob installs Tally from the extensions Spot ships (unit S27),
 * its item comes under the menu's line with its count, and he follows a task Ash sent him on its
 * screen, then switches it off and removes it; Bob changes his name and face and Ash sees it; Ash
 * changes the permission and her next task box has it. Each test puts back what it changed, and
 * leaves nothing new on either In and nothing sent back.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;

test.beforeAll(async ({ browser }) => {
  // Tally is Bob's to install here: an earlier run of this spec may have left it. GitHub, which
  // has a page and so an item under the menu's line (unit S28), is taken away for this spec too:
  // a new desk has it from the start (unit S40).
  await uninstall(BOB, "tally");
  await uninstall(BOB, "github");
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

const rail = (page: Page) => page.getByRole("navigation", { name: "Screens" });
const well = (page: Page, name: string) => page.getByRole("main").getByRole("region", { name });

type State = { me: { id: string }; people: { id: string; name: string }[] };
type Task = { from: string; to: string; status: string };

/** The tasks sent to Bob that were not taken back, as his desk has them: Tally's count. */
async function sentToBob(): Promise<Task[]> {
  const state = (await (await fetch(`${BOB}/api/state`)).json()) as State;
  const tasks = (await (await fetch(`${BOB}/api/tasks`)).json()) as Task[];
  return tasks.filter((task) => task.to === state.me.id && task.status !== "withdrawn");
}

/**
 * How many tasks Ash sent Bob that were not taken back: Tally counts each, an earlier spec's too
 * (mine.spec.ts passes Bob a task of Ash's own, S19).
 */
async function fromAshToBob(): Promise<number> {
  const state = (await (await fetch(`${BOB}/api/state`)).json()) as State;
  const ashId = state.people.find((person) => person.name === "Ash")?.id;
  return (await sentToBob()).filter((task) => task.from === ashId).length;
}

/**
 * What Bob's runs for Ash's Spots cost, as Tally says it ("$0.02"): an earlier spec's runs count
 * too (create.spec.ts has Bob run one of Ash's, unit S39).
 */
async function bobsRunsForAsh(): Promise<string> {
  const state = (await (await fetch(`${BOB}/api/state`)).json()) as State;
  const ashId = state.people.find((person) => person.name === "Ash")?.id;
  const runs = (await (await fetch(`${BOB}/api/runs`)).json()) as {
    from: string;
    costUsd: number | null;
  }[];
  const usd = runs
    .filter((one) => one.from === ashId)
    .reduce((sum, one) => sum + (one.costUsd ?? 0), 0);
  return `$${usd.toFixed(2)}`;
}

/** Opens the task from In, chooses the folder and runs it. */
async function run(page: Page, title: string) {
  await go(page, "In");
  await card(page, title).click();
  const box = page.getByRole("dialog", { name: title });
  await chooseFolder(page, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
}

test("Tally: installed from Available, its item under the line with its count; a task run shows on it; off, then removed", async () => {
  await rail(bob).getByRole("link", { name: "Settings" }).click();
  const extensions = well(bob, "Extensions");
  const available = extensions.locator(".item", { hasText: "Tally" });
  await expect(rail(bob).getByRole("link", { name: "Tally", exact: true })).toHaveCount(0);
  await expect(rail(bob).locator(".rail-line")).toHaveCount(0);
  await expect(available).toContainText("A card for each person");
  await extensions.getByRole("button", { name: "Install Tally" }).click();

  // Installed: under Installed with its switch, and its item under the menu's line.
  await expect(extensions.getByRole("switch", { name: "Tally" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(extensions.getByRole("button", { name: "Install Tally" })).toHaveCount(0);
  await expect(extensions.locator(".item", { hasText: "Tally" }).locator(".adds")).toHaveText(
    "a page",
  );
  const tile = rail(bob).getByRole("link", { name: "Tally", exact: true });
  await expect(tile).toBeVisible();
  await expect(tile.locator("img")).toHaveAttribute("src", "/extensions/tally/icon.svg");
  await expect(rail(bob).locator(".rail-line + a.extension")).toHaveCount(1);

  // Ash sends Bob a task: Tally's count, in quiet colours, says it; In's own is its own.
  const title = "Count the extension's tasks";
  await compose(ash, { to: "Bob", title, done: "They are counted." });
  const count = tile.locator(".count.quiet");
  await expect(count).toHaveText(String((await sentToBob()).length));
  await expect(count).toHaveAttribute("aria-label", `${(await sentToBob()).length} in Tally`);
  await run(bob, title);
  await expect(cardOf(region(ash, "Done"), title)).toBeVisible();

  await tile.click();
  await expect(bob).toHaveURL(/#\/extension\/tally$/);
  await expect(tile).toHaveClass(/\bon\b/);
  const view = bob.frameLocator('iframe[title="Tally"]');
  const from = view.getByRole("article", { name: "Ash" });
  const sent = await fromAshToBob();
  expect(sent).toBeGreaterThanOrEqual(1);
  const said = `${sent} ${sent === 1 ? "Spot" : "Spots"} sent to me`;
  await expect(from.getByRole("img", { name: said })).toHaveText(String(sent));
  const cost = await bobsRunsForAsh();
  await expect(from.getByRole("img", { name: `${cost} for my runs` })).toHaveText(cost);
  await expect(from.locator(".face svg g")).toHaveCount(1);

  // Switched off in Settings: the item and the line go. Removed: back under Available.
  await rail(bob).getByRole("link", { name: "Settings" }).click();
  await extensions.getByRole("switch", { name: "Tally" }).click();
  await expect(extensions.getByRole("switch", { name: "Tally" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(tile).toHaveCount(0);
  await expect(rail(bob).locator(".rail-line")).toHaveCount(0);
  await extensions.getByRole("button", { name: "Remove Tally" }).click();
  await expect(extensions.getByRole("switch", { name: "Tally" })).toHaveCount(0);
  await expect(extensions.getByRole("button", { name: "Install Tally" })).toBeVisible();
});

test("a new name and a new face: the other desk shows them without reloading", async () => {
  // Ash's Create page shows Bob's name and face.
  const box = await openCreate(ash);
  const before = await box.getByRole("radio", { name: "Bob" }).locator("svg").innerHTML();

  await rail(bob).getByRole("link", { name: "Settings" }).click();
  const you = well(bob, "You");
  await you.getByLabel("Name").fill("Bobby Tables");
  await you.getByRole("button", { name: "New face" }).click();
  const face = you.locator(".face.large svg");
  await expect.poll(() => face.innerHTML()).not.toBe(before);
  const after = await face.innerHTML();

  const bobby = box.getByRole("radio", { name: "Bobby Tables" });
  await expect(bobby).toBeVisible();
  await expect(bobby.locator("svg")).toHaveJSProperty("innerHTML", after);
  await expect(box.getByRole("radio", { name: "Bob", exact: true })).toHaveCount(0);

  // Bob's name goes back, for the tests after this one.
  await you.getByLabel("Name").fill("Bob");
  await you.getByLabel("Name").press("Enter");
  await expect(box.getByRole("radio", { name: "Bob", exact: true })).toBeVisible();
});

test("the permission chosen in Settings is on the chip of a task box opened after", async () => {
  await rail(ash).getByRole("link", { name: "Settings" }).click();
  const agent = well(ash, "Agent");
  const permission = agent.getByRole("radiogroup", { name: "Permission" });
  await expect(permission.getByRole("radio", { name: "edits" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await permission.getByRole("radio", { name: "ask" }).click();
  await expect(permission.getByRole("radio", { name: "ask" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  const title = "Check the chip";
  await compose(bob, { to: "Ash", title, done: "The chip says ask." });
  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await expect(box.getByRole("button", { name: "Permission: ask" })).toBeVisible();
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await expect(region(ash, "New").locator(".queue-none")).toHaveText("Nothing new.");

  // Back to edits, for the tests after this one.
  await rail(ash).getByRole("link", { name: "Settings" }).click();
  await permission.getByRole("radio", { name: "edits" }).click();
  await expect(permission.getByRole("radio", { name: "edits" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
});
