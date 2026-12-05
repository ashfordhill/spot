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
 * Review before done, and an artifact always (unit S22; the places of unit S31), by mouse. Bob sends
 * Ash a task with "Review before done"; Ash runs it with the scripted agent, which hands back a
 * link; it is in her Dashboard's Done with "Under review" and Bob's face, and in Bob's In under "To
 * review". Bob sends it back with what should change: it is in Ash's "Needs action", "Wants
 * changes", while Bob's Out says only "In progress"; her run asks her with his words, which the
 * field already holds, and she sends them on; it is under review again; Bob signs it off and both
 * see Done. Then a run that hands back nothing waits for an artifact in "Needs action"; Ash pastes
 * a link and accepts it. Each test leaves nothing new on either In and nothing waiting.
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

/** Ash runs the task from her In in projects/feed-service. */
async function run(title: string) {
  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
}

/** Bob opens the work to review from his In's "To review" (unit S31). */
async function bobReviews(title: string) {
  await go(bob, "In");
  const row = cardOf(region(bob, "To review"), title);
  await expect(tileOf(row)).toHaveAttribute("aria-label", "Review");
  await expect(row.locator(".who .name")).toHaveText("Ash");
  await expect(countOn(bob, "In")).toHaveText("1");
  await row.click();
  return bob.getByRole("dialog", { name: title });
}

test("review before done: sent back with a reason, the run asks Ash with it; signed off, both see Done", async () => {
  const title = "Add a Retry-After header";
  await compose(bob, {
    to: "Ash",
    title,
    done: "Every 429 says when to come back.",
    prompt: "Add Retry-After to the limiter's answers.",
    review: true,
  });
  await run(title);

  // Done by the agent (a link: no look of Ash's own), it waits for Bob: in Ash's Dashboard's Done,
  // with "Under review" and Bob's face; nothing counts it.
  await go(ash, "Dashboard");
  await expect(region(ash, "In review")).toHaveCount(0);
  const reviewed = cardOf(region(ash, "Done"), title);
  await expect(tileOf(reviewed)).toHaveAttribute("aria-label", "Done");
  const under = reviewed.getByRole("img", { name: "Under review by Bob" });
  await expect(under).toHaveText("Under review");
  await expect(under.locator(".face")).toBeVisible();
  await expect(reviewed.getByRole("img", { name: "Bob", exact: true })).toBeVisible();
  await expect(countOn(ash, "In")).toHaveCount(0);
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);
  // Its run says by whom.
  await card(ash, title).click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done");
  await expect(ash.locator(".run-meta .sender")).toHaveText("Under review byBob");
  await ash.getByRole("link", { name: "Back" }).click();

  // Bob's In: "To review", and not his Out; the box has what came back, and he sends it back.
  await go(bob, "Out");
  await expect(card(bob, title)).toHaveCount(0);
  let box = await bobReviews(title);
  await expect(box.getByRole("button", { name: "Receipt", exact: true })).toBeVisible();
  await expect(box.locator(".artifacts a").first()).toHaveAttribute("target", "_blank");
  await box.getByRole("button", { name: "Send back" }).click();
  const send = box.getByRole("button", { name: "Send it back" });
  await expect(send).toBeDisabled();
  const reason = "Say it in seconds, not as a date.";
  await box.getByLabel("What should change?").fill(reason);
  await send.click();
  await expect(box).toBeHidden();
  await expect(countOn(bob, "In")).toHaveCount(0);
  // On Bob's Out: Waiting, "In progress", and nothing of the changes asked for (unit S31).
  await go(bob, "Out");
  const waits = cardOf(region(bob, "Waiting"), title);
  await expect(tileOf(waits)).toHaveAttribute("aria-label", "In progress");
  await expect(waits).not.toContainText(reason);
  await expect(waits.locator(".chip, .clock")).toHaveCount(0);

  // Ash's Dashboard: "Needs action", "Wants changes"; her run asks her what Bob wants changed;
  // the field holds his words; she sends them on.
  await expect(reviewed).toHaveCount(0);
  const paused = cardOf(region(ash, "Needs action"), title);
  await expect(tileOf(paused)).toHaveAttribute("aria-label", "Stopped");
  await expect(paused.locator(".chips")).toHaveText("Wants changes");
  await expect(countOn(ash, "Dashboard")).toHaveText("1");
  await card(ash, title).click();
  await expect(ash.locator(".log .ask").last()).toHaveText(`Bob wants changes: ${reason}`);
  const field = ash.getByLabel("Say something to the agent");
  await expect(field).toHaveValue(reason);
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  // Done again, it is under review again: the head says by whom.
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done");
  await expect(ash.locator(".run-meta .sender")).toHaveText("Under review byBob");
  await ash.getByRole("link", { name: "Back" }).click();
  await expect(under).toBeVisible();
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);

  // In review again; Bob signs it off.
  box = await bobReviews(title);
  await box.getByRole("button", { name: "Sign off" }).click();
  await expect(box).toBeHidden();
  await expect(countOn(bob, "In")).toHaveCount(0);

  // Both see Done; Ash's chip goes.
  await go(bob, "Out");
  await expect(tileOf(cardOf(region(bob, "Done"), title))).toHaveAttribute("aria-label", "Done");
  await expect(reviewed).toBeVisible();
  await expect(under).toHaveCount(0);
  await expect(reviewed.locator(".chip")).toHaveCount(0);

  // The receipt counts the return.
  await card(bob, title).click();
  const look = bob.getByRole("dialog", { name: title });
  await look.getByRole("button", { name: "Receipt", exact: true }).click();
  const receipt = bob.getByRole("dialog", { name: "Receipt" });
  await expect(
    receipt.locator(".line", { has: bob.locator('.k:text-is("Returned")') }).locator(".v"),
  ).toHaveText("1");
  await receipt.getByRole("button", { name: "Close" }).click();
  await bob.keyboard.press("Escape");
});

test("a run that hands back nothing waits for an artifact; Ash pastes a link and accepts it", async () => {
  const title = "Bump the node image";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The image is node 24.",
    prompt: "Bump it to node 24. [noproof]",
  });
  await run(title);

  await go(ash, "Dashboard");
  const waiting = cardOf(region(ash, "Needs action"), title);
  await expect(tileOf(waiting)).toHaveAttribute("aria-label", "Stopped");
  await expect(waiting.locator(".chips")).toHaveText("Needs an artifact");
  await card(ash, title).click();

  const accept = ash.getByRole("button", { name: "Accept" });
  await expect(accept).toBeDisabled();
  const link = ash.getByLabel("A link that shows the work");
  await link.fill("not a link");
  await expect(accept).toBeDisabled();
  await link.fill("https://ci.example.test/builds/24");
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done");
  await expect(ash.locator(".log")).toContainText(
    "Accepted by hand, with https://ci.example.test/builds/24.",
  );
  await expect(countOn(ash, "Dashboard")).toHaveCount(0);

  // Bob's Out: done, the link with it.
  await go(bob, "Out");
  await expect(tileOf(cardOf(region(bob, "Done"), title))).toHaveAttribute("aria-label", "Done");
  await card(bob, title).click();
  const look = bob.getByRole("dialog", { name: title });
  await expect(look.getByRole("link", { name: "Link" })).toHaveAttribute(
    "href",
    "https://ci.example.test/builds/24",
  );
  await bob.keyboard.press("Escape");
});
