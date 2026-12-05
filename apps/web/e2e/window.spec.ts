import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { menuLink, open } from "./helpers.ts";

/*
 * The page used, at three window sizes (1920×1080, 1440×900, 1100×700), on what the earlier specs
 * left on the desks, with a name of 24 characters and a title of 120: every screen's bar spans the
 * page area, so it does not move between screens; In's list runs down to the window's bottom edge
 * (unit S30); a lane is as long as its cards, the lanes scrolling as one; and a card's title and
 * face stay inside it (unit S31: a card is its title, its chips and a face). Runs last: it renames
 * Bob for a while and leaves two tasks in Ash's In.
 */

const SIZES = [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1100, height: 700 },
];
const LONG_NAME = "Bartholomew Quillfeather"; // 24
const LONG_TITLE =
  "Make every route under /feed answer 429 past sixty calls a minute for one key, and show it in the tests for the gateways"; // 120

let ash: Page;

async function desk(base: string, method: string, path: string, body?: object) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.ok, `${method} ${path}: ${res.status}`).toBe(true);
  return res.json();
}

test.beforeAll(async ({ browser }) => {
  expect(LONG_NAME).toHaveLength(24);
  expect(LONG_TITLE).toHaveLength(120);
  await desk(BOB, "PATCH", "/api/me", { name: LONG_NAME });
  const ashMe = (await desk(ASH, "GET", "/api/state")).me;
  for (const title of [LONG_TITLE, "Bump the SDK to 4.2"]) {
    await desk(BOB, "POST", "/api/tasks", {
      to: ashMe.id,
      title,
      prompt: "",
      done: {
        text: "The tests pass and a pull request is open.",
        // GitHub's kind (unit S27), carried with its label.
        proofs: ["github:pr-open"],
        labels: { "github:pr-open": "Pull request · open" },
      },
      fileIds: [],
    });
  }
  ash = await open(browser, `${ASH}/#/inbox`);
  await expect(ash.locator(".panel .task.card", { hasText: LONG_TITLE }).first()).toBeVisible();
});

test.afterAll(async () => {
  await ash.context().close();
  await desk(BOB, "PATCH", "/api/me", { name: "Bob" });
});

const pageInset = (page: Page) =>
  page
    .locator(".app")
    .evaluate((app) => Number.parseFloat(getComputedStyle(app).getPropertyValue("--page-inset")));

/** Where the rail's place ends: its right edge and the margin it keeps (the dark theme's rail
    stands 14px clear of the window's edges, in the same place). */
const railEnd = (page: Page) =>
  page.locator("nav.rail").evaluate((rail) => {
    const box = rail.getBoundingClientRect();
    return box.right + Number.parseFloat(getComputedStyle(rail).marginRight);
  });

/** The bar spans the page area between the left and right page insets. */
async function barSpansThePage(page: Page, width: number) {
  const bar = await page.locator(".topbar").boundingBox();
  expect(bar).toBeTruthy();
  if (!bar) return;
  const inset = await pageInset(page);
  expect(Math.round(bar.x)).toBe(Math.round((await railEnd(page)) + inset));
  expect(Math.round(bar.x + bar.width)).toBe(width - inset);
}

const screens = ["In", "Dashboard", "Out", "Artifacts", "Settings"];

for (const size of SIZES) {
  test(`${size.width}×${size.height}: each bar spans the page area; In fills it`, async () => {
    await ash.setViewportSize(size);
    for (const name of screens) {
      await menuLink(ash, name).click();
      await expect(ash.locator(".topbar h1")).toHaveText(name);
      await barSpansThePage(ash, size.width);
    }
    // The list runs down to the window's bottom edge (unit S30): no strip under it.
    await menuLink(ash, "In").click();
    const panel = await ash.locator(".panel").boundingBox();
    expect(Math.round((panel?.y ?? 0) + (panel?.height ?? 0))).toBe(size.height);
  });

  test(`${size.width}×${size.height}: a run's title keeps its room; under 1280 its chips have a line of their own`, async () => {
    await ash.setViewportSize(size);
    const runs = (await desk(ASH, "GET", "/api/runs")) as { id: string }[];
    expect(runs.length).toBeGreaterThan(0);
    await ash.goto(`${ASH}/#/run/${runs[0]?.id}`);
    const title = await ash.locator(".runview .bar h2").boundingBox();
    const chips = await ash.locator(".runview .run-meta").boundingBox();
    expect(title && chips).toBeTruthy();
    if (!title || !chips) return;
    // S29's review: at 1100 the folder, agent, cost, Receipt and sender left the title 127px.
    expect(title.width).toBeGreaterThan(300);
    if (size.width <= 1280) expect(chips.y).toBeGreaterThan(title.y + title.height - 1);
    await menuLink(ash, "In").click();
  });

  test(`${size.width}×${size.height}: a lane holds all its cards; a card's title and face stay inside it`, async () => {
    await ash.setViewportSize(size);
    for (const name of ["Dashboard", "Out"]) {
      await menuLink(ash, name).click();
      await ash.getByRole("button", { name: "Large", exact: true }).click();
      await expect(ash.locator(".lanes .lane").first()).toBeVisible();
      const lanes = await ash.locator(".lanes").evaluate((lanes) => {
        const room = lanes.clientHeight;
        return [...lanes.querySelectorAll<HTMLElement>(".lane")].map((lane) => {
          const cards = lane.querySelector<HTMLElement>(".cards");
          return {
            name: lane.getAttribute("aria-label"),
            short: lane.offsetHeight < room - 1,
            scrolls: cards ? cards.scrollHeight > cards.clientHeight + 1 : false,
          };
        });
      });
      // A lane holds all its cards (unit S30: the lanes scroll as one, not each by itself).
      for (const lane of lanes) expect(lane.scrolls, `${name}: ${lane.name}`).toBe(false);
      const cut = await ash.locator(".card.large").evaluateAll((cards) =>
        cards.flatMap((card) => {
          const right = card.getBoundingClientRect().right;
          return [...card.querySelectorAll(".title, .face-at, .way, .clock")]
            .filter((part) => part.getBoundingClientRect().right > right + 0.5)
            .map((part) => part.textContent || part.getAttribute("aria-label"));
        }),
      );
      expect(cut, name).toEqual([]);
      // A card with the way in three faces leaves its title room for whole words (S29's review:
      // "Transl / ate…" at 1100): narrower, the faces go under it.
      const squeezed = await ash
        .locator(".card.large:has(> .way) .title")
        .evaluateAll((titles) =>
          titles
            .filter((title) => title.getBoundingClientRect().width < 100)
            .map((title) => title.textContent),
        );
      expect(squeezed, name).toEqual([]);
    }
    // The long name is on the Dashboard's cards (Bob's runs on Ash's desk): no name beside the
    // face, the whole name its title and label (unit S31), the face inside the card.
    await menuLink(ash, "Dashboard").click();
    const face = ash.locator(".card.large .face-at[title^=Bartholomew]").first();
    await expect(face).toBeVisible();
    await expect(face).toHaveAttribute("aria-label", LONG_NAME);
    const inside = () =>
      face.evaluate((node) => {
        const card = node.closest(".card") as HTMLElement;
        return [
          node.getBoundingClientRect().right <= card.getBoundingClientRect().right,
          (card.textContent ?? "").includes("Bartholomew"),
        ];
      });
    await expect.poll(inside).toEqual([true, false]);
  });
}
