import { type Browser, expect, type Locator, type Page } from "@playwright/test";

/*
 * What the specs share: a page for each desk, writing a task from the menu, the counts in the menu
 * (In's and the Dashboard's), the state tile of a run's bar or a square, and a card's chips.
 */

export const open = async (browser: Browser, url: string) => {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(url);
  return page;
};

/** The menu's link to a screen, by its whole name ("In" is in "Settings"). */
export const menuLink = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Screens" }).getByRole("link", { name, exact: true });

/** Goes to a screen from the menu: "In", "Dashboard", "Out", "Artifacts", "Settings". */
export const go = (page: Page, name: string) => menuLink(page, name).click();

/** The count chip on a menu item: In's (New) and the Dashboard's (Needs action), none at zero. */
export const countOn = (page: Page, tile: string) => menuLink(page, tile).locator(".count");

/**
 * The state tile of a run's bar, or of a Thumbnails square (unit S26: its state's name is its
 * label). A card or a row has none since unit S38: its lane's or group's head says the state.
 */
export const tileOf = (where: Locator) => where.locator(".state").first();

/**
 * A card's chips, under its title (unit S38): what its tile said where its lane does not say it
 * ("In progress" on Out; why it needs action on the Dashboard, "Review" then its files).
 */
export const chipsOf = (where: Locator) => where.locator(".chips .chip");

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
  /** Review before done (unit S22): the switch in the page's last row (unit S39). */
  review?: boolean;
};

/**
 * Opens the Create page from the menu's first item (unit S39; the box from "Send a Spot" before)
 * and gives its panel.
 */
export async function openCreate(page: Page): Promise<Locator> {
  await page.getByRole("navigation").getByRole("link", { name: "Create a Spot" }).click();
  await expect(page).toHaveURL(/#\/create$/);
  const form = page.getByRole("region", { name: "Create a Spot" });
  await expect(form).toBeVisible();
  return form;
}

/**
 * Writes a Spot on the Create page and sends it; the app then shows where it went: Out, or In for
 * one to "You" (unit S39).
 */
export async function compose(page: Page, draft: Draft) {
  const box = await openCreate(page);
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
  // The switch as asked: what was typed stays while the app is open (unit S39), so it may be on.
  const review = box.getByRole("switch", { name: "Review before done" });
  if (
    draft.to !== "You" &&
    (await review.getAttribute("aria-checked")) !== String(!!draft.review)
  ) {
    await review.click();
  }
  if (draft.to !== "You") {
    await expect(review).toHaveAttribute("aria-checked", String(!!draft.review));
  }
  if (draft.file) {
    const chooser = page.waitForEvent("filechooser");
    await box.getByRole("button", { name: "Add files" }).click();
    await (await chooser).setFiles(draft.file);
    await expect(box.getByRole("link", { name: "limits.txt" })).toBeVisible();
  }
  await expect(send).toBeEnabled();
  await send.click();
  await expect(page).toHaveURL(draft.to === "You" ? /#\/inbox$/ : /#\/sent$/);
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

/** A card, on In, Out or the Dashboard, by its title (on Out and the Dashboard: its open button). */
export const card = (page: Page, title: string) =>
  page.getByRole("main").getByRole("button", { name: new RegExp(title) });

const whole = (text: string) => new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

/**
 * A row or card by its whole title, all of it: its title, chips and face (unit S31: a card on the
 * Dashboard and Out is a frame whose open button is `card`; a row of In is the button).
 */
export const cardOf = (where: Page | Locator, title: string) => {
  const page = "page" in where ? where.page() : where;
  return where.locator(".card").filter({ has: page.locator(".title", { hasText: whole(title) }) });
};

/** A lane of the Dashboard or Out, a column of In, or a group of its "New", by its name. */
export const region = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
