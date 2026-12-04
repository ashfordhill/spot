import { fileURLToPath } from "node:url";
import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, chooseFolder, compose, open } from "./helpers.ts";

/*
 * Settings and plugins, by mouse: Bob adds plugins/tally by its path and follows a task Ash sent
 * him on its screen, then switches it off; Bob changes his name and face and Ash sees it; Ash
 * changes the permission and her next task box has it. Each test puts back what it changed, and
 * leaves both inboxes empty and nothing sent back.
 */

test.describe.configure({ mode: "serial" });

const TALLY = fileURLToPath(new URL("../../../plugins/tally", import.meta.url));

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

const rail = (page: Page) => page.getByRole("navigation", { name: "Screens" });
const well = (page: Page, name: string) => page.getByRole("main").getByRole("region", { name });

/**
 * How many tasks Ash sent Bob that were not taken back, as Bob's desk has them: Tally counts each,
 * an earlier spec's too (mine.spec.ts passes Bob a task of Ash's own, S19).
 */
async function fromAshToBob(): Promise<number> {
  type State = { me: { id: string }; people: { id: string; name: string }[] };
  type Task = { from: string; to: string; status: string };
  const state = (await (await fetch(`${BOB}/api/state`)).json()) as State;
  const ashId = state.people.find((person) => person.name === "Ash")?.id;
  const tasks = (await (await fetch(`${BOB}/api/tasks`)).json()) as Task[];
  return tasks.filter(
    (task) => task.from === ashId && task.to === state.me.id && task.status !== "withdrawn",
  ).length;
}

/** Opens the task from the inbox, chooses the folder and runs it. */
async function run(page: Page, title: string) {
  await rail(page).getByRole("link", { name: "Inbox" }).click();
  await card(page, title).click();
  const box = page.getByRole("dialog", { name: title });
  await chooseFolder(page, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
}

test("Tally: added by its path, its tile and screen; a task run shows on it; switched off, the tile goes", async () => {
  await rail(bob).getByRole("link", { name: "Settings" }).click();
  const plugins = well(bob, "Plugins");
  await expect(rail(bob).getByRole("link", { name: "Tally" })).toHaveCount(0);
  await plugins.getByLabel("A plugin's folder").fill(TALLY);
  await plugins.getByRole("button", { name: "Add the plugin" }).click();
  await expect(plugins.getByLabel("A plugin's folder")).toHaveValue("");
  const tile = rail(bob).getByRole("link", { name: "Tally" });
  await expect(tile).toBeVisible();
  await expect(tile.locator("img")).toHaveAttribute("src", "/plugins/tally/icon.svg");
  await expect(plugins.getByRole("switch", { name: "Tally" })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // Ash sends Bob a task, and Bob runs it.
  const title = "Count the plugin tasks";
  await compose(ash, { to: "Bob", title, done: "They are counted." });
  await run(bob, title);
  await expect(card(ash, title).locator(".state")).toHaveAttribute("aria-label", "Done");

  await tile.click();
  await expect(bob).toHaveURL(/#\/plugin\/tally$/);
  await expect(tile).toHaveClass(/\bon\b/);
  const view = bob.frameLocator('iframe[title="Tally"]');
  const from = view.getByRole("article", { name: "Ash" });
  const sent = await fromAshToBob();
  expect(sent).toBeGreaterThanOrEqual(1);
  const said = `${sent} ${sent === 1 ? "task" : "tasks"} sent to me`;
  await expect(from.getByRole("img", { name: said })).toHaveText(String(sent));
  await expect(from.getByRole("img", { name: "$0.01 for my runs" })).toHaveText("$0.01");
  await expect(from.locator(".face svg g")).toHaveCount(1);

  // Switched off in Settings: the tile goes. Removed: the row goes.
  await rail(bob).getByRole("link", { name: "Settings" }).click();
  await plugins.getByRole("switch", { name: "Tally" }).click();
  await expect(plugins.getByRole("switch", { name: "Tally" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await expect(tile).toHaveCount(0);
  await plugins.getByRole("button", { name: "Remove Tally" }).click();
  await expect(plugins.getByRole("switch", { name: "Tally" })).toHaveCount(0);
});

test("a new name and a new face: the other desk shows them without reloading", async () => {
  // Ash's compose box shows Bob's name and face.
  await rail(ash).getByRole("link", { name: "Sent" }).click();
  await ash.getByRole("button", { name: "Send a task", exact: true }).click();
  const box = ash.getByRole("dialog", { name: "Send a task" });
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
  await box.press("Escape");

  // Bob's name goes back, for the tests after this one.
  await you.getByLabel("Name").fill("Bob");
  await you.getByLabel("Name").press("Enter");
  await ash.getByRole("button", { name: "Send a task", exact: true }).click();
  await expect(
    ash
      .getByRole("dialog", { name: "Send a task" })
      .getByRole("radio", { name: "Bob", exact: true }),
  ).toBeVisible();
  await ash.getByRole("dialog", { name: "Send a task" }).press("Escape");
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
  await rail(ash).getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await expect(box.getByRole("button", { name: "Permission: ask" })).toBeVisible();
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await expect(ash.getByRole("region", { name: "Requests" }).locator(".queue-none")).toBeVisible();

  // Back to edits, for the tests after this one.
  await rail(ash).getByRole("link", { name: "Settings" }).click();
  await permission.getByRole("radio", { name: "edits" }).click();
  await expect(permission.getByRole("radio", { name: "edits" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
});
