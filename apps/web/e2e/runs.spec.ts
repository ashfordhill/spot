import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import {
  card,
  cardOf,
  chooseFolder,
  compose,
  countOn,
  go,
  install,
  open,
  region,
  tileOf,
} from "./helpers.ts";

/*
 * Bob sends Ash tasks with the scripted agent's marks in the prompt; Ash runs them and follows
 * them on the Dashboard and the run screen, by mouse. A run that waits for her is in her
 * Dashboard's "Needs action", with the Failed tile named "Stopped" and a chip that says why, and
 * only there; only the Dashboard counts it (unit S31), while Bob's Out says only "In progress".
 * Then Out's other uses of the task box (revise, look) and the ask panel. The pull requests are
 * GitHub's kinds: both desks have the extension installed (unit S27). Every test leaves nothing new
 * on Ash's In, nothing in her "Needs action" and nothing sent back.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;

test.beforeAll(async ({ browser }) => {
  await install(ASH, "github");
  await install(BOB, "github");
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

/** Ash opens the task from her In, chooses the folder and runs it. */
async function run(title: string, prompt?: string) {
  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  if (prompt !== undefined) await box.getByLabel("Prompt").fill(prompt);
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
}

/** Ash opens the run from her Dashboard: it runs, waits for her or is done (unit S31). */
async function openRun(title: string) {
  await go(ash, "Dashboard");
  await card(ash, title).click();
  await expect(ash.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
}

const bar = () => ash.locator(".bar");
const nothingNew = () => region(ash, "New").locator(".queue-none");
const needsAction = (title: string) => cardOf(region(ash, "Needs action"), title);
const log = () => ash.getByRole("log", { name: "Log" });
const say = async (text: string) => {
  const field = ash.getByLabel("Say something to the agent");
  await field.fill(text);
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  await expect(field).toHaveValue("");
};

test("[ask]: in the Dashboard's Needs action, it opens its run; only the Dashboard counts it; saying something finishes it", async () => {
  const title = "Tag the release";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The release is tagged.",
    prompt: "Tag the release. [ask]",
  });
  await run(title);

  // Unit S31: the run that asks is in Ash's Dashboard's "Needs action": the Failed tile named
  // Stopped, the chip "Has a question", Bob's face; not on In.
  await go(ash, "Dashboard");
  const row = needsAction(title);
  await expect(tileOf(row)).toHaveAttribute("aria-label", "Stopped");
  await expect(row.locator(".chips")).toHaveText("Has a question");
  await expect(row.getByRole("img", { name: "Bob", exact: true })).toBeVisible();
  await expect(row).not.toContainText("Which branch");
  // The menu: the count on Dashboard, none on In or Out.
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await expect(countOn(ash, "In")).toHaveCount(0);
  await expect(countOn(ash, "Out")).toHaveCount(0);
  await card(ash, title).click();
  await expect(ash).toHaveURL(/#\/run\//);
  await expect(ash.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
  await ash.getByRole("link", { name: "Back" }).click();

  await go(ash, "In");
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await expect(cardOf(region(ash, "New"), title)).toHaveCount(0);
  await go(ash, "Out");
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await expect(countOn(ash, "Out")).toHaveCount(0);

  await openRun(title);
  await expect(ash).toHaveURL(/#\/run\//);
  await expect(log().locator(".ask")).toHaveText("Which branch should I use?");

  await say("Use main.");
  await expect(log().locator(".me")).toHaveText("Use main.");
  await expect(tileOf(bar())).toHaveAttribute("aria-label", "Done");
  await expect(ash.getByLabel("Say something to the agent")).toHaveCount(0);
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);

  await ash.getByRole("link", { name: "Back" }).click();
  await expect(tileOf(cardOf(region(ash, "Done"), title))).toHaveAttribute("aria-label", "Done");
});

test("[deny]: Needs a permission; ✓ allows it and it is done", async () => {
  const title = "Push the release branch";
  await compose(bob, { to: "Ash", title, done: "The branch is pushed.", prompt: "[deny]" });
  await run(title);

  await go(ash, "Dashboard");
  await expect(tileOf(needsAction(title))).toHaveAttribute("aria-label", "Stopped");
  await expect(needsAction(title).locator(".chips")).toHaveText("Needs a permission");
  await expect(countOn(ash, "Dashboard")).toHaveText("1");

  await openRun(title);
  const refused = log().locator(".refused");
  await expect(refused).toContainText("Bash");
  await expect(refused).toContainText("git push");
  await refused.getByRole("button", { name: "Allow" }).click();
  await expect(tileOf(bar())).toHaveAttribute("aria-label", "Done");
  await expect(refused).toHaveCount(0);
  await expect(log()).toContainText("Allowed: Bash.");
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);
});

