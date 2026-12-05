import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type FrameLocator, type Locator, type Page, test } from "@playwright/test";
import { ASH } from "./desks.ts";
import { install, menuLink, open } from "./helpers.ts";

/*
 * GitHub's page (unit S28), by mouse, on Ash's desk. The test desks ask nobody (SPOT_FAKE_AGENT=1):
 * the GitHub they connect to is the made-up one the demo shows, and its stand-in for the GitHub
 * CLI is signed in as "ash". Not connected at first: "Connect GitHub" and its ways; connected by
 * the CLI's sign-in, the feed in two columns; a group folded stays folded; a review thread read
 * in place; Done; the settings' "Only these". It disconnects at the end; GitHub stays installed.
 *
 * Unit S37: two groups, no "On what I opened" (Bob's comment on Ash's shop-web#41 is shown
 * nowhere); Done moves a conversation to the bin, read in its box, which gives nothing back; a new
 * comment by someone else (the made-up GitHub's `made-up-incoming.json`) takes it out again.
 *
 * Unit S29: a reply in a review thread, a comment on an issue, a thread resolved, Priya mentioned
 * by mouse alone, the locked conversation. What the page sent is read from the made-up GitHub's
 * own record, `made-up-sent.json` in Ash's GitHub data folder: Done never adds to it.
 */

test.describe.configure({ mode: "serial" });

const API = `${ASH}/extensions/github/api`;
let ash: Page;

/** The page, in its frame. */
const view = (page: Page): FrameLocator => page.frameLocator('iframe[title="GitHub"]');
const column = (page: Page, name: string) => view(page).getByRole("region", { name, exact: true });

/** What the made-up GitHub was sent to write, in order (unit S29). */
type Sent = {
  name: string;
  variables: Record<string, unknown>;
  refused: string | null;
};
/** A file in Ash's GitHub data folder. */
const dataFile = (name: string) =>
  join(process.env.SPOT_E2E_BASE ?? "", "spot", "ash", "extension-data", "github", name);

function sent(): Sent[] {
  const file = dataFile("made-up-sent.json");
  return existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as Sent[]) : [];
}

/** Someone else writes on the made-up GitHub (S37): it is there when GitHub is next asked. */
function someoneWrites(comments: { by: string; on: string; html: string }[]) {
  writeFileSync(dataFile("made-up-incoming.json"), JSON.stringify(comments));
}

/** An item of the feed, opened (pressing its title opens it, and pressing again closes it). */
async function opened(item: Locator, title: string): Promise<Locator> {
  const button = item.getByRole("button", { name: title, exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  return item;
}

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
  rmSync(dataFile("made-up-incoming.json"), { force: true });
  await ash.context().close();
});

