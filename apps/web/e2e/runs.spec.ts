import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, chooseFolder, compose, open, spotOn } from "./helpers.ts";

/*
 * Bob sends Ash tasks with the scripted agent's marks in the prompt; Ash runs them and follows
 * them on the dashboard and the run screen, by mouse. Then Sent's other uses of the task box
 * (revise, look) and the ask panel. Every test leaves Ash's inbox empty and nothing sent back.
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

/** Ash opens the task from her inbox, chooses the folder and runs it. */
async function run(title: string, prompt?: string) {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  if (prompt !== undefined) await box.getByLabel("Prompt").fill(prompt);
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
}

/** Ash opens the run from her dashboard. */
async function openRun(title: string) {
  await ash.getByRole("link", { name: "Dashboard" }).click();
  await card(ash, title).click();
  await expect(ash.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
}

const bar = () => ash.locator(".bar");
const log = () => ash.getByRole("log", { name: "Log" });
const say = async (text: string) => {
  const field = ash.getByLabel("Say something to the agent");
  await field.fill(text);
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  await expect(field).toHaveValue("");
};

test("[ask]: the spot on Dashboard, the question tile and slip; saying something finishes it", async () => {
  const title = "Tag the release";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The release is tagged.",
    prompt: "Tag the release. [ask]",
  });
  await run(title);

  await expect(spotOn(ash, "Dashboard")).toHaveCount(1);
  await ash.getByRole("link", { name: "Dashboard" }).click();
  const tile = card(ash, title).getByRole("img", { name: "needs input" });
  await expect(tile).toBeVisible();
  await expect(tile).toHaveClass(/\byou\b/);

  await card(ash, title).click();
  await expect(ash).toHaveURL(/#\/run\//);
  await expect(log().locator(".ask")).toHaveText("Which branch should I use?");

  await say("Use main.");
  await expect(log().locator(".me")).toHaveText("Use main.");
  await expect(bar().getByRole("img", { name: "done", exact: true })).toBeVisible();
  await expect(ash.getByLabel("Say something to the agent")).toHaveCount(0);
  await expect(spotOn(ash, "Dashboard")).toHaveCount(0);

  await ash.getByRole("link", { name: "Back" }).click();
  await expect(card(ash, title).getByRole("img", { name: "done", exact: true })).toBeVisible();
});

test("[deny]: the key tile; ✓ allows it and it is done", async () => {
  const title = "Push the release branch";
  await compose(bob, { to: "Ash", title, done: "The branch is pushed.", prompt: "[deny]" });
  await run(title);

  await ash.getByRole("link", { name: "Dashboard" }).click();
  await expect(card(ash, title).getByRole("img", { name: "needs permission" })).toBeVisible();
  await expect(spotOn(ash, "Dashboard")).toHaveCount(1);

  await openRun(title);
  const refused = log().locator(".refused");
  await expect(refused).toContainText("Bash");
  await expect(refused).toContainText("git push");
  await refused.getByRole("button", { name: "Allow" }).click();
  await expect(bar().getByRole("img", { name: "done", exact: true })).toBeVisible();
  await expect(refused).toHaveCount(0);
  await expect(log()).toContainText("Allowed: Bash.");
  await expect(spotOn(ash, "Dashboard")).toHaveCount(0);
});

test("[slow]: saying something shows the lilac slip and Heard; stop gives the stopped tile", async () => {
  const title = "Profile the search page";
  await compose(bob, { to: "Ash", title, done: "We know what is slow.", prompt: "[slow]" });
  await run(title);

  await ash.getByRole("link", { name: "Dashboard" }).click();
  await expect(card(ash, title).getByRole("img", { name: "running" })).toBeVisible();
  await openRun(title);
  await expect(log()).toContainText("Working…");

  await say("Also look at the facets.");
  await expect(log().locator(".me")).toHaveText("Also look at the facets.");
  await expect(log().getByText("Heard: Also look at the facets.")).toBeVisible();
  // Bob sees the task running.
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(card(bob, title).getByRole("img", { name: "running" })).toBeVisible();

  await bar().getByRole("button", { name: "Stop" }).click();
  await expect(bar().getByRole("img", { name: "stopped", exact: true })).toBeVisible();
  await expect(bar().getByRole("button", { name: "Stop" })).toHaveCount(0);
  await ash.getByRole("link", { name: "Back" }).click();
  await expect(card(ash, title).getByRole("img", { name: "stopped", exact: true })).toBeVisible();
  await expect(card(bob, title).getByRole("img", { name: "stopped", exact: true })).toBeVisible();
});