test("[slow]: the clock counts; saying something shows Heard; stopped, it leaves Running for Needs action", async () => {
  const title = "Profile the search page";
  await compose(bob, { to: "Ash", title, done: "We know what is slow.", prompt: "[slow]" });
  await run(title);

  await go(ash, "Dashboard");
  const running = region(ash, "Running");
  const going = cardOf(running, title);
  await expect(tileOf(going)).toHaveAttribute("aria-label", "Running");
  // The clock counts, minutes and seconds, at the right before the face; no agent's name on the
  // card, no chip.
  const clock = going.locator(".clock");
  await expect(clock).toHaveText(/^\d{2}:\d{2}$/);
  const first = await clock.textContent();
  await expect(clock).not.toHaveText(first ?? "");
  await expect(going).not.toContainText("Demo agent");
  await expect(going.locator(".chip")).toHaveCount(0);
  await openRun(title);
  await expect(log()).toContainText("Working…");
  await expect(ash.locator(".run-meta .clock")).toHaveText(/^\d{2}:\d{2}$/);

  await say("Also look at the facets.");
  await expect(log().locator(".me")).toHaveText("Also look at the facets.");
  await expect(log().getByText("Heard: Also look at the facets.")).toBeVisible();
  // Bob sees it in Waiting, "In progress", with no clock (unit S31: Out has no Running lane).
  await go(bob, "Out");
  await expect(region(bob, "Running")).toHaveCount(0);
  const his = cardOf(region(bob, "Waiting"), title);
  await expect(tileOf(his)).toHaveAttribute("aria-label", "In progress");
  await expect(his.locator(".clock")).toHaveCount(0);

  await bar().getByRole("button", { name: "Stop" }).click();
  await expect(tileOf(bar())).toHaveAttribute("aria-label", "Stopped");
  await expect(bar().getByRole("button", { name: "Stop" })).toHaveCount(0);
  // The clock stops the moment the run stops.
  await expect(ash.locator(".run-meta .clock")).toHaveCount(0);
  await ash.getByRole("link", { name: "Back" }).click();
  // Out of Running, into "Needs action": the Failed tile named Stopped, "Stopped by you".
  await expect(cardOf(running, title)).toHaveCount(0);
  const stopped = needsAction(title);
  await expect(tileOf(stopped)).toHaveAttribute("aria-label", "Stopped");
  await expect(tileOf(stopped)).toHaveClass(/\bfailed\b/);
  await expect(stopped.locator(".chips")).toHaveText("Stopped by you");
  await expect(stopped.locator(".badge, .clock")).toHaveCount(0);
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  // Bob's Out: still Waiting, "In progress", and nothing of the stop.
  await expect(tileOf(his)).toHaveAttribute("aria-label", "In progress");
  await expect(his).not.toContainText("stopped");
});

