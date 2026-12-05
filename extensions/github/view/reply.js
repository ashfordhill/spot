/*
 * The foot of an open conversation on GitHub's page (unit S29): a field to write in, the list of
 * people who can be named with @, Send, and Resolve where GitHub lets me resolve the thread.
 *
 *   a review thread          "Reply in this thread": a reply, in the thread, on GitHub
 *   a pull request's or an   "Comment on this pull request" (or "issue"): their own comments have
 *   issue's own comments     no threads, so what is written is a new comment
 *
 * What is typed is sent as it is (GitHub's own markup; no preview). Enter makes a new line; Send,
 * or Ctrl+Enter (⌘+Enter), sends. While it is being sent the field and its buttons are off; sent,
 * the field is emptied and the comment GitHub made shows in the conversation; refused, the words
 * stay and GitHub's reason shows in one line. Where GitHub says nothing can be written (a locked
 * conversation, a thread I may not reply in) the field is off and one dim line says why.
 *
 * "@" typed in the field, or the small "@" button beside it, opens a list under the caret of the
 * people who can be named in the repository, narrowed as more is typed; picked by mouse, or by the
 * arrow keys and Enter (or Tab), it writes "@login ". Escape closes it. The list asks a moment
 * after the last key, and shows nothing rather than an error when GitHub does not answer.
 *
 * It is made once for each conversation and kept while the page is drawn again, so what is typed
 * stays. It knows the page only through what it is given: `call(method, path, body)` for the
 * extension's routes, the document, and the timers (the tests give their own).
 */

/** How long the list waits after the last key before it asks. */
export const WAIT_MS = 250;
/** People in the list, at most (GitHub's `first: 8`). */
export const LIST_MAX = 8;

const SVG = "http://www.w3.org/2000/svg";
const PATHS = {
  check: ["M5 12l5 5l10 -10"],
  resolve: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", "M9 12l2 2l4 -4"],
  send: [
    "M10 14l11 -11",
    "M21 3l-6.5 18a.55 .55 0 0 1 -1 0l-3.5 -7l-7 -3.5a.55 .55 0 0 1 0 -1l18 -6.5",
  ],
};

