import { expect, type Page, test } from "@playwright/test";
import { ASH } from "./desks.ts";
import { open } from "./helpers.ts";

/*
 * The two themes, by mouse (unit S15): the app opens dark; Light in Settings shows at once, with
 * no reload, and a reload keeps it. A page of its own (a new context) starts with nothing stored.
 */

const background = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const titleFont = (page: Page) =>
  page.evaluate(() => getComputedStyle(document.querySelector("h1") as Element).fontFamily);

test("the app is dark by default; Light, chosen in Settings, shows at once and stays over a reload", async ({
  browser,
}) => {
  const page = await open(browser, `${ASH}/#/inbox`);
  const rail = page.getByRole("navigation", { name: "Screens" });
  await expect(page.getByRole("heading", { level: 1, name: "In", exact: true })).toBeVisible();
  expect(await theme(page)).toBe("dark");
  expect(await background(page)).toBe("rgb(21, 19, 31)"); // --desk, dark
  // One set of line icons in both themes (Create since S39, Dashboard, In, Out, Prompt metrics
  // since S35, Artifacts, Settings); no banner (unit S32): the menu's first item is Create, the
  // spot with its sparkle and "Create", the same in both themes; the screen's name is in the dark
  // theme's title font.
  await expect(rail.locator("a.tile > svg")).toHaveCount(7);
  await expect(rail.locator(".rail-brand")).toHaveCount(0);
  const head = rail.getByRole("link", { name: "Create a Spot" });
  await expect(head).toHaveText("Create");
  const spot = () => head.locator("svg circle").evaluate((dot) => getComputedStyle(dot).fill);
  expect(await spot()).toBe("rgb(255, 154, 31)"); // --spot, dark
  expect(await titleFont(page)).toContain("Space Grotesk");

  await rail.getByRole("link", { name: "Settings" }).click();
  const choice = page.getByRole("radiogroup", { name: "Theme" });
  await expect(choice.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  const loads: string[] = [];
  page.on("load", () => loads.push(page.url()));
  await choice.getByRole("radio", { name: "Light" }).click();
  expect(await theme(page)).toBe("light");
  expect(await background(page)).toBe("rgb(246, 247, 251)"); // --desk, light
  await expect(choice.getByRole("radio", { name: "Light" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(rail.locator("a.tile > svg")).toHaveCount(7);
  await expect(head).toHaveText("Create");
  expect(await spot()).toBe("rgb(242, 163, 83)"); // --spot, light
  expect(await titleFont(page)).not.toContain("Space Grotesk");
  expect(loads).toEqual([]);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Settings" })).toBeVisible();
  expect(await theme(page)).toBe("light");
  expect(await background(page)).toBe("rgb(246, 247, 251)");
  await expect(
    page.getByRole("radiogroup", { name: "Theme" }).getByRole("radio", { name: "Light" }),
  ).toHaveAttribute("aria-checked", "true");

  // And back, by mouse.
  await page.getByRole("radio", { name: "Dark" }).click();
  expect(await theme(page)).toBe("dark");
  expect(await background(page)).toBe("rgb(21, 19, 31)");
  await page.context().close();
});
