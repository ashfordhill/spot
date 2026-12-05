import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { install, open, uninstall } from "./helpers.ts";

/*
 * Every page scrolls to its foot (unit S30), by mouse, at 1440×900, 1100×700 and 420×800, in both
 * themes. The desks are given enough to scroll first: Bob sends Ash twenty-four tasks, of which Ash
 * runs ten, each handing back a file that she accepts (her Dashboard's Done, and ten files on
 * Artifacts), and leaves fourteen in her In; Ash sends Bob twelve (her Out's Waiting); Tally is
 * installed for its page. On each screen the mouse wheel goes to the end: the part that scrolls ends
 * at the window's bottom edge, and its last row is whole, with the page's usual space after it
 * inside the scroll (Prompt metrics too, unit S35, and it never moves sideways). In's columns begin
 * as high as the lanes on the Dashboard and Out. Afterwards what was sent is withdrawn and Tally
 * removed: nothing is new on either In again.
 */

test.describe.configure({ mode: "serial" });

const SIZES = [
  { width: 1440, height: 900 },
  { width: 1100, height: 700 },
  { width: 420, height: 800 },
];
const THEMES = ["dark", "light"] as const;

let ash: Page;
const waiting: { desk: string; id: string }[] = [];
let hadTally = false;

type Task = { id: string; title: string; status: string };
type Run = { id: string; taskId: string; state: string };

