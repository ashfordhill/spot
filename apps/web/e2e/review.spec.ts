import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { badgeOf, card, chooseFolder, compose, countOn, open, tileOf } from "./helpers.ts";

/*
 * Review before done, and an artifact always (unit S22), by mouse. Bob sends Ash a task with
 * "Review before done"; Ash runs it with the scripted agent; it is "In review" on her Dashboard and
 * "Review" in Bob's inbox. Bob sends it back with what should change; Ash's run asks her with
 * his words, which the field already holds, and she sends them on; it is in review again; Bob
 * signs it off and both see Done. Then a run that hands back nothing waits for an artifact; Ash
 * pastes a link and accepts it. Each test leaves both inboxes empty and nothing waiting.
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

const lane = (page: Page, name: string) => page.getByRole("region", { name, exact: true });

/** Ash runs the task from her inbox in projects/feed-service. */
async function run(title: string) {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
}

/** Bob opens the work to review from his inbox's "Review" (unit S26). */
async function bobReviews(title: string) {
  await bob.getByRole("link", { name: "Inbox" }).click();
  const group = lane(bob, "Review");
  const row = group.getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(row)).toHaveAttribute("aria-label", "Review");
  await expect(row.locator(".who .name")).toHaveText("Ash");
  await expect(countOn(bob, "Inbox")).toHaveText("1");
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

  // Done by the agent, it waits for Bob: "In review" on Ash's Dashboard, not in her todo set.
  await ash.getByRole("link", { name: "Dashboard" }).click();
  const reviewed = lane(ash, "In review").getByRole("button", { name: new RegExp(title) });
  await expect(badgeOf(reviewed)).toHaveAttribute("aria-label", "In review");
  await expect(tileOf(reviewed)).toHaveAttribute("aria-label", "Awaiting");
  await expect(reviewed.locator(".person-unit .name")).toHaveText("Bob");
  await expect(countOn(ash, "Inbox")).toHaveCount(0);
  // Its run says by whom.
  await reviewed.click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Awaiting");
  await expect(ash.locator(".run-meta .sender")).toHaveText("In review byBob");
  await ash.getByRole("link", { name: "Back" }).click();

  // Bob's inbox: "Review", and not his Sent (unit S26); the box has what came back, and he sends
  // it back.
  await bob.getByRole("link", { name: "Sent" }).click();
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
  await expect(countOn(bob, "Inbox")).toHaveCount(0);
  // On Bob's Sent: Waiting, until Ash's agent works on it again (unit S26).
  await bob.getByRole("link", { name: "Sent" }).click();
  const waits = lane(bob, "Waiting").getByRole("button", { name: new RegExp(title) });
  await expect(waits.locator(".two")).toHaveText(`You asked Ash for changes: ${reason}`);

  // Ash's run asks her what Bob wants changed; the field holds his words; she sends them on.
  await ash.getByRole("link", { name: "Inbox" }).click();
  const paused = lane(ash, "Stopped").getByRole("button", { name: new RegExp(title) });
  await expect(paused.locator(".sub .two")).toHaveText(`Bob wants changes: ${reason}`);
  await paused.click();
  await expect(ash.locator(".log .ask").last()).toHaveText(`Bob wants changes: ${reason}`);
  const field = ash.getByLabel("Say something to the agent");
  await expect(field).toHaveValue(reason);
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  // Done again, it is in review again: the bar has the awaiting tile, the head says by whom.
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Awaiting");
  await expect(ash.locator(".run-meta .sender")).toHaveText("In review byBob");
  await ash.getByRole("link", { name: "Back" }).click();
  await expect(reviewed).toBeVisible();

  // In review again; Bob signs it off.
  box = await bobReviews(title);
  await box.getByRole("button", { name: "Sign off" }).click();
  await expect(box).toBeHidden();
  await expect(countOn(bob, "Inbox")).toHaveCount(0);

  // Both see Done.
  await bob.getByRole("link", { name: "Sent" }).click();
  const sent = lane(bob, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(badgeOf(sent)).toHaveAttribute("aria-label", "Done");
  await ash.getByRole("link", { name: "Dashboard" }).click();
  const done = lane(ash, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(badgeOf(done)).toHaveAttribute("aria-label", "Done");
  await expect(lane(ash, "In review").getByRole("button", { name: new RegExp(title) })).toHaveCount(
    0,
  );

  // The receipt counts the return.
  await sent.click();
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

  await ash.getByRole("link", { name: "Inbox" }).click();
  const waiting = lane(ash, "Stopped").getByRole("button", { name: new RegExp(title) });
  await expect(tileOf(waiting)).toHaveAttribute("aria-label", "Stopped");
  await expect(waiting.locator(".two")).toHaveText("Needs an artifact.");
  await waiting.click();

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
  await expect(countOn(ash, "Inbox")).toHaveCount(0);

  // Bob's Sent: done, the link with it.
  await bob.getByRole("link", { name: "Sent" }).click();
  const sent = lane(bob, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(badgeOf(sent)).toHaveAttribute("aria-label", "Done");
  await sent.click();
  const look = bob.getByRole("dialog", { name: title });
  await expect(look.getByRole("link", { name: "Link" })).toHaveAttribute(
    "href",
    "https://ci.example.test/builds/24",
  );
  await bob.keyboard.press("Escape");
});
