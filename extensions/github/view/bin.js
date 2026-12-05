import { dayAndTime } from "./clock.js";

/*
 * GitHub's bin (unit S37; the owner: "'done' on a comment can go in the trash for the GitHub
 * Extension, no restoration though"). "Done" on a conversation puts it away here; nothing changes
 * on GitHub. What was put away is in the bin, as the feed's `bin` gives it: newest done first.
 *
 * The bin's button stands in the page's head, before Refresh: the same as the bin on In's and Out's
 * bars (the bin's icon, a small quiet count while it holds anything), its title and label "The
 * bin: 3 conversations done". It opens the box "Done", drawn as Spot's other bin box (BinBox in
 * the web app; its look is copied in github.css, from the tokens, as the rest of the page is): a
 * line for each conversation, its mark (pull request or issue), its title, the repository and
 * number (a review thread's file too), and when it was put away; "Nothing done." when empty; a
 * cross, Escape or the shade close it.
 *
 * A line is a line to read: it is not pressed and has no Restore. This is the one bin in Spot that
 * does not give back, by the owner's word: a conversation leaves it when someone writes in it again
 * (it is then in the feed, new) or when it is older than the feed reaches (two weeks).
 *
 * It knows the page only through what it is given: the document, and how to draw a mark, an icon
 * and how long ago. A time of day is clock.js's (unit S38): "Done 12/05 11:42".
 */

/** "The bin: 3 conversations done", "The bin: 1 conversation done", "The bin: nothing done". */
export function binWords(count) {
  if (count === 0) return "The bin: nothing done";
  return `The bin: ${count} ${count === 1 ? "conversation" : "conversations"} done`;
}

/** The box's name, and what it says when empty. */
export const BIN_NAME = "Done";
export const BIN_NONE = "Nothing done.";

/** An element of `doc`: `attrs` are attributes, but `text` (its words) and `on` (its press). */
function maker(doc) {
  return function el(tag, attrs = {}, ...children) {
    const node = doc.createElement(tag);
    for (const [name, value] of Object.entries(attrs)) {
      if (value === undefined || value === null || value === false) continue;
      if (name === "text") node.textContent = value;
      else if (name === "on") node.addEventListener("click", value);
      else node.setAttribute(name, value === true ? "" : String(value));
    }
    for (const child of children) if (child !== null && child !== undefined) node.append(child);
    return node;
  };
}

/**
 * The bin's button: the bin's icon (`icon("trash")`), and the count while it holds anything.
 * `onOpen` opens the box. It is made once and kept, so the focus stays on it while the page is
 * drawn again; `countBin` gives it its count.
 */
export function binButton({ count = 0, onOpen, icon, doc = document }) {
  const el = maker(doc);
  const button = el(
    "button",
    { type: "button", class: "bin", on: () => onOpen() },
    icon("trash"),
    el("span", { class: "count", "aria-hidden": "true" }),
  );
  countBin(button, count);
  return button;
}

/** The count on the bin's button, and its title and label; no count when it is empty. */
export function countBin(button, count) {
  const said = binWords(count);
  button.title = said;
  button.setAttribute("aria-label", said);
  const shown = button.querySelector(".count");
  shown.textContent = String(count);
  shown.hidden = count === 0;
}

/**
 * One line of the box: the mark, the title, "shop-web#41 · cache.ts" and when it was put away
 * (`ago`, its day and time in the title: "Done 12/05 11:42"). Nothing on it is pressed.
 */
function lineOf(el, line, { mark, ago }) {
  const where = line.file ? `${line.ref} · ${line.file.split("/").at(-1)}` : line.ref;
  return el(
    "li",
    { class: "binned", "data-id": line.id, "aria-label": line.title },
    mark(line.type, line.state),
    el("span", { class: "binned-title", title: line.title, text: line.title }),
    el("span", {
      class: "ref",
      title: line.file ? `${line.full}#${line.number}, a review thread on ${line.file}` : undefined,
      text: where,
    }),
    line.doneAt
      ? el("time", {
          datetime: line.doneAt,
          title: `Done ${dayAndTime(line.doneAt)}`,
          text: ago(line.doneAt),
        })
      : el("span", { class: "no-time" }),
  );
}

/**
 * The box "Done" over the page, with its shade, put at the end of `doc.body`. Returns `{ update,
 * close }`: `update(lines)` draws the lines again (the feed changed while it is open); `close()`
 * takes it away. `onClose` is called when the cross, Escape or the shade closes it.
 */
export function binBox({ lines, onClose, mark, icon, ago, doc = document }) {
  const el = maker(doc);
  const shade = el("div", { class: "shade", on: () => onClose() });
  const middle = el("div", { class: "middle" });
  const close = el(
    "button",
    {
      type: "button",
      class: "sq small",
      title: "Close",
      "aria-label": "Close",
      on: () => onClose(),
    },
    icon("x"),
  );
  const box = el(
    "div",
    { class: "box bin-box", role: "dialog", "aria-modal": "true", "aria-label": BIN_NAME },
    el("div", { class: "top" }, el("h2", { text: BIN_NAME }), close),
    middle,
  );
  const draw = (now) => {
    middle.replaceChildren(
      now.length === 0
        ? el("p", { class: "none", text: BIN_NONE })
        : el(
            "ul",
            { class: "binned-list", "aria-label": BIN_NAME },
            ...now.map((line) => lineOf(el, line, { mark, ago })),
          ),
    );
  };
  const onKey = (event) => {
    if (event.key !== "Escape") return;
    event.preventDefault();
    onClose();
  };
  draw(lines);
  doc.body.append(shade, box);
  doc.addEventListener("keydown", onKey);
  close.focus({ preventScroll: true });
  return {
    update: draw,
    close() {
      doc.removeEventListener("keydown", onKey);
      shade.remove();
      box.remove();
    },
  };
}
