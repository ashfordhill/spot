import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, chooseFolder, compose, open, spotOn } from "./helpers.ts";

/*
 * Review before done, and an artifact always (unit S22), by mouse. Bob sends Ash a task with
 * "Review before done"; Ash runs it with the scripted agent; it is "In review" on her Dashboard and
 * "To review" in Bob's inbox. Bob sends it back with what should change; Ash's run asks her with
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

/** Bob opens the work to review from his inbox's "To review". */
async function bobReviews(title: string) {
  await bob.getByRole("link", { name: "Inbox" }).click();
  const group = lane(bob, "To review");
  const row = group.getByRole("button", { name: new RegExp(title) });
  await expect(row.getByRole("img", { name: "in review" })).toBeVisible();
  await expect(row.locator(".who .name")).toHaveText("Ash");
  await expect(spotOn(bob, "Inbox")).toHaveCount(1);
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
  await expect(reviewed.getByRole("img", { name: "In review", exact: true })).toBeVisible();
  await expect(reviewed.getByRole("img", { name: "in review", exact: true })).toBeVisible();
  await expect(reviewed.locator(".person-unit .name")).toHaveText("Bob");
  await expect(spotOn(ash, "Inbox")).toHaveCount(0);
  // Its run says by whom.
  await reviewed.click();
  await expect(
    ash.locator(".bar").getByRole("img", { name: "in review", exact: true }),
  ).toBeVisible();
  await expect(ash.locator(".run-meta .sender")).toHaveText("In review byBob");
  await ash.getByRole("link", { name: "Back" }).click();

  // Bob's inbox: "To review"; the box has what came back, and he sends it back.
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
  await expect(spotOn(bob, "Inbox")).toHaveCount(0);
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(lane(bob, "Running").getByRole("button", { name: new RegExp(title) })).toBeVisible();

  // Ash's run asks her what Bob wants changed; the field holds his words; she sends them on.
  await ash.getByRole("link", { name: "Inbox" }).click();
  const paused = lane(ash, "Paused or failed").getByRole("button", { name: new RegExp(title) });
  await expect(paused.locator(".sub .two")).toHaveText(`Bob wants changes: ${reason}`);
  await paused.click();
  await expect(ash.locator(".log .ask").last()).toHaveText(`Bob wants changes: ${reason}`);
  const field = ash.getByLabel("Say something to the agent");
  await expect(field).toHaveValue(reason);
  await ash.getByRole("button", { name: "Say", exact: true }).click();
  // Done again, it is in review again: the bar has the review tile, the head says by whom.
  await expect(
    ash.locator(".bar").getByRole("img", { name: "in review", exact: true }),
  ).toBeVisible();
  await expect(ash.locator(".run-meta .sender")).toHaveText("In review byBob");
  await ash.getByRole("link", { name: "Back" }).click();
  await expect(reviewed).toBeVisible();

  // In review again; Bob signs it off.
  box = await bobReviews(title);
  await box.getByRole("button", { name: "Sign off" }).click();
  await expect(box).toBeHidden();
  await expect(spotOn(bob, "Inbox")).toHaveCount(0);

  // Both see Done.
  await bob.getByRole("link", { name: "Sent" }).click();
  const sent = lane(bob, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(sent.getByRole("img", { name: "Done", exact: true })).toBeVisible();
  await ash.getByRole("link", { name: "Dashboard" }).click();
  const done = lane(ash, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(done.getByRole("img", { name: "Done", exact: true })).toBeVisible();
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

  await ash.getByRole("link", { name: "Dashboard" }).click();
  const waiting = lane(ash, "Todo").getByRole("button", { name: new RegExp(title) });
  await expect(waiting.getByRole("img", { name: "needs an artifact" })).toBeVisible();
  await expect(waiting.locator(".two")).toHaveText("Waiting for an artifact");
  await waiting.click();

  const accept = ash.getByRole("button", { name: "Accept" });
  await expect(accept).toBeDisabled();
  const link = ash.getByLabel("A link that shows the work");
  await link.fill("not a link");
  await expect(accept).toBeDisabled();
  await link.fill("https://ci.example.test/builds/24");
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(ash.locator(".bar").getByRole("img", { name: "done", exact: true })).toBeVisible();
  await expect(ash.locator(".log")).toContainText(
    "Accepted by hand, with https://ci.example.test/builds/24.",
  );
  await expect(spotOn(ash, "Inbox")).toHaveCount(0);

  // Bob's Sent: done, the link with it.
  await bob.getByRole("link", { name: "Sent" }).click();
  const sent = lane(bob, "Done").getByRole("button", { name: new RegExp(title) });
  await expect(sent.getByRole("img", { name: "Done", exact: true })).toBeVisible();
  await sent.click();
  const look = bob.getByRole("dialog", { name: title });
  await expect(look.getByRole("link", { name: "link" })).toHaveAttribute(
    "href",
    "https://ci.example.test/builds/24",
  );
  await bob.keyboard.press("Escape");
});