async function call<T>(base: string, method: string, path: string, body?: object): Promise<T> {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: body ? { "content-type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  expect(res.ok, `${method} ${path}: ${res.status} ${res.ok ? "" : await res.text()}`).toBe(true);
  return (await res.json()) as T;
}

const send = (from: string, to: string, title: string, proofs: string[] = []) =>
  call<Task>(from, "POST", "/api/tasks", {
    to,
    title,
    prompt: "Tidy it up.",
    done: { text: "It is tidy, and the tests pass.", proofs },
    fileIds: [],
  });

/** Waits until every task's latest run on Ash's desk is in `state`; gives those runs. */
async function runsIn(tasks: Task[], state: string): Promise<Run[]> {
  let found: Run[] = [];
  await expect
    .poll(
      async () => {
        const runs = await call<Run[]>(ASH, "GET", "/api/runs");
        found = tasks.flatMap((task) => runs.filter((r) => r.taskId === task.id));
        return tasks.every((task) => found.some((r) => r.taskId === task.id && r.state === state));
      },
      { timeout: 30_000 },
    )
    .toBe(true);
  return found;
}

test.beforeAll(async ({ browser }) => {
  const extensions = await call<{ id: string; installed: boolean }[]>(
    ASH,
    "GET",
    "/api/extensions",
  );
  hadTally = extensions.some((one) => one.id === "tally" && one.installed);
  await install(ASH, "tally");
  const ashId = (await call<{ me: { id: string } }>(ASH, "GET", "/api/state")).me.id;
  const bobId = (await call<{ me: { id: string } }>(BOB, "GET", "/api/state")).me.id;
  const folder = join(process.env.SPOT_E2E_BASE ?? "", "home", "projects", "feed-service");

  const toAsh: Task[] = [];
  for (let i = 1; i <= 24; i++)
    toAsh.push(await send(BOB, ashId, `Foot task ${i} for Ash`, i <= 10 ? ["file"] : []));
  const ran = toAsh.slice(0, 10);
  for (const [at, task] of ran.entries())
    await call(ASH, "POST", `/api/tasks/${task.id}/execute`, {
      prompt: `Tidy it up. [file: foot-${at + 1}.csv]`,
      folder,
    });
  // Each hands back a file, so each waits for Ash's own look (unit S31); she accepts them all.
  for (const run of await runsIn(ran, "needs-look"))
    await call(ASH, "POST", `/api/runs/${run.id}/done`, {});
  await runsIn(ran, "done");
  for (const task of toAsh.slice(10)) waiting.push({ desk: BOB, id: task.id });
  for (let i = 1; i <= 12; i++) {
    const task = await send(ASH, bobId, `Foot task ${i} for Bob`);
    waiting.push({ desk: ASH, id: task.id });
  }
  ash = await open(browser, `${ASH}/#/inbox`);
});

test.afterAll(async () => {
  await ash.context().close();
  for (const { desk, id } of waiting) await call(desk, "POST", `/api/tasks/${id}/withdraw`);
  if (!hadTally) await uninstall(ASH, "tally");
});

const inset = () =>
  ash
    .locator(".app")
    .evaluate((app) => Number.parseFloat(getComputedStyle(app).getPropertyValue("--page-inset")));

/** Chooses the theme, as Settings keeps it, and the window's size. */
async function look(theme: (typeof THEMES)[number], size: (typeof SIZES)[number]) {
  await ash.setViewportSize(size);
  await ash.evaluate((chosen) => localStorage.setItem("spot.theme", chosen), theme);
  await ash.reload();
  await expect(ash.locator("html")).toHaveAttribute("data-theme", theme);
}

const go = async (name: string) => {
  await ash.getByRole("navigation").getByRole("link", { name, exact: true }).click();
};

/**
 * Wheels the part that scrolls to its end, by mouse, and says where it ends and where its last row
 * ends; `rows` are the rows it holds, the last row being the one lowest down.
 */
async function wheelToEnd(scroller: string, rows: string) {
  const part = ash.locator(scroller).first();
  await expect(part).toBeVisible();
  const box = await part.boundingBox();
  if (!box) throw new Error(`${scroller} is not shown`);
  await ash.mouse.move(box.x + box.width / 2, box.y + Math.min(box.height / 2, 200));
  await ash.mouse.wheel(0, 30_000);
  await expect
    .poll(() => part.evaluate((el) => el.scrollHeight - el.scrollTop - el.clientHeight))
    .toBeLessThanOrEqual(1);
  return part.evaluate((el, selector) => {
    const lowest = Math.max(
      ...[...el.querySelectorAll(selector)].map((row) => row.getBoundingClientRect().bottom),
    );
    return {
      bottom: el.getBoundingClientRect().bottom,
      last: lowest,
      scrolls: el.scrollHeight > el.clientHeight + 1,
    };
  }, rows);
}

/** The part reaches the window's bottom edge; its last row is whole, the page's space under it. */
async function atTheFoot(name: string, scroller: string, rows: string, height: number) {
  const end = await wheelToEnd(scroller, rows);
  const space = await inset();
  expect(Math.round(end.bottom), `${name}: the part that scrolls`).toBe(height);
  expect(end.last, `${name}: its last row is whole`).toBeLessThanOrEqual(height - space + 1);
  // Scrolled to its end, the last row has the page's space after it (and a list its few px for
  // the cards' shadows), no more.
  if (end.scrolls)
    expect(end.last, `${name}: the space after it`).toBeGreaterThan(height - space - 6);
  return end;
}

for (const theme of THEMES) {
  for (const size of SIZES) {
    const at = `${theme}, ${size.width}×${size.height}`;

    test(`${at}: In, the Dashboard and Out scroll to the window's foot; the columns begin with the lanes`, async () => {
      await look(theme, size);
      await go("In");
      // Nothing between the bar and the columns (unit S30: the quick line is gone).
      await expect(ash.locator(".quick")).toHaveCount(0);
      await expect(ash.locator(".task-queue").first()).toBeVisible();
      const columns = await ash.locator(".task-queue").first().boundingBox();
      const inbox = await atTheFoot(
        "In",
        ".page.inbox .panel",
        ".task-queue, .task.card",
        size.height,
      );
      expect(inbox.scrolls, "In holds more than the window").toBe(true);

      for (const name of ["Dashboard", "Out"]) {
        await go(name);
        await ash.getByRole("button", { name: "Large", exact: true }).click();
        const lane = await ash.locator(".lanes .lane").first().boundingBox();
        expect(Math.abs((lane?.y ?? 0) - (columns?.y ?? -1)), `${name}'s lanes`).toBeLessThan(0.5);
        await atTheFoot(name, ".lanes", ".lane, .card", size.height);
        await ash.getByRole("button", { name: "List", exact: true }).click();
        await atTheFoot(`${name} as a list`, ".lanes", ".card, .lane .none", size.height);
        await ash.getByRole("button", { name: "Large", exact: true }).click();
      }
    });

    test(`${at}: Settings, Prompt metrics, Artifacts, a run and Tally's page scroll to the window's foot`, async () => {
      await look(theme, size);
      await go("Settings");
      await atTheFoot("Settings", "main.main", ".page.settings > *", size.height);

      // Prompt metrics (unit S35): the page scrolls in the page area, as Settings does; nothing of
      // it is wider than the window.
      await go("Prompt metrics");
      await expect(ash.getByRole("region", { name: "You", exact: true })).toBeVisible();
      await atTheFoot("Prompt metrics", "main.main", ".page.metrics > *", size.height);
      const wide = await ash
        .locator("main.main")
        .evaluate((main) => main.scrollWidth - main.clientWidth);
      expect(wide, "Prompt metrics moves sideways").toBeLessThanOrEqual(0);

      await go("Artifacts");
      // Its ten files, and any an earlier spec left (create.spec.ts hands Ash one, unit S39).
      await expect(ash.locator(".file-row").nth(9)).toBeVisible();
      await atTheFoot("Artifacts", ".page.artifacts .panel", ".files-head, .file-row", size.height);

      await go("Dashboard");
      await ash
        .getByRole("region", { name: "Done" })
        .getByRole("button", { name: /Foot task 1 for Ash/ })
        .first()
        .click();
      await expect(ash).toHaveURL(/#\/run\//);
      await expect(ash.locator(".side .slot").first()).toBeVisible();
      if (size.width > 960) {
        // Beside the conversation, the side panel runs down to the foot.
        await atTheFoot("a run's side", ".side", ".side > *", size.height);
      } else {
        // Under it, the run's page scrolls, down to the foot.
        await atTheFoot("a run", "main.runview", ".side > *", size.height);
      }

      await go("Tally");
      const frame = ash.locator("main.extension iframe");
      await expect(frame).toBeVisible();
      const box = await frame.boundingBox();
      expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(size.height);
      const page = ash.frameLocator("main.extension iframe");
      await expect(page.locator("h1")).toBeVisible();
      const inside = await page.locator("html").evaluate(() => {
        const root = document.scrollingElement as HTMLElement;
        root.scrollTop = root.scrollHeight;
        const rows = [...document.querySelectorAll("main > *")];
        return {
          last: Math.max(...rows.map((row) => row.getBoundingClientRect().bottom)),
          height: window.innerHeight,
        };
      });
      expect(inside.last).toBeLessThanOrEqual(inside.height - 14 + 1);
    });
  }
}
