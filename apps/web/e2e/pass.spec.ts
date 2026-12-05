import { expect, type Page, test } from "@playwright/test";
import { ASH, BOB, cleo, HUB } from "./desks.ts";
import { card, cardOf, chipsOf, compose, go, open, region } from "./helpers.ts";

/*
 * Passing a task on (unit S13; its places, unit S31), by mouse. Cleo, joined to the hub directly,
 * sends Ash a task; Ash drags its row onto Bob's face in In's bar (real mouse moves): it leaves her
 * "New" for her "Forwarded", with the way in three faces (Cleo → Ash ⤳ Bob), and is on no other
 * screen of hers; it lands in Bob's In under "Forwarded to you", "via Ash"; Cleo's copy says Bob
 * has it, and Bob's box says "via Ash". Bob passes it back with the box's button: it is new with
 * Ash again and her record goes. Ash sends Cleo a task and Cleo passes it to Bob: Ash's Out has it
 * under "Forwarded", with the way in three faces (Ash → Cleo ⤳ Bob). Each test leaves nothing new
 * on either In and nothing sent back.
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
  // In Bob's In, under "Forwarded to you" (unit S38: its head says so, the row has no tile), "via
  // Ash".
  await go(bob, "In");
  const got = cardOf(region(bob, "Forwarded to you"), title);
  await expect(got).toBeVisible();
  await expect(got.locator(".via-words")).toHaveText("via Ash");
  await expect(got.locator(".who .name")).toHaveText("Cleo");
  // The sender's copy: with Bob now, through Ash, still waiting.
  expect(await asCleo<Task>("GET", `/tasks/${passed.id}`)).toMatchObject({
    to: ids.bob,
    via: [ids.ash],
    status: "waiting",
  });

  // Bob opens it: the box says it came via Ash.
  await got.click();
  const box = bob.getByRole("dialog", { name: title });
  await expect(box.locator(".top .via .from")).toHaveText("via");
  await expect(box.locator('.top .via .one[title="Ash"]')).toBeVisible();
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

  // With Ash again: under "Forwarded to you", via both (she is "you" there, unit S37); her record
  // of passing it on goes.
  const back = cardOf(region(ash, "Forwarded to you"), title);
  await expect(back.locator(".via-words")).toHaveText("via you, Bob");
  await expect(cardOf(region(ash, "Forwarded"), title)).toHaveCount(0);
  // Cleo takes it back, so nothing is new with Ash again.
  await asCleo("POST", `/tasks/${passed.id}/withdraw`);
  await expect(cardOf(region(ash, "New"), title)).toHaveCount(0);
});

test("the sender's Out has a task its receiver passed on under Forwarded, with the way in three faces", async () => {
  const title = "Rewrite the importer in Go";
  await compose(ash, { to: "Cleo", title, done: "It reads every file the old one read." });
  // Not started: under Waiting with no chip (unit S38: the Awaiting tile was all it said).
  const waiting = cardOf(region(ash, "Waiting"), title);
  await expect(waiting).toBeVisible();
  await expect(chipsOf(waiting)).toHaveCount(0);
  await expect(waiting.getByRole("img", { name: "Cleo", exact: true })).toBeVisible();
  const [task] = (await asCleo<Task[]>("GET", "/tasks")).filter((t) => t.to === cleo().id);
  if (!task) throw new Error("Cleo has no task from Ash");
  await asCleo("POST", `/tasks/${task.id}/pass`, { to: ids.bob });

  // Without a reload: out of Waiting, under Forwarded: the title, the way; no chip, no clock.
  await expect(waiting).toHaveCount(0);
  const sent = cardOf(region(ash, "Forwarded"), title);
  await expect(sent).toBeVisible();
  const words = "You sent it to Cleo. Cleo passed it to Bob.";
  await expect(sent.getByRole("img", { name: words }).locator(".face")).toHaveCount(3);
  await expect(sent.locator(".chip, .clock")).toHaveCount(0);
  await ash.getByRole("button", { name: "List", exact: true }).click();
  await expect(
    cardOf(region(ash, "Forwarded"), title).getByRole("img", { name: words }),
  ).toBeVisible();
  await ash.getByRole("button", { name: "Large", exact: true }).click();

  // The box: to Bob, via Cleo. Ash withdraws it, so Bob's inbox is empty again.
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await expect(box.locator(".top .who .name")).toHaveText("Bob");
  await expect(box.locator('.top .via .one[title="Cleo"]')).toBeVisible();
  await box.getByRole("button", { name: "Withdraw" }).click();
  await expect(box).toBeHidden();
  await expect(cardOf(region(ash, "Forwarded"), title)).toHaveCount(0);
  await go(bob, "In");
  await expect(cardOf(region(bob, "New"), title)).toHaveCount(0);
});
