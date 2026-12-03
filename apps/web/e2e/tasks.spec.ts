import { join } from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";

/*
 * Bob sends Ash tasks; Ash runs one and sends one back. By mouse, in two browsers at once, with
 * nothing reloaded: what one does, the other sees through the event stream.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;

const open = async (browser: Browser, url: string) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(url);
  return page;
};

test.beforeAll(async ({ browser }) => {
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

const spotOn = (page: Page, tile: string) =>
  page.getByRole("navigation").getByRole("link", { name: tile }).locator(".dot");

type Draft = {
  to: string;
  title: string;
  done: string;
  prompt?: string;
  proof?: string;
  file?: string;
};

/** Bob writes a task in the compose box and sends it. */
async function compose(page: Page, draft: Draft) {
  await page.getByRole("link", { name: "Sent" }).click();
  await page.getByRole("button", { name: "New task" }).click();
  const box = page.getByRole("dialog", { name: "New task" });
  const send = box.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();

  await box.getByRole("radio", { name: draft.to }).click();
  await box.getByLabel("Title").fill(draft.title);
  await box.getByLabel("The Definition of Done").fill(draft.done);
  if (draft.proof) await box.getByRole("button", { name: draft.proof }).click();
  if (draft.prompt) await box.getByLabel("Prompt").fill(draft.prompt);
  if (draft.file) {
    const chooser = page.waitForEvent("filechooser");
    await box.getByRole("button", { name: "Add files" }).click();
    await (await chooser).setFiles(draft.file);
    await expect(box.getByRole("link", { name: "limits.txt" })).toBeVisible();
  }
  await expect(send).toBeEnabled();
  await send.click();
  await expect(box).toBeHidden();
}

const rateLimits = {
  title: "Add rate limits to the feed API",
  done: "Every route under /feed answers 429 past 60 calls a minute for one key.",
  prompt: "Put a rate limit in front of every /feed route.",
};

test("Bob sends Ash a task with a file; it reaches her inbox and her rail", async () => {
  await expect(ash.getByRole("img", { name: "Nothing waiting" })).toBeVisible();
  await expect(spotOn(ash, "Inbox")).toHaveCount(0);

  await compose(bob, {
    to: "Ash",
    ...rateLimits,
    proof: "pull request open",
    file: join(process.env.SPOT_E2E_BASE ?? "", "limits.txt"),
  });

  const card = bob.getByRole("button", { name: new RegExp(rateLimits.title) });
  await expect(card.getByRole("img", { name: "waiting" })).toBeVisible();

  await expect(ash.getByRole("button", { name: new RegExp(rateLimits.title) })).toBeVisible();
  await expect(spotOn(ash, "Inbox")).toHaveCount(1);
});

test("Ash reads it, edits the prompt, picks a folder and runs it; Bob sees it done", async () => {
  await ash.getByRole("button", { name: new RegExp(rateLimits.title) }).click();
  const box = ash.getByRole("dialog", { name: rateLimits.title });

  // The file, The Definition of Done and the prompt, as Bob wrote them.
  const file = box.getByRole("link", { name: "limits.txt" });
  await expect(file).toBeVisible();
  const [tab] = await Promise.all([ash.waitForEvent("popup"), file.click()]);
  await expect(tab.locator("body")).toContainText("Sixty calls a minute for one key.");
  await tab.close();
  await expect(box.getByText(rateLimits.done)).toBeVisible();
  await expect(box.getByRole("img", { name: "pull request open" })).toBeVisible();
  const prompt = box.getByLabel("Prompt");
  await expect(prompt).toHaveValue(rateLimits.prompt);

  await prompt.fill(`${rateLimits.prompt} Use the limiter in the gateway.`);
  const run = box.getByRole("button", { name: "Run" });
  await expect(run).toBeDisabled();

  // The folder picker, over the task box: browse from the home folder and choose.
  await box.getByRole("button", { name: "Choose a folder" }).click();
  const picker = ash.getByRole("dialog", { name: "Choose a folder" });
  await picker.getByRole("button", { name: "projects" }).click();
  await picker.getByRole("button", { name: "feed-service" }).click();
  await picker.getByRole("button", { name: "Choose this folder" }).click();
  await expect(picker).toBeHidden();
  await expect(box.getByRole("button", { name: /^Folder: .*feed-service$/ })).toBeVisible();

  await run.click();
  await expect(box).toBeHidden();
  await expect(ash.getByRole("img", { name: "Nothing waiting" })).toBeVisible();
  await expect(spotOn(ash, "Inbox")).toHaveCount(0);

  const card = bob.getByRole("button", { name: new RegExp(rateLimits.title) });
  await expect(card.getByRole("img", { name: "done" })).toBeVisible();
  await expect(card.getByRole("img", { name: "waiting" })).toHaveCount(0);
});

test("Ash sends a task back with a reason; Bob sees it red, with the spot on Sent", async () => {
  const title = "Move the cron jobs to the queue";
  await expect(spotOn(bob, "Sent")).toHaveCount(0);
  await compose(bob, { to: "Ash", title, done: "Every cron job runs from the queue." });

  await ash.getByRole("button", { name: new RegExp(title) }).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  const back = box.getByRole("button", { name: "Send it back" });
  await expect(back).toBeDisabled();
  await box.getByLabel("Why?").fill("Which queue? We have two.");
  await back.click();
  await expect(box).toBeHidden();
  await expect(ash.getByRole("img", { name: "Nothing waiting" })).toBeVisible();

  const card = bob.getByRole("button", { name: new RegExp(title) });
  await expect(card.getByRole("img", { name: "sent back" })).toBeVisible();
  await expect(spotOn(bob, "Sent")).toHaveCount(1);
});
