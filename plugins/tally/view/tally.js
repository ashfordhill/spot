import { spot } from "/spot-client.js";

/*
 * Tally's view: one sticker card for each person, with their face, how many tasks they sent me
 * and what my runs for them cost. It reads /plugins/tally/api/totals (the route its main half
 * adds) when it opens, and again whenever a task, a run or a person changes.
 */

const grid = document.querySelector(".grid");
const SVG = "http://www.w3.org/2000/svg";

/* Tabler's edit and coin icons, as the screens draw them. */
const icons = {
  edit: [
    "M7 7h-1a2 2 0 0 0 -2 2v9a2 2 0 0 0 2 2h9a2 2 0 0 0 2 -2v-1",
    "M20.385 6.585a2.1 2.1 0 0 0 -2.97 -2.97l-8.415 8.385v3h3l8.385 -8.415",
    "M16 5l3 3",
  ],
  coin: [
    "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0",
    "M14.8 9a2 2 0 0 0 -1.8 -1h-2a2 2 0 1 0 0 4h2a2 2 0 1 1 0 4h-2a2 2 0 0 1 -1.8 -1",
    "M12 7v10",
  ],
};

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function icon(name) {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "i");
  svg.setAttribute("aria-hidden", "true");
  for (const d of icons[name]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** A person's face: their drawing in a circle of their colour. */
function face(avatar) {
  const circle = el("span", "face");
  circle.style.background = `var(--${avatar.colour})`;
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 40 40");
  svg.setAttribute("aria-hidden", "true");
  // spot.face draws from the seed: numbers and fixed words, nothing the person wrote.
  svg.innerHTML = spot.face(avatar);
  circle.append(svg);
  return circle;
}

function chip(name, text, label, tone) {
  const node = el("span", tone ? `chip ${tone}` : "chip");
  node.setAttribute("role", "img");
  node.setAttribute("title", label);
  node.setAttribute("aria-label", label);
  node.append(icon(name), el("span", "", text));
  return node;
}

const dollars = (usd) => `$${usd.toFixed(2)}`;

function card({ person, tasks, costUsd }) {
  const node = el("article", "tally sticker");
  node.setAttribute("aria-label", person.name);
  const counts = el("div", "counts");
  counts.append(
    chip("edit", String(tasks), `${tasks} ${tasks === 1 ? "task" : "tasks"} sent to me`),
    chip("coin", dollars(costUsd), `${dollars(costUsd)} for my runs`, "mint"),
  );
  const side = el("div", "side");
  side.append(el("span", "name", person.name), counts);
  node.append(face(person.avatar), side);
  return node;
}

/** Nobody yet: the outline of a card, as Spot's empty screens have. */
function empty() {
  const node = el("div", "tally empty");
  node.setAttribute("role", "img");
  node.setAttribute("aria-label", "Nobody yet");
  return node;
}

let reading = false;
let again = false;

async function show() {
  if (reading) {
    again = true;
    return;
  }
  reading = true;
  try {
    const rows = await spot.get("/plugins/tally/api/totals");
    grid.replaceChildren(...(rows.length > 0 ? rows.map(card) : [empty()]));
  } catch (error) {
    grid.replaceChildren(el("p", "slip bad", error.message));
  } finally {
    reading = false;
    if (again) {
      again = false;
      void show();
    }
  }
}

for (const event of ["task", "run", "state"]) spot.on(event, () => void show());
void show();
