import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASH, BOB, cleo, HUB } from "./desks.ts";
import { go, open } from "./helpers.ts";
import { OTHERS, thirtyPeople } from "./thirty.ts";

/*
 * Prompt metrics (unit S35), by mouse, with the two desks. Bob sends Ash three Spots; Ash runs one
 * with one prompt, one with three (the agent asks twice and she answers), and sends one back. Two
 * more came to her from Cleo and were done by hand weeks ago, 20 and 40 days back (the e2e hub is in
 * seed mode, so those moves give their own time). Ash sends Cleo one, in her own words. The screen,
 * opened from the menu, shows those numbers in You and in the boxes, and the period changes them.
 * Ash's cloud holds Ash's words; Bob's desk shows Bob's. Other specs share the hub, so each number is
 * read as what the hub counted before this spec, and what it added. Afterwards what was sent is
 * withdrawn: nothing is new on either In.
 */

test.describe.configure({ mode: "serial" });

type Task = { id: string; title: string; status: string };
type Run = { id: string; taskId: string; state: string };
type Measures = {
  id: string;
  name: string;
  handled: number;
  forwarded: number;
  sentBack: number;
  done: number;
  tokensSpent: number;
  promptsPerSpot: number | null;
  tokensPerSpot: number | null;
  sent: number;
  cameBack: number;
  promptChanged: number;
};
type Numbers = { me: string; people: Measures[]; words: { text: string; count: number }[] };
type Period = "7d" | "30d" | "all";
const PERIODS: Period[] = ["7d", "30d", "all"];

const DAY = 24 * 60 * 60 * 1000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();

async function call<T>(base: string, method: string, path: string, body?: object): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.ok, `${method} ${path}: ${res.status} ${res.ok ? "" : await res.text()}`).toBe(true);
  return (res.status === 204 ? null : await res.json()) as T;
}

