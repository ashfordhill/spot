import { type Browser, expect, type Locator, type Page } from "@playwright/test";

/* What the specs share: a page for each desk, writing a task in Sent, the spot on a rail tile. */

export const open = async (browser: Browser, url: string) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(url);
  return page;
};

export const spotOn = (page: Page, tile: string) =>
  page.getByRole("navigation").getByRole("link", { name: tile }).locator(".dot");

export type Draft = {
  to: string;
  title: string;
  done: string;
  prompt?: string;
  proof?: string;
  file?: string;
  /** Review before done (unit S22): the switch under The Definition of Done. */
  review?: boolean;
};

/** Writes a task in the compose box and sends it. */
export async function compose(page: Page, draft: Draft) {
  await page.getByRole("link", { name: "Sent" }).click();
  await page.getByRole("button", { name: "Send a task", exact: true }).click();
  const box = page.getByRole("dialog", { name: "Send a task" });
  const send = box.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();

  await box.getByRole("radio", { name: draft.to }).click();
  await box.getByLabel("Title").fill(draft.title);
  await box.getByLabel("The Definition of Done").fill(draft.done);
  if (draft.proof) await box.getByRole("button", { name: draft.proof, exact: true }).click();
  if (draft.prompt) await box.getByLabel("Prompt").fill(draft.prompt);
  if (draft.review) {
    const review = box.getByRole("switch", { name: "Review before done" });
    await review.click();
    await expect(review).toHaveAttribute("aria-checked", "true");
  }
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

/** In the task box: browses from the home folder to projects/feed-service and chooses it. */
export async function chooseFolder(page: Page, box: Locator) {
  await box.getByRole("button", { name: "Choose a folder" }).click();
  const picker = page.getByRole("dialog", { name: "Choose a folder" });
  await picker.getByRole("button", { name: "projects", exact: true }).click();
  await picker.getByRole("button", { name: "feed-service", exact: true }).click();
  await picker.getByRole("button", { name: "Choose this folder" }).click();
  await expect(picker).toBeHidden();
  await expect(box.getByRole("button", { name: /^Folder: .*feed-service$/ })).toBeVisible();
}

/** A card, on the inbox, Sent or the dashboard, by its title. */
export const card = (page: Page, title: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(title) });