test("the Dashboard in its three views: a run opens from a card, a square and a row; the choice is kept", async () => {
  const title = "Profile the search page"; // stopped, so in Needs action
  // A word to the stopped run starts it again; it ends done.
  await openRun(title);
  await say("Stop there; what you have is enough.");
  await expect(tileOf(bar())).toHaveAttribute("aria-label", "Done");
  await ash.getByRole("link", { name: "Back" }).click();
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);

  const views = ash.getByRole("group", { name: "View" });
  await expect(views.getByRole("button", { name: "Large" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  for (const lane of ["Running", "Needs action", "Done"]) {
    await expect(region(ash, lane)).toBeVisible();
  }
  await expect(region(ash, "In review")).toHaveCount(0);
  await expect(region(ash, "Todo")).toHaveCount(0);
  // Each lane's head: its name, and its count at the right end.
  const head = region(ash, "Needs action").locator(".head");
  await expect(head).toHaveText(/^Needs action\s*0$/);
  await expect(region(ash, "Needs action").locator(".none")).toHaveText("Nothing needs action.");
  const finished = region(ash, "Done");
  const opened = ash.getByRole("main").getByRole("heading", { name: title });
  const back = async () => {
    await expect(opened).toBeVisible();
    await ash.getByRole("link", { name: "Back" }).click();
    await expect(views).toBeVisible();
  };

  // Large: a card of one line, the tile, the title, the sender's face at the right with the name
  // as its label, no name beside it.
  const large = cardOf(finished, title);
  await expect(large).toHaveClass(/\blarge\b/);
  await expect(large.getByRole("img", { name: "Bob", exact: true })).toBeVisible();
  await expect(large).not.toContainText("Bob");
  await expect(tileOf(large)).toHaveAttribute("aria-label", "Done");
  await expect(large.locator(".badge, .chip")).toHaveCount(0);
  const title1 = await large.locator(".title").boundingBox();
  const face = await large.locator(".face-at").boundingBox();
  if (!title1 || !face) throw new Error("A card has no title or no face.");
  expect(face.x).toBeGreaterThan(title1.x + title1.width - 1);
  expect(Math.abs(face.y + face.height / 2 - (title1.y + title1.height / 2))).toBeLessThan(4);
  await finished.getByRole("button", { name: title, exact: true }).click();
  await back();

  // Thumbnails: a square, its title and name the task's and the sender's name.
  await views.getByRole("button", { name: "Thumbnails" }).click();
  const square = finished.getByRole("button", { name: `${title} · Bob`, exact: true });
  await expect(square).toHaveAttribute("title", `${title} · Bob`);
  await expect(square).toHaveClass(/\bthumb\b/);
  await expect(tileOf(square)).toHaveAttribute("aria-label", "Done");
  await square.click();
  await back();
  await expect(views.getByRole("button", { name: "Thumbnails" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );

  // List: a row; the choice is still there after a reload.
  await views.getByRole("button", { name: "List" }).click();
  const row = cardOf(finished, title);
  await expect(row).toHaveClass(/\bstrip\b/);
  await ash.reload();
  await expect(views.getByRole("button", { name: "List" })).toHaveAttribute("aria-pressed", "true");
  await finished.getByRole("button", { name: title, exact: true }).click();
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
    // The scripted agent hands back the pull request the mark names.
    prompt: "Rename the flags. [pr: https://github.com/example/billing/pull/9]",
    proofs: ["Pull request · merged"],
  });
  await run(title);

  await go(ash, "Dashboard");
  await expect(tileOf(needsAction(title))).toHaveAttribute("aria-label", "Stopped");
  await expect(needsAction(title).locator(".chips")).toHaveText("Needs an artifact");
  // Bob's card waits with Ash, "In progress", and says nothing of why.
  await go(bob, "Out");
  const his = cardOf(region(bob, "Waiting"), title);
  await expect(tileOf(his)).toHaveAttribute("aria-label", "In progress");
  await expect(his).not.toContainText("artifact");

  await openRun(title);
  const row = ash.locator(".side .proofrow", { hasText: "Pull request · merged" });
  await expect(row.locator(".chip")).toHaveClass(/\byellow\b/);
  await expect(row.locator(".said")).toHaveText("missing");

  // GitHub's check reads the state from its data folder on Ash's desk, with the scripted agent.
  const data = join(process.env.SPOT_E2E_BASE ?? "", "spot", "ash", "extension-data", "github");
  mkdirSync(data, { recursive: true });
  writeFileSync(join(data, "fake-pr-state"), "MERGED");
  await ash.getByRole("button", { name: "Check again" }).click();
  await expect(tileOf(bar())).toHaveAttribute("aria-label", "Done");
  await expect(row.locator(".chip")).toHaveClass(/\bmint\b/);
  await expect(row.locator(".said")).toHaveText("met");
  await expect(ash.getByRole("button", { name: "Check again" })).toHaveCount(0);
  await expect(tileOf(cardOf(region(bob, "Done"), title))).toHaveAttribute("aria-label", "Done");
});

test("a task sent back is revised and sent again, and is in In again", async () => {
  const title = "Rename the billing flags";
  await compose(bob, { to: "Ash", title, done: "No flag has its old name." });

  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  await box.getByLabel("Why?").fill("Which flags? There are two sets.");
  await box.getByRole("button", { name: "Send it back" }).click();
  await expect(box).toBeHidden();

  // In Bob's In, under "Sent back to you", counted there, never on Out.
  await expect(countOn(bob, "In")).toHaveText("1");
  await expect(countOn(bob, "Out")).toHaveCount(0);
  await go(bob, "In");
  await cardOf(region(bob, "Sent back to you"), title).click();
  const revise = bob.getByRole("dialog", { name: title });
  await expect(revise.locator(".slip.bad")).toHaveText("Which flags? There are two sets.");
  const renamed = "Rename the billing flags of the invoices";
  await revise.getByLabel("Title").fill(renamed);
  await revise.getByLabel("Prompt").fill("Only the invoice flags; leave the others.");
  await revise.getByRole("button", { name: "Send again" }).click();
  await expect(revise).toBeHidden();
  await expect(cardOf(region(bob, "New"), renamed)).toHaveCount(0);
  await go(bob, "Out");
  await expect(tileOf(cardOf(region(bob, "Waiting"), renamed))).toHaveAttribute(
    "aria-label",
    "Awaiting",
  );
  await expect(countOn(bob, "In")).toHaveCount(0);

  // With Ash again, new; her record of sending it back goes.
  await go(ash, "In");
  await expect(cardOf(region(ash, "Sent back"), title)).toHaveCount(0);
  await cardOf(region(ash, "Sent to you"), renamed).click();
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
  await expect(nothingNew()).toHaveText("Nothing new.");
});

test("a done task opened from Out shows the summary, the artifact's chip and the prompt as run", async () => {
  const title = "Add the health endpoint";
  await compose(bob, {
    to: "Ash",
    title,
    done: "GET /health answers 200.",
    prompt: "Add GET /health.",
    proofs: ["Pull request · open"],
  });
  // The scripted agent hands back the pull request the mark names.
  await run(
    title,
    "Add GET /health. Put it next to /ready. [pr: https://github.com/example/repo/pull/7]",
  );

  await go(bob, "Out");
  await expect(tileOf(cardOf(region(bob, "Done"), title))).toHaveAttribute("aria-label", "Done");
  await card(bob, title).click();
  const look = bob.getByRole("dialog", { name: title });
  await expect(look.getByText("Prompt as run")).toBeVisible();
  await expect(look.getByText("Add GET /health. Put it next to /ready.")).toBeVisible();
  // The scripted agent's summary is The Definition of Done's text, as met.
  await expect(look.locator("section.slot", { hasText: "Summary" })).toContainText(
    "GET /health answers 200.",
  );
  const chip = look.getByRole("link", { name: "Pull request · open" });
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

  await go(ash, "In");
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

  // Run it, so nothing is left new.
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await expect(nothingNew()).toHaveText("Nothing new.");
});
