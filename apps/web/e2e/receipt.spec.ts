import { expect, type Locator, type Page, test } from "@playwright/test";
import { ASH, BOB } from "./desks.ts";
import { card, cardOf, chooseFolder, compose, go, open, region, tileOf } from "./helpers.ts";

/*
 * The receipt (units S12 and S17), by mouse. Bob sends Ash tasks; Ash runs them with the scripted
 * agent. A done run's screen has the Receipt button among its chips; it opens the receipt over the
 * screen: its numbers, Done, and what the agent was given. Ash writes Bob a line on it; Bob opens
 * the task on Out, then its receipt, and sees the same with the line. A run with [noproof] waits
 * for an artifact (no "Not done" since unit S21); accepted by hand with a link (unit S22), the
 * button comes and the receipt says Done. A run with a question answered, a
 * message said and a permission allowed: both people see those three under the prompt, and the
 * desk's JSON holds them. Each test leaves nothing new on Ash's In, nothing in her Dashboard's
 * "Needs action", and nothing of Bob's sent back.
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

/**
 * Ash runs the task from her In, then opens its run from her Dashboard, where it is whether it
 * runs, waits for her ("Needs action", unit S31) or is done.
 */
async function runAndOpen(title: string) {
  await go(ash, "In");
  await card(ash, title).click();
  const box = ash.getByRole("dialog", { name: title });
  await chooseFolder(ash, box);
  await box.getByRole("button", { name: "Run" }).click();
  await expect(box).toBeHidden();
  await go(ash, "Dashboard");
  await card(ash, title).click();
  await expect(ash.getByRole("main").getByRole("heading", { name: title })).toBeVisible();
}

/** The value of a receipt's line, by its label. */
const lineValue = (receipt: ReturnType<Page["getByRole"]>, label: string) =>
  receipt.locator(".line", { has: receipt.page().locator(`.k:text-is("${label}")`) }).locator(".v");

/** Opens the receipt from the button on the page or in the box; its pop-up. */
async function openReceipt(page: Page, from: Locator = page.getByRole("main")) {
  await from.getByRole("button", { name: "Receipt", exact: true }).click();
  const box = page.getByRole("dialog", { name: "Receipt" });
  await expect(box.getByRole("region", { name: "The numbers" })).toBeVisible();
  return box;
}

/** Bob opens his sent task's box on Out, then its receipt. */
async function bobsReceipt(title: string) {
  await go(bob, "Out");
  await card(bob, title).click();
  const look = bob.getByRole("dialog", { name: title });
  return { look, receipt: await openReceipt(bob, look) };
}

/** "Prompts" (unit S30), entry by entry: the kind in words and the words. */
const given = (box: Locator) => box.getByRole("region", { name: "Prompts" }).locator(".entry");

