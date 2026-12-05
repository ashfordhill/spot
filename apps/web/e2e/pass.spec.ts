import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB, cleo, HUB } from "./desks.ts";
import { card, cardOf, chipsOf, compose, go, open, region } from "./helpers.ts";

/*
 * Passing a task on (unit S13; its places, unit S31; the way in faces, unit S40), by mouse. Cleo,
 * joined to the hub directly, sends Ash a task; Ash drags its row onto Bob's face in In's bar (real
 * mouse moves): it leaves her "New" for her "Forwarded", with the way in three faces (Cleo → Ash ⤳
 * Bob), and is on no other screen of hers; it lands in Bob's In under "Forwarded to you", its row
 * ending with the way in faces (no "via"); Cleo's copy says Bob has it, and Bob's box has the way
 * at its head. Bob passes it back with the box's button: it is new with Ash again, its way four
 * faces, and her record goes. Cleo sends Bob a Spot and Bob passes it to Ash: Ash's row and its
 * box's head show the three faces. Ash sends Bob a Spot and Bob passes it to Cleo: Ash's Out has it
 * in Waiting, with the way in three faces (Ash → Bob ⤳ Cleo; no "Forwarded" lane). Each test
 * leaves nothing new on either In and nothing sent back.
 */

test.describe.configure({ mode: "serial" });

let ash: Page;
let bob: Page;
let ids: { ash: string; bob: string };

/** Cleo's call to the hub, with her token. */
async function asCleo<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${HUB}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${cleo().token}`,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${await res.text()}`);
  return (await res.json()) as T;
}

type Task = { id: string; to: string; via: string[]; status: string };

const me = async (url: string) =>
  ((await (await fetch(`${url}/api/state`)).json()) as { me: { id: string } }).me.id;

test.beforeAll(async ({ browser }) => {
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
  ids = { ash: await me(ASH), bob: await me(BOB) };
});

test.afterAll(async () => {
  await ash.context().close();
  await bob.context().close();
});

let passed: Task;

test("a row dragged onto Bob's face in the bar is passed to Bob: under Forwarded in my In, Forwarded to you in his", async () => {
  const title = "Pass the migration on";
  passed = await asCleo<Task>("POST", "/tasks", {
    to: ids.ash,
    title,
    done: { text: "The migration runs up and down.", proofs: [] },
  });
  await go(ash, "In");
  const lifted = cardOf(region(ash, "Sent to you"), title);
  await expect(lifted).toBeVisible();
  await expect(ash.locator(".passto")).toHaveCount(0);

  // Picked up with the mouse: the bar says "pass to" and shows who may get it (not Ash, not Cleo).
  const from = await lifted.boundingBox();
  if (!from) throw new Error("no card");
  await ash.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await ash.mouse.down();
  await ash.mouse.move(from.x + from.width / 2 + 30, from.y + from.height / 2 + 10, { steps: 5 });
  const passto = ash.locator(".topbar .passto");
  await expect(passto).toBeVisible();
  await expect(passto.locator(".word")).toHaveText("pass to");
  await expect(passto.locator(".at")).toHaveCount(1);
  const bobFace = passto.locator('.at[title="Bob"]');
  // Named under the face (a title does not show mid-drag); the bar keeps its height, so the cards
  // under the pointer do not move.
  await expect(bobFace.locator(".name")).toHaveText("Bob");
  expect((await lifted.boundingBox())?.y).toBe(from.y);
  const at = await bobFace.boundingBox();
  if (!at) throw new Error("no face");
  await ash.mouse.move(at.x + at.width / 2, at.y + at.height / 2, { steps: 12 });
  await expect(bobFace).toHaveClass(/\bover\b/);
  await ash.mouse.up();

  // Gone from Ash's "New" at once, the faces put away; under her "Forwarded", the way it went.
  await expect(cardOf(region(ash, "New"), title)).toHaveCount(0);
  await expect(passto).toHaveCount(0);
  const record = cardOf(region(ash, "Forwarded"), title);
  await expect(record).toBeVisible();
  const way = record.getByRole("img", { name: "Cleo sent it to you. You passed it to Bob." });
  await expect(way.locator(".face")).toHaveCount(3);
  await expect(record.locator(".chip, .clock")).toHaveCount(0);
  // On no other screen of Ash's.
  for (const name of ["Dashboard", "Out"]) {
    await go(ash, name);
    await expect(card(ash, title)).toHaveCount(0);
  }
  await go(ash, "In");
  // In Bob's In, under "Forwarded to you" (unit S38: its head says so, the row has no tile), the
  // row's first line ends with the way in faces; no "via", no sender's face and name (unit S40).
  await go(bob, "In");
  const got = cardOf(region(bob, "Forwarded to you"), title);
  await expect(got).toBeVisible();
  const words = "Cleo sent it to Ash. Ash passed it to you.";
  await expect(got.locator(".r1 .way")).toHaveAttribute("aria-label", words);
  await expect(got.locator(".r1 .way .face")).toHaveCount(3);
  await expect(got.locator(".who")).toHaveCount(0);
  await expect(got).not.toContainText("via");
  // The sender's copy: with Bob now, through Ash, still waiting.
  expect(await asCleo<Task>("GET", `/tasks/${passed.id}`)).toMatchObject({
    to: ids.bob,
    via: [ids.ash],
    status: "waiting",
  });

  // Bob opens it: the box's head is the way it came, in faces.
  await got.click();
  const box = bob.getByRole("dialog", { name: title });
  await expect(box.locator(".top .way.large")).toHaveAttribute("aria-label", words);
  await expect(box.locator(".top .whom, .top .via")).toHaveCount(0);
});

