import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { chooseFolder, compose, open, spotOn } from "./helpers.ts";

/*
 * Bob sends Ash tasks; Ash runs one and sends one back. By mouse, in two browsers at once, with
 * nothing reloaded: what one does, the other sees through the event stream.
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

const rateLimits = {
  title: "Add rate limits to the feed API",
  done: "Every route under /feed answers 429 past 60 calls a minute for one key.",
  prompt: "Put a rate limit in front of every /feed route.",
};

test("Bob sends Ash a task with a file; it reaches her inbox and her rail", async () => {
  await expect(ash.locator(".task.empty").getByText("No tasks")).toBeVisible();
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
  await chooseFolder(ash, box);

  await run.click();
  await expect(box).toBeHidden();
  await expect(ash.locator(".task.empty").getByText("No tasks")).toBeVisible();
  await expect(spotOn(ash, "Inbox")).toHaveCount(0);

  const card = bob.getByRole("button", { name: new RegExp(rateLimits.title) });
  await expect(card.getByRole("img", { name: "done", exact: true })).toBeVisible();
  await expect(card.getByRole("img", { name: "waiting" })).toHaveCount(0);
});

test("Ash sends a task back with a reason; Bob sees it with the spot-back tile, and the spot on his Inbox", async () => {
  const title = "Move the cron jobs to the queue";
  await expect(spotOn(bob, "Inbox")).toHaveCount(0);
  await compose(bob, { to: "Ash", title, done: "Every cron job runs from the queue." });

  await ash.getByRole("button", { name: new RegExp(title) }).click();
  const box = ash.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Send back" }).click();
  const back = box.getByRole("button", { name: "Send it back" });
  await expect(back).toBeDisabled();
  // ✕ puts the focus in Why?, so the reason is typed straight away (S9 found it left on ✕).
  await ash.keyboard.type("Which queue? We have two.");
  await expect(box.getByLabel("Why?")).toHaveValue("Which queue? We have two.");
  await back.click();
  await expect(box).toBeHidden();
  await expect(ash.locator(".task.empty").getByText("No tasks")).toBeVisible();

  const card = bob.getByRole("button", { name: new RegExp(title) });
  await expect(card.getByRole("img", { name: "sent back" })).toBeVisible();
  // It needs Bob (unit S21): the spot is on his Inbox, never on Sent.
  await expect(spotOn(bob, "Inbox")).toHaveCount(1);
  await expect(spotOn(bob, "Sent")).toHaveCount(0);
});