/** The @word the caret stands at the end of: `{ start, query }`, or null. */
export function mentionAt(text, caret) {
  const before = String(text).slice(0, caret);
  const match = /(?:^|[^\w`@/.-])@([A-Za-z0-9-]{0,39})$/.exec(before);
  if (!match) return null;
  return { start: caret - match[1].length - 1, query: match[1] };
}

/** `@login ` in place of the @word from `start` to `caret`: the text, and where the caret goes. */
export function putMention(text, start, caret, login) {
  const after = String(text)
    .slice(caret)
    .replace(/^[A-Za-z0-9-]*/, "");
  const word = `@${login}${after.startsWith(" ") ? "" : " "}`;
  const next = `${String(text).slice(0, start)}${word}${after}`;
  return { text: next, caret: start + word.length };
}

/** The hint of the field, by what a reply is here. */
export function hintOf(item) {
  if (item.reply.to === "thread") return "Reply in this thread";
  return item.reply.to === "issue" ? "Comment on this issue" : "Comment on this pull request";
}

/** The dim line under the field: where it goes, and what GitHub can and cannot do here. */
export function noteOf(item, { login, madeUp = false }) {
  if (!item.reply.can) return item.reply.why;
  const where = madeUp ? "the made-up GitHub" : "GitHub";
  if (item.reply.to === "thread") return `Sent to ${where} as ${login}, as written.`;
  const what = item.reply.to === "issue" ? "issue" : "pull request";
  return `Sent to ${where} as ${login}, as a new comment on the ${what}: its own comments have no threads, and only a review thread can be resolved.`;
}

let serial = 0;

/**
 * The foot of one conversation. `item`: the feed's item; `call`: the routes; `login`: who writes;
 * `madeUp`: the demo's made-up GitHub; `onFeed(view)`: the feed as the route answered it.
 */
export function composer(
  item,
  {
    call,
    login,
    madeUp = false,
    onFeed = () => {},
    doc = document,
    wait = WAIT_MS,
    timers = globalThis,
  },
) {
  const id = ++serial;
  const el = (tag, attrs = {}, ...children) => {
    const node = doc.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (name === "text") node.textContent = value;
      else node.setAttribute(name, value === true ? "" : String(value));
    }
    for (const child of children) if (child) node.append(child);
    return node;
  };
  const icon = (name) => {
    const svg = doc.createElementNS(SVG, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("class", "i");
    svg.setAttribute("aria-hidden", "true");
    for (const d of PATHS[name]) {
      const path = doc.createElementNS(SVG, "path");
      path.setAttribute("d", d);
      svg.append(path);
    }
    return svg;
  };

  let current = item;
  let busy = false;
  /** The list: open while there is an @word at the caret; its people; the one marked. */
  const list = { at: null, people: [], active: 0, timer: null, asked: 0 };

  const hint = hintOf(item);
  const listId = `mentions-${id}`;
  const field = el("textarea", {
    class: "field reply-field",
    rows: "3",
    placeholder: hint,
    "aria-label": hint,
    "aria-autocomplete": "list",
    "aria-controls": listId,
    autocomplete: "off",
    spellcheck: "true",
  });
  const people = el("ul", {
    class: "mentions",
    id: listId,
    role: "listbox",
    "aria-label": "People to mention",
    hidden: true,
  });
  const at = el(
    "button",
    {
      type: "button",
      class: "sq at",
      title: "Mention someone: opens the list of people who can be named here",
      "aria-label": "Mention someone",
    },
    el("span", { "aria-hidden": "true", text: "@" }),
  );
  const resolve = el(
    "button",
    {
      type: "button",
      class: "quiet resolve",
      title: "Resolves the thread on GitHub",
    },
    icon("resolve"),
    el("span", { text: "Resolve" }),
  );
  const send = el(
    "button",
    {
      type: "button",
      class: "go send",
      title: `Send: posts it on ${madeUp ? "the made-up GitHub" : "GitHub"} as ${login} (Ctrl+Enter)`,
    },
    el("span", { text: "Send" }),
  );
  const note = el("p", { class: "dim reply-note" });
  const said = el("p", { class: "said reply-said", role: "alert", hidden: true });
  const root = el(
    "div",
    { class: "reply", role: "group", "aria-label": hint },
    el("div", { class: "reply-box" }, field, people),
    el("div", { class: "reply-row" }, at, note, resolve, send),
    said,
  );

  // ── drawing ─────────────────────────────────────────────────────────────────

  function draw() {
    const can = current.reply.can;
    field.disabled = busy || !can;
    at.disabled = busy || !can;
    send.disabled = busy || !can || field.value.trim() === "";
    resolve.hidden = !current.canResolve;
    resolve.disabled = busy;
    note.textContent = noteOf(current, { login, madeUp });
    root.classList.toggle("off", !can);
    root.classList.toggle("busy", busy);
  }

  function say(words) {
    said.hidden = !words;
    said.textContent = words ?? "";
  }

  // ── the list of people ──────────────────────────────────────────────────────

  function close() {
    if (list.timer) timers.clearTimeout(list.timer);
    list.timer = null;
    list.at = null;
    list.people = [];
    list.asked += 1;
    people.hidden = true;
    people.replaceChildren();
    field.removeAttribute("aria-activedescendant");
  }

  /** Under the caret: the field's words up to it, set out in a copy, measured. */
  function caretPoint() {
    const view = doc.defaultView;
    const style = view.getComputedStyle(field);
    const copy = doc.createElement("div");
    for (const name of [
      "boxSizing",
      "width",
      "paddingTop",
      "paddingRight",
      "paddingBottom",
      "paddingLeft",
      "borderTopWidth",
      "borderRightWidth",
      "borderBottomWidth",
      "borderLeftWidth",
      "borderStyle",
      "fontFamily",
      "fontSize",
      "fontWeight",
      "fontStyle",
      "letterSpacing",
      "lineHeight",
      "wordSpacing",
      "tabSize",
    ]) {
      copy.style[name] = style[name];
    }
    Object.assign(copy.style, {
      position: "absolute",
      visibility: "hidden",
      top: "0",
      left: "-9999px",
      whiteSpace: "pre-wrap",
      overflowWrap: "break-word",
    });
    const caret = field.selectionStart ?? field.value.length;
    copy.textContent = field.value.slice(0, caret);
    const mark = doc.createElement("span");
    mark.textContent = "​";
    copy.append(mark);
    doc.body.append(copy);
    const box = field.getBoundingClientRect();
    const line = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.45;
    const point = {
      left: box.left + mark.offsetLeft - field.scrollLeft,
      top: box.top + mark.offsetTop - field.scrollTop,
      line,
    };
    copy.remove();
    return point;
  }

  /** The list under the caret, inside the window; above it when there is no room below. */
  function place() {
    const view = doc.defaultView;
    const point = caretPoint();
    const width = Math.min(280, view.innerWidth - 16);
    const left = Math.max(8, Math.min(point.left - 8, view.innerWidth - width - 8));
    people.style.width = `${width}px`;
    people.style.left = `${left}px`;
    const height = people.offsetHeight || 0;
    const below = point.top + point.line + 4;
    const above = point.top - height - 4;
    people.style.top = `${below + height > view.innerHeight - 8 && above > 8 ? above : below}px`;
  }

  function mark(index) {
    list.active = index;
    const options = [...people.children];
    options.forEach((option, i) => {
      option.setAttribute("aria-selected", i === index ? "true" : "false");
    });
    const chosen = options[index];
    if (chosen) {
      field.setAttribute("aria-activedescendant", chosen.id);
      chosen.scrollIntoView?.({ block: "nearest" });
    }
  }

  function face(person) {
    if (person.picture) {
      return el("img", { class: "face tiny", src: person.picture, alt: "" });
    }
    return el("span", {
      class: "face tiny letter",
      "aria-hidden": "true",
      text: person.login.slice(0, 1).toUpperCase(),
    });
  }

  function showList() {
    people.replaceChildren(
      ...list.people.map((person, i) => {
        const option = el(
          "li",
          {
            class: "mention",
            id: `${listId}-${i}`,
            role: "option",
            "aria-selected": "false",
            title: `@${person.login}${person.name ? ` (${person.name})` : ""}`,
          },
          face(person),
          el("span", { class: "login", text: person.login }),
          person.name ? el("span", { class: "name", text: person.name }) : null,
        );
        // The field keeps the caret while a name is pressed.
        option.addEventListener("mousedown", (event) => event.preventDefault());
        option.addEventListener("click", () => pick(person));
        return option;
      }),
    );
    // Nothing found, or GitHub did not answer: nothing shows.
    people.hidden = list.people.length === 0;
    if (list.people.length > 0) {
      mark(Math.min(list.active, list.people.length - 1));
      place();
    }
  }

  /** Asks for the people a moment after the last key; only the last question's answer counts. */
  function ask(query) {
    if (list.timer) timers.clearTimeout(list.timer);
    const asked = ++list.asked;
    list.timer = timers.setTimeout(async () => {
      list.timer = null;
      let found = [];
      try {
        const answer = await call(
          "GET",
          `mentionable?id=${encodeURIComponent(current.id)}&q=${encodeURIComponent(query)}`,
        );
        found = Array.isArray(answer) ? answer.slice(0, LIST_MAX) : [];
      } catch {
        found = [];
      }
      if (asked !== list.asked || list.at === null) return;
      list.people = found;
      list.active = 0;
      showList();
    }, wait);
  }

  /** After a key or a press: the list follows the @word at the caret. */
  function follow() {
    const word = mentionAt(field.value, field.selectionStart ?? field.value.length);
    if (!word || !current.reply.can) {
      if (list.at !== null) close();
      return;
    }
    const same = list.at && list.at.start === word.start && list.at.query === word.query;
    list.at = word;
    if (!same) ask(word.query);
  }

  function pick(person) {
    if (!list.at) return;
    const caret = field.selectionStart ?? field.value.length;
    const next = putMention(field.value, list.at.start, caret, person.login);
    field.value = next.text;
    field.focus();
    field.setSelectionRange(next.caret, next.caret);
    close();
    draw();
  }

  // ── sending ─────────────────────────────────────────────────────────────────

  async function work(path, body, after) {
    busy = true;
    close();
    say(null);
    draw();
    try {
      const view = await call("POST", path, body);
      after();
      if (view) onFeed(view);
    } catch (error) {
      say(String(error?.message ?? error).split("\n")[0]);
    } finally {
      busy = false;
      draw();
    }
  }

  function sendNow() {
    const body = field.value;
    if (busy || !current.reply.can || body.trim() === "") return;
    void work("reply", { id: current.id, body }, () => {
      field.value = "";
    });
  }

  // ── what is pressed and typed ───────────────────────────────────────────────

  field.addEventListener("input", () => {
    say(null);
    draw();
    follow();
  });
  field.addEventListener("click", follow);
  field.addEventListener("keydown", (event) => {
    const open = list.at !== null && list.people.length > 0 && !people.hidden;
    if (open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      mark((list.active + step + list.people.length) % list.people.length);
      return;
    }
    if (open && (event.key === "Enter" || event.key === "Tab") && !event.shiftKey) {
      event.preventDefault();
      pick(list.people[list.active]);
      return;
    }
    if (event.key === "Escape" && list.at !== null) {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      sendNow();
      return;
    }
    if (
      event.key === "ArrowLeft" ||
      event.key === "ArrowRight" ||
      event.key === "Home" ||
      event.key === "End"
    ) {
      timers.setTimeout(follow, 0);
    }
  });
  field.addEventListener("blur", () => {
    // Drawn again, the page gives the field its focus back at once; only a real leaving closes.
    timers.setTimeout(() => {
      if (doc.activeElement !== field) close();
    }, 0);
  });

  at.addEventListener("click", () => {
    if (busy || !current.reply.can) return;
    const caret = field.selectionStart ?? field.value.length;
    const before = field.value.slice(0, caret);
    const space = before === "" || /\s$/.test(before) ? "" : " ";
    field.value = `${before}${space}@${field.value.slice(caret)}`;
    field.focus();
    const next = caret + space.length + 1;
    field.setSelectionRange(next, next);
    say(null);
    draw();
    follow();
  });
  send.addEventListener("click", sendNow);
  resolve.addEventListener("click", () => {
    if (busy || !current.canResolve) return;
    void work("resolve", { id: current.id }, () => {});
  });

  draw();

  return {
    element: root,
    field,
    /** The feed drew the item again: what can be done may have changed. */
    update(next) {
      current = next;
      draw();
    },
    /** The window scrolled or changed size: an open list goes with the caret. */
    reposition() {
      if (!people.hidden) place();
    },
    close,
  };
}