test("the box's button passes one on: Bob passes it back to Ash", async () => {
  const title = "Pass the migration on";
  const box = bob.getByRole("dialog", { name: title });
  await box.getByRole("button", { name: "Pass it on" }).click();
  await expect(box.locator(".slot.passing > .cap")).toHaveText("Pass to");
  // Everyone but Bob and Cleo, the sender: Ash may get it again.
  await expect(box.locator(".passrow .pick")).toHaveCount(1);
  await box.getByRole("button", { name: "Pass it to Ash" }).click();
  await expect(box).toBeHidden();
  await expect(cardOf(region(bob, "New"), title)).toHaveCount(0);
  await expect(
    cardOf(region(bob, "Forwarded"), title).getByRole("img", {
      name: "Cleo sent it to Ash. Ash passed it to you. You passed it to Ash.",
    }),
  ).toBeVisible();

  // With Ash again: under "Forwarded to you", its whole way in four faces (she is "you" there, unit
  // S37), under the title; her record of passing it on goes.
  const back = cardOf(region(ash, "Forwarded to you"), title);
  const way = back.locator(".r1 .way");
  await expect(way).toHaveAttribute(
    "aria-label",
    "Cleo sent it to you. You passed it to Bob. Bob passed it to you.",
  );
  await expect(way.locator(".face")).toHaveCount(4);
  await expect(way.locator(".mark")).toHaveCount(2);
  const [titleAt, wayAt] = [await back.locator(".title").boundingBox(), await way.boundingBox()];
  if (!titleAt || !wayAt) throw new Error("no row");
  expect(wayAt.y).toBeGreaterThanOrEqual(titleAt.y + titleAt.height - 1);
  expect(Math.abs(wayAt.x - titleAt.x)).toBeLessThan(2);
  await expect(cardOf(region(ash, "Forwarded"), title)).toHaveCount(0);
  // Cleo takes it back, so nothing is new with Ash again.
  await asCleo("POST", `/tasks/${passed.id}/withdraw`);
  await expect(cardOf(region(ash, "New"), title)).toHaveCount(0);
});