/** A call to the hub as `token`, at the time `at`. */
async function atHub<T>(token: string, path: string, body: object, at: string): Promise<T> {
  const res = await fetch(`${HUB}${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
      "x-spot-at": at,
    },
    body: JSON.stringify(body),
  });
  expect(res.ok, `POST ${path}: ${res.status} ${res.ok ? "" : await res.text()}`).toBe(true);
  return (await res.json()) as T;
}

const metrics = (desk: string, period: Period) =>
  call<Numbers>(desk, "GET", `/api/metrics?period=${period}`);
const all = async (desk: string) =>
  Object.fromEntries(
    await Promise.all(PERIODS.map(async (period) => [period, await metrics(desk, period)])),
  ) as Record<Period, Numbers>;
const of = (numbers: Numbers, id: string) => {
  const found = numbers.people.find((one) => one.id === id);
  if (!found) throw new Error(`no numbers for ${id}`);
  return found;
};

/** Tokens as the screen writes them. */
const tokens = (n: number) =>
  n < 1000 ? String(n) : n < 999_500 ? `${Math.round(n / 1000)}K` : `${(n / 1e6).toFixed(1)}M`;

// Ash's words and Bob's: each in at least three prompts, each a sentence of its own.
const ASH_WORDS = "Marmalade. Marmalade. Marmalade. Marmalade. Quince. Damson. Greengage. Loquat.";
const BOB_WORDS = "Periwinkle. Periwinkle. Periwinkle. Periwinkle. Cerulean. Vermilion. Saffron.";

const LINK = {
  kind: "link",
  value: "https://shop.example.test/done",
  ok: true,
  ask: "link",
  label: "Link",
  checked: true,
};

let ash: Page;
let bob: Page;
let ashId: string;
let bobId: string;
let before: Record<Period, Numbers>;
let after: Record<Period, Numbers>;
const withdraw: { desk: string; id: string }[] = [];

async function runUntil(runId: string, state: string): Promise<void> {
  await expect
    .poll(async () => (await call<Run>(ASH, "GET", `/api/runs/${runId}`)).state, {
      timeout: 30_000,
    })
    .toBe(state);
}

test.beforeAll(async ({ browser }) => {
  ashId = (await call<{ me: { id: string } }>(ASH, "GET", "/api/state")).me.id;
  bobId = (await call<{ me: { id: string } }>(BOB, "GET", "/api/state")).me.id;
  const folder = join(process.env.SPOT_E2E_BASE ?? "", "home", "projects", "feed-service");
  const base = process.env.SPOT_E2E_BASE ?? "";
  const ashToken = (
    JSON.parse(readFileSync(join(base, "spot", "ash", "config.json"), "utf8")) as {
      token: string;
    }
  ).token;
  before = await all(ASH);

  const send = (title: string) =>
    call<Task>(BOB, "POST", "/api/tasks", {
      to: ashId,
      title,
      prompt: `Paint the fence. ${BOB_WORDS}`,
      done: { text: "The fence is painted.", proofs: ["link"] },
      fileIds: [],
    });
  const once = await send("Paint the front fence");
  const thrice = await send("Paint the back fence");
  const back = await send("Paint the garden gate");

  // One prompt: run and done.
  const first = await call<Run>(ASH, "POST", `/api/tasks/${once.id}/execute`, {
    prompt: `Paint the fence. ${BOB_WORDS}`,
    folder,
  });
  await runUntil(first.id, "done");
  // Three prompts: the agent asks twice, and Ash answers each time.
  const second = await call<Run>(ASH, "POST", `/api/tasks/${thrice.id}/execute`, {
    prompt: `Paint the fence. ${BOB_WORDS}`,
    folder,
    model: "ask,ask",
  });
  for (const _ of [1, 2]) {
    await runUntil(second.id, "needs-input");
    await call(ASH, "POST", `/api/runs/${second.id}/say`, { text: ASH_WORDS });
  }
  await runUntil(second.id, "done");
  // Sent back.
  await call(ASH, "POST", `/api/tasks/${back.id}/reject`, { reason: "Which gate?" });
  withdraw.push({ desk: BOB, id: back.id });

  // Ash's own words, sent to Cleo.
  const toCleo = await call<Task>(ASH, "POST", "/api/tasks", {
    to: cleo().id,
    title: "Make the jam",
    prompt: ASH_WORDS,
    done: { text: "The jam is made.", proofs: [] },
    fileIds: [],
  });
  withdraw.push({ desk: ASH, id: toCleo.id });

  // Weeks ago: Cleo sent Ash two, and Ash did each by hand.
  for (const days of [20, 40]) {
    const at = ago(days);
    const task = await atHub<Task>(
      cleo().token,
      "/tasks",
      {
        to: ashId,
        title: `Sort the jars, ${days} days ago`,
        prompt: "Sort the jars.",
        done: { text: "The jars are sorted.", proofs: [] },
        fileIds: [],
      },
      at,
    );
    await atHub(
      ashToken,
      `/tasks/${task.id}/done-by-hand`,
      { summary: "Sorted.", artifact: LINK },
      at,
    );
  }
  after = await all(ASH);

  ash = await open(browser, `${ASH}/#/inbox`);
  bob = await open(browser, `${BOB}/#/inbox`);
});

test.afterAll(async () => {
  await ash?.context().close();
  await bob?.context().close();
  for (const { desk, id } of withdraw) await call(desk, "POST", `/api/tasks/${id}/withdraw`);
});

const period = (page: Page, name: string) =>
  page.getByRole("group", { name: "Period" }).getByRole("button", { name, exact: true });
const you = (page: Page) => page.getByRole("region", { name: "You", exact: true });
/** The cell of `who`'s row in the box `box`, under the column `column`. */
async function cell(page: Page, box: string, who: string, column: string): Promise<Locator> {
  const region = page.getByRole("region", { name: box, exact: true });
  const heads = await region
    .locator("thead th")
    .evaluateAll((ths) => ths.map((th) => th.getAttribute("aria-label")));
  const at = heads.indexOf(column);
  expect(at, `${column} in ${box}`).toBeGreaterThanOrEqual(0);
  return region
    .locator("tbody tr")
    .filter({ has: page.locator("th", { hasText: new RegExp(`^${who}$`) }) })
    .locator("td")
    .nth(at);
}

