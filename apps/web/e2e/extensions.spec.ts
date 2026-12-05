import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, compose, go, open, openCreate, uninstall } from "./helpers.ts";

/*
 * Extensions are installed by choice (unit S27), by mouse, in two browsers at once. A new desk
 * starts with GitHub (unit S40; fresh.spec.ts); one that removed it lists it in Settings under
 * Available, and its new-task box offers Spot's own File, Link and Email only. Ash installs GitHub from Settings: her box offers its two pull requests too. She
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
  // Both desks remove GitHub (a new desk has it from the start, unit S40): what follows is a desk
  // that removed it.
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

/** The Create page's kinds of artifact (unit S39; the new-task box's before), by their chips' words. */
async function offered(page: Page): Promise<string[]> {
  const box = await openCreate(page);
  const chips = box.getByRole("group", { name: "Needs" }).getByRole("button");
  await expect(chips.first()).toBeVisible();
  const words = await chips.allTextContents();
  return words.map((word) => word.trim());
}

/**
 * The picker's lines (unit S33), each its head's words (an extension's name, a small head over its
 * line since unit S39) and its chips' words, with where each line's top and first chip's left are.
 */
async function pickLines(page: Page): Promise<{ words: string[]; top: number; left: number }[]> {
  const box = await openCreate(page);
  const lines = box.getByRole("group", { name: "Needs" }).locator(".pick-line");
  await expect(lines.first()).toBeVisible();
  return lines.evaluateAll((all) =>
    all.map((line) => {
      const head = line.previousElementSibling?.classList.contains("pick-head")
        ? [line.previousElementSibling.textContent?.trim() ?? ""]
        : [];
      const chips = [...line.querySelectorAll("button")];
      return {
        words: [...head, ...chips.map((one) => one.textContent?.trim() ?? "")],
        top: line.getBoundingClientRect().top,
        left: chips[0]?.getBoundingClientRect().left ?? 0,
      };
    }),
  );
}

test("a desk without GitHub: Settings has it under Available; the Create page offers File, Link and Email", async () => {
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
  // In lines (unit S33): Spot's own alone on the first, GitHub's under it, headed by its name, a
  // small head over its line (unit S39), its first chip at the same left edge as File.
  const [own, theirs, ...more] = await pickLines(ash);
  expect(own?.words).toEqual(["File", "Link", "Email"]);
  expect(theirs?.words).toEqual(["GitHub", "Pull request · open", "Pull request · merged"]);
  expect(theirs?.top).toBeGreaterThan(own?.top ?? Number.POSITIVE_INFINITY);
  expect(theirs?.left).toBe(own?.left);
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

/** Where an extension's switch is, and how tall its row is, in the window. */
async function where(page: Page, name: string) {
  const row = extensionsOf(page).locator("li.extension", {
    has: page.getByRole("switch", { name, exact: true }),
  });
  const knob = await row.getByRole("switch", { name, exact: true }).boundingBox();
  const box = await row.boundingBox();
  if (!knob || !box) throw new Error(`${name}'s row is not drawn`);
  return { switch: knob, row: box.height };
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 420, height: 800 },
]) {
  test(`the switch stays under the mouse (unit S37), ${size.width}×${size.height}: four presses, the pointer never moved`, async ({
    browser,
  }) => {
    const context = await browser.newContext({ viewport: size });
    const page = await context.newPage();
    try {
      await page.goto(`${ASH}/`);
      await rail(page).getByRole("link", { name: "Settings" }).click();
      const extensions = extensionsOf(page);
      await expect(extensions.getByRole("switch", { name: "GitHub" })).toBeVisible();

      // Install: the rows that stay keep their height.
      const install = extensions.getByRole("button", { name: "Install Tally" });
      if ((await install.count()) > 0) {
        await install.scrollIntoViewIfNeeded();
        const before = await where(page, "GitHub");
        await install.click();
        await expect(extensions.getByRole("switch", { name: "Tally" })).toBeVisible();
        expect((await where(page, "GitHub")).row).toBe(before.row);
      }

      for (const name of ["GitHub", "Tally"]) {
        const toggle = extensions.getByRole("switch", { name, exact: true });
        await toggle.scrollIntoViewIfNeeded();
        const first = await where(page, name);
        const x = first.switch.x + first.switch.width / 2;
        const y = first.switch.y + first.switch.height / 2;
        await page.mouse.move(x, y);
        let on = (await toggle.getAttribute("aria-checked")) === "true";
        for (let press = 0; press < 4; press++) {
          await page.mouse.down();
          await page.mouse.up();
          on = !on;
          // Each press lands: the switch turned.
          await expect(toggle).toHaveAttribute("aria-checked", String(on));
          await expect(
            extensions
              .locator("li.extension", { has: page.getByRole("switch", { name, exact: true }) })
              .locator(".adds"),
          ).toHaveClass(on ? /^adds$/ : /\boff\b/);
          const now = await where(page, name);
          expect(now.switch, `${name}, press ${press + 1}`).toEqual(first.switch);
          expect(now.row, `${name}, press ${press + 1}`).toBe(first.row);
        }
        // Four presses: as it was.
        await expect(toggle).toHaveAttribute("aria-checked", "true");
      }
    } finally {
      await context.close();
      // Tally is not the next spec's: as a new desk has it, under Available.
      await uninstall(ASH, "tally");
    }
  });
}