test("Bob passes on to Ash a Spot Cleo sent him: Ash's row ends with the three faces, and the box's head is the same (unit S40)", async () => {
  const title = "Answer the refund ticket";
  const given = await asCleo<Task>("POST", "/tasks", {
    to: ids.bob,
    title,
    done: { text: "The customer has an answer.", proofs: [] },
  });
  // Bob passes it on with the box's button.
  await go(bob, "In");
  await cardOf(region(bob, "Sent to you"), title).click();
  const his = bob.getByRole("dialog", { name: title });
  await his.getByRole("button", { name: "Pass it on" }).click();
  await his.getByRole("button", { name: "Pass it to Ash" }).click();
  await expect(his).toBeHidden();

  // Ash's In: under "Forwarded to you", the first line ends with Cleo, the arrow, Bob, the
  // Forwarded mark and Ash; the foot has the time alone.
  await go(ash, "In");
  const row = cardOf(region(ash, "Forwarded to you"), title);
  const words = "Cleo sent it to Bob. Bob passed it to you.";
  const way = row.locator(".r1 .way");
  await expect(way).toHaveAttribute("aria-label", words);
  await expect(way).toHaveAttribute("title", words);
  await expect(way.locator(".face")).toHaveCount(3);
  await expect(way.locator(".arrow")).toHaveCount(1);
  await expect(way.locator(".mark")).toHaveCount(1);
  await expect(row.locator(".who")).toHaveCount(0);
  await expect(row.locator(".row-when")).toHaveText(/^\d{2}\/\d{2} \d{2}:\d{2}$/);
  // At the right of the title, on its line.
  const [titleAt, wayAt] = [await row.locator(".title").boundingBox(), await way.boundingBox()];
  if (!titleAt || !wayAt) throw new Error("no row");
  expect(wayAt.x).toBeGreaterThan(titleAt.x + titleAt.width - 1);

  // The box's head: the title, and at its right the same faces at 32px with their marks.
  await row.click();
  const box = ash.getByRole("dialog", { name: title });
  const head = box.locator(".top .way.large");
  await expect(head).toHaveAttribute("aria-label", words);
  await expect(head.locator(".face.mini")).toHaveCount(3);
  const face = await head.locator(".face").first().boundingBox();
  const mark = await head.locator(".mark").boundingBox();
  expect(Math.round(face?.width ?? 0)).toBe(32);
  expect(Math.round(mark?.width ?? 0)).toBe(19);
  await expect(box.locator(".top .whom, .top .via")).toHaveCount(0);
  await expect(box.locator(".top")).toHaveText(title);
  await box.press("Escape");
  await expect(box).toBeHidden();
  // Cleo takes it back: nothing is new with Ash.
  await asCleo("POST", `/tasks/${given.id}/withdraw`);
  await expect(cardOf(region(ash, "Forwarded to you"), title)).toHaveCount(0);
});

test("a Spot I sent that its receiver passed on waits on my Out in Waiting, with the way in three faces (unit S40: no Forwarded lane)", async () => {
  const title = "Rewrite the importer in Go";
  await compose(ash, { to: "Bob", title, done: "It reads every file the old one read." });
  // Not started: under Waiting with no chip (unit S38: the Awaiting tile was all it said).
  const waiting = cardOf(region(ash, "Waiting"), title);
  await expect(waiting).toBeVisible();
  await expect(chipsOf(waiting)).toHaveCount(0);
  await expect(waiting.getByRole("img", { name: "Bob", exact: true })).toBeVisible();
  await expect(ash.getByRole("region", { name: "Forwarded", exact: true })).toHaveCount(0);

  // Bob passes it on to Cleo, by mouse: everyone but Bob and Ash, its sender.
  await go(bob, "In");
  await cardOf(region(bob, "Sent to you"), title).click();
  const his = bob.getByRole("dialog", { name: title });
  await his.getByRole("button", { name: "Pass it on" }).click();
  await expect(his.locator(".passrow .pick")).toHaveCount(1);
  await his.getByRole("button", { name: "Pass it to Cleo" }).click();
  await expect(his).toBeHidden();

  // Without a reload: still in Waiting, the one face given way to the way in three faces; no chip,
  // no clock. Done holds nothing of it.
  const words = "You sent it to Bob. Bob passed it to Cleo.";
  const sent = cardOf(region(ash, "Waiting"), title);
  await expect(sent.getByRole("img", { name: words }).locator(".face")).toHaveCount(3);
  await expect(sent.getByRole("img", { name: "Bob", exact: true })).toHaveCount(0);
  await expect(sent.locator(".chip, .clock")).toHaveCount(0);
  await expect(cardOf(region(ash, "Done"), title)).toHaveCount(0);
  // Two lanes in every view; the way in List too, its words in a square's title.
  for (const view of ["List", "Thumbnails", "Large"]) {
    await ash.getByRole("button", { name: view, exact: true }).click();
    await expect(ash.locator(".lane")).toHaveCount(2);
    await expect(ash.getByRole("region", { name: "Forwarded", exact: true })).toHaveCount(0);
  }
  await ash.getByRole("button", { name: "List", exact: true }).click();
  await expect(
    cardOf(region(ash, "Waiting"), title).getByRole("img", { name: words }),
  ).toBeVisible();
  await ash.getByRole("button", { name: "Large", exact: true }).click();

  // The box: the way at its head, in place of "to" and Bob. Ash withdraws it, so nobody has it.
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await expect(box.locator(".top .way.large")).toHaveAttribute("aria-label", words);
  await expect(box.locator(".top .whom")).toHaveCount(0);
  await box.getByRole("button", { name: "Withdraw" }).click();
  await expect(box).toBeHidden();
  await expect(cardOf(region(ash, "Waiting"), title)).toHaveCount(0);
  await go(bob, "In");
  await expect(cardOf(region(bob, "New"), title)).toHaveCount(0);
});
