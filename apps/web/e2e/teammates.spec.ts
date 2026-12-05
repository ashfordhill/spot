import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASH, HUB } from "./desks.ts";
import { go } from "./helpers.ts";

/*
 * Out's row of faces (unit S34), by mouse, in a window 420 wide. Six more people join the hub
 * directly and Ash sends each of them a Spot, so her Out's "Waiting" holds more people than its row
 * shows: the wheel over the row moves the faces and not the page; a face that was hidden is pressed,
 * and only that person's cards show, the count saying how many of how many; "All" brings them back.
 * It leaves the people on the hub (nobody can leave one), so it runs after the specs that count the
 * faces to pass a Spot to (pass.spec.ts; the specs run in the order of their names), and puts the
 * six Spots in the bin when it ends.
 */

const INVITE = "spot-e2e-invite";
const TEAM = ["Dev", "Eli", "Fay", "Gus", "Hal", "Ivy"];

let ash: Page;
const spots: string[] = [];

async function call(path: string, body?: object, method = "POST") {
  const res = await fetch(`${ASH}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.ok, `${method} ${path}: ${res.status} ${await res.clone().text()}`).toBe(true);
  return res.json();
}

test.beforeAll(async ({ browser }) => {
  for (const name of TEAM) {
    const res = await fetch(`${HUB}/join`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ invite: INVITE, name }),
    });
    expect(res.ok, `${name} joins: ${res.status}`).toBe(true);
    const { person } = (await res.json()) as { person: { id: string } };
    const task = await call("/api/tasks", {
      to: person.id,
      title: `Look over the release checklist, ${name}`,
      prompt: "",
      done: { text: "Every line of the checklist is ticked or has a note.", proofs: [] },
      fileIds: [],
    });
    spots.push(task.id);
  }
  const context = await browser.newContext({ viewport: { width: 420, height: 800 } });
  ash = await context.newPage();
  await ash.goto(`${ASH}/`);
});

test.afterAll(async () => {
  for (const id of spots) await call(`/api/tasks/${id}/withdraw`);
  await ash.context().close();
});

/** How far a strip of faces has moved sideways, and how far the lanes have scrolled down. */
const scrolled = (where: Locator) => where.evaluate((element) => element.scrollLeft);
const down = (page: Page) =>
  page.locator(".lanes").evaluate((element) => (element as HTMLElement).scrollTop);

test("the wheel moves a lane's faces and not the page; a hidden face pressed shows only that person's Spots; All brings everyone back", async () => {
  await go(ash, "Out");
  const waiting = ash.getByRole("region", { name: "Waiting" });
  const row = waiting.getByRole("group", { name: "Waiting by teammate" });
  await expect(row).toBeVisible();
  const slide = row.locator(".slide");
  const all = row.getByRole("button", { name: "All" });
  await expect(all).toHaveAttribute("aria-pressed", "true");

  // More faces than the row shows; the page itself can scroll down.
  const fits = await slide.evaluate((element) => element.scrollWidth <= element.clientWidth);
  expect(fits).toBe(false);
  const lanes = await ash
    .locator(".lanes")
    .evaluate((element) => element.scrollHeight > element.clientHeight);
  expect(lanes).toBe(true);
  await expect(slide).toHaveClass(/fade-end/);

  // The last face is hidden, past the row's end.
  const last = slide.getByRole("button").last();
  const label = (await last.getAttribute("aria-label")) ?? "";
  expect(label).toMatch(/^.+: \d+ Spots?$/);
  const right = async () => {
    const face = await last.boundingBox();
    const strip = await slide.boundingBox();
    return (face?.x ?? 0) + (face?.width ?? 0) - ((strip?.x ?? 0) + (strip?.width ?? 0));
  };
  expect(await right()).toBeGreaterThan(0);

  // The wheel over the row moves the faces, and the page stays where it was; "All" too.
  const before = await down(ash);
  const allAt = (await all.boundingBox())?.x;
  await slide.hover();
  await ash.mouse.wheel(0, 40);
  await expect.poll(() => scrolled(slide)).toBeGreaterThan(0);
  expect(await down(ash)).toBe(before);
  await expect(slide).toHaveClass(/fade-start/);
  // On to the end of the row, the page still: then the wheel is the page's again.
  for (
    let turn = 0;
    turn < 20 && /fade-end/.test((await slide.getAttribute("class")) ?? "");
    turn++
  ) {
    await ash.mouse.wheel(0, 40);
    await ash.waitForTimeout(50);
    expect(await down(ash)).toBe(before);
  }
  await expect(slide).not.toHaveClass(/fade-end/);
  expect((await all.boundingBox())?.x).toBe(allAt);
  // The face that was hidden is in view now, and pressed.
  expect(await right()).toBeLessThanOrEqual(0);
  const name = label.split(":")[0] ?? "";
  const total = Number(await waiting.locator(".head .count").textContent());
  await last.click();

  // Only that person's Spots, and the count says how many of how many.
  await expect(last).toHaveAttribute("aria-pressed", "true");
  await expect(all).toHaveAttribute("aria-pressed", "false");
  const cards = waiting.locator(".card");
  const shown = await cards.count();
  expect(shown).toBeGreaterThan(0);
  expect(shown).toBeLessThan(total);
  await expect(waiting.locator(".head .count")).toHaveText(`${shown} of ${total}`);
  for (const card of await cards.all()) {
    await expect(card.locator(".face-at")).toHaveAttribute("title", name);
  }
  // The other lanes are as they were.
  await expect(ash.getByRole("region", { name: "Done" }).locator(".head .count")).not.toHaveText(
    / of /,
  );

  // All brings everyone back.
  await all.click();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(waiting.locator(".card")).toHaveCount(total);
  await expect(waiting.locator(".head .count")).toHaveText(String(total));

  // The faces can move no further down the wheel: now it scrolls the page.
  await slide.hover();
  await ash.mouse.wheel(0, 100);
  await expect.poll(() => down(ash)).toBeGreaterThan(before);
});
