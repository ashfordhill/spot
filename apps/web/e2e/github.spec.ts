import { expect, type FrameLocator, type Page, test } from "@playwright/test";
import { ASH } from "./desks.ts";
import { install, menuLink, open } from "./helpers.ts";

/*
 * GitHub's page (unit S28), by mouse, on Ash's desk. The test desks ask nobody (SPOT_FAKE_AGENT=1):
 * the GitHub they connect to is the made-up one the demo shows, and its stand-in for the GitHub
 * CLI is signed in as "ash". Not connected at first: "Connect GitHub" and its ways; connected by
 * the CLI's sign-in, the feed in two columns; a group folded stays folded; a review thread read
 * in place; Done; the settings' "Only these". It disconnects at the end; GitHub stays installed.
 */

test.describe.configure({ mode: "serial" });

const API = `${ASH}/extensions/github/api`;
let ash: Page;

/** The page, in its frame. */
const view = (page: Page): FrameLocator => page.frameLocator('iframe[title="GitHub"]');
const column = (page: Page, name: string) => view(page).getByRole("region", { name, exact: true });

async function post(path: string, body: unknown = {}, method = "POST") {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  expect(res.ok, `${path}: ${res.status}`).toBe(true);
}

test.beforeAll(async ({ browser }) => {
  await install(ASH, "github");
  // As a new desk has it: not connected, every repository, no bots.
  await post("disconnect");
  await post("settings", { repos: "all", bots: false }, "PATCH");
  ash = await open(browser, `${ASH}/`);
});

test.afterAll(async () => {
  await post("settings", { repos: "all", bots: false }, "PATCH");
  await post("disconnect");
  await ash.context().close();
});

