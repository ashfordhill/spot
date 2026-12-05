import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import {
  card,
  cardOf,
  chooseFolder,
  compose,
  countOn,
  go,
  open,
  openCreate,
  region,
} from "./helpers.ts";

/*
 * Unit S39, by mouse, with two desks. Ash writes a Spot for Bob on the Create page: a label pressed
 * puts the caret in its field, what she typed waits for her while she looks at Out, a file is
 * attached and a kind chosen; Send takes her to Out, where it waits. A Spot sent with "Review
 * before done" that Bob's agent finishes is in Ash's In, in its Review column, and In's count in the
 * menu goes up by one; signed off, it goes down again. On Artifacts the file Bob's agent handed back
 * is in the folder Today: the folder folds and opens, the file opens, and its Spot opens. Everything
 * made is finished or withdrawn.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;

test.beforeAll(async ({ browser }) => {
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

/** The number on In in the menu: 0 when it shows none. */
async function inCount(page: Page): Promise<number> {
  const chip = countOn(page, "In");
  return (await chip.count()) === 0 ? 0 : Number(await chip.textContent());
}

const attached = "Send the rates table";
const reviewed = "Chart the rates by hour";
const made = "rates-by-hour.csv";

test("Ash creates a Spot for Bob on the page by mouse, a file attached and a kind chosen, and lands on Out, where it waits", async () => {
  const form = await openCreate(ash);
  // The menu's Create is lit while its page is open.
  await expect(ash.getByRole("navigation").locator(".tile.on")).toHaveAttribute(
    "aria-label",
    "Create a Spot",
  );
  await expect(ash.getByRole("heading", { level: 1, name: "Create" })).toBeVisible();

  // A label is a real label: pressing it puts the caret in its field.
  for (const name of ["Title", "The Definition of Done", "Prompt"]) {
    await form.locator("label", { hasText: new RegExp(`^${name}$`) }).click();
    await expect(form.getByLabel(name, { exact: true })).toBeFocused();
  }

  await form.getByRole("radio", { name: "Bob", exact: true }).click();
  await form.getByLabel("Title").fill(attached);
  await form.getByLabel("The Definition of Done").fill("Bob has the table and says it reads.");

  // Away to Out and back: what was typed is there.
  await go(ash, "Out");
  await expect(form).toBeHidden();
  await openCreate(ash);
  await expect(form.getByLabel("Title")).toHaveValue(attached);
  await expect(form.getByRole("radio", { name: "Bob", exact: true })).toHaveAttribute(
    "aria-checked",
    "true",
  );

  // A file, by the "+" in Attachments.
  const chooser = ash.waitForEvent("filechooser");
  await form.getByRole("button", { name: "Add files" }).click();
  await (await chooser).setFiles(join(process.env.SPOT_E2E_BASE ?? "", "limits.txt"));
  await expect(form.getByRole("link", { name: "limits.txt" })).toBeVisible();
  // A kind of artifact.
  const link = form.getByRole("group", { name: "Needs" }).getByRole("button", { name: "Link" });
  await link.click();
  await expect(link).toHaveAttribute("aria-pressed", "true");

  await form.getByRole("button", { name: "Send" }).click();
  await expect(ash).toHaveURL(`${ASH}/#/sent`);
  await expect(cardOf(region(ash, "Waiting"), attached)).toBeVisible();
  // The page is empty again.
  const again = await openCreate(ash);
  await expect(again.getByLabel("Title")).toHaveValue("");
  await expect(again.getByRole("link", { name: "limits.txt" })).toHaveCount(0);

  // Bob has it, with its file and the kind it needs; he sends it back and Ash withdraws it.
  await go(bob, "In");
  const row = cardOf(region(bob, "Sent to you"), attached);
  await expect(row.locator(".artifacts-row")).toContainText("Link");
  await row.click();
  const box = bob.getByRole("dialog", { name: attached });
  await expect(box.getByRole("link", { name: "limits.txt" })).toBeVisible();
  await box.getByRole("button", { name: "Send back" }).click();
  await box.getByLabel("Why?").fill("The table is in the wiki already.");
  await box.getByRole("button", { name: "Send it back" }).click();
  await expect(box).toBeHidden();
  await go(ash, "In");
  await cardOf(region(ash, "Sent back to you"), attached).click();
  await ash
    .getByRole("dialog", { name: attached })
    .getByRole("button", { name: "Withdraw" })
    .click();
  await expect(card(ash, attached)).toHaveCount(0);
});

