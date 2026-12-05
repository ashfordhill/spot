import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import {
  cardOf,
  chipsOf,
  chooseFolder,
  compose,
  countOn,
  go,
  install,
  open,
  region,
} from "./helpers.ts";

/*
 * Bob sends Ash tasks; Ash runs one and sends one back. By mouse, in two browsers at once, with
 * nothing reloaded: what one does, the other sees through the event stream. The pull request is
 * GitHub's kind: both desks have the extension installed (unit S27).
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

const nothingNew = (page: Page) => region(page, "New").locator(".queue-none");

const rateLimits = {
  title: "Add rate limits to the feed API",
  done: "Every route under /feed answers 429 past 60 calls a minute for one key.",
  // The scripted agent hands back the pull request the mark names.
  prompt:
    "Put a rate limit in front of every /feed route. [pr: https://github.com/example/feed/pull/3]",
};

test("Bob sends Ash a task with a file; it reaches her In and her menu", async () => {
  await expect(nothingNew(ash)).toHaveText("Nothing new.");
  await expect(countOn(ash, "In")).toHaveCount(0);

  await compose(bob, {
    to: "Ash",
    ...rateLimits,
    proofs: ["Pull request · open"],
    file: join(process.env.SPOT_E2E_BASE ?? "", "limits.txt"),
  });

  // On Bob's Out: Waiting, not started, so no chip (unit S38: no tile on a card).
  const waiting = cardOf(region(bob, "Waiting"), rateLimits.title);
  await expect(waiting).toBeVisible();
  await expect(chipsOf(waiting)).toHaveCount(0);

  await expect(ash.getByRole("button", { name: new RegExp(rateLimits.title) })).toBeVisible();
  await expect(countOn(ash, "In")).toHaveText("1");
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
  await expect(box.locator(".artifacts-row .chip")).toHaveText(["Pull request · open"]);
  const prompt = box.getByLabel("Prompt");
  await expect(prompt).toHaveValue(rateLimits.prompt);

  await prompt.fill(`${rateLimits.prompt} Use the limiter in the gateway.`);
  const run = box.getByRole("button", { name: "Run" });
  await expect(run).toBeDisabled();

  // The folder picker, over the task box: browse from the home folder and choose.
  await chooseFolder(ash, box);

  await run.click();
  await expect(box).toBeHidden();
  await expect(nothingNew(ash)).toBeVisible();
  await expect(countOn(ash, "In")).toHaveCount(0);

  await expect(cardOf(region(bob, "Done"), rateLimits.title)).toBeVisible();
});

test("Ash sends a task back with a reason; Bob sees it in his In under Sent back to you, and its count", async () => {
  const title = "Move the cron jobs to the queue";
  await expect(countOn(bob, "In")).toHaveCount(0);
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
  await expect(nothingNew(ash)).toBeVisible();
  // Ash's In keeps it under "Sent back", with Bob's face.
  const mine = cardOf(region(ash, "Sent back"), title);
  await expect(mine).toBeVisible();
  await expect(mine.getByRole("img", { name: "Bob", exact: true })).toBeVisible();

  // It needs Bob: in his In, under "Sent back to you", counted; not on his Out.
  await go(bob, "In");
  const card = cardOf(region(bob, "Sent back to you"), title);
  await expect(card).toBeVisible();
  await expect(countOn(bob, "In")).toHaveText("1");
  await expect(countOn(bob, "Out")).toHaveCount(0);
});