test("not connected: Connect GitHub, the CLI's sign-in named, a wrong token refused in GitHub's words", async () => {
  await menuLink(ash, "GitHub").click();
  await expect(ash).toHaveURL(/#\/extension\/github$/);
  const page = view(ash);
  await expect(page.getByRole("heading", { name: "Connect GitHub" })).toBeVisible();
  // No count while there is nothing to count.
  await expect(menuLink(ash, "GitHub").locator(".count")).toHaveCount(0);

  const cli = page.getByRole("region", { name: "Use the GitHub CLI's sign-in" });
  await expect(cli).toContainText("gh is signed in as ash");
  // No client ID: no device sign-in until one is given under Advanced.
  await expect(page.getByRole("region", { name: "Sign in with GitHub" })).toHaveCount(0);

  const paste = page.getByRole("region", { name: "Paste a token" });
  await paste.getByLabel("A personal access token").fill("ghp_not-a-real-one");
  await paste.getByRole("button", { name: "Save" }).click();
  await expect(paste.getByRole("alert")).toHaveText("GitHub did not take it: Bad credentials");
  await expect(paste.getByLabel("A personal access token")).toHaveValue("ghp_not-a-real-one");

  await page.getByRole("button", { name: "Advanced" }).click();
  await page.getByLabel("Client ID").fill("Iv1.made-up");
  await page.locator(".advanced").getByRole("button", { name: "Save" }).click();
  const device = page.getByRole("region", { name: "Sign in with GitHub" });
  await expect(device).toBeVisible();
  await device.getByRole("button", { name: "Sign in" }).click();
  await expect(device.locator(".code")).toHaveText("SPOT-2026");
  await expect(device.getByRole("button", { name: "Copy the code" })).toBeVisible();
  await expect(device.getByRole("link", { name: "Open github.com/login/device" })).toHaveAttribute(
    "href",
    "https://github.com/login/device",
  );
  await device.getByRole("button", { name: "Cancel" }).click();
  await expect(device.locator(".code")).toHaveCount(0);
  await post("settings", { clientId: "" }, "PATCH");
});

test("connected by the CLI's sign-in: the feed in two columns, its count in the menu", async () => {
  const page = view(ash);
  const inCount = menuLink(ash, "In").locator(".count");
  const inBefore = await inCount.allTextContents();
  await page
    .getByRole("region", { name: "Use the GitHub CLI's sign-in" })
    .getByRole("button", { name: "Connect" })
    .click();
  await expect(page.locator(".account")).toContainText("ash");
  await expect(page.getByRole("button", { name: "Disconnect" })).toBeVisible();

  const comments = column(ash, "Comments");
  const requests = column(ash, "Review requests");
  await expect(comments.locator(".group-head")).toHaveText([
    /On what I opened\s*4/,
    /Replies to my comments\s*3/,
    /Mentions of me\s*3/,
  ]);
  await expect(requests.getByRole("article")).toHaveCount(2);
  await expect(requests.getByRole("article").first()).toContainText(
    "Round tax per line, not per invoice",
  );
  await expect(requests.getByRole("article").first()).toContainText("priya");
  // Side by side.
  const left = await comments.boundingBox();
  const right = await requests.boundingBox();
  expect(right?.x ?? 0).toBeGreaterThan((left?.x ?? 0) + (left?.width ?? 0) - 1);

  const count = menuLink(ash, "GitHub").locator(".count");
  await expect(count).toHaveText("10");
  await expect(count).toHaveClass(/\bquiet\b/);
  // In's count is In's own: the feed does not touch it.
  expect(await inCount.allTextContents()).toEqual(inBefore);
});

test("a group folded stays folded after the page is loaded again", async () => {
  const comments = column(ash, "Comments");
  const head = comments.getByRole("button", { name: /Replies to my comments/ });
  await head.click();
  await expect(head).toHaveAttribute("aria-expanded", "false");
  await expect(
    comments.getByRole("region", { name: "Replies to my comments" }).getByRole("article"),
  ).toHaveCount(0);
  await ash.reload();
  const again = column(ash, "Comments").getByRole("button", { name: /Replies to my comments/ });
  await expect(again).toHaveAttribute("aria-expanded", "false");
  await expect(column(ash, "Comments").getByRole("article")).toHaveCount(7);
  await again.click();
  await expect(again).toHaveAttribute("aria-expanded", "true");
  await expect(column(ash, "Comments").getByRole("article")).toHaveCount(10);
});

test("a review thread read in place: its file, its lines, its comments; and it is no longer new", async () => {
  const thread = column(ash, "Comments").locator('article[data-id="PR_shopweb_41_thread_1"]');
  await expect(thread.getByRole("img", { name: "New" })).toBeVisible();
  await thread.getByRole("button", { name: "Cache the product list for an hour" }).click();
  await expect(thread.locator(".path")).toHaveText("src/catalog/cache.ts");
  await expect(thread).toContainText("line 27");
  await expect(thread.locator(".hunk span")).toHaveCount(4);
  await expect(thread.locator(".hunk")).toContainText("cache.set(key, list, { ttl: HOUR });");
  const comment = thread.locator(".comment").last();
  await expect(comment.locator(".login")).toHaveText("priya");
  await expect(comment.locator(".body code")).toHaveText(/^catalog:\$\{store\.id\}$/);
  await expect(thread.getByRole("img", { name: "New" })).toHaveCount(0);
  await expect(menuLink(ash, "GitHub").locator(".count")).toHaveText("9");
  // The short link opens the comment on GitHub, in a new tab.
  const link = thread.getByRole("link", { name: "shop-web#41" });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("href", /\/shop\/shop-web\/pull\/41#discussion_r/);
});

test("Done puts an item away here, and the menu's count goes down", async () => {
  const item = column(ash, "Comments").getByRole("article", { name: "Retry failed refunds once" });
  await expect(item.getByRole("img", { name: "New" })).toBeVisible();
  await item.getByRole("button", { name: /^Done/ }).click();
  await expect(item).toHaveCount(0);
  await expect(menuLink(ash, "GitHub").locator(".count")).toHaveText("8");
  await expect(column(ash, "Comments").locator(".group-head").first()).toContainText("3");
});

test("the settings: Only these, one repository ticked, and the feed follows", async () => {
  const page = view(ash);
  await page.getByRole("button", { name: /^Settings/ }).click();
  const settings = page.getByRole("region", { name: "Settings" });
  await expect(settings.getByRole("radio", { name: "All I can see" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await settings.getByRole("radio", { name: "Only these" }).click();
  const repos = settings.getByRole("list", { name: "Repositories" });
  await expect(repos.getByRole("checkbox")).toHaveCount(5);
  await settings.getByLabel("Narrow by name").fill("bill");
  await expect(repos.getByRole("checkbox")).toHaveCount(1);
  await repos.getByRole("checkbox").check();
  // billing#18 was put away with Done: billing's two others are left.
  await expect(column(ash, "Comments").getByRole("article")).toHaveCount(2);
  for (const link of await column(ash, "Comments").locator(".short").allTextContents()) {
    expect(link).toMatch(/^billing#/);
  }
  await expect(column(ash, "Review requests").getByRole("article")).toHaveCount(1);
  await expect(column(ash, "Review requests")).toContainText("billing#20");

  // Bots are off at first; and back to every repository.
  await expect(settings.getByRole("switch", { name: "Show comments by bots" })).toHaveAttribute(
    "aria-checked",
    "false",
  );
  await settings.getByRole("radio", { name: "All I can see" }).click();
  await expect(column(ash, "Comments").getByRole("article")).toHaveCount(9);
  await settings.getByRole("button", { name: "Close the settings" }).click();
  await expect(settings).toBeHidden();
});

test("a comment's body runs nothing, in the browser: no script, handler, javascript: link, form or frame", async () => {
  const frame = ash.frames().find((one) => one.url().includes("/extensions/github/view/"));
  expect(frame).toBeTruthy();
  const found = await frame?.evaluate(async () => {
    const safe = "/extensions/github/view/safe.js";
    const { safeBody } = await import(safe);
    const hostile = [
      "<script>window.ran = 'script'</script>",
      `<img src="x" onerror="window.ran = 'onerror'">`,
      `<img src="https://avatars.githubusercontent.com/u/0?broken" onerror="window.ran = 'onerror'">`,
      `<a href="javascript:window.ran = 'link'">press</a>`,
      `<form action="https://example.com/"><input name="a"><button>Send</button></form>`,
      `<iframe src="javascript:parent.ran = 'frame'"></iframe><frame src="about:blank">`,
    ].join("");
    const box = document.createElement("div");
    box.append(safeBody(hostile));
    document.body.append(box);
    box.querySelector("a")?.click();
    await new Promise((done) => setTimeout(done, 500));
    const ran = (window as unknown as { ran?: string }).ran ?? null;
    const left = box.querySelectorAll(
      "script, iframe, frame, form, input, button, [onerror], a[href^='javascript']",
    ).length;
    box.remove();
    return { ran, left };
  });
  expect(found).toEqual({ ran: null, left: 0 });
});