test("a Spot with Review before done, done by Bob's agent, is in Ash's Review and counts on In; signed off, the count falls", async () => {
  await go(ash, "In");
  const before = await inCount(ash);
  await compose(ash, {
    to: "Bob",
    title: reviewed,
    done: "A CSV of the rates for each hour.",
    prompt: `Chart the rates by hour. [file: ${made}]`,
    proofs: ["File"],
    review: true,
  });

  // Bob runs it; his agent hands back the file, he looks and accepts.
  await go(bob, "In");
  await card(bob, reviewed).click();
  const box = bob.getByRole("dialog", { name: reviewed });
  await chooseFolder(bob, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await go(bob, "Dashboard");
  await cardOf(region(bob, "Needs action"), reviewed).click();
  await expect(bob).toHaveURL(/#\/run\//);
  await bob.getByRole("button", { name: "Accept" }).click();
  await expect(bob.locator(".run-meta .sender")).toHaveText("Under review byAsh");

  // Ash's In: in Review, not in New; the menu's count one more.
  await go(ash, "In");
  const row = cardOf(region(ash, "Review"), reviewed);
  await expect(row).toBeVisible();
  await expect(cardOf(region(ash, "New"), reviewed)).toHaveCount(0);
  await expect(row.locator(".artifacts-row")).toContainText(made);
  await expect.poll(() => inCount(ash)).toBe(before + 1);
  await expect(region(ash, "Review").locator(".band .count")).not.toHaveText("0");
  // My own agent's look is not here: the Dashboard's Needs action has nothing of this.
  await go(ash, "Dashboard");
  await expect(cardOf(region(ash, "Needs action"), reviewed)).toHaveCount(0);

  // Signed off: out of Review, and the count falls.
  await go(ash, "In");
  await row.click();
  await ash
    .getByRole("dialog", { name: reviewed })
    .getByRole("button", { name: "Sign off" })
    .click();
  await expect(cardOf(region(ash, "Review"), reviewed)).toHaveCount(0);
  await expect.poll(() => inCount(ash)).toBe(before);
});

test("Artifacts: the file is in Today, which folds and opens; the file opens, and so does its Spot", async () => {
  await go(ash, "Artifacts");
  const today = region(ash, "Today");
  const row = today.locator(".file-row").filter({ hasText: made });
  await expect(row).toHaveCount(1);
  await expect(row.locator(".kind")).toHaveText("CSV table");
  await expect(row.locator(".maker .name")).toHaveText("Bob, with Demo agent");
  await expect(row.locator("time.when")).toHaveText(/^\d{2}:\d{2}$/);
  // The columns' names stay at the top of the listing.
  const head = ash.locator(".files-head");
  await expect(head).toHaveCSS("position", "sticky");

  // Folded by its head, and opened again.
  const fold = today.getByRole("button", { name: /^Today/ });
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await expect(row).toHaveCount(0);
  // It stays folded while the app is open.
  await go(ash, "In");
  await go(ash, "Artifacts");
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(fold).toHaveAttribute("aria-expanded", "true");
  await expect(row).toHaveCount(1);

  // The file opens in a new tab (a CSV, which the browser keeps as a download).
  const name = row.getByRole("link", { name: made });
  await expect(name).toHaveAttribute("target", "_blank");
  const [tab] = await Promise.all([ash.waitForEvent("popup"), name.click()]);
  await tab.close();

  // Its Spot: a press of its own, opening the Spot Ash sent.
  await row.getByRole("button", { name: reviewed, exact: true }).click();
  const spot = ash.getByRole("dialog", { name: reviewed });
  await expect(spot).toBeVisible();
  await spot.press("Escape");
  await expect(spot).toBeHidden();
});
