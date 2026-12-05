import { type Browser, expect, type Locator, type Page } from "@playwright/test";

/*
 * What the specs share: a page for each desk, writing a task from the menu, the Inbox's count in the
 * menu, a card's state tile and its badge.
 */

export const open = async (browser: Browser, url: string) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(url);
  return page;
};

/** The count chip on a menu item (unit S26): only the Inbox has one, and none at zero. */
export const countOn = (page: Page, tile: string) =>
  page.getByRole("navigation").getByRole("link", { name: tile }).locator(".count");

/** A row's or card's state tile (unit S26: its state's name is its label). */
export const tileOf = (where: Locator) => where.locator(".state").first();

/** A card's outcome badge (Done, Sent back, Forwarded to …, In review). */
export const badgeOf = (where: Locator) => where.locator(".badge");

type Listed = { id: string; installed: boolean };

/** Installs a shipped extension on a desk (unit S27), through its API; once is enough. */
export async function install(desk: string, id: string): Promise<void> {
  const listed = (await (await fetch(`${desk}/api/extensions`)).json()) as Listed[];
  if (listed.some((one) => one.id === id && one.installed)) return;
  const res = await fetch(`${desk}/api/extensions`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id }),
  });
  if (!res.ok) throw new Error(`${id} was not installed: ${res.status} ${await res.text()}`);
}

/** Removes an extension from a desk when it has it, through its API: back under Available. */
export async function uninstall(desk: string, id: string): Promise<void> {
  const listed = (await (await fetch(`${desk}/api/extensions`)).json()) as Listed[];
  if (!listed.some((one) => one.id === id && one.installed)) return;
  const res = await fetch(`${desk}/api/extensions/${id}`, { method: "DELETE" });
  if (!res.ok) throw new Error(`${id} was not removed: ${res.status} ${await res.text()}`);
}

export type Draft = {
  to: string;
  title: string;
  done: string;
  prompt?: string;
  /**
   * The kinds of artifact asked for, by their chips' words: "Link", "Email", or an extension's
   * ("Pull request · open", once GitHub is installed on the desk that sends it).
   */
  proofs?: string[];
  file?: string;
  /** Review before done (unit S22): the switch at the box's foot (unit S30). */
  review?: boolean;
};

/** On Sent, writes a task in the new-task box from the menu's "Send a task" (unit S30), and sends it. */
export async function compose(page: Page, draft: Draft) {
  await page.getByRole("link", { name: "Sent" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Send a task" }).click();
  const box = page.getByRole("dialog", { name: "Send a task" });
  const send = box.getByRole("button", { name: "Send" });
  await expect(send).toBeDisabled();

  await box.getByRole("radio", { name: draft.to }).click();
  await box.getByLabel("Title").fill(draft.title);
  await box.getByLabel("The Definition of Done").fill(draft.done);
  for (const proof of draft.proofs ?? []) {
    const chip = box.getByRole("button", { name: proof, exact: true });
    await chip.click();
    await expect(chip).toHaveAttribute("aria-pressed", "true");
  }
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