test("a done run: the Receipt button opens its numbers and Done; a line for the sender, seen from Out", async () => {
  const title = "Write the release notes";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The release notes are written.",
    prompt: "Group them into features and fixes.",
  });
  await runAndOpen(title);

  // No receipt on the screen: a button among the chips, which opens it over the screen.
  await expect(ash.getByRole("region", { name: "The numbers" })).toHaveCount(0);
  const chips = ash.locator(".run-meta");
  await expect(chips.getByRole("button", { name: "Receipt", exact: true })).toBeVisible();
  const box = await openReceipt(ash);
  const numbers = box.getByRole("region", { name: "The numbers" });
  await expect(numbers.locator(".what")).toHaveText(title);
  await expect(lineValue(numbers, "Agent")).toHaveText("Demo agent");
  await expect(lineValue(numbers, "Model")).toHaveText("demo-1");
  // One Tokens line, their sum, its title saying what it is (unit S30); no Turns, no Follow-ups.
  await expect(lineValue(numbers, "Tokens")).toHaveText("1,500");
  await expect(numbers.locator(".line", { hasText: "Tokens" })).toHaveAttribute(
    "title",
    "Everything the agent read and wrote: 1,200 read, 300 written.",
  );
  for (const gone of ["Turns", "Tokens in", "Tokens out", "Follow-ups"])
    await expect(numbers.locator(`.k:text-is("${gone}")`)).toHaveCount(0);
  await expect(lineValue(numbers, "Cost")).toHaveText("$0.01");
  // The scripted agent's turn takes under a second, which reads "<1 s", never "0 s".
  await expect(lineValue(numbers, "Worked")).toHaveText(/^(<1|\d+) s$/);
  await expect(lineValue(numbers, "Start to end")).not.toHaveText("0 s");
  await expect(numbers.locator(".badge")).toHaveAttribute("aria-label", "Done");
  // Run as sent: one entry for the prompt, and nothing more was given.
  await expect(given(box)).toHaveCount(1);
  await expect(given(box).locator(".kind")).toHaveText("Prompt, run as sent");
  await expect(given(box).locator(".words")).toHaveText("Group them into features and fixes.");

  // Ash writes Bob a line, and presses the arrow.
  const field = numbers.getByLabel("A line for Bob");
  await field.click();
  await field.pressSequentially("Notes are in the file. The upgrade guide still needs a human.");
  await numbers.getByRole("button", { name: "Save the note" }).click();
  await expect(numbers.locator(".said")).toHaveText(
    "Notes are in the file. The upgrade guide still needs a human.",
  );
  await expect(field).toHaveCount(0);
  await expect(numbers.getByRole("button", { name: "Change the note" })).toBeVisible();
  const labels = ["Agent", "Model", "Tokens", "Cost"];
  const hers: string[] = [];
  for (const label of labels) hers.push((await lineValue(numbers, label).textContent()) ?? "");
  // The shade closes it.
  await ash.mouse.click(8, 8);
  await expect(box).toBeHidden();

  // Bob opens the task on Out, then its receipt: the same numbers, the line under "from Ash".
  await go(bob, "Out");
  await expect(tileOf(cardOf(region(bob, "Done"), title))).toHaveAttribute("aria-label", "Done");
  const { look, receipt } = await bobsReceipt(title);
  const his = receipt.getByRole("region", { name: "The numbers" });
  for (const [i, label] of labels.entries()) {
    await expect(lineValue(his, label)).toHaveText(hers[i] ?? "");
  }
  await expect(his.locator(".badge")).toHaveAttribute("aria-label", "Done");
  await expect(his.locator(".by")).toHaveText("from Ash");
  await expect(his.locator(".said")).toHaveText(
    "Notes are in the file. The upgrade guide still needs a human.",
  );
  await expect(his.getByRole("textbox")).toHaveCount(0);
  // Escape closes the receipt, then the box.
  await bob.keyboard.press("Escape");
  await expect(receipt).toBeHidden();
  await expect(look).toBeVisible();
  await bob.keyboard.press("Escape");
  await expect(look).toBeHidden();
});

test("a run with [noproof] waits for an artifact, with no Not done; accepted with a link, the button comes and its receipt says Done", async () => {
  const title = "Hand back the on-call notes";
  await compose(bob, {
    to: "Ash",
    title,
    done: "The on-call notes are handed back.",
    prompt: "Write the on-call notes. [noproof]",
    proofs: ["File"],
  });
  await runAndOpen(title);

  // Unit S26: the tile says it is stopped (it waits for an artifact); no "Not done" badge.
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Stopped");
  // Nothing holds: Accept is off until a link (or a file) is given (unit S22).
  await expect(ash.getByRole("button", { name: "Accept" })).toBeDisabled();
  await expect(ash.getByRole("img", { name: "Not done", exact: true })).toHaveCount(0);
  await expect(ash.getByRole("button", { name: "Receipt", exact: true })).toHaveCount(0);

  // Bob's card: Waiting with Ash, "In progress", and nothing of why (unit S31); no badge.
  await go(bob, "Out");
  const waits = cardOf(region(bob, "Waiting"), title);
  await expect(tileOf(waits)).toHaveAttribute("aria-label", "In progress");
  await expect(waits).not.toContainText("artifact");
  await expect(waits.locator(".badge, .chip, .clock")).toHaveCount(0);

  // The file asked for did not come: a link holds in its place, and the run is accepted.
  const link = "https://wiki.example.test/on-call";
  await ash.getByLabel("A link that shows the work").fill(link);
  await ash.getByRole("button", { name: "Accept" }).click();
  const box = await openReceipt(ash);
  await expect(box.locator(".badge")).toHaveAttribute("aria-label", "Done");
  // Accepted by hand, with the link given.
  const last = given(box).last();
  await expect(last.locator(".kind")).toHaveText("Accepted by hand");
  await expect(last.locator(".words")).toHaveText(link);
  await box.getByRole("button", { name: "Close" }).click();
  await expect(box).toBeHidden();
  await expect(tileOf(cardOf(region(bob, "Done"), title))).toHaveAttribute("aria-label", "Done");
});

