/*
 * /spot-client.js: the desk API for an extension's page (design section 9, docs/extensions.md).
 * The desk serves this file as it is. In the page:
 *
 *   import { spot } from "/spot-client.js";
 *   const state = await spot.get("/api/state");
 *   const stop = spot.on("task", (task) => …);
 *   spot.on("tally:totals", (rows) => …);
 *
 * get, post, patch and del answer the desk's JSON (nothing for 204) and throw an Error with the
 * desk's message and `status` when it refuses. `on` follows the desk's event stream and returns a
 * function that stops it; an event named `<extension id>:<name>` is one the extension's main sent
 * with `spot.emit(name, data)`, and only that extension's own page (served under
 * `/extensions/<id>/`) hears it. `tokens` is the address of Spot's tokens stylesheet.
 * `face(avatar)` draws a person's face as the screens do: the inside of a 40×40 <svg>; a robot
 * ninja for an avatar of the kind "robot".
 *
 * Importing it puts the person's theme on the page (`<html data-theme>`, which the tokens read)
 * and keeps it there when the person changes it: the screens remember it in localStorage
 * `spot.theme`, which this page shares; anything but "light" is dark.
 */

const desk = (path) => new URL(path, import.meta.url);

// ── the theme ────────────────────────────────────────────────────────────────