test("not connected: Connect GitHub, the CLI's sign-in named, a wrong token refused in GitHub's words", async () => {
  await menuLink(ash, "GitHub").click();
  await expect(ash).toHaveURL(/#\/extension\/github$/);
  const page = view(ash);
  await expect(page.getByRole("heading", { name: "Connect GitHub" })).toBeVisible();
  // No count while there is nothing to count.
  await expect(menuLink(ash, "GitHub").locator(".count")).toHaveCount(0);

  const cli = page.getByRole("region", {
    name: "Use the GitHub CLI's sign-in",
  });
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
  // Two groups (S37): no "On what I opened".
  await expect(comments.locator(".group-head")).toHaveText([
    /Replies to my comments\s*6/,
    /Mentions of me\s*3/,
  ]);
  await expect(comments).not.toContainText("On what I opened");
  // Bob's comment on Ash's own pull request answers nothing of Ash's and names nobody: not shown.
  await expect(comments.locator('article[data-id="talk:PR_shopweb_41"]')).toHaveCount(0);
  // The bin is in the head, before Refresh, empty.
  const bin = page.getByRole("button", { name: "The bin: nothing done" });
  await expect(bin).toBeVisible();
  await expect(bin.locator(".count")).toBeHidden();
  const refresh = page.getByRole("button", { name: /^Refresh/ });
  const [binBox, refreshBox] = [await bin.boundingBox(), await refresh.boundingBox()];
  expect(binBox?.x ?? 0).toBeLessThan(refreshBox?.x ?? 0);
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
  await expect(count).toHaveText("9");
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
  const again = column(ash, "Comments").getByRole("button", {
    name: /Replies to my comments/,
  });
  await expect(again).toHaveAttribute("aria-expanded", "false");
  await expect(column(ash, "Comments").getByRole("article")).toHaveCount(3);
  await again.click();
  await expect(again).toHaveAttribute("aria-expanded", "true");
  await expect(column(ash, "Comments").getByRole("article")).toHaveCount(9);
});

test("a review thread read in place: its file, its lines, its comments; and it is no longer new", async () => {
  const thread = column(ash, "Comments").locator('article[data-id="PR_shopweb_41_thread_1"]');
  await expect(thread.getByRole("img", { name: "New" })).toBeVisible();
  // Its row names its file, so it is not taken for the pull request's own comments (S29's review).
  await expect(thread.locator(".sub .file")).toHaveText("cache.ts");
  await expect(thread.locator(".sub .file")).toHaveAttribute(
    "title",
    "A review thread on src/catalog/cache.ts",
  );
  await expect(
    column(ash, "Comments").locator('article[data-id="talk:PR_shopweb_41"] .sub .file'),
  ).toHaveCount(0);
  await thread.getByRole("button", { name: "Cache the product list for an hour" }).click();
  await expect(thread.locator(".path")).toHaveText("src/catalog/cache.ts");
  await expect(thread).toContainText("line 27");
  await expect(thread.locator(".hunk span")).toHaveCount(4);
  await expect(thread.locator(".hunk")).toContainText("cache.set(key, list, { ttl: HOUR });");
  const comment = thread.locator(".comment").last();
  await expect(comment.locator(".login")).toHaveText("priya");
  await expect(comment.locator(".body code")).toHaveText(/^catalog:\$\{store\.id\}$/);
  await expect(thread.getByRole("img", { name: "New" })).toHaveCount(0);
  await expect(menuLink(ash, "GitHub").locator(".count")).toHaveText("8");
  // The short link opens the comment on GitHub, in a new tab.
  const link = thread.getByRole("link", { name: "shop-web#41" });
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("href", /\/shop\/shop-web\/pull\/41#discussion_r/);
});

test("Done moves an item to the bin: read there, nothing to press; a new comment takes it out", async () => {
  const page = view(ash);
  const item = column(ash, "Comments").getByRole("article", {
    name: "Retry failed refunds once",
  });
  await expect(item.getByRole("img", { name: "New" })).toBeVisible();
  const done = item.getByRole("button", { name: /^Done/ });
  await expect(done).toHaveAttribute(
    "title",
    "Done: moves it to the bin. Nothing changes on GitHub.",
  );
  const written = sent().length;
  await done.click();
  await expect(item).toHaveCount(0);
  await expect(menuLink(ash, "GitHub").locator(".count")).toHaveText("7");
  await expect(column(ash, "Comments").locator(".group-head").first()).toContainText("5");
  expect(sent()).toHaveLength(written);

  // The bin's count, and its box.
  const bin = page.getByRole("button", { name: "The bin: 1 conversation done" });
  await expect(bin.locator(".count")).toHaveText("1");
  await bin.click();
  const box = page.getByRole("dialog", { name: "Done" });
  await expect(box).toBeVisible();
  const rows = box.getByRole("listitem");
  await expect(rows).toHaveCount(1);
  const row = rows.first();
  await expect(row.locator(".binned-title")).toHaveText("Retry failed refunds once");
  await expect(row.locator(".ref")).toHaveText("billing#18");
  await expect(row.getByRole("img", { name: "Pull request · merged" })).toBeVisible();
  await expect(row.locator("time")).toHaveText("just now");
  await expect(row.locator("time")).toHaveAttribute("title", /^Done \d{2}\/\d{2} \d{2}:\d{2}$/);
  // A line to read: nothing on it is pressed, and nothing gives it back.
  await expect(row.locator("button, a, input")).toHaveCount(0);
  await expect(box.getByRole("button")).toHaveText([""]);
  await expect(box.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(box.getByRole("button", { name: /Restore/ })).toHaveCount(0);
  await row.click();
  await expect(box).toBeVisible();
  await box.getByRole("button", { name: "Close" }).click();
  await expect(box).toBeHidden();

  // Priya writes in it again: on the next look it is back in the feed, new, and the bin is empty.
  someoneWrites([
    {
      by: "priya",
      on: "PR_billing_18",
      html: '<p dir="auto">The follow-up is up: billing#23.</p>',
    },
  ]);
  await page.getByRole("button", { name: /^Refresh/ }).click();
  const back = column(ash, "Comments").getByRole("article", { name: "Retry failed refunds once" });
  await expect(back.getByRole("img", { name: "New" })).toBeVisible();
  await expect(page.getByRole("button", { name: "The bin: nothing done" })).toBeVisible();
  await expect(menuLink(ash, "GitHub").locator(".count")).toHaveText("8");
  await page.getByRole("button", { name: "The bin: nothing done" }).click();
  await expect(box.getByText("Nothing done.")).toBeVisible();
  await ash.keyboard.press("Escape");
  await expect(box).toBeHidden();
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
  // billing#18 came back from the bin when Priya wrote in it: billing's three.
  await expect(column(ash, "Comments").getByRole("article")).toHaveCount(3);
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

test("a reply in a review thread: sent as written, the comment shown at once, the field empty again", async () => {
  expect(sent()).toEqual([]);
  const thread = await opened(
    column(ash, "Comments").locator('article[data-id="PR_shopweb_41_thread_1"]'),
    "Cache the product list for an hour",
  );
  const field = thread.getByRole("textbox", { name: "Reply in this thread" });
  const send = thread.getByRole("button", { name: /^Send/ });
  await expect(send).toBeDisabled();
  await expect(thread.locator(".reply-note")).toHaveText("Sent to GitHub as ash, as written.");
  await expect(send).toHaveAttribute("title", /^Send: posts it on GitHub as ash/);
  // Only a review thread can be resolved; this one was opened by Ash, so it can be.
  await expect(thread.getByRole("button", { name: /^Resolve/ })).toHaveAttribute(
    "title",
    "Resolves the thread on GitHub",
  );

  await field.click();
  await field.pressSequentially("Yes: a price change clears it.");
  await send.click();
  const last = thread.locator(".comment").last();
  await expect(last.locator(".login")).toHaveText("ash");
  await expect(last.locator(".body")).toHaveText("Yes: a price change clears it.");
  await expect(last).toContainText("just now");
  await expect(field).toHaveValue("");
  await expect(send).toBeDisabled();
  expect(sent()).toMatchObject([
    {
      name: "Reply",
      variables: {
        thread: "PR_shopweb_41_thread_1",
        body: "Yes: a price change clears it.",
      },
      refused: null,
    },
  ]);
  // Still there after the page is loaded again: GitHub has it now.
  await ash.reload();
  const again = await opened(
    column(ash, "Comments").locator('article[data-id="PR_shopweb_41_thread_1"]'),
    "Cache the product list for an hour",
  );
  await expect(again.locator(".comment").last().locator(".body")).toHaveText(
    "Yes: a price change clears it.",
  );
});

test("a comment on an issue: a new comment, as the page says; no Resolve", async () => {
  const issue = await opened(
    column(ash, "Comments").locator('article[data-id="talk:I_feed_7"]'),
    "The feed drops items with an empty price",
  );
  const field = issue.getByRole("textbox", { name: "Comment on this issue" });
  await expect(issue.locator(".reply-note")).toContainText(
    "as a new comment on the issue: its own comments have no threads, and only a review thread can be resolved.",
  );
  await expect(issue.getByRole("button", { name: /^Resolve/ })).toBeHidden();
  await expect(issue.getByRole("button", { name: /^Done/ })).toBeVisible();

  await field.click();
  await field.pressSequentially("Every blank, then: I'll take it.");
  await issue.getByRole("button", { name: /^Send/ }).click();
  await expect(issue.locator(".comment").last().locator(".body")).toHaveText(
    "Every blank, then: I'll take it.",
  );
  await expect(field).toHaveValue("");
  expect(sent().at(-1)).toMatchObject({
    name: "Comment",
    variables: {
      subject: "I_feed_7",
      body: "Every blank, then: I'll take it.",
    },
  });
});

test("Resolve: the thread leaves the feed and the counts fall; Done writes nothing to GitHub", async () => {
  const count = menuLink(ash, "GitHub").locator(".count");
  const before = Number(await count.textContent());
  const replies = column(ash, "Comments").getByRole("button", {
    name: /Replies to my comments/,
  });
  await expect(replies).toContainText("6");
  const thread = await opened(
    column(ash, "Comments").locator('article[data-id="PR_shopweb_39_thread_1"]'),
    "Move the cart total into one function",
  );
  // Opened, it is read: the menu's count falls by one.
  await expect(count).toHaveText(String(before - 1));
  const resolve = thread.getByRole("button", { name: /^Resolve/ });
  const done = thread.getByRole("button", { name: /^Done/ });
  await expect(resolve).toHaveAttribute("title", "Resolves the thread on GitHub");
  await expect(done).toHaveAttribute(
    "title",
    "Done: moves it to the bin. Nothing changes on GitHub.",
  );
  await resolve.click();
  await expect(
    column(ash, "Comments").locator('article[data-id="PR_shopweb_39_thread_1"]'),
  ).toHaveCount(0);
  await expect(replies).toContainText("5");
  // Not in the bin: resolved is GitHub's state, not something put away here (S37).
  await expect(view(ash).getByRole("button", { name: "The bin: nothing done" })).toBeVisible();
  // Bob's review request on the same pull request stays: it is not the thread.
  await expect(column(ash, "Review requests")).toContainText("shop-web#39");
  expect(sent().at(-1)).toMatchObject({
    name: "Resolve",
    variables: { thread: "PR_shopweb_39_thread_1" },
    refused: null,
  });

  const written = sent().length;
  const page = column(ash, "Comments")
    .getByRole("region", { name: "Replies to my comments" })
    .getByRole("article", { name: "Page the export by 500 rows" });
  await page.getByRole("button", { name: /^Done/ }).click();
  await expect(page).toHaveCount(0);
  await expect(replies).toContainText("4");
  await expect(
    view(ash).getByRole("button", { name: "The bin: 1 conversation done" }),
  ).toBeVisible();
  expect(sent()).toHaveLength(written);
});

test("Priya mentioned by mouse alone: the @ button, her name in the list, Send", async () => {
  const pr = await opened(
    column(ash, "Comments").locator('article[data-id="talk:PR_billing_18"]'),
    "Retry failed refunds once",
  );
  const field = pr.getByRole("textbox", {
    name: "Comment on this pull request",
  });
  await expect(pr.getByRole("button", { name: /^Resolve/ })).toBeHidden();
  const at = pr.getByRole("button", { name: "Mention someone" });
  await expect(at).toHaveAttribute("title", /^Mention someone/);
  await at.click();
  const list = view(ash).getByRole("listbox", { name: "People to mention" });
  await expect(list).toBeVisible();
  // The people who can be named in billing, Ash left out.
  await expect(list.getByRole("option")).toHaveCount(7);
  await expect(list.getByRole("option").first()).toContainText("bob");
  await list.getByRole("option", { name: /priya/ }).click();
  await expect(list).toBeHidden();
  await expect(field).toHaveValue("@priya ");
  await pr.getByRole("button", { name: /^Send/ }).click();
  const link = pr.locator(".comment").last().locator(".body a");
  await expect(link).toHaveText("@priya");
  await expect(link).toHaveAttribute("href", /\/priya$/);
  await expect(field).toHaveValue("");
  expect(sent().at(-1)).toMatchObject({
    name: "Comment",
    variables: { subject: "PR_billing_18", body: "@priya " },
  });
});

test("the locked conversation: no field to write in, and one dim line says why", async () => {
  const written = sent().length;
  const locked = await opened(
    column(ash, "Comments").getByRole("article", {
      name: "Invoices show the wrong tax for Quebec",
    }),
    "Invoices show the wrong tax for Quebec",
  );
  await expect(locked.getByRole("textbox", { name: "Comment on this issue" })).toBeDisabled();
  await expect(locked.getByRole("button", { name: "Mention someone" })).toBeDisabled();
  await expect(locked.getByRole("button", { name: /^Send/ })).toBeDisabled();
  await expect(locked.locator(".reply-note")).toHaveText(
    "Locked on GitHub as resolved: it takes no new comments.",
  );
  await expect(locked.locator(".reply-note")).toHaveClass(/\bdim\b/);
  await expect(locked.getByRole("button", { name: /^Resolve/ })).toBeHidden();
  await expect(locked.getByRole("button", { name: /^Done/ })).toBeVisible();
  expect(sent()).toHaveLength(written);
});
