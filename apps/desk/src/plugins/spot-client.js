/*
 * /spot-client.js: the desk API for a plugin's page (design section 9). The desk serves this file
 * as it is. In the page:
 *
 *   import { spot } from "/spot-client.js";
 *   const state = await spot.get("/api/state");
 *   const stop = spot.on("task", (task) => …);
 *
 * get, post, patch and del answer the desk's JSON (nothing for 204) and throw an Error with the
 * desk's message and `status` when it refuses. `on` follows the desk's event stream and returns a
 * function that stops it. `tokens` is the address of Spot's tokens stylesheet. `face(avatar)`
 * draws a person's face as the screens do: the inside of a 40×40 <svg>.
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

/** One event stream for the page, opened with the first listener and closed with the last. */
let stream = null;
const listeners = new Map();

function on(event, fn) {
  if (!stream) stream = new EventSource(desk("/api/events"));
  if (!listeners.has(event)) {
    const fns = new Set();
    listeners.set(event, fns);
    stream.addEventListener(event, (message) => {
      const data = JSON.parse(message.data);
      for (const one of fns) one(data);
    });
  }
  listeners.get(event).add(fn);
  return () => {
    listeners.get(event)?.delete(fn);
    if ([...listeners.values()].every((fns) => fns.size === 0) && stream) {
      stream.close();
      stream = null;
      listeners.clear();
    }
  };
}

// ── faces: the same drawing as avatarSvg in @spot/core (a test keeps the two the same) ──────

const inks = ["#16131f", "#1971c2", "#f08c00", "#6741d9"];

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

const n = (value) => {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded === 0 ? 0 : rounded);
};

function catmullRom(points) {
  const at = (i) => points[Math.max(0, Math.min(points.length - 1, i))];
  const first = at(0);
  let d = `M${n(first.x)} ${n(first.y)}`;
  for (let i = 0; i < points.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const c1 = { x: p1.x + (p2.x - p0.x) / 6, y: p1.y + (p2.y - p0.y) / 6 };
    const c2 = { x: p2.x - (p3.x - p1.x) / 6, y: p2.y - (p3.y - p1.y) / 6 };
    d += `C${n(c1.x)} ${n(c1.y)} ${n(c2.x)} ${n(c2.y)} ${n(p2.x)} ${n(p2.y)}`;
  }
  return d;
}

function face(avatar) {
  const random = mulberry32(fnv1a(avatar.seed));
  const between = (low, high) => low + random() * (high - low);
  const ink = inks[Math.floor(random() * inks.length)] ?? inks[0];
  const dot = (x, y, r) =>
    `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${ink}" stroke="none"/>`;
  const parts = [];

  if (random() < 0.3) {
    const start = { x: between(11, 13), y: between(22, 24) };
    const end = { x: between(27, 29), y: between(21, 23) };
    const bow = between(4, 8);
    const control = { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 + 2 * bow };
    parts.push(
      `<path d="M${n(start.x)} ${n(start.y)}Q${n(control.x)} ${n(control.y)} ${n(end.x)} ${n(end.y)}"/>`,
    );
    const eyes = [
      { x: between(14, 16), y: between(14, 16) },
      { x: between(24, 26), y: between(13, 15) },
    ];
    const wink = random() < 0.35 ? (random() < 0.5 ? 0 : 1) : -1;
    eyes.forEach((eye, i) => {
      parts.push(
        i === wink
          ? `<path d="M${n(eye.x - 1.5)} ${n(eye.y - 1)}L${n(eye.x + 1.5)} ${n(eye.y + 1)}"/>`
          : dot(eye.x, eye.y, 1.8),
      );
    });
  } else {
    const count = 6 + Math.floor(random() * 3);
    const points = [];
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 * 1.6 + random() * 0.8;
      const distance = 5 + random() * 10;
      points.push({ x: 20 + Math.cos(angle) * distance, y: 21 + Math.sin(angle) * distance });
    }
    parts.push(`<path d="${catmullRom(points)}"/>`);
    if (random() < 0.45) {
      const angle = Math.PI + random() * Math.PI;
      const distance = between(11, 14);
      parts.push(dot(20 + Math.cos(angle) * distance, 20 + Math.sin(angle) * distance, 2.6));
    }
  }

  return `<g fill="none" stroke="${ink}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${parts.join("")}</g>`;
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
