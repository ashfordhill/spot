import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, compose, go, open, uninstall } from "./helpers.ts";

/*
 * Extensions are installed by choice (unit S27), by mouse, in two browsers at once. A desk without
 * GitHub lists it in Settings under Available, and its new-task box offers Spot's own File, Link
 * and Email only. Ash installs GitHub from Settings: her box offers its two pull requests too. She
 * asks Bob, whose desk has no GitHub, for a merged pull request: Bob's task box draws the chip dim,
 * from the label the task carries, with "Install GitHub" at the end of the row; one press installs
 * it and the chip is drawn as any other. The test takes the task back at the end; GitHub stays
 * installed on both desks.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;
const title = "Merge the import fix";

test.beforeAll(async ({ browser }) => {
  // Both desks start without GitHub, as a new desk does (an earlier spec may have installed it).
  await uninstall(ASH, "github");
  await uninstall(BOB, "github");
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  // Takes the task back, so Bob's In is as it was.
  type Task = { id: string; title: string; status: string };
  const tasks = (await (await fetch(`${ASH}/api/tasks`)).json()) as Task[];
  for (const task of tasks.filter((one) => one.title === title && one.status === "waiting")) {
    const res = await fetch(`${ASH}/api/tasks/${task.id}/withdraw`, { method: "POST" });
    expect(res.ok, `withdraw: ${res.status}`).toBe(true);
  }
  await ash.context().close();
  await bob.context().close();
});

const rail = (page: Page) => page.getByRole("navigation", { name: "Screens" });
const extensionsOf = (page: Page) =>
  page.getByRole("main").getByRole("region", { name: "Extensions" });

/** The new-task box's kinds of artifact, by their chips' words; the box is closed again. */
async function offered(page: Page): Promise<string[]> {
  await go(page, "Out");
  await page.getByRole("button", { name: "Send a Spot", exact: true }).click();
  const box = page.getByRole("dialog", { name: "Send a Spot" });
  const chips = box.getByRole("group", { name: "Requested artifact" }).getByRole("button");
  await expect(chips.first()).toBeVisible();
  const words = await chips.allTextContents();
  await box.press("Escape");
  await expect(box).toBeHidden();
  return words.map((word) => word.trim());
}

/**
 * The picker's lines (unit S33), each its head's words (an extension's name) and its chips' words,
 * with where each line's top is; the box is closed again.
 */
async function pickLines(page: Page): Promise<{ words: string[]; top: number }[]> {
  await go(page, "Out");
  await page.getByRole("button", { name: "Send a Spot", exact: true }).click();
  const box = page.getByRole("dialog", { name: "Send a Spot" });
  const lines = box.getByRole("group", { name: "Requested artifact" }).locator(".pick-line");
  await expect(lines.first()).toBeVisible();
  const found = await lines.evaluateAll((all) =>
    all.map((line) => ({
      words: [...line.querySelectorAll(".pick-from, button")].map(
        (one) => one.textContent?.trim() ?? "",
      ),
      top: line.getBoundingClientRect().top,
    })),
  );
  await box.press("Escape");
  await expect(box).toBeHidden();
  return found;
}

test("a desk without GitHub: Settings has it under Available; the new-task box offers File, Link and Email", async () => {
  await rail(bob).getByRole("link", { name: "Settings" }).click();
  const extensions = extensionsOf(bob);
  await expect(extensions.getByRole("switch", { name: "GitHub" })).toHaveCount(0);
  const github = extensions.locator(".item", { hasText: "GitHub" });
  await expect(github).toContainText("Pull requests as artifacts");
  await expect(github.getByRole("button", { name: "Install GitHub" })).toHaveText("Install");

  expect(await offered(ash)).toEqual(["File", "Link", "Email"]);
  expect((await pickLines(ash)).map((line) => line.words)).toEqual([["File", "Link", "Email"]]);
});

test("installed from Settings: its two pull requests are offered too", async () => {
  await rail(ash).getByRole("link", { name: "Settings" }).click();
  const extensions = extensionsOf(ash);
  await extensions.getByRole("button", { name: "Install GitHub" }).click();
  await expect(extensions.getByRole("switch", { name: "GitHub" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(extensions.locator(".item", { hasText: "GitHub" }).locator(".adds")).toHaveText(
    "a page · 2 artifact kinds",
  );
  // GitHub has a page (unit S28): its item under the menu's line.
  await expect(rail(ash).locator(".rail-line + a.extension")).toHaveCount(1);
  await expect(rail(ash).getByRole("link", { name: "GitHub", exact: true })).toBeVisible();

  expect(await offered(ash)).toEqual([
    "File",
    "Link",
    "Email",
    "Pull request · open",
    "Pull request · merged",
  ]);
  // In lines (unit S33): Spot's own alone on the first, GitHub's under it, headed by its name.
  const [own, theirs, ...more] = await pickLines(ash);
  expect(own?.words).toEqual(["File", "Link", "Email"]);
  expect(theirs?.words).toEqual(["GitHub", "Pull request · open", "Pull request · merged"]);
  expect(theirs?.top).toBeGreaterThan(own?.top ?? Number.POSITIVE_INFINITY);
  expect(more).toEqual([]);
});

test("asked of a desk without GitHub: a dim chip and Install GitHub; one press draws it", async () => {
  await compose(ash, {
    to: "Bob",
    title,
    done: "The import fix is merged.",
    proofs: ["Pull request · merged"],
  });

  await go(bob, "In");
  await card(bob, title).click();
  const box = bob.getByRole("dialog", { name: title });
  const row = box.locator(".artifacts-row");
  // Drawn from the label the task carries, dim, saying why.
  const chip = row.locator(".chip", { hasText: "Pull request · merged" });
  await expect(chip).toHaveClass(/\bunknown\b/);
  await expect(chip).toHaveAttribute("title", "From an extension this desk does not have");
  const installButton = row.getByRole("button", { name: "Install GitHub" });
  await expect(installButton).toBeVisible();

  await installButton.click();
  await expect(installButton).toHaveCount(0);
  await expect(chip).not.toHaveClass(/\bunknown\b/);
  await expect(chip.locator(".kind-icon")).toHaveCount(1);
  await box.press("Escape");
  await expect(box).toBeHidden();

  // Bob's Settings has it installed now.
  await rail(bob).getByRole("link", { name: "Settings" }).click();
  await expect(extensionsOf(bob).getByRole("switch", { name: "GitHub" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
});