test("the Dashboard in its three views: a run opens from a card, a square and a row; the choice is kept", async () => {
  const title = "Profile the search page"; // stopped, so in Done
  await ash.getByRole("link", { name: "Dashboard" }).click();
  const views = ash.getByRole("group", { name: "View" });
  await expect(views.getByRole("button", { name: "Large" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  for (const lane of ["Needs you", "Running", "Done"]) {
    await expect(ash.getByRole("region", { name: lane })).toBeVisible();
  }
  const finished = ash.getByRole("region", { name: "Done" });
  const opened = ash.getByRole("main").getByRole("heading", { name: title });
  const back = async () => {
    await expect(opened).toBeVisible();
    await ash.getByRole("link", { name: "Back" }).click();
    await expect(views).toBeVisible();
  };

  // Large: a card of three lines; the sender at its top right, the face with the name under it;
  // the Stopped badge.
  const large = finished.getByRole("button", { name: new RegExp(title) });
  await expect(large).toHaveClass(/\blarge\b/);
  await expect(large.locator(".one .person-unit .name")).toHaveText("Bob");
  await expect(large.getByRole("img", { name: "Stopped", exact: true })).toBeVisible();
  await large.click();
  await back();

  // Thumbnails: a square, its title the task's and the sender's name.
  await views.getByRole("button", { name: "Thumbnails" }).click();
  const square = finished.getByRole("button", { name: `${title} · Bob · Stopped`, exact: true });
  await expect(square).toHaveAttribute("title", `${title} · Bob`);
  await expect(square).toHaveClass(/\bthumb\b/);
  await expect(square.getByRole("img", { name: "stopped", exact: true })).toBeVisible();
  await square.click();
  await back();
  await expect(views.getByRole("button", { name: "Thumbnails" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // List: a row; the choice is still there after a reload.
  await views.getByRole("button", { name: "List" }).click();
  const row = finished.getByRole("button", { name: new RegExp(title) });
  await expect(row).toHaveClass(/\bstrip\b/);
  await ash.reload();
  await expect(views.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
  await row.click();
  await back();

  // Large again, for the tests after this one.
  await views.getByRole("button", { name: "Large" }).click();
  await expect(large).toHaveClass(/\blarge\b/);
});

test("a pull request to be merged: the yellow row; MERGED and 'check again' make it done", async () => {
  const title = "Merge the flag rename";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The rename is merged.",
    proof: "pull request merged",
  });
  await run(title);

  await ash.getByRole("link", { name: "Dashboard" }).click();
  await expect(card(ash, title).getByRole("img", { name: "needs proof" })).toBeVisible();
  // Bob's running card has the small spot: the run needs Ash.
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(card(bob, title).getByRole("img", { name: "running: needs proof" })).toBeVisible();

  await openRun(title);
  const row = ash.locator(".side .proofrow", { hasText: "merged" });
  await expect(row.getByRole("img", { name: "missing" })).toHaveClass(/\bwait\b/);

  writeFileSync(join(process.env.SPOT_E2E_BASE ?? "", "spot", "ash", "fake-pr-state"), "MERGED");
  await ash.getByRole("button", { name: "Check again" }).click();
  await expect(bar().getByRole("img", { name: "done", exact: true })).toBeVisible();
  await expect(row.getByRole("img", { name: "met" })).toHaveClass(/\bok\b/);
  await expect(ash.getByRole("button", { name: "Check again" })).toHaveCount(0);
  await expect(card(bob, title).getByRole("img", { name: "done", exact: true })).toBeVisible();
});

test("a task sent back is revised and sent again, and is in the inbox again", async () => {
  const title = "Rename the billing flags";
  await compose(bob, { to: "Ash", title, done: "No flag has its old name." });

  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  await box.getByLabel("Why?").fill("Which flags? There are two sets.");
  await box.getByRole("button", { name: "Send it back" }).click();
  await expect(box).toBeHidden();

  await expect(spotOn(bob, "Sent")).toHaveCount(1);
  await card(bob, title).click();
  const revise = bob.getByRole("dialog", { name: title });
  await expect(revise.locator(".slip.bad")).toHaveText("Which flags? There are two sets.");
  const renamed = "Rename the billing flags of the invoices";
  await revise.getByLabel("Title").fill(renamed);
  await revise.getByLabel("Prompt").fill("Only the invoice flags; leave the others.");
  await revise.getByRole("button", { name: "Send again" }).click();
  await expect(revise).toBeHidden();
  await expect(card(bob, renamed).getByRole("img", { name: "waiting" })).toBeVisible();
  await expect(spotOn(bob, "Sent")).toHaveCount(0);

  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, renamed).click();
  const again = ash.getByRole("dialog", { name: renamed });
  await expect(again.getByLabel("Prompt")).toHaveValue("Only the invoice flags; leave the others.");
  await again.press("Escape");

  // Bob withdraws it with the bin while it waits; it leaves Ash's inbox.
  await card(bob, renamed).click();
  await bob
    .getByRole("dialog", { name: renamed })
    .getByRole("button", { name: "Withdraw" })
    .click();
  await expect(card(bob, renamed)).toHaveCount(0);
  await expect(card(ash, renamed)).toHaveCount(0);
  await expect(ash.locator(".task.empty").getByText("No tasks")).toBeVisible();
});

test("a done task opened from Sent shows the summary, the proof chip and the prompt as run", async () => {
  const title = "Add the health endpoint";
  await compose(bob, {
    to: "Ash",
    title,
    done: "GET /health answers 200.",
    prompt: "Add GET /health.",
    proof: "pull request open",
  });
  await run(title, "Add GET /health. Put it next to /ready.");

  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(card(bob, title).getByRole("img", { name: "done", exact: true })).toBeVisible();
  await card(bob, title).click();
  const look = bob.getByRole("dialog", { name: title });
  await expect(look.getByText("Prompt as run")).toBeVisible();
  await expect(look.getByText("Add GET /health. Put it next to /ready.")).toBeVisible();
  // The scripted agent's summary is The Definition of Done's text, as met.
  await expect(look.locator("section.slot", { hasText: "Summary" })).toContainText(
    "GET /health answers 200.",
  );
  const chip = look.getByRole("link", { name: "pull request open" });
  await expect(chip).toHaveAttribute("href", "https://github.com/example/repo/pull/7");
  await expect(chip).toHaveAttribute("target", "_blank");
  await expect(look.getByRole("button", { name: "Withdraw" })).toHaveCount(0);
  await look.press("Escape");
});

test("the ask panel: a question, its answer, and 'use' puts it in the prompt", async () => {
  const title = "Find the limiter";
  await compose(bob, {
    to: "Ash",
    title,
    done: "We know where the limiter is.",
    prompt: "Find the limiter.",
  });

  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await expect(box.getByRole("button", { name: "Ask my agent" })).toBeDisabled();
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Ask my agent" }).click();

  const panel = box.getByRole("region", { name: "Ask my agent" });
  await panel.getByLabel("Ask my agent about it").fill("Where is the limiter?");
  await panel.getByLabel("Ask my agent about it").press("Enter");
  await expect(panel.locator(".me")).toHaveText("Where is the limiter?");
  await expect(panel.locator(".answer")).toHaveText("You asked: Where is the limiter?");

  await panel.getByRole("button", { name: "Use this answer" }).click();
  await expect(box.getByLabel("Prompt")).toHaveValue(
    "Find the limiter.\n\nYou asked: Where is the limiter?",
  );

  // Run it, so the inbox is left empty.
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await expect(ash.locator(".task.empty").getByText("No tasks")).toBeVisible();
});