test("Prompt metrics, from the menu: my numbers in You and in the boxes, and the period changes them", async () => {
  // What this spec added, period by period.
  const added: Record<Period, { handled: number; done: number }> = {
    "7d": { handled: 3, done: 2 },
    "30d": { handled: 4, done: 3 },
    all: { handled: 5, done: 4 },
  };
  for (const p of PERIODS) {
    const was = of(before[p], ashId);
    const now = of(after[p], ashId);
    expect(now.handled, p).toBe(was.handled + added[p].handled);
    expect(now.done, p).toBe(was.done + added[p].done);
    expect(now.sentBack, p).toBe(was.sentBack + 1);
    expect(now.sent, p).toBe(was.sent + 1);
    expect(now.tokensSpent, p).toBeGreaterThan(was.tokensSpent);
    expect(of(after[p], bobId).sent, p).toBe(of(before[p], bobId).sent + 3);
    expect(of(after[p], bobId).cameBack, p).toBe(of(before[p], bobId).cameBack + 1);
  }

  await go(ash, "Prompt metrics");
  await expect(ash).toHaveURL(/#\/metrics$/);
  await expect(ash.getByRole("heading", { level: 1 })).toHaveText("Prompt metrics");
  await expect(period(ash, "Last 30 days")).toHaveAttribute("aria-pressed", "true");

  const shows = async (p: Period, span: string) => {
    const mine = of(after[p], ashId);
    const bobs = of(after[p], bobId);
    const numbers = you(ash).locator(".big");
    await expect(numbers.nth(0)).toHaveAttribute(
      "title",
      `You handled ${mine.handled} Spots ${span}: ${mine.done} done, ${mine.sentBack} sent back, ${mine.forwarded} forwarded`,
    );
    await expect(numbers.locator(".value")).toHaveText([
      String(mine.handled),
      String(mine.sent),
      tokens(mine.tokensSpent),
    ]);
    await expect(await cell(ash, "Spots handled", "You", "Done")).toContainText(String(mine.done));
    await expect(await cell(ash, "Spots handled", "You", "Sent back")).toContainText(
      String(mine.sentBack),
    );
    await expect(await cell(ash, "For each Spot ran", "You", "Prompts per Spot")).toContainText(
      (mine.promptsPerSpot ?? 0).toFixed(1),
    );
    await expect(await cell(ash, "Of the Spots sent", "Bob", "Came back")).toContainText(
      String(bobs.cameBack),
    );
  };
  await shows("30d", "in the last 30 days");
  // My row first, in my colour; Bob's in the others'.
  const done = await cell(ash, "Spots handled", "You", "Done");
  await expect(done).toHaveClass(/\bme\b/);
  const rows = ash.getByRole("region", { name: "Spots handled", exact: true }).locator("tbody tr");
  await expect(rows.first().locator("th")).toHaveText("You");

  await period(ash, "Last 7 days").click();
  await expect(period(ash, "Last 7 days")).toHaveAttribute("aria-pressed", "true");
  await shows("7d", "in the last 7 days");
  await period(ash, "All time").click();
  await shows("all", "in all the time Spot has counted");
  await period(ash, "Last 30 days").click();
  await shows("30d", "in the last 30 days");

  // The period is held while the app is open: away and back, still the last 30 days.
  await period(ash, "All time").click();
  await shows("all", "in all the time Spot has counted");
  await go(ash, "In");
  await go(ash, "Prompt metrics");
  await expect(period(ash, "All time")).toHaveAttribute("aria-pressed", "true");
  await period(ash, "Last 30 days").click();
});

test("each person's cloud holds their own words: Ash's at Ash's desk, Bob's at Bob's", async () => {
  const cloud = (page: Page) =>
    page.getByRole("region", { name: "Your most used words", exact: true }).getByRole("img");
  /** The words drawn, each its text without its title. */
  const drawn = (page: Page) =>
    cloud(page)
      .locator("text")
      .evaluateAll((texts) => texts.map((text) => text.lastChild?.textContent ?? ""));
  await go(ash, "Prompt metrics");
  await expect.poll(() => drawn(ash)).toContain("marmalade");
  expect(await drawn(ash)).not.toContain("periwinkle");
  await expect(cloud(ash)).toHaveAttribute("aria-label", /^Your most used words, the most used/);
  const mine = cloud(ash)
    .locator("text")
    .filter({ hasText: /marmalade$/ });
  await expect(mine.locator("title")).toHaveText(
    /^“marmalade”: \d+ times in your prompts in the last 30 days$/,
  );

  await go(bob, "Prompt metrics");
  await expect.poll(() => drawn(bob)).toContain("periwinkle");
  expect(await drawn(bob)).not.toContain("marmalade");
});

/*
 * Thirty people (unit S37): where the three boxes sit side by side, the screen is as tall as the
 * window and never scrolls; a box's rows scroll by themselves under the columns' names; the words'
 * box keeps its height and the cloud fits it, no word under 11px. The hub's answer is the thirty
 * people of e2e/thirty.ts, given in place of the hub's (and its people in the desk's state, for
 * their faces).
 */
for (const size of [
  { width: 1440, height: 900, words: 260 },
  { width: 1100, height: 700, words: Math.round(700 * 0.29) },
]) {
  test(`thirty people at ${size.width}×${size.height}: the page does not scroll, a box does, its columns' names stay`, async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: size.width, height: size.height },
    });
    const page = await context.newPage();
    try {
      const state = await call<{ me: { id: string; name: string }; people: object[] }>(
        ASH,
        "GET",
        "/api/state",
      );
      await page.route("**/api/state", (route) =>
        route.fulfill({ json: { ...state, people: [...state.people, ...OTHERS] } }),
      );
      await page.route("**/api/metrics?period=*", (route) =>
        route.fulfill({ json: thirtyPeople(state.me) }),
      );
      await page.goto(`${ASH}/#/metrics`);
      const handled = page.getByRole("region", { name: "Spots handled", exact: true });
      await expect(handled.locator("tbody tr")).toHaveCount(30);

      // The page: as tall as the window, and nothing to scroll.
      const main = page.getByRole("main");
      const heights = await main.evaluate((element) => ({
        scroll: element.scrollHeight,
        client: element.clientHeight,
        page: document.documentElement.scrollHeight,
      }));
      expect(heights.scroll).toBe(heights.client);
      expect(heights.page).toBe(size.height);

      // The three boxes side by side, each scrolling its own rows.
      const boxes = page.locator(".measures");
      const tops = await boxes.evaluateAll((all) =>
        all.map((one) => one.getBoundingClientRect().top),
      );
      expect(new Set(tops).size).toBe(1);
      for (const box of await boxes.all()) {
        const rows = box.locator(".rows");
        expect(await rows.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true);
      }

      // The wheel over one box scrolls that box alone; its columns' names stay at its top.
      const rows = handled.locator(".rows");
      const names = handled.locator("thead th").first();
      const before = await names.boundingBox();
      const area = await rows.boundingBox();
      if (!before || !area) throw new Error("the box is not drawn");
      await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
      await page.mouse.wheel(0, 400);
      await expect.poll(() => rows.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      expect(await names.boundingBox()).toEqual(before);
      expect(await main.evaluate((el) => el.scrollTop)).toBe(0);
      const others = page.locator(".measures .rows");
      expect(await others.nth(1).evaluate((el) => el.scrollTop)).toBe(0);
      // The last row comes into sight at the bottom.
      await page.mouse.wheel(0, 4000);
      const last = handled.locator("tbody tr").last();
      await expect(last).toBeInViewport();

      // The words' box: its height, and every word inside it, none under 11px.
      const words = page.getByRole("region", { name: "Your most used words", exact: true });
      const box = await words.boundingBox();
      expect(Math.abs((box?.height ?? 0) - size.words)).toBeLessThanOrEqual(1);
      const room = await words.locator(".cloud-room").boundingBox();
      const cloud = words.getByRole("img");
      await expect(cloud.locator("text").first()).toBeVisible();
      const drawn = await cloud.locator("text").evaluateAll((texts) =>
        texts.map((text) => {
          const r = text.getBoundingClientRect();
          return { size: Number.parseFloat(getComputedStyle(text).fontSize), r };
        }),
      );
      expect(drawn.length).toBeGreaterThan(0);
      for (const { size: px, r } of drawn) {
        expect(px).toBeGreaterThanOrEqual(11);
        expect(r.left).toBeGreaterThanOrEqual((room?.x ?? 0) - 0.5);
        expect(r.right).toBeLessThanOrEqual((room?.x ?? 0) + (room?.width ?? 0) + 0.5);
        expect(r.top).toBeGreaterThanOrEqual((room?.y ?? 0) - 0.5);
        expect(r.bottom).toBeLessThanOrEqual((room?.y ?? 0) + (room?.height ?? 0) + 0.5);
      }
    } finally {
      await context.close();
    }
  });
}
