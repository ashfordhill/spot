import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { composer, hintOf, mentionAt, noteOf, putMention, WAIT_MS } from "./view/reply.js";

/*
 * The foot of an open conversation on GitHub's page (view/reply.js, unit S29), in a document of
 * jsdom: the field and Send, Resolve only where GitHub lets me, the off field, and the list of
 * people to mention by keys and by mouse, its wait and its silence on trouble. The routes are the
 * test's own `call`; the timers are the test's. The mouse tests do the same in a real browser.
 */

const { JSDOM } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("jsdom");

let dom;
let doc;
beforeAll(() => {
  dom = new JSDOM("<!doctype html><body></body>", { url: "http://127.0.0.1:4510/" });
  doc = dom.window.document;
});
afterAll(() => dom.window.close());

/** The test's timers: `run()` runs what has fallen due. */
function timers() {
  let at = 0;
  let serial = 0;
  const due = new Map();
  return {
    setTimeout: (fn, ms = 0) => {
      due.set(++serial, { fn, at: at + ms });
      return serial;
    },
    clearTimeout: (id) => due.delete(id),
    async run(ms = 0) {
      at += ms;
      for (const [id, one] of [...due].sort((a, b) => a[1].at - b[1].at)) {
        if (one.at <= at && due.has(id)) {
          due.delete(id);
          await one.fn();
        }
      }
      // What the answers set off.
      for (let i = 0; i < 5; i++) await Promise.resolve();
    },
  };
}

const PEOPLE = [
  { login: "bob", name: "Bob", picture: "/extensions/github/made-up/bob.svg" },
  { login: "priya", name: "Priya", picture: "/extensions/github/made-up/priya.svg" },
  { login: "mo", name: "Mo", picture: null },
];

const thread = (more = {}) => ({
  id: "PR_shopweb_41_thread_1",
  kind: "thread",
  reply: { to: "thread", can: true, why: null },
  canResolve: true,
  ...more,
});
const talk = (to, more = {}) => ({
  id: `talk:${to}`,
  kind: "talk",
  reply: { to, can: true, why: null },
  canResolve: false,
  ...more,
});