function chosenTheme() {
  try {
    return globalThis.localStorage?.getItem("spot.theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

function showTheme() {
  const root = globalThis.document?.documentElement;
  const theme = chosenTheme();
  if (root && root.dataset.theme !== theme) root.dataset.theme = theme;
}

if (globalThis.document && globalThis.addEventListener) {
  showTheme();
  globalThis.addEventListener("storage", (event) => {
    if (event.key === "spot.theme" || event.key === null) showTheme();
  });
}

async function call(method, path, body) {
  const res = await fetch(desk(path), {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    let message = `The desk answered ${res.status}.`;
    try {
      const answer = await res.json();
      if (typeof answer.error === "string") message = answer.error;
    } catch {
      // Not JSON: keep the status.
    }
    throw Object.assign(new Error(message), { status: res.status });
  }
  if (res.status === 204) return undefined;
  const type = res.headers.get("content-type") ?? "";
  return type.includes("json") ? res.json() : res.blob();
}

/**
 * The page's event streams: the desk's, and its own extension's (unit S27), each opened with its
 * first listener and closed with its last.
 */
const streams = new Map();

/** The extension whose page this is: `/extensions/<id>/…`; null on any other page. */
function ownId() {
  const path = globalThis.location?.pathname ?? "";
  return /^\/extensions\/([a-z0-9-]+)\//.exec(path)?.[1] ?? null;
}

/** Where an event is heard: the desk's stream, or the extension's own. */
function streamOf(event) {
  const at = event.indexOf(":");
  if (at < 0) return "/api/events";
  const id = event.slice(0, at);
  if (id !== ownId()) {
    throw new Error(`Only ${id}'s own page hears its events (${event}).`);
  }
  return `/extensions/${id}/events`;
}

function on(event, fn) {
  const path = streamOf(event);
  let open = streams.get(path);
  if (!open) {
    open = { source: new EventSource(desk(path)), listeners: new Map() };
    streams.set(path, open);
  }
  const { source, listeners } = open;
  if (!listeners.has(event)) {
    const fns = new Set();
    listeners.set(event, fns);
    source.addEventListener(event, (message) => {
      const data = JSON.parse(message.data);
      for (const one of fns) one(data);
    });
  }
  listeners.get(event).add(fn);
  return () => {
    listeners.get(event)?.delete(fn);
    if ([...listeners.values()].every((fns) => fns.size === 0) && streams.get(path) === open) {
      source.close();
      streams.delete(path);
    }
  };
}

// ── faces: the same drawing as avatarSvg in @spot/core (a test keeps the two the same) ──────

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Skin tones, lightest first: the skin, the shade under the chin, the mouth. */
const skins = [
  ["#f7dbc8", "#e9c1a8", "#b9545a"],
  ["#efc69e", "#ddac80", "#b04d50"],
  ["#d9a068", "#c68a52", "#9c3c3c"],
  ["#b87a4b", "#a1653a", "#6e2a24"],
  ["#8b5633", "#744528", "#3d1c15"],
  ["#6a442b", "#573722", "#2a1410"],
];

/** Hair colours: the hair, and the brows (a little darker, so they show on any skin). */
const hairColours = [
  ["#26201e", "#26201e"],
  ["#4d3122", "#3b2418"],
  ["#7c512c", "#5a3a1f"],
  ["#a5462c", "#7a3221"],
  ["#e3bc5f", "#9c7832"],
  ["#bdb8b2", "#7e7973"],
];

const shirts = ["#3b5bdb", "#0b7285", "#862e9c", "#c2255c", "#343a40", "#2b8a3e"];

const hairs = ["bald", "shaved", "short", "fringe", "side", "long", "curly", "bun", "afro"];

const mouths = ["smile", "grin", "small", "flat"];

const pick = (list, random) => list[Math.floor(random() * list.length)] ?? list[0];
const index = (length, random) => Math.floor(random() * length);

/** Each part of the face, chosen from the seed (`mulberry32(fnv1a(seed))`), in this order. */
function faceParts(seed) {
  const random = mulberry32(fnv1a(seed));
  return {
    skin: index(skins.length, random),
    hair: pick(hairs, random),
    hairColour: index(hairColours.length, random),
    shirt: index(shirts.length, random),
    mouth: pick(mouths, random),
    glasses: random() < 0.25,
    beard: random() < 0.25,
    earrings: random() < 0.25,
  };
}

const EYE = "#231b22";
const GOLD = "#f2c14e";

const path = (d, fill) => `<path d="${d}" fill="${fill}"/>`;
const circle = (cx, cy, r, fill) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}"/>`;

/** Hair that falls behind the head and shoulders. */
const hairBehind = {
  long: "M10.2 31.5C9.4 22 9.2 6.8 20 6.8S30.6 22 29.8 31.5Z",
  bun: "M20 2.4a3.8 3.8 0 1 0 0.01 0Z",
  afro: "M20 3.2a11.4 11.4 0 1 0 0.01 0Z",
};

/** Hair on top of the head, over the forehead. */
const hairFront = {
  bald: [],
  shaved: [
    "M12.6 17C12.5 11.5 15.7 8.5 20 8.5S27.5 11.5 27.4 17C26.6 13.7 24.2 11.8 20 11.8S13.4 13.7 12.6 17Z",
  ],
  short: [
    "M12.2 19C11.4 10.2 15.2 6.8 20 6.8S28.6 10.2 27.8 19H27.2C27 15.4 26.1 13.4 24.7 12.3C22 13.6 17.5 13.4 15 12.1C13.7 13.4 13 15.5 12.8 19Z",
  ],
  fringe: [
    "M12 20.5C11.2 10 15 6.6 20 6.6S28.8 10 28 20.5H27.2C27.2 17.4 26.8 15.2 26 13.9H14C13.2 15.2 12.8 17.4 12.8 20.5Z",
  ],
  side: [
    "M12.3 18.8C11.4 9.8 15.6 6.2 21 6.4C26.4 6.6 28.9 10.6 27.7 18.8C27.2 15.2 26.4 13.2 25 12.3C21.4 12.6 17 11.6 14.6 10.2C13.4 12.2 12.7 15 12.3 18.8Z",
  ],
  long: [
    "M12.4 21C11.8 10.6 15.2 7 20 7S28.2 10.6 27.6 21C27 15.2 24.4 11.8 20 10.9C15.6 11.8 13 15.2 12.4 21Z",
  ],
  curly: [
    "M12.4 17C12.2 11 15.4 8.4 20 8.4S27.8 11 27.6 17C26.4 13.6 24 12.4 20 12.6S13.6 13.6 12.4 17Z",
    "M12.6 13.4a3 3 0 1 0 0.01 0ZM13.1 9a3.1 3.1 0 1 0 0.01 0ZM15.6 5.7a3.2 3.2 0 1 0 0.01 0ZM19.8 4.2a3.3 3.3 0 1 0 0.01 0ZM24 5.2a3.2 3.2 0 1 0 0.01 0ZM26.8 8.5a3.1 3.1 0 1 0 0.01 0ZM27.4 12.9a3 3 0 1 0 0.01 0Z",
  ],
  bun: [
    "M12.5 17.4C12.2 11 15.6 7.8 20 7.8S27.8 11 27.5 17.4C26.6 13.6 24 11.8 20 11.8S13.4 13.6 12.5 17.4Z",
  ],
  afro: [
    "M12.5 17.4C12.4 11.6 15.4 8.2 20 8.2S27.6 11.6 27.5 17.4C26.2 14.6 23.8 13.2 20 13.2S13.8 14.6 12.5 17.4Z",
  ],
};

const mouthOf = {
  smile: "M17.3 21.9H22.7C22.5 24.4 21.4 25.3 20 25.3S17.5 24.4 17.3 21.9Z",
  grin: "M17.6 22.3C19.2 23.5 20.8 23.5 22.4 22.3C22.2 23.9 21.2 24.6 20 24.6S17.8 23.9 17.6 22.3Z",
  small: "M20 21.9a1.3 1.1 0 1 0 0.01 0Z",
  flat: "M18.1 22.6H21.9a0.6 0.6 0 0 1 0 1.2H18.1a0.6 0.6 0 0 1 0-1.2Z",
};

const BEARD =
  "M12.7 18.4C12.8 25.8 16 29 20 29S27.2 25.8 27.3 18.4C26.5 21.4 25.3 23.3 23.6 24C22.2 22.6 21.1 22.3 20 22.3S17.8 22.6 16.4 24C14.7 23.3 13.5 21.4 12.7 18.4Z";
const GLASSES =
  "M14.15 18.2a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0ZM14.95 18.2a1.95 1.95 0 1 0 3.9 0a1.95 1.95 0 1 0-3.9 0ZM20.35 18.2a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0ZM21.15 18.2a1.95 1.95 0 1 0 3.9 0a1.95 1.95 0 1 0-3.9 0ZM19.5 17.7H20.5V18.6H19.5Z";

// ── the robot ninja (unit S38) ──

/** The eyes' glow on the black mask: the tokens' orange and three of their pastels. */
const robotEyes = ["#ff9a1f", "#93dde4", "#a8e6b4", "#f1b8c4"];

const antennas = ["none", "one", "two"];

/** The side the mask's two tails fly at. */
const tailSides = ["right", "left"];

/** Steel, darkest first: the head, the darker parts (neck, ears, antenna, grille), the collar. */
const steels = [
  ["#8e98a8", "#555d6c", "#6f7989"],
  ["#aab3c1", "#69727f", "#8790a0"],
  ["#c5ccd8", "#7d8796", "#9aa4b3"],
];

/** The mouth, a small grille: a round one, a half round, or a bar of three slots. */
const grilles = ["round", "smile", "slots"];

/** Each part of the robot, chosen from the seed (`mulberry32(fnv1a(seed))`), in this order. */
function robotParts(seed) {
  const random = mulberry32(fnv1a(seed));
  return {
    eyes: index(robotEyes.length, random),
    antenna: pick(antennas, random),
    tails: pick(tailSides, random),
    steel: index(steels.length, random),
    grille: pick(grilles, random),
  };
}

const MASK = "#171a22";
const TAIL = "#2f3442";
const SUIT = "#262a36";

/** The mask's two tails: the upper in the mask's black, the lower a little lighter. */
const tailsOf = {
  right: ["M27 15.2L33.8 12.8L32.6 16.4L27.2 17.4Z", "M27 17.2L33 20L30.8 21.8L26.8 18.8Z"],
  left: ["M13 15.2L6.2 12.8L7.4 16.4L12.8 17.4Z", "M13 17.2L7 20L9.2 21.8L13.2 18.8Z"],
};

/** Each antenna: its stalks and its balls ([cx, cy, r, the light's r]), in the darker steel. */
const antennaOf = {
  none: { stalks: "", balls: [] },
  one: { stalks: "M19.4 5.6H20.6V9.6H19.4Z", balls: [[20, 5.2, 1.5, 1]] },
  two: {
    stalks: "M16.3 9.6L14.4 6.1L15.4 5.6L17.5 9.6ZM23.7 9.6L25.6 6.1L24.6 5.6L22.5 9.6Z",
    balls: [
      [14.8, 5.6, 1.35, 0.85],
      [25.2, 5.6, 1.35, 0.85],
    ],
  },
};

/** Each grille: its plate, in the darker steel, and its slots, in the head's steel. */
const grilleOf = {
  round: ["M20 20.9a2 2 0 1 0 0.01 0Z", "M19 21.7H19.6V24.1H19ZM20.4 21.7H21V24.1H20.4Z"],
  smile: [
    "M15.9 21.4H24.1C24.1 23.7 22.3 25 20 25S15.9 23.7 15.9 21.4Z",
    "M17.9 21.4H18.5V23.9H17.9ZM19.7 21.4H20.3V24.4H19.7ZM21.5 21.4H22.1V23.9H21.5Z",
  ],
  slots: [
    "M16.6 21.6H23.4A0.7 0.7 0 0 1 24.1 22.3V23.3A0.7 0.7 0 0 1 23.4 24H16.6A0.7 0.7 0 0 1 15.9 23.3V22.3A0.7 0.7 0 0 1 16.6 21.6Z",
    "M17.9 21.6H18.5V24H17.9ZM19.7 21.6H20.3V24H19.7ZM21.5 21.6H22.1V24H21.5Z",
  ],
};

const SHOULDERS = "M3.6 41C4 32.6 10.4 28.6 20 28.6S36 32.6 36.4 41Z";
const HEAD =
  "M16.4 9.2H23.6A4 4 0 0 1 27.6 13.2V21.8A4 4 0 0 1 23.6 25.8H16.4A4 4 0 0 1 12.4 21.8V13.2A4 4 0 0 1 16.4 9.2Z";

/** A little larger than drawn, so the face reads at 28px; the circle it sits in cuts the rest. */
const framed = (parts) =>
  `<g stroke="none" transform="matrix(1.1 0 0 1.1 -2 -2.3)">${parts.join("")}</g>`;

/** The robot ninja: nowhere a colour of skin. */
function robot(seed) {
  const parts = robotParts(seed);
  const glow = robotEyes[parts.eyes] ?? robotEyes[0];
  const [steel, dark, collar] = steels[parts.steel] ?? steels[0];
  const [upper, lower] = tailsOf[parts.tails];
  const antenna = antennaOf[parts.antenna];
  const [plate, slots] = grilleOf[parts.grille];
  // The mask's tails behind it all; the antenna.
  const drawn = [path(upper, MASK), path(lower, TAIL)];
  if (antenna.stalks) drawn.push(path(antenna.stalks, dark));
  for (const [cx, cy, r, light] of antenna.balls) {
    drawn.push(circle(cx, cy, r, dark), circle(cx, cy, light, glow));
  }
  // The neck, dark shoulders, the collar's opening; the ears' bolts, the head.
  drawn.push(path("M17.2 24H22.8V30H17.2Z", dark), path(SHOULDERS, SUIT));
  drawn.push(path("M15.6 28.9L20 34.2L24.4 28.9L23 28.6H17Z", collar));
  drawn.push(circle(12.2, 18, 1.9, dark), circle(27.8, 18, 1.9, dark), path(HEAD, steel));
  // The mask across the eyes, the eyes, the grille.
  drawn.push(path("M12.4 14.2H27.6V19.6H12.4Z", MASK));
  drawn.push(circle(16.8, 16.9, 1.35, glow), circle(23.2, 16.9, 1.35, glow));
  drawn.push(path(plate, dark), path(slots, steel));
  return framed(drawn);
}

/**
 * The inside of a 40×40 SVG: the portrait, to sit in a circle of the person's colour. A robot
 * ninja for the kind "robot"; a person otherwise, a face without a kind too.
 */
function face(avatar) {
  if (avatar.kind === "robot") return robot(avatar.seed);
  const face = faceParts(avatar.seed);
  const [skin, shade, lips] = skins[face.skin] ?? skins[0];
  const [hair, brow] = hairColours[face.hairColour] ?? hairColours[0];
  const parts = [];
  const behind = hairBehind[face.hair];
  if (behind) parts.push(path(behind, hair));
  // Neck, shoulders in a shirt, the neck's opening.
  parts.push(path("M16.7 22H23.3V30H16.7Z", shade));
  parts.push(
    path("M3.6 41C4 32.6 10.4 28.6 20 28.6S36 32.6 36.4 41Z", shirts[face.shirt] ?? "#343a40"),
  );
  parts.push(path("M16.7 28.6L20 32.4L23.3 28.6Z", shade));
  // Ears, earrings, the head.
  parts.push(circle(12.8, 18.4, 2, skin), circle(27.2, 18.4, 2, skin));
  if (face.earrings) parts.push(circle(12.6, 21.3, 1, GOLD), circle(27.4, 21.3, 1, GOLD));
  parts.push(`<ellipse cx="20" cy="17.6" rx="7.4" ry="8.6" fill="${skin}"/>`);
  if (face.beard) parts.push(path(BEARD, hair));
  for (const d of hairFront[face.hair]) parts.push(path(d, hair));
  // Brows, eyes, glasses, the mouth.
  parts.push(
    `<path d="M15 15.2a0.6 0.6 0 0 1 0.6-0.6H18.2a0.6 0.6 0 0 1 0 1.2H15.6a0.6 0.6 0 0 1-0.6-0.6ZM21.2 15.2a0.6 0.6 0 0 1 0.6-0.6H24.4a0.6 0.6 0 0 1 0 1.2H21.8a0.6 0.6 0 0 1-0.6-0.6Z" fill="${brow}"/>`,
  );
  parts.push(circle(16.9, 18.2, 1.25, EYE), circle(23.1, 18.2, 1.25, EYE));
  if (face.glasses) parts.push(`<path d="${GLASSES}" fill="${EYE}" fill-rule="evenodd"/>`);
  parts.push(path(mouthOf[face.mouth], lips));
  return framed(parts);
}

export const spot = {
  get: (path) => call("GET", path),
  post: (path, body) => call("POST", path, body),
  patch: (path, body) => call("PATCH", path, body),
  del: (path) => call("DELETE", path),
  on,
  tokens: desk("/spot-tokens.css").href,
  face,
};
