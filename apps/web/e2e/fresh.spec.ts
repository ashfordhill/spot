import type { ChildProcess } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { started } from "./global-setup.ts";

/*
 * A new desk starts with GitHub, installed and on, and Tally by choice (unit S40), by mouse. The
 * spec starts a hub and a desk of its own, on free ports (port 0) with homes in a new temporary
 * folder, so that the desk is new whatever the other specs did to Ash's and Bob's: it joins its own
 * hub, and its menu has GitHub under the line and no Tally; in Settings GitHub is installed and on,
 * and Tally is under Available. Started again on the same home, it keeps what it has: once GitHub
 * is removed it stays removed. Both are stopped at the end and their folder is removed.
 */

test.describe.configure({ mode: "serial" });

const INVITE = "spot-fresh-invite";
let base: string;
let page: Page;
let hub: ChildProcess;
let desk: ChildProcess | null = null;
let hubUrl: string;
let deskUrl: string;

/** The address a hub or desk started on port 0 says it listens on. */
const addressIn = (line: string) => {
  const found = /(http:\/\/127\.0\.0\.1:\d+)/.exec(line)?.[1];
  if (!found) throw new Error(`no address in "${line}"`);
  return found;
};

async function startDesk(): Promise<void> {
  const one = await started(
    "apps/desk/src/main.ts",
    {
      HOME: join(base, "home"),
      SPOT_HOME: join(base, "desk"),
      SPOT_PORT: "0",
      SPOT_FAKE_AGENT: "1",
    },
    /^Spot desk on /,
  );
  desk = one.child;
  deskUrl = addressIn(one.line);
}

async function stopDesk(): Promise<void> {
  const child = desk;
  if (!child) return;
  desk = null;
  const gone = new Promise((done) => child.once("exit", done));
  child.kill("SIGTERM");
  await gone;
}

test.beforeAll(async ({ browser }) => {
  base = mkdtempSync(join(tmpdir(), "spot-e2e-fresh-"));
  mkdirSync(join(base, "home"), { recursive: true });
  const own = await started(
    "apps/hub/src/main.ts",
    {
      HOME: join(base, "home"),
      SPOT_HUB_HOME: join(base, "hub"),
      SPOT_HUB_PORT: "0",
      SPOT_HUB_HOST: "127.0.0.1",
      SPOT_INVITE: INVITE,
    },
    /^Spot hub on /,
  );
  hub = own.child;
  hubUrl = addressIn(own.line);
  await startDesk();
  const res = await fetch(`${deskUrl}/api/join`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ hubUrl, invite: INVITE, name: "Dee" }),
  });
  expect(res.ok, `join: ${res.status}`).toBe(true);
  page = await (await browser.newContext()).newPage();
});

test.afterAll(async () => {
  await page?.context().close();
  await stopDesk();
  const gone = new Promise((done) => hub?.once("exit", done));
  hub?.kill("SIGTERM");
  await gone;
  rmSync(base, { recursive: true, force: true });
});

const rail = () => page.getByRole("navigation", { name: "Screens" });
const extensions = () =>
  page.getByRole("main").getByRole("region", { name: "Extensions", exact: true });

test("a new desk's menu has GitHub under the line and no Tally; Settings has GitHub on and Tally under Available", async () => {
  await page.goto(`${deskUrl}/#/inbox`);
  await expect(page.locator(".topbar h1")).toHaveText("In");
  const github = rail().getByRole("link", { name: "GitHub", exact: true });
  await expect(github).toBeVisible();
  await expect(rail().locator(".rail-line")).toHaveCount(1);
  await expect(rail().getByRole("link", { name: "Tally", exact: true })).toHaveCount(0);
  await github.click();
  await expect(page).toHaveURL(/#\/extension\/github$/);

  await rail().getByRole("link", { name: "Settings", exact: true }).click();
  await expect(extensions().getByRole("switch", { name: "GitHub" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(extensions().getByRole("button", { name: "Install GitHub" })).toHaveCount(0);
  await expect(extensions().getByRole("button", { name: "Install Tally" })).toBeVisible();
});

test("started again it keeps what it has: GitHub removed stays removed", async () => {
  await extensions().getByRole("button", { name: "Remove GitHub" }).click();
  await expect(extensions().getByRole("button", { name: "Install GitHub" })).toBeVisible();
  await expect(rail().getByRole("link", { name: "GitHub", exact: true })).toHaveCount(0);

  await stopDesk();
  await startDesk();
  await page.goto(`${deskUrl}/#/settings`);
  await expect(extensions().getByRole("button", { name: "Install GitHub" })).toBeVisible();
  await expect(extensions().getByRole("switch", { name: "GitHub" })).toHaveCount(0);
  await expect(rail().getByRole("link", { name: "GitHub", exact: true })).toHaveCount(0);
  await expect(rail().getByRole("link", { name: "Tally", exact: true })).toHaveCount(0);
});
