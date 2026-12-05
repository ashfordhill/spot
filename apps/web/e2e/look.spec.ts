import { expect, type Page, test } from "@playwright/test";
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
 * My own look at what my agent made (unit S31), by mouse. Bob sends Ash a task that asks for a
 * file, with "Review before done". It is under Ash's In, "Sent to you"; she runs it; when her agent
 * hands back the file the run waits for her in the Dashboard's "Needs action", with the Review tile
 * and the file's chip, and the menu's Dashboard counts 1. She opens the file from the chip, asks
 * for changes, the run runs again and waits again; she accepts, and the work is in her Done with
 * "Under review" and Bob's face until Bob signs it off from his In's "To review". All the while
 * Bob's Out has it in "Waiting" with the Running tile named "In progress" and no clock. The file
 * is on the Artifacts screen of both, made by "Ash, with Demo agent" (at Ash's own, "You, with Demo
 * agent", unit S37).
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

const title = "Chart checkout p95 by hour";
const file = "p95-by-hour.csv";

/** Bob's Out: the task in "Waiting", "In progress", no clock and nothing else of Ash's run. */
async function bobSeesInProgress() {
  await go(bob, "Out");
  const waits = cardOf(region(bob, "Waiting"), title);
  await expect(tileOf(waits)).toHaveAttribute("aria-label", "In progress");
  await expect(waits.locator(".clock")).toHaveCount(0);
  await expect(waits.locator(".chip")).toHaveCount(0);
  await expect(waits).not.toContainText(file);
}

test("a file my agent made waits for my look; I open it, ask for changes, accept; Bob sees only In progress", async () => {
  await compose(bob, {
    to: "Ash",
    title,
    done: "A CSV of checkout p95 for each hour of Tuesday.",
    prompt: `Chart checkout p95 by hour for Tuesday. [file: ${file}]`,
    proofs: ["File"],
    review: true,
  });

  // Ash's In: under "Sent to you", asking for a file.
  await go(ash, "In");
  const row = cardOf(region(ash, "Sent to you"), title);
  await expect(tileOf(row)).toHaveAttribute("aria-label", "New");
  await expect(row.locator(".chip")).toHaveText(["File"]);
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();

  // The Dashboard: "Needs action", the Review tile, the file's chip with its name, Bob's face;
  // the menu's Dashboard counts 1, In nothing.
  await go(ash, "Dashboard");
  const waiting = cardOf(region(ash, "Needs action"), title);
  await expect(tileOf(waiting)).toHaveAttribute("aria-label", "Review");
  const chip = waiting.getByRole("link", { name: file });
  await expect(chip).toBeVisible();
  await expect(waiting.getByRole("img", { name: "Bob", exact: true })).toBeVisible();
  await expect(waiting.locator(".clock")).toHaveCount(0);
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await expect(countOn(ash, "In")).toHaveCount(0);
  await bobSeesInProgress();

  // The chip opens the file in a new tab (a CSV, which the browser keeps as a download).
  await expect(chip).toHaveAttribute("href", /\/api\/files\//);
  await expect(chip).toHaveAttribute("target", "_blank");
  const [tab] = await Promise.all([ash.waitForEvent("popup"), chip.click()]);
  await tab.close();
  const served = await fetch(new URL((await chip.getAttribute("href")) ?? "", ASH));
  expect(served.ok).toBe(true);
  expect(await served.text()).not.toBe("");

  // The run's screen: "Look at what the agent made", the file, Ask for changes and Accept; no Stop.
  await card(ash, title).click();
  await expect(ash).toHaveURL(/#\/run\//);
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Review");
  await expect(ash.locator(".look-line")).toHaveText("Look at what the agent made");
  const made = ash.getByRole("region", { name: "The agent made" });
  await expect(made.getByRole("link", { name: file })).toBeVisible();
  await expect(made).toContainText("Kept under Artifacts.");
  await expect(ash.getByRole("button", { name: "Stop" })).toHaveCount(0);
  await expect(ash.getByLabel("Say something to the agent")).toHaveCount(0);

  // Ask for changes: the field opens; what she writes goes to the agent, the run runs again and
  // waits for her look again.
  const ask = ash.getByRole("button", { name: "Ask for changes" });
  await ask.click();
  const field = ash.getByLabel("What should the agent change?");
  await expect(field).toBeFocused();
  const changes = "Put the hour in the first column.";
  await field.fill(changes);
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  await expect(ash.locator(".log .me").last()).toHaveText(changes);
  await expect(ash.locator(".look-line")).toHaveText("Look at what the agent made");
  await expect(made.getByRole("link", { name: file })).toBeVisible();
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await bobSeesInProgress();

  // Accept: under review with Bob.
  await ash.getByRole("button", { name: "Accept" }).click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done");
  await expect(ash.locator(".run-meta .sender")).toHaveText("Under review byBob");
  await expect(ash.locator(".look-line")).toHaveCount(0);
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);

  // Ash's Done: "Under review" with Bob's face.
  await ash.getByRole("link", { name: "Back" }).click();
  await go(ash, "Dashboard");
  const done = cardOf(region(ash, "Done"), title);
  const under = done.getByRole("img", { name: "Under review by Bob" });
  await expect(under).toHaveText("Under review");
  await expect(under.locator(".face")).toBeVisible();
  await expect(cardOf(region(ash, "Needs action"), title)).toHaveCount(0);

  // The file is on Artifacts for both: "Ash, with Demo agent" at Bob's; "You, with Demo agent" at
  // Ash's own (unit S37).
  for (const [page, maker] of [
    [ash, "You, with Demo agent"],
    [bob, "Ash, with Demo agent"],
  ] as const) {
    await go(page, "Artifacts");
    const files = page.locator(".file-row").filter({ hasText: file });
    await expect(files).toHaveCount(1);
    await expect(files.locator(".maker .name")).toHaveText(maker);
    await expect(files.locator(".ext")).toHaveText("CSV");
    const task = files.getByRole("button", { name: title, exact: true });
    await expect(task).toHaveAttribute("title", `Open the Spot: ${title}`);
  }

  // Bob signs it off from his In's "To review"; Ash's chip goes.
  await go(bob, "In");
  const toReview = cardOf(region(bob, "To review"), title);
  await expect(tileOf(toReview)).toHaveAttribute("aria-label", "Review");
  // The row is one button: its chip names the file ("Handed back:"), the review box opens it.
  await expect(toReview.locator(".chip")).toHaveText([file]);
  await toReview.click();
  const review = bob.getByRole("dialog", { name: title });
  await review.getByRole("button", { name: "Sign off" }).click();
  await expect(review).toBeHidden();
  await go(bob, "Out");
  await expect(tileOf(cardOf(region(bob, "Done"), title))).toHaveAttribute("aria-label", "Done");

  await go(ash, "Dashboard");
  await expect(done).toBeVisible();
  await expect(under).toHaveCount(0);
  await expect(done.locator(".chip")).toHaveCount(0);
});