/** A foot in the document, its routes answered by `answers` (path → value, or a function). */
function foot(item, answers = {}, { madeUp = false } = {}) {
  const calls = [];
  const fed = [];
  const clock = timers();
  const call = async (method, path, body) => {
    calls.push([method, path, body]);
    const key = path.split("?")[0];
    const answer = answers[key];
    if (typeof answer === "function") return answer(path, body);
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const one = composer(item, {
    call,
    login: "ash",
    madeUp,
    onFeed: (view) => fed.push(view),
    doc,
    timers: clock,
  });
  doc.body.replaceChildren(one.element);
  const field = one.element.querySelector("textarea");
  const button = (name) =>
    [...one.element.querySelectorAll("button")].find(
      (b) => (b.getAttribute("aria-label") ?? b.textContent.trim()) === name,
    );
  const list = one.element.querySelector('[role="listbox"]');
  const options = () => [...list.querySelectorAll('[role="option"]')];
  /** Types `text` at the caret, as a person does: the words, then the input event. */
  const type = (text) => {
    field.focus();
    const at = field.selectionStart;
    field.value = field.value.slice(0, at) + text + field.value.slice(field.selectionEnd);
    field.setSelectionRange(at + text.length, at + text.length);
    field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
  };
  const key = (name, more = {}) =>
    field.dispatchEvent(
      new dom.window.KeyboardEvent("keydown", {
        key: name,
        bubbles: true,
        cancelable: true,
        ...more,
      }),
    );
  return { one, field, button, list, options, type, key, calls, fed, clock };
}

describe("the words of the foot", () => {
  it("say what a reply is here: in the thread, or a new comment on the pull request or the issue", () => {
    expect(hintOf(thread())).toBe("Reply in this thread");
    expect(hintOf(talk("pr"))).toBe("Comment on this pull request");
    expect(hintOf(talk("issue"))).toBe("Comment on this issue");
    expect(noteOf(thread(), { login: "ash" })).toBe("Sent to GitHub as ash, as written.");
    expect(noteOf(talk("pr"), { login: "ash" })).toBe(
      "Sent to GitHub as ash, as a new comment on the pull request: its own comments have no threads, and only a review thread can be resolved.",
    );
    expect(noteOf(talk("issue"), { login: "ash", madeUp: true })).toContain(
      "Sent to the made-up GitHub as ash, as a new comment on the issue",
    );
  });

  it("find the @word at the caret, and put @login in its place", () => {
    expect(mentionAt("Thanks @pri", 11)).toEqual({ start: 7, query: "pri" });
    expect(mentionAt("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionAt("Thanks @pri and", 15)).toBeNull();
    expect(mentionAt("mail me@example", 15)).toBeNull();
    expect(mentionAt("`@x", 3)).toBeNull();
    expect(putMention("Thanks @pri", 7, 11, "priya")).toEqual({
      text: "Thanks @priya ",
      caret: 14,
    });
    expect(putMention("Hi @b, look", 3, 5, "bob")).toEqual({ text: "Hi @bob , look", caret: 8 });
    expect(putMention("Hi @bo there", 3, 5, "bob")).toEqual({ text: "Hi @bob there", caret: 7 });
  });
});

describe("the field and Send", () => {
  it("sends what is typed as it is; off while it is sent; then empty, the feed as the route answered", async () => {
    let finish;
    const view = { groups: [], requests: [], count: 3 };
    const f = foot(thread(), {
      reply: () =>
        new Promise((done) => {
          finish = () => done(view);
        }),
    });
    expect(f.field.getAttribute("placeholder")).toBe("Reply in this thread");
    expect(f.field.getAttribute("aria-label")).toBe("Reply in this thread");
    const send = f.button("Send");
    expect(send.disabled).toBe(true);
    f.type("**Yes**, after.\n\n- one");
    expect(send.disabled).toBe(false);
    expect(send.title).toBe("Send: posts it on GitHub as ash (Ctrl+Enter)");
    send.click();
    expect(f.calls.at(-1)).toEqual([
      "POST",
      "reply",
      { id: "PR_shopweb_41_thread_1", body: "**Yes**, after.\n\n- one" },
    ]);
    // While it is being sent, the field and its buttons are off.
    expect(f.field.disabled).toBe(true);
    expect(send.disabled).toBe(true);
    expect(f.button("Mention someone").disabled).toBe(true);
    expect(f.button("Resolve").disabled).toBe(true);
    finish();
    await f.clock.run();
    expect(f.field.value).toBe("");
    expect(f.field.disabled).toBe(false);
    expect(f.fed).toEqual([view]);
  });

  it("makes a new line with Enter and sends with Ctrl+Enter", async () => {
    const f = foot(talk("issue"), { reply: { groups: [], requests: [], count: 0 } });
    f.type("First line");
    expect(f.key("Enter")).toBe(true);
    expect(f.calls).toEqual([]);
    expect(f.key("Enter", { ctrlKey: true })).toBe(false);
    expect(f.calls.at(-1)).toEqual(["POST", "reply", { id: "talk:issue", body: "First line" }]);
  });

  it("keeps the words when GitHub refuses, and says its reason in one line", async () => {
    const f = foot(talk("pr"), {
      reply: new Error("GitHub did not take it: Resource not accessible by personal access token"),
    });
    f.type("Yes, a follow-up.");
    f.button("Send").click();
    await f.clock.run();
    expect(f.field.value).toBe("Yes, a follow-up.");
    expect(f.field.disabled).toBe(false);
    const said = f.one.element.querySelector('[role="alert"]');
    expect(said.hidden).toBe(false);
    expect(said.textContent).toBe(
      "GitHub did not take it: Resource not accessible by personal access token",
    );
    expect(f.fed).toEqual([]);
    // Typing again puts the reason away.
    f.type("!");
    expect(said.hidden).toBe(true);
  });

  it("is off where GitHub says nothing can be written, with one dim line saying why", () => {
    const why = "Locked on GitHub as resolved: it takes no new comments.";
    const f = foot(talk("issue", { reply: { to: "issue", can: false, why } }));
    expect(f.field.disabled).toBe(true);
    expect(f.button("Send").disabled).toBe(true);
    expect(f.button("Mention someone").disabled).toBe(true);
    expect(f.one.element.querySelector(".reply-note").textContent).toBe(why);
    expect(f.one.element.classList.contains("off")).toBe(true);
    f.button("Send").click();
    f.key("Enter", { ctrlKey: true });
    expect(f.calls).toEqual([]);
    const notMine = foot(
      thread({
        reply: { to: "thread", can: false, why: "GitHub does not let you reply in this thread." },
        canResolve: false,
      }),
    );
    expect(notMine.one.element.querySelector(".reply-note").textContent).toBe(
      "GitHub does not let you reply in this thread.",
    );
  });
});

describe("Resolve", () => {
  it("is there only where GitHub lets me resolve the thread, titled as what it does on GitHub", () => {
    const mine = foot(thread());
    const resolve = mine.button("Resolve");
    expect(resolve.hidden).toBe(false);
    expect(resolve.title).toBe("Resolves the thread on GitHub");
    expect(foot(thread({ canResolve: false })).button("Resolve").hidden).toBe(true);
    expect(foot(talk("pr")).button("Resolve").hidden).toBe(true);
    expect(foot(talk("issue")).button("Resolve").hidden).toBe(true);
  });

  it("sends the resolve, and gives the page the feed the route answered", async () => {
    const view = { groups: [], requests: [], count: 1 };
    const f = foot(thread(), { resolve: view });
    f.button("Resolve").click();
    expect(f.calls).toEqual([["POST", "resolve", { id: "PR_shopweb_41_thread_1" }]]);
    await f.clock.run();
    expect(f.fed).toEqual([view]);
  });

  it("says GitHub's reason when it refuses, and nothing else moves", async () => {
    const f = foot(thread(), { resolve: new Error("GitHub did not take it: no.") });
    f.button("Resolve").click();
    await f.clock.run();
    expect(f.one.element.querySelector('[role="alert"]').textContent).toBe(
      "GitHub did not take it: no.",
    );
    expect(f.fed).toEqual([]);
  });
});

describe("the list of people to mention", () => {
  it("waits a moment after the last key, then asks once, for what was typed", async () => {
    const f = foot(thread(), { mentionable: PEOPLE });
    f.type("Thanks @");
    f.type("p");
    f.type("r");
    expect(f.calls).toEqual([]);
    await f.clock.run(WAIT_MS - 1);
    expect(f.calls).toEqual([]);
    await f.clock.run(1);
    expect(f.calls).toEqual([["GET", "mentionable?id=PR_shopweb_41_thread_1&q=pr", undefined]]);
    expect(f.list.hidden).toBe(false);
    const shown = f
      .options()
      .map((o) => [
        o.querySelector(".login").textContent,
        o.querySelector(".name").textContent,
        o.querySelector(".face").tagName,
      ]);
    expect(shown).toEqual([
      ["bob", "Bob", "IMG"],
      ["priya", "Priya", "IMG"],
      ["mo", "Mo", "SPAN"],
    ]);
    expect(f.field.getAttribute("aria-controls")).toBe(f.list.id);
  });

  it("is picked by the arrow keys and Enter, which writes @login and does not send", async () => {
    const f = foot(thread(), { mentionable: PEOPLE, reply: {} });
    f.type("cc @");
    await f.clock.run(WAIT_MS);
    expect(f.options()[0].getAttribute("aria-selected")).toBe("true");
    f.key("ArrowDown");
    expect(f.options()[1].getAttribute("aria-selected")).toBe("true");
    expect(f.field.getAttribute("aria-activedescendant")).toBe(f.options()[1].id);
    f.key("ArrowUp");
    f.key("ArrowUp");
    expect(f.options()[2].getAttribute("aria-selected")).toBe("true");
    f.key("ArrowDown");
    f.key("ArrowDown");
    expect(f.key("Enter")).toBe(false);
    expect(f.field.value).toBe("cc @priya ");
    expect(f.field.selectionStart).toBe(10);
    expect(f.list.hidden).toBe(true);
    expect(f.calls.filter(([, path]) => path === "reply")).toEqual([]);
  });

  it("is picked by mouse alone: the @ button opens it, a press on a name writes it", async () => {
    const f = foot(talk("issue"), { mentionable: PEOPLE });
    f.type("Over to");
    f.button("Mention someone").click();
    expect(f.field.value).toBe("Over to @");
    await f.clock.run(WAIT_MS);
    expect(f.calls.at(-1)).toEqual(["GET", "mentionable?id=talk%3Aissue&q=", undefined]);
    const priya = f.options()[1];
    // Pressed, the name keeps the field's caret: its mousedown is not the page's.
    const down = new dom.window.MouseEvent("mousedown", { bubbles: true, cancelable: true });
    expect(priya.dispatchEvent(down)).toBe(false);
    priya.click();
    expect(f.field.value).toBe("Over to @priya ");
    expect(f.list.hidden).toBe(true);
  });

  it("closes with Escape, and when the @word is left", async () => {
    const f = foot(thread(), { mentionable: PEOPLE });
    f.type("@b");
    await f.clock.run(WAIT_MS);
    expect(f.list.hidden).toBe(false);
    expect(f.key("Escape")).toBe(false);
    expect(f.list.hidden).toBe(true);
    expect(f.field.value).toBe("@b");
    f.type("o");
    await f.clock.run(WAIT_MS);
    expect(f.list.hidden).toBe(false);
    f.type(" ");
    expect(f.list.hidden).toBe(true);
  });

  it("shows nothing, never an error, when GitHub does not answer or nobody is found", async () => {
    const f = foot(thread(), { mentionable: new Error("GitHub did not answer.") });
    f.type("@pr");
    await f.clock.run(WAIT_MS);
    expect(f.list.hidden).toBe(true);
    expect(f.options()).toEqual([]);
    expect(f.one.element.querySelector('[role="alert"]').hidden).toBe(true);
    const none = foot(thread(), { mentionable: [] });
    none.type("@zz");
    await none.clock.run(WAIT_MS);
    expect(none.list.hidden).toBe(true);
    // Enter with nothing shown is a new line, not a pick.
    expect(none.key("Enter")).toBe(true);
  });

  it("counts only the last question's answer", async () => {
    let answer = 0;
    const f = foot(thread(), {
      mentionable: async () => (++answer === 1 ? [PEOPLE[0]] : [PEOPLE[2]]),
    });
    f.type("@b");
    await f.clock.run(WAIT_MS);
    f.type("x");
    f.key("Backspace");
    f.field.value = "@m";
    f.field.setSelectionRange(2, 2);
    f.field.dispatchEvent(new dom.window.Event("input", { bubbles: true }));
    await f.clock.run(WAIT_MS);
    expect(f.options().map((o) => o.querySelector(".login").textContent)).toEqual(["mo"]);
  });
});
