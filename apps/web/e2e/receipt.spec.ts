import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, chooseFolder, compose, open } from "./helpers.ts";

/*
 * The receipt and the stamp (unit S12), by mouse. Bob sends Ash tasks; Ash runs them with the
 * scripted agent. A done run's receipt on Ash's run screen, with its numbers and DONE; Ash writes
 * Bob a line on it; Bob opens the task on Sent and sees the same receipt with the line. A run with
 * [noproof] shows NOT DONE; done by hand, DONE comes down on its receipt. Each test leaves Ash's
 * inbox empty, no run of Ash's waiting for her, and nothing of Bob's sent back.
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

/** Ash runs the task from her inbox, then opens its run from the dashboard. */
async function runAndOpen(title: string) {
  await ash.getByRole("link", { name: "Inbox" }).click();
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await ash.getByRole("link", { name: "Dashboard" }).click();
  await card(ash, title).click();
  await expect(ash.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
}

/** The value of a receipt's line, by its label. */
const lineValue = (receipt: ReturnType<Page["getByRole"]>, label: string) =>
  receipt.locator(".line", { has: receipt.page().locator(`.k:text-is("${label}")`) }).locator(".v");

test("a done run's receipt: its numbers and DONE; a line for the sender, seen on Sent with the same receipt", async () => {
  const title = "Write the release notes";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The release notes are written.",
    prompt: "Group them into features and fixes.",
  });
  await runAndOpen(title);

  // The receipt, under the Prompt slip, once the run is done.
  const receipt = ash.getByRole("region", { name: "Receipt" });
  await expect(receipt).toBeVisible();
  await expect(receipt.locator(".what")).toHaveText(title);
  await expect(lineValue(receipt, "Agent")).toHaveText("Scripted agent");
  await expect(lineValue(receipt, "Model")).toHaveText("fake-1");
  await expect(lineValue(receipt, "Turns")).toHaveText("1");
  await expect(lineValue(receipt, "Tokens in")).toHaveText("1,200");
  await expect(lineValue(receipt, "Tokens out")).toHaveText("300");
  await expect(lineValue(receipt, "Cost")).toHaveText("$0.01");
  // The scripted agent's turn takes under a second, which reads "<1 s", never "0 s".
  await expect(lineValue(receipt, "Worked")).toHaveText(/^(<1|\d+) s$/);
  await expect(lineValue(receipt, "Start to end")).not.toHaveText("0 s");
  await expect(receipt.getByRole("img", { name: "Done", exact: true })).toBeVisible();
  const side = ash.locator(".side > *");
  await expect(side.nth(1)).toContainText("Prompt");
  await expect(side.nth(2)).toHaveAttribute("aria-label", "Receipt");

  // Ash writes Bob a line, and presses the arrow.
  const field = receipt.getByLabel("A line for Bob");
  await field.click();
  await field.pressSequentially("Notes are in the file. The upgrade guide still needs a human.");
  await receipt.getByRole("button", { name: "Save the note" }).click();
  await expect(receipt.locator(".said")).toHaveText(
    "Notes are in the file. The upgrade guide still needs a human.",
  );
  await expect(field).toHaveCount(0);
  await expect(receipt.getByRole("button", { name: "Change the note" })).toBeVisible();

  // Bob opens the task on Sent: the same receipt, the line under "from Ash".
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(card(bob, title).getByRole("img", { name: "Done", exact: true })).toBeVisible();
  await card(bob, title).click();
  const look = bob.getByRole("dialog", { name: title });
  const his = look.getByRole("region", { name: "Receipt" });
  await his.scrollIntoViewIfNeeded();
  for (const label of ["Agent", "Model", "Worked", "Turns", "Tokens in", "Tokens out", "Cost"]) {
    await expect(lineValue(his, label)).toHaveText(
      (await lineValue(receipt, label).textContent()) ?? "",
    );
  }
  await expect(his.getByRole("img", { name: "Done", exact: true })).toBeVisible();
  await expect(his.locator(".by")).toHaveText("from Ash");
  await expect(his.locator(".said")).toHaveText(
    "Notes are in the file. The upgrade guide still needs a human.",
  );
  await expect(his.getByRole("textbox")).toHaveCount(0);
  await look.press("Escape");
});

test("a run with [noproof] shows NOT DONE on The Definition of Done; done by hand, DONE comes down on its receipt", async () => {
  const title = "Hand back the on-call notes";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The on-call notes are handed back.",
    prompt: "Write the on-call notes. [noproof]",
    proof: "file",
  });
  await runAndOpen(title);

  const notDone = ash.getByRole("img", { name: "Not done", exact: true });
  await expect(notDone).toBeVisible();
  const slot = ash.locator(".side .slot", { hasText: "The Definition of Done" });
  await expect(slot.getByRole("img", { name: "Not done", exact: true })).toBeVisible();
  await expect(ash.getByRole("region", { name: "Receipt" })).toHaveCount(0);

  // Bob's card says it too, in Large.
  await bob.getByRole("link", { name: "Sent" }).click();
  await expect(card(bob, title).getByRole("img", { name: "Not done", exact: true })).toBeVisible();

  await ash.getByRole("button", { name: "Done by hand" }).click();
  const receipt = ash.getByRole("region", { name: "Receipt" });
  const done = receipt.getByRole("img", { name: "Done", exact: true });
  await expect(done).toBeVisible();
  // It came while the screen was open: it came down (the class stays; the animation ran once).
  await expect(done).toHaveClass(/\blands\b/);
  await expect(notDone).toHaveCount(0);
  await expect(card(bob, title).getByRole("img", { name: "Done", exact: true })).toBeVisible();
});
