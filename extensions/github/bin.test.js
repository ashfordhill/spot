import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BIN_NAME, BIN_NONE, binBox, binButton, binWords, countBin } from "./view/bin.js";

/*
 * GitHub's bin on its page (view/bin.js, unit S37), in a document of jsdom: the button's count and
 * words, the box "Done" and its lines, which are read and never pressed, with no Restore: the one
 * bin in Spot that does not give back. The feed's rules for what is in it are in feed.test.js; the
 * mouse tests do it in a real browser.
 */

const { JSDOM } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("jsdom");

let dom;
let doc;
beforeAll(() => {
  dom = new JSDOM("<!doctype html><body></body>", { url: "http://127.0.0.1:4510/" });
  doc = dom.window.document;
});
afterAll(() => dom.window.close());

const icon = (name) => {
  const svg = doc.createElement("i");
  svg.className = `icon-${name}`;
  return svg;
};
const mark = (type, state) => {
  const span = doc.createElement("span");
  span.className = `mark is-${state}`;
  span.setAttribute("role", "img");
  span.setAttribute("aria-label", type === "pr" ? "Pull request" : "Issue");
  return span;
};
const ago = () => "3 h ago";

const LINES = [
  {
    id: "PR_shopweb_41_thread_1",
    kind: "thread",
    type: "pr",
    state: "open",
    title: "Cache the product list for an hour",
    repo: "shop-web",
    full: "shop/shop-web",
    number: 41,
    ref: "shop-web#41",
    file: "src/catalog/cache.ts",
    at: "2026-12-05T09:00:00.000Z",
    // 11:42 on December 5 where the test runs: the title is in the viewer's own time zone.
    doneAt: new Date(2026, 11, 5, 11, 42).toISOString(),
  },
  {
    id: "talk:I_billing_22",
    kind: "talk",
    type: "issue",
    state: "open",
    title: "Invoices show the wrong tax for Quebec",
    repo: "billing",
    full: "shop/billing",
    number: 22,
    ref: "billing#22",
    file: null,
    at: "2026-12-05T08:00:00.000Z",
    doneAt: null,
  },
];

function open(lines = LINES) {
  let closed = 0;
  const box = binBox({ lines, onClose: () => closed++, mark, icon, ago, doc });
  const dialog = doc.querySelector('[role="dialog"]');
  return { box, dialog, closed: () => closed };
}

describe("the bin's button", () => {
  it("says how many conversations are done, with no count when there are none", () => {
    expect(binWords(0)).toBe("The bin: nothing done");
    expect(binWords(1)).toBe("The bin: 1 conversation done");
    expect(binWords(3)).toBe("The bin: 3 conversations done");
    let opened = 0;
    const button = binButton({ count: 0, onOpen: () => opened++, icon, doc });
    expect(button.getAttribute("title")).toBe("The bin: nothing done");
    expect(button.getAttribute("aria-label")).toBe("The bin: nothing done");
    expect(button.querySelector(".icon-trash")).not.toBeNull();
    expect(button.querySelector(".count").hidden).toBe(true);
    countBin(button, 3);
    expect(button.getAttribute("title")).toBe("The bin: 3 conversations done");
    expect(button.querySelector(".count").hidden).toBe(false);
    expect(button.querySelector(".count").textContent).toBe("3");
    button.click();
    expect(opened).toBe(1);
  });
});

describe("the box", () => {
  it("is 'Done': a line for each conversation, in the feed's order, with its mark, title, where and when", () => {
    const { box, dialog } = open();
    expect(dialog.getAttribute("aria-label")).toBe(BIN_NAME);
    expect(dialog.querySelector("h2").textContent).toBe("Done");
    const lines = [...dialog.querySelectorAll(".binned")];
    expect(lines.map((line) => line.getAttribute("data-id"))).toEqual([
      "PR_shopweb_41_thread_1",
      "talk:I_billing_22",
    ]);
    const [thread, issue] = lines;
    expect(thread.querySelector(".mark").getAttribute("aria-label")).toBe("Pull request");
    expect(thread.querySelector(".binned-title").textContent).toBe(
      "Cache the product list for an hour",
    );
    expect(thread.querySelector(".ref").textContent).toBe("shop-web#41 · cache.ts");
    expect(thread.querySelector("time").textContent).toBe("3 h ago");
    expect(thread.querySelector("time").getAttribute("title")).toBe("Done 12/05 11:42");
    expect(issue.querySelector(".mark").getAttribute("aria-label")).toBe("Issue");
    expect(issue.querySelector(".ref").textContent).toBe("billing#22");
    // A mark kept before S37: no time.
    expect(issue.querySelector("time")).toBeNull();
    box.close();
  });

  it("has nothing to press on a line, and no Restore anywhere: this bin does not give back", () => {
    const { box, dialog } = open();
    for (const line of dialog.querySelectorAll(".binned")) {
      expect(line.querySelectorAll("button, a, input, [tabindex]")).toHaveLength(0);
      expect(line.tagName).toBe("LI");
    }
    const buttons = [...dialog.querySelectorAll("button")];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual(["Close"]);
    expect(dialog.textContent).not.toMatch(/restore/i);
    expect(dialog.querySelector('[title*="Restore"], [aria-label*="Restore"]')).toBeNull();
    box.close();
  });

  it("says 'Nothing done.' when empty, and follows the feed while it is open", () => {
    const { box, dialog } = open([]);
    expect(dialog.querySelector(".none").textContent).toBe(BIN_NONE);
    expect(dialog.querySelector(".binned-list")).toBeNull();
    box.update(LINES);
    expect(dialog.querySelectorAll(".binned")).toHaveLength(2);
    // Someone wrote in one: it left the bin for the feed.
    box.update(LINES.slice(1));
    expect([...dialog.querySelectorAll(".binned")].map((line) => line.dataset.id)).toEqual([
      "talk:I_billing_22",
    ]);
    box.close();
    expect(doc.querySelector('[role="dialog"]')).toBeNull();
    expect(doc.querySelector(".shade")).toBeNull();
  });

  it("closes by its cross, by Escape and by the shade", () => {
    let one = open();
    one.dialog.querySelector('button[aria-label="Close"]').click();
    expect(one.closed()).toBe(1);
    one.box.close();
    one = open();
    doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
    expect(one.closed()).toBe(1);
    one.box.close();
    one = open();
    doc.querySelector(".shade").click();
    expect(one.closed()).toBe(1);
    one.box.close();
    // Closed, Escape does nothing more.
    doc.dispatchEvent(new dom.window.KeyboardEvent("keydown", { key: "Escape" }));
    expect(one.closed()).toBe(1);
  });
});