test("a question answered, a message said, a permission allowed: both see them under the prompt; the JSON holds them", async () => {
  const title = "Cut the branch for version two";
  const prompt = "Push the release branch. [ask] [fail] [deny]";
  await compose(bob, { to: "Ash", title, done: "The release branch is pushed.", prompt });
  await runAndOpen(title);
  const field = ash.getByLabel("Say something to the agent");
  const say = async (text: string) => {
    await field.click();
    await field.fill(text);
    await ash.getByRole("button", { name: "Say", exact: true }).click();
    await expect(field).toHaveValue("");
  };

  // The question, answered.
  await expect(ash.locator(".log .ask")).toHaveText("Which branch should I use?");
  await say("Use main.");
  // It fails; a word starts it again.
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Failed");
  await say("Try once more, from main.");
  // The push is refused; allowed.
  const refused = ash.locator(".log .refused");
  await expect(refused).toContainText("git push");
  await refused.getByRole("button", { name: "Allow" }).click();
  await expect(tileOf(ash.locator(".bar"))).toHaveAttribute("aria-label", "Done");

  const expected = [
    ["Prompt, run as sent", prompt],
    ["Answered", "Which branch should I use?Use main."],
    ["Said", "Try once more, from main."],
    ["Allowed", "Bash git push"],
  ];
  // Who wrote each, as the desk that reads it names them: its own person is "You" (unit S37).
  const read = async (box: Locator, [sender, worker]: [string, string]) => {
    const entries = given(box);
    await expect(entries).toHaveCount(expected.length);
    const seen: string[][] = [];
    for (let i = 0; i < expected.length; i++) {
      const entry = entries.nth(i);
      seen.push([
        (await entry.locator(".kind").textContent()) ?? "",
        (await entry.locator(".words").textContent()) ?? "",
      ]);
      await expect(entry.locator(".by")).toHaveText(i === 0 ? sender : worker);
    }
    return seen;
  };
  const mine = await openReceipt(ash);
  expect(await read(mine, ["Bob", "You"])).toEqual(expected);
  await expect(mine.locator(".entry .asked")).toHaveText("Which branch should I use?");
  await ash.keyboard.press("Escape");

  const { look, receipt } = await bobsReceipt(title);
  expect(await read(receipt, ["You", "Ash"])).toEqual(expected);
  await bob.keyboard.press("Escape");
  await bob.keyboard.press("Escape");
  await expect(look).toBeHidden();

  // The receipt as data, from Ash's desk: the three, in order, with the prompts.
  const sent = await (await bob.request.get(`${BOB}/api/tasks?box=sent`)).json();
  const task = (sent as { id: string; title: string }[]).find((t) => t.title === title);
  const res = await ash.request.get(`${ASH}/api/tasks/${task?.id}/receipt`);
  expect(res.status()).toBe(200);
  const json = await res.json();
  expect(json.prompts.sent.text).toBe(prompt);
  expect(json.prompts.run.text).toBe(prompt);
  expect(json.inputs.map((input: { kind: string }) => input.kind)).toEqual([
    "answer",
    "message",
    "allow",
  ]);
  expect(json.inputs[0]).toMatchObject({
    text: "Use main.",
    about: "Which branch should I use?",
  });
  expect(json.inputs[1]).toMatchObject({ text: "Try once more, from main.", about: null });
  expect(json.inputs[2]).toMatchObject({ text: "", about: "Bash git push" });
  expect(json.inputsCut).toBe(false);
  // Both token numbers are kept; no turns, no follow-ups (unit S30).
  expect(Object.keys(json.usage).sort()).toEqual(["tokensIn", "tokensOut", "workMs"]);
  expect(json).not.toHaveProperty("followUps");
  // Bob's desk gives the same.
  expect(await (await bob.request.get(`${BOB}/api/tasks/${task?.id}/receipt`)).json()).toEqual(
    json,
  );
});
