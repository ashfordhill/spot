import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { go, open, openCreate } from "./helpers.ts";

/*
 * A robot ninja for a face (unit S38), by mouse: in Settings Ash chooses the robot, then rolls the
 * dice for another robot. Each time Ash's face changes in Settings, where it shows on Ash's own
 * desk ("You", among the people a Spot may be for) and on Bob's without a reload (Ash among Bob's
 * people). Then Ash is a person again. At the end Ash has the face it was, for the specs after.
 * Ash's face on the menu's Settings (unit S40) follows each change at once.
 */

test.describe.configure({ mode: "serial" });

type Avatar = { seed: string; colour: string; kind?: string };
type State = { me: { id: string; avatar: Avatar }; people: { id: string; avatar: Avatar }[] };

/** A robot ninja's mask, in every robot and in no person. */
const MASK = 'fill="#171a22"';
/** The six skins a person's face is drawn in (packages/core/src/avatar.ts). */
const SKINS = ["#f7dbc8", "#efc69e", "#d9a068", "#b87a4b", "#8b5633", "#6a442b"];

let ash: Page;
let bob: Page;
let before: Avatar;

const stateOf = async (desk: string) => (await (await fetch(`${desk}/api/state`)).json()) as State;

test.beforeAll(async ({ browser }) => {
  before = (await stateOf(ASH)).me.avatar;
  ash = await open(browser, `${ASH}/`);
  bob = await open(browser, `${BOB}/`);
});

test.afterAll(async () => {
  // Ash's face as it was, through Ash's desk's API.
  await fetch(`${ASH}/api/me`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ avatar: before }),
  });
  await ash.context().close();
  await bob.context().close();
});

/** Opens the Create page from the menu (unit S39; a box before): the faces of the people it may be for. */
async function sendBox(page: Page): Promise<Locator> {
  return openCreate(page);
}

/** The face of a person in a box's row of people to send to. */
const faceIn = (box: Locator, name: string) =>
  box.getByRole("radio", { name, exact: true }).locator(".face svg");

const isRobot = (svg: string) => svg.includes(MASK) && SKINS.every((skin) => !svg.includes(skin));

test("Ash chooses a robot ninja and rolls another: the face changes on Ash's desk and on Bob's", async () => {
  // Bob's Create page stays open: Ash's face on it follows without a reload.
  const bobs = await sendBox(bob);
  const ashOnBobs = faceIn(bobs, "Ash");

  await go(ash, "Settings");
  const you = ash.getByRole("main").getByRole("region", { name: "You", exact: true });
  const kinds = you.getByRole("radiogroup", { name: "Face" });
  const person = kinds.getByRole("radio", { name: "A person" });
  const robot = kinds.getByRole("radio", { name: "A robot ninja" });
  await expect(person).toHaveAttribute("title", "A person");
  await expect(robot).toHaveAttribute("title", "A robot ninja");
  await expect(person).toHaveAttribute("aria-checked", "true");
  await expect(robot).toHaveAttribute("aria-checked", "false");
  const face = you.locator(".face.large svg");
  const first = await face.innerHTML();
  expect(isRobot(first)).toBe(false);
  await expect(ashOnBobs).toHaveJSProperty("innerHTML", first);
  // My face on the menu's Settings, at its right end, the same drawing (unit S40); no word added.
  const settings = ash.getByRole("navigation", { name: "Screens" }).getByRole("link", {
    name: "Settings",
    exact: true,
  });
  const onMenu = settings.locator(".tile-face .face svg");
  await expect(onMenu).toHaveJSProperty("innerHTML", first);
  await expect(settings).toHaveText("Settings");
  await expect(settings).toHaveAttribute("title", "Settings");
  const box = await settings.boundingBox();
  const faceBox = await settings.locator(".tile-face .face").boundingBox();
  if (!box || !faceBox) throw new Error("no Settings item");
  expect(Math.round(faceBox.width)).toBe(24);
  expect(faceBox.x + faceBox.width).toBeGreaterThan(box.x + box.width - 20);

  // The robot: the same seed and colour, drawn as a robot ninja.
  await robot.click();
  await expect(robot).toHaveAttribute("aria-checked", "true");
  await expect(person).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => face.innerHTML()).not.toBe(first);
  const ninja = await face.innerHTML();
  expect(isRobot(ninja)).toBe(true);
  await expect(ashOnBobs).toHaveJSProperty("innerHTML", ninja);

  // The dice: another robot ninja, the kind kept.
  await you.getByRole("button", { name: "New face" }).click();
  await expect.poll(() => face.innerHTML()).not.toBe(ninja);
  const rolled = await face.innerHTML();
  expect(isRobot(rolled)).toBe(true);
  await expect(robot).toHaveAttribute("aria-checked", "true");
  await expect(ashOnBobs).toHaveJSProperty("innerHTML", rolled);
  // The dice changed the face on the menu's Settings at once.
  await expect(onMenu).toHaveJSProperty("innerHTML", rolled);
  expect(rolled).not.toBe(first);
  const ashOnBob = async () => {
    const state = await stateOf(BOB);
    const me = (await stateOf(ASH)).me;
    return state.people.find((one) => one.id === me.id)?.avatar;
  };
  await expect.poll(async () => (await ashOnBob())?.kind).toBe("robot");
  expect((await ashOnBob())?.seed).not.toBe(before.seed);

  // Where else my face shows on my desk: myself, "You", among the people to send to.
  const mine = await sendBox(ash);
  await expect(faceIn(mine, "You")).toHaveJSProperty("innerHTML", rolled);

  // A person again: the new seed kept, drawn as a person, here and on Bob's desk.
  await go(ash, "Settings");
  await person.click();
  await expect(person).toHaveAttribute("aria-checked", "true");
  await expect(robot).toHaveAttribute("aria-checked", "false");
  await expect.poll(() => face.innerHTML()).not.toBe(rolled);
  const again = await face.innerHTML();
  expect(isRobot(again)).toBe(false);
  await expect(ashOnBobs).toHaveJSProperty("innerHTML", again);
  await expect(onMenu).toHaveJSProperty("innerHTML", again);
});

test("at 420 wide the menu is icons alone: my face, 16px, sits on Settings' corner as a count does (unit S40)", async () => {
  await ash.setViewportSize({ width: 420, height: 800 });
  const settings = ash.getByRole("navigation", { name: "Screens" }).getByRole("link", {
    name: "Settings",
    exact: true,
  });
  const face = settings.locator(".tile-face .face");
  await expect(face).toBeVisible();
  await expect(settings.locator(".tile-label")).toBeHidden();
  const box = await settings.boundingBox();
  const at = await face.boundingBox();
  if (!box || !at) throw new Error("no Settings item");
  expect(Math.round(at.width)).toBe(16);
  // On the item's upper right corner, inside it; the icon keeps its place.
  expect(at.x + at.width).toBeLessThanOrEqual(box.x + box.width + 0.5);
  expect(at.x).toBeGreaterThan(box.x + box.width / 2);
  expect(at.y).toBeLessThan(box.y + box.height / 2);
  await ash.setViewportSize({ width: 1440, height: 900 });
});
