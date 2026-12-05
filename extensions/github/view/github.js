import { spot } from "/spot-client.js";
import { binBox, binButton, countBin } from "./bin.js";
import { composer } from "./reply.js";
import { safeBody } from "./safe.js";

/*
 * GitHub's page (unit S28). It talks to the extension's own routes (/extensions/github/api/…) and
 * hears its own events (github:state, github:feed); it never talks to GitHub, and it never holds a
 * token: it learns whether GitHub is connected, as whom and how.
 *
 *   not connected   "Connect GitHub" and the ways there are: the GitHub CLI's sign-in, GitHub's
 *                   device sign-in (with a client ID), a pasted token; "Advanced" for the client ID
 *   connected       the account in the head, the bin (S37), Refresh, the settings (a gear),
 *                   Disconnect; then two columns, as In has: "Comments" in two groups that fold
 *                   (S37: no "On what I opened"), "Review requests"
 *   the demo        the made-up GitHub, said in the head, with "Connect a real account"
 *
 * A comment is shown through safe.js: never as it comes. An open conversation ends with its reply
 * field (reply.js, unit S29): a reply or a comment sent to GitHub, Resolve where GitHub lets me,
 * the people to mention. Those three are the page's only writes to GitHub.
 *
 * "Done" puts a conversation away here (nothing changes on GitHub) and into the bin (bin.js, S37),
 * which lists what was put away and gives nothing back: a new comment brings it back to the feed.
 */

const API = "/extensions/github/api";
const FOLDED = "spot.github.folded";
const SVG = "http://www.w3.org/2000/svg";

/* Tabler's icons, as Spot's screens draw them. */
const ICONS = {
  pr: [
    "M4 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M4 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M16 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M6 8l0 8",
    "M11 6h5a2 2 0 0 1 2 2v8",
    "M14 9l-3 -3l3 -3",
  ],
  merged: [
    "M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M5 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M15 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M7 8l0 8",
    "M7 8a4 4 0 0 0 4 4h4",
  ],
  prClosed: [
    "M4 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M4 6a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M16 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0",
    "M6 8v8",
    "M18 11v5",
    "M16 4l4 4m0 -4l-4 4",
  ],
  issue: ["M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0", "M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0"],
  issueClosed: ["M3 12a9 9 0 1 0 18 0a9 9 0 1 0 -18 0", "M9 12l2 2l4 -4"],
  refresh: ["M20 11a8.1 8.1 0 0 0 -15.5 -2m-.5 -4v4h4", "M4 13a8.1 8.1 0 0 0 15.5 2m.5 4v-4h-4"],
  settings: [
    "M10.325 4.317c.426 -1.756 2.924 -1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543 -.94 3.31 .826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756 .426 1.756 2.924 0 3.35a1.724 1.724 0 0 0 -1.066 2.573c.94 1.543 -.826 3.31 -2.37 2.37a1.724 1.724 0 0 0 -2.572 1.065c-.426 1.756 -2.924 1.756 -3.35 0a1.724 1.724 0 0 0 -2.573 -1.066c-1.543 .94 -3.31 -.826 -2.37 -2.37a1.724 1.724 0 0 0 -1.065 -2.572c-1.756 -.426 -1.756 -2.924 0 -3.35a1.724 1.724 0 0 0 1.066 -2.573c-.94 -1.543 .826 -3.31 2.37 -2.37c1 .608 2.296 .07 2.572 -1.065",
    "M9 12a3 3 0 1 0 6 0a3 3 0 0 0 -6 0",
  ],
  check: ["M5 12l5 5l10 -10"],
  trash: [
    "M4 7l16 0",
    "M10 11l0 6",
    "M14 11l0 6",
    "M5 7l1 12a2 2 0 0 0 2 2h8a2 2 0 0 0 2 -2l1 -12",
    "M9 7v-3a1 1 0 0 1 1 -1h4a1 1 0 0 1 1 1v3",
  ],
  chevron: ["M6 9l6 6l6 -6"],
  copy: [
    "M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666",
    "M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1",
  ],
  x: ["M18 6l-12 12", "M6 6l12 12"],
  back: ["M5 12l14 0", "M5 12l6 6", "M5 12l6 -6"],
  terminal: [
    "M8 9l3 3l-3 3",
    "M13 15l3 0",
    "M3 6a2 2 0 0 1 2 -2h14a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2l0 -12",
  ],
  key: [
    "M16.555 3.843l3.602 3.602a2.877 2.877 0 0 1 0 4.069l-2.643 2.643a2.877 2.877 0 0 1 -4.069 0l-.301 -.301l-6.558 6.558a2 2 0 0 1 -1.239 .578l-.175 .008h-1.172a1 1 0 0 1 -.993 -.883l-.007 -.117v-1.172a2 2 0 0 1 .467 -1.284l.119 -.13l.414 -.414h2v-2h2v-2l2.144 -2.144l-.301 -.301a2.877 2.877 0 0 1 0 -4.069l2.643 -2.643a2.877 2.877 0 0 1 4.069 0",
    "M15 9h.01",
  ],
  github: [
    "M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5",
  ],
};

// ── small things ──────────────────────────────────────────────────────────────

/** An element: `attrs` are attributes, but `text` (its words) and `on` (its press). */
function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (value === undefined || value === null || value === false) continue;
    if (name === "text") node.textContent = value;
    else if (name === "on") node.addEventListener("click", value);
    else node.setAttribute(name, value === true ? "" : String(value));
  }
  for (const child of children) if (child !== null && child !== undefined) node.append(child);
  return node;
}

/** Puts `children` in `node` in place of what it held; nothing for null and false. */
function put(node, ...children) {
  node.replaceChildren(
    ...children.filter((child) => child !== null && child !== undefined && child !== false),
  );
}

function icon(name, className = "i") {
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  for (const d of ICONS[name]) {
    const path = document.createElementNS(SVG, "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

/** A square button with an icon alone: its words are its title and its label. */
const iconButton = (name, words, on, extra = {}) =>
  el(
    "button",
    { type: "button", class: "sq", title: words, "aria-label": words, on, ...extra },
    icon(name),
  );

/** "Dec 4, 2026, 2:05 PM": Spot's form for a time on record. */
function when(iso) {
  return new Date(iso).toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

/** How long ago: "just now", "5 min ago", "3 h ago", "2 d ago". */
export function ago(iso, now = Date.now()) {
  const minutes = Math.floor((now - Date.parse(iso)) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}

const time = (iso) => el("time", { datetime: iso, title: when(iso), text: ago(iso) });

/** A face: the picture GitHub has (through the extension), else the login's first letter. */
function face(person, size = "small") {
  if (person.picture) {
    return el("img", { class: `face ${size}`, src: person.picture, alt: "", loading: "lazy" });
  }
  return el("span", {
    class: `face ${size} letter`,
    "aria-hidden": "true",
    text: person.login.slice(0, 1).toUpperCase(),
  });
}

function folded() {
  try {
    const kept = JSON.parse(localStorage.getItem(FOLDED) ?? "[]");
    return new Set(Array.isArray(kept) ? kept : []);
  } catch {
    return new Set();
  }
}

async function call(method, path, body) {
  if (method === "GET") return spot.get(`${API}/${path}`);
  if (method === "PATCH") return spot.patch(`${API}/${path}`, body);
  if (method === "DELETE") return spot.del(`${API}/${path}`);
  return spot.post(`${API}/${path}`, body ?? {});
}

// ── what the page knows ───────────────────────────────────────────────────────

const ui = {
  state: null,
  feed: null,
  ways: null,
  /** In the demo: "Connect a real account" was pressed. */
  real: false,
  settings: false,
  advanced: false,
  open: new Set(),
  folded: folded(),
  repos: null,
  reposError: null,
  narrow: "",
  said: { cli: null, device: null, token: null, client: null },
  /** The client ID last put in its field from what is saved. */
  clientShown: null,
  /** The foot of each open conversation, kept while the page is drawn again (S29). */
  composers: new Map(),
  /** The bin's box while it is open (S37). */
  bin: null,
};

/** Done's words: it moves a conversation to the bin; GitHub is not told (S37). */
export const DONE_WORDS = "Done: moves it to the bin. Nothing changes on GitHub.";

/** The bin's button in the head (S37): its count and words follow the feed. */
const theBin = binButton({ onOpen: () => openBin(), icon });

const drawBinButton = () => countBin(theBin, ui.feed?.bin?.length ?? 0);

function openBin() {
  if (ui.bin) return;
  ui.bin = binBox({ lines: ui.feed?.bin ?? [], onClose: closeBin, mark, icon, ago, when });
}

function closeBin() {
  if (!ui.bin) return;
  ui.bin.close();
  ui.bin = null;
  if (theBin.isConnected) theBin.focus({ preventScroll: true });
}

/** The fields keep what is typed in them while the page is drawn again. */
const fields = {
  token: el("input", {
    type: "password",
    class: "field",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: "ghp_…",
    "aria-label": "A personal access token",
  }),
  client: el("input", {
    type: "text",
    class: "field",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: "Iv1.0123456789abcdef",
    "aria-label": "Client ID",
  }),
  narrow: el("input", {
    type: "search",
    class: "field",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: "Narrow by name",
    "aria-label": "Narrow by name",
  }),
};

const madeUp = () => ui.state?.how === "made-up";
/** The ways to connect are shown: not connected, or in the demo, a real account asked for. */
const connecting = () => ui.state && (!ui.state.connected || (madeUp() && ui.real));

// ── the head ──────────────────────────────────────────────────────────────────

function drawHead() {
  const tools = document.querySelector(".tools");
  const state = ui.state;
  if (!state || connecting()) {
    put(
      tools,
      state?.connected && ui.real
        ? el(
            "button",
            {
              type: "button",
              class: "quiet",
              on: () => {
                ui.real = false;
                draw();
              },
            },
            icon("back"),
            "Back to the made-up GitHub",
          )
        : "",
    );
    return;
  }
  const account = el(
    "span",
    {
      class: "account",
      title: madeUp() ? "Made-up GitHub, for the demo" : `Connected as ${state.login}`,
    },
    face({ login: state.login, picture: state.picture }, "head"),
    el("span", { class: "login", text: state.login }),
  );
  const parts = [account];
  if (madeUp()) {
    parts.push(
      el("span", { class: "made-up", text: "Made-up GitHub, for the demo" }),
      el("button", {
        type: "button",
        class: "quiet",
        text: "Connect a real account",
        on: () => {
          ui.real = true;
          ui.settings = false;
          void loadWays();
          draw();
        },
      }),
    );
  }
  drawBinButton();
  parts.push(
    theBin,
    iconButton("refresh", "Refresh: ask GitHub again now", () => void call("POST", "refresh")),
    iconButton(
      "settings",
      "Settings: repositories and bots",
      () => {
        ui.settings = !ui.settings;
        if (ui.settings && !ui.repos) void loadRepos();
        draw();
      },
      { "aria-pressed": ui.settings ? "true" : "false" },
    ),
  );
  if (!madeUp()) {
    parts.push(
      el("button", {
        type: "button",
        class: "quiet",
        text: "Disconnect",
        title: "Disconnect: forget the token and the feed",
        on: () => void call("POST", "disconnect"),
      }),
    );
  }
  put(tools, ...parts);
}

function drawTrouble() {
  const line = document.querySelector(".trouble");
  const trouble = ui.feed?.trouble;
  const show = ui.state?.connected && !connecting() && trouble;
  line.hidden = !show;
  if (!show) return;
  line.textContent =
    trouble.kind === "limit"
      ? `GitHub's limit is reached. Trying again at ${new Date(trouble.until).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })}.`
      : "GitHub did not answer. Trying again in a minute.";
}

// ── connecting ────────────────────────────────────────────────────────────────

async function loadWays() {
  try {
    ui.ways = await call("GET", "ways");
  } catch {
    ui.ways = { cli: null, device: false };
  }
  drawConnect();
}

/** Runs a move; what the desk says when it refuses is shown where `key` says. */
async function attempt(key, work) {
  ui.said[key] = null;
  drawConnect();
  try {
    await work();
  } catch (error) {
    ui.said[key] = error.message;
  }
  drawConnect();
}

const said = (key) =>
  ui.said[key] ? el("p", { class: "said", role: "alert", text: ui.said[key] }) : null;

function way(name, heading, line, ...rest) {
  return el(
    "section",
    { class: "way", "aria-label": heading },
    el("span", { class: "way-icon" }, icon(name)),
    el(
      "div",
      { class: "way-body" },
      el("h3", { text: heading }),
      el("p", { class: "dim", text: line }),
      ...rest,
    ),
  );
}

async function startDevice() {
  ui.state = await call("POST", "connect/device");
}

function deviceWay() {
  const device = ui.state.device;
  if (!device) {
    return way(
      "github",
      "Sign in with GitHub",
      "In your browser, with a code GitHub asks for.",
      el(
        "div",
        { class: "acts" },
        el("button", {
          type: "button",
          class: "go",
          text: "Sign in",
          on: () => void attempt("device", startDevice),
        }),
      ),
      said("device"),
    );
  }
  const copy = el(
    "button",
    {
      type: "button",
      class: "sq",
      title: "Copy the code",
      "aria-label": "Copy the code",
    },
    icon("copy"),
  );
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(device.code);
      copy.replaceChildren(icon("check"));
      setTimeout(() => copy.replaceChildren(icon("copy")), 1000);
    } catch {
      // The code is on the screen to type.
    }
  });
  return way(
    "github",
    "Sign in with GitHub",
    device.ended
      ? device.ended
      : "Type this code on GitHub's page. Spot connects by itself once you agree.",
    el("div", { class: "code-row" }, el("code", { class: "code", text: device.code }), copy),
    el(
      "div",
      { class: "acts" },
      device.ended
        ? el("button", {
            type: "button",
            class: "go",
            text: "Start again",
            on: () => void attempt("device", startDevice),
          })
        : el("a", {
            class: "go",
            href: device.page,
            target: "_blank",
            rel: "noopener noreferrer",
            text: "Open github.com/login/device",
          }),
      el("button", {
        type: "button",
        class: "quiet",
        text: "Cancel",
        on: () => void call("DELETE", "connect/device"),
      }),
    ),
    device.ended
      ? null
      : el("p", { class: "dim waiting", text: "Waiting for you to agree on GitHub…" }),
    said("device"),
  );
}

function drawConnect() {
  const box = document.querySelector(".connect");
  box.hidden = !connecting();
  if (box.hidden) return;
  const state = ui.state;
  const ways = ui.ways;
  const list = [];
  if (ways?.cli) {
    list.push(
      way(
        "terminal",
        "Use the GitHub CLI's sign-in",
        `gh is signed in as ${ways.cli.login}. Spot asks gh for the token when it needs it and keeps none.`,
        el(
          "div",
          { class: "acts" },
          el("button", {
            type: "button",
            class: "go",
            text: "Connect",
            on: () => void attempt("cli", () => call("POST", "connect/cli")),
          }),
        ),
        said("cli"),
      ),
    );
  }
  if (ways?.device) list.push(deviceWay());
  const save = el("button", { type: "button", class: "go", text: "Save" });
  const saveToken = () => {
    const token = fields.token.value;
    void attempt("token", async () => {
      await call("POST", "connect/token", { token });
      fields.token.value = "";
    });
  };
  save.addEventListener("click", saveToken);
  fields.token.onkeydown = (event) => {
    if (event.key === "Enter") saveToken();
  };
  list.push(
    way(
      "key",
      "Paste a token",
      "A personal access token (classic) with the repo scope. It is kept on this machine, readable by you alone.",
      el("div", { class: "field-row" }, fields.token, save),
      said("token"),
    ),
  );

  const fromDesk = state.settings.clientIdFrom === "desk";
  fields.client.disabled = fromDesk;
  // What is typed stays while the page is drawn again; the field shows a client ID saved since.
  const saved = state.settings.clientId ?? "";
  if (saved !== ui.clientShown) {
    fields.client.value = saved;
    ui.clientShown = saved;
  }
  const saveClient = el("button", {
    type: "button",
    class: "quiet",
    text: "Save",
    disabled: fromDesk,
    on: () => {
      const clientId = fields.client.value;
      void attempt("client", async () => {
        ui.state = await call("PATCH", "settings", { clientId });
        await loadWays();
      });
    },
  });
  const advanced = el(
    "section",
    { class: "advanced" },
    el(
      "button",
      {
        type: "button",
        class: "fold",
        "aria-expanded": ui.advanced ? "true" : "false",
        on: () => {
          ui.advanced = !ui.advanced;
          drawConnect();
        },
      },
      icon("chevron", "i chevron"),
      el("span", { text: "Advanced" }),
    ),
    ui.advanced
      ? el(
          "div",
          { class: "advanced-body" },
          el("label", { class: "cap", text: "Client ID" }),
          el("div", { class: "field-row" }, fields.client, saveClient),
          el("p", {
            class: "dim",
            text: fromDesk
              ? "Set by the desk (SPOT_GITHUB_CLIENT_ID)."
              : "The client ID of a GitHub OAuth app with the device flow switched on. With it, Sign in with GitHub is offered.",
          }),
          said("client"),
        )
      : null,
  );

  put(
    box,
    el("h2", { text: "Connect GitHub" }),
    state.reason ? el("p", { class: "said slip", role: "alert", text: state.reason }) : null,
    el("p", {
      class: "dim lead",
      text: "Read and answer the comments that concern you here, in Spot.",
    }),
    ways
      ? el("div", { class: "ways" }, ...list)
      : el("p", { class: "dim", text: "Looking for the ways there are…" }),
    advanced,
  );
}

// ── settings ──────────────────────────────────────────────────────────────────

async function loadRepos() {
  ui.reposError = null;
  try {
    ui.repos = await call("GET", "repositories");
  } catch (error) {
    ui.reposError = error.message;
  }
  drawSettings();
}

async function saveSettings(patch) {
  try {
    ui.state = await call("PATCH", "settings", patch);
  } catch (error) {
    ui.reposError = error.message;
  }
  draw();
}

function repoList() {
  const picked = Array.isArray(ui.state.settings.repos) ? ui.state.settings.repos : [];
  const narrow = ui.narrow.trim().toLowerCase();
  const shown = (ui.repos ?? []).filter((repo) => repo.name.toLowerCase().includes(narrow));
  if (ui.reposError) return el("p", { class: "said", text: ui.reposError });
  if (!ui.repos) return el("p", { class: "dim", text: "Asking GitHub for your repositories…" });
  if (shown.length === 0)
    return el("p", { class: "dim", text: "No repository has that in its name." });
  return el(
    "ul",
    { class: "repos", "aria-label": "Repositories" },
    ...shown.map((repo) => {
      const on = picked.some((one) => one.toLowerCase() === repo.name.toLowerCase());
      const box = el("input", { type: "checkbox", checked: on });
      box.addEventListener("change", () => {
        const next = box.checked
          ? [...picked, repo.name]
          : picked.filter((one) => one.toLowerCase() !== repo.name.toLowerCase());
        void saveSettings({ repos: next });
      });
      const [owner, name] = repo.name.split("/");
      return el(
        "li",
        {},
        el(
          "label",
          { class: "repo" },
          box,
          el("span", { class: "owner", text: `${owner}/` }),
          el("span", { text: name }),
        ),
      );
    }),
  );
}

function drawSettings() {
  const box = document.querySelector(".settings");
  box.hidden = !(ui.state?.connected && ui.settings && !connecting());
  if (box.hidden) return;
  const settings = ui.state.settings;
  const only = Array.isArray(settings.repos);
  const choice = (words, value, checked) =>
    el("button", {
      type: "button",
      class: "choice",
      role: "radio",
      "aria-checked": checked ? "true" : "false",
      text: words,
      on: () => {
        if (!checked) void saveSettings({ repos: value });
      },
    });
  fields.narrow.oninput = () => {
    ui.narrow = fields.narrow.value;
    box.querySelector(".repo-list")?.replaceChildren(repoList());
  };
  const bots = el(
    "button",
    {
      type: "button",
      class: "switch",
      role: "switch",
      "aria-checked": settings.bots ? "true" : "false",
      "aria-label": "Show comments by bots",
      title: settings.bots
        ? "On: comments by bots are shown"
        : "Off: comments by bots are left out",
      on: () => void saveSettings({ bots: !settings.bots }),
    },
    el("span", { class: "knob" }),
  );
  put(
    box,
    el(
      "div",
      { class: "settings-head" },
      el("h2", { text: "Settings" }),
      iconButton("x", "Close the settings", () => {
        ui.settings = false;
        draw();
      }),
    ),
    el(
      "div",
      { class: "settings-body" },
      el(
        "section",
        { class: "part", "aria-label": "Repositories" },
        el("h3", { text: "Repositories" }),
        el(
          "div",
          { class: "choices", role: "radiogroup", "aria-label": "Repositories" },
          choice("All I can see", "all", !only),
          choice("Only these", [], only),
        ),
        only ? el("div", { class: "narrow" }, fields.narrow) : null,
        only ? el("div", { class: "repo-list" }, repoList()) : null,
      ),
      el(
        "section",
        { class: "part", "aria-label": "Bots" },
        el("h3", { text: "Bots" }),
        el("label", { class: "switch-row" }, bots, el("span", { text: "Show comments by bots" })),
      ),
    ),
  );
}

// ── the feed ──────────────────────────────────────────────────────────────────

const MARKS = {
  "pr-open": ["pr", "Pull request · open"],
  "pr-merged": ["merged", "Pull request · merged"],
  "pr-closed": ["prClosed", "Pull request · closed"],
  "issue-open": ["issue", "Issue · open"],
  "issue-closed": ["issueClosed", "Issue · closed"],
  "issue-merged": ["issueClosed", "Issue · closed"],
};

function mark(type, state) {
  const [name, words] = MARKS[`${type}-${state}`] ?? MARKS["pr-open"];
  return el(
    "span",
    { class: `mark is-${state}`, role: "img", title: words, "aria-label": words },
    icon(name),
  );
}

const REVIEW_WORDS = {
  APPROVED: "approved",
  CHANGES_REQUESTED: "asked for changes",
  DISMISSED: "dismissed",
};

function commentOf(comment) {
  const classes = ["comment", comment.earlier ? "context" : "news", comment.mine ? "mine" : ""];
  const extra = comment.opening ? "opened it" : (REVIEW_WORDS[comment.review] ?? null);
  return el(
    "li",
    { class: classes.filter(Boolean).join(" ") },
    el(
      "div",
      { class: "who" },
      face(comment.author),
      el("span", { class: "login", text: comment.author.login }),
      comment.author.bot ? el("span", { class: "word", text: "bot" }) : null,
      extra ? el("span", { class: "word", text: extra }) : null,
      time(comment.at),
    ),
    el("div", { class: "body" }, safeBody(comment.html)),
  );
}

function hunkOf(lines) {
  return el(
    "pre",
    { class: "hunk" },
    ...lines.map((line) =>
      el("span", {
        class: line.startsWith("+") ? "add" : line.startsWith("-") ? "del" : "same",
        text: line,
      }),
    ),
  );
}

function talkOf(item) {
  const parts = [];
  if (item.thread) {
    parts.push(
      el(
        "div",
        { class: "about" },
        el("span", { class: "path", text: item.thread.path }),
        item.thread.line ? el("span", { class: "dim", text: `line ${item.thread.line}` }) : null,
      ),
    );
    if (item.thread.hunk.length > 0) parts.push(hunkOf(item.thread.hunk));
  }
  parts.push(el("ol", { class: "comments" }, ...item.comments.map(commentOf)));
  parts.push(composerOf(item).element);
  return el("div", { class: "talk" }, ...parts);
}

/** The foot of an open conversation: made once, kept with what is typed in it (S29). */
function composerOf(item) {
  let one = ui.composers.get(item.id);
  if (!one) {
    one = composer(item, {
      call,
      login: ui.state.login,
      madeUp: madeUp(),
      onFeed: (feed) => {
        ui.feed = feed;
        drawFeed();
      },
    });
    ui.composers.set(item.id, one);
  } else {
    one.update(item);
  }
  return one;
}

async function seen(item) {
  if (!item.new) return;
  try {
    await call("POST", "seen", { id: item.id });
  } catch {
    // Still new; it says so.
  }
}

/**
 * A review thread's file, by its last part, in the row: a thread and its pull request's own
 * comments share the title and the short link, and this tells them apart before either is opened.
 */
function fileOf(item) {
  const path = item.thread?.path;
  if (!path) return [];
  return [
    el("span", { class: "dot-sep", "aria-hidden": "true", text: "·" }),
    el("span", {
      class: "file",
      title: `A review thread on ${path}`,
      text: path.split("/").at(-1),
    }),
  ];
}

function itemOf(item) {
  const open = ui.open.has(item.id);
  const toggle = () => {
    if (open) ui.open.delete(item.id);
    else ui.open.add(item.id);
    drawFeed();
    void seen(item);
  };
  const words = [];
  if (item.resolved) words.push(el("span", { class: "word", text: "resolved" }));
  if (item.outdated) words.push(el("span", { class: "word", text: "outdated" }));
  const head = el(
    "div",
    { class: "item-head" },
    mark(item.type, item.state),
    el(
      "div",
      { class: "lines" },
      el("button", {
        type: "button",
        class: "title",
        "aria-expanded": open ? "true" : "false",
        title: item.title,
        text: item.title,
        on: toggle,
      }),
      el(
        "span",
        { class: "sub" },
        el("a", {
          class: "short",
          href: item.link.url,
          target: "_blank",
          rel: "noopener noreferrer",
          title: `Open it on GitHub: ${item.full}#${item.number}`,
          text: item.link.text,
          on: () => void seen(item),
        }),
        ...fileOf(item),
        el("span", { class: "dot-sep", "aria-hidden": "true", text: "·" }),
        time(item.at),
        ...words,
      ),
    ),
    el(
      "span",
      { class: "end" },
      item.new
        ? el("span", { class: "fresh", role: "img", title: "New", "aria-label": "New" })
        : null,
      el(
        "button",
        {
          type: "button",
          class: "done",
          title: DONE_WORDS,
          "aria-label": DONE_WORDS,
          on: () => void call("POST", "done", { id: item.id }),
        },
        icon("check"),
      ),
    ),
  );
  return el(
    "article",
    {
      class: `item${open ? " opened" : ""}${item.new ? " is-new" : ""}`,
      "data-id": item.id,
      "aria-label": item.title,
    },
    head,
    open ? talkOf(item) : null,
  );
}

function groupOf(group) {
  const shut = ui.folded.has(group.key);
  const head = el(
    "button",
    {
      type: "button",
      class: "group-head",
      "aria-expanded": shut ? "false" : "true",
      title: shut ? `Unfold ${group.name}` : `Fold ${group.name}`,
      on: () => {
        if (shut) ui.folded.delete(group.key);
        else ui.folded.add(group.key);
        try {
          localStorage.setItem(FOLDED, JSON.stringify([...ui.folded]));
        } catch {
          // Folded for now, then.
        }
        drawFeed();
      },
    },
    icon("chevron", "i chevron"),
    el("span", { class: "name", text: group.name }),
    el("span", { class: "count", text: String(group.items.length) }),
  );
  return el(
    "section",
    { class: `group${shut ? " shut" : ""}`, "aria-label": group.name },
    head,
    shut ? null : el("div", { class: "items" }, ...group.items.map(itemOf)),
  );
}

function requestOf(request) {
  return el(
    "article",
    { class: "item request", "aria-label": request.title },
    el(
      "div",
      { class: "item-head" },
      mark("pr", request.state),
      el(
        "div",
        { class: "lines" },
        el("a", {
          class: "title",
          href: request.link.url,
          target: "_blank",
          rel: "noopener noreferrer",
          title: `Open it on GitHub: ${request.full}#${request.number}`,
          text: request.title,
        }),
        el(
          "span",
          { class: "sub" },
          el("span", { class: "ref", text: request.link.text }),
          el("span", { class: "dot-sep", "aria-hidden": "true", text: "·" }),
          el(
            "span",
            { class: "by", title: `Opened by ${request.by.login}` },
            face(request.by, "tiny"),
            el("span", { text: request.by.login }),
          ),
          el("span", { class: "dot-sep", "aria-hidden": "true", text: "·" }),
          time(request.at),
        ),
      ),
    ),
  );
}

/** A column's one dim line when it holds nothing. */
function noneWords(words) {
  const repos = ui.state.settings.repos;
  if (Array.isArray(repos) && repos.length === 0) return "No repository is ticked in the settings.";
  return ui.feed.lookedAt ? words : "Asking GitHub…";
}

function drawFeed() {
  const columns = document.querySelector(".columns");
  columns.hidden = !(ui.state?.connected && !connecting());
  if (columns.hidden || !ui.feed) {
    if (ui.bin) closeBin();
    return;
  }
  const feed = ui.feed;
  // The bin follows the feed: its count, and its lines while it is open (S37).
  drawBinButton();
  ui.bin?.update(feed.bin ?? []);
  const groups = feed.groups.filter((group) => group.items.length > 0);
  const total = feed.groups.reduce((sum, group) => sum + group.items.length, 0);
  const comments = el(
    "section",
    { class: "queue", "aria-label": "Comments" },
    el(
      "h2",
      { class: "queue-title" },
      el("span", { text: "Comments" }),
      el("span", { class: "count", text: String(total) }),
    ),
    ...(groups.length > 0
      ? groups.map(groupOf)
      : [
          el("p", { class: "none", text: noneWords("No comments for you in the last two weeks.") }),
        ]),
  );
  const requests = el(
    "section",
    { class: "queue", "aria-label": "Review requests" },
    el(
      "h2",
      { class: "queue-title" },
      el("span", { text: "Review requests" }),
      el("span", { class: "count", text: String(feed.requests.length) }),
    ),
    ...(feed.requests.length > 0
      ? feed.requests.map(requestOf)
      : [el("p", { class: "none", text: noneWords("No review requests.") })]),
  );
  // What has the focus, and where its caret is, stays so while the feed is drawn again.
  const active = document.activeElement;
  const caret =
    active && "selectionStart" in active ? [active.selectionStart, active.selectionEnd] : null;
  put(columns, comments, requests);
  if (active && active !== document.activeElement && active.isConnected) {
    active.focus({ preventScroll: true });
    if (caret) active.setSelectionRange(caret[0], caret[1]);
  }
  // A conversation gone from the feed (Done, resolved) takes its field with it; one folded away
  // keeps what was typed in it.
  const still = new Set(feed.groups.flatMap((group) => group.items.map((one) => one.id)));
  for (const [id, one] of ui.composers) {
    if (!one.element.isConnected) one.close();
    if (!still.has(id)) ui.composers.delete(id);
  }
}

function draw() {
  drawHead();
  drawTrouble();
  drawConnect();
  drawSettings();
  drawFeed();
}

// ── start ─────────────────────────────────────────────────────────────────────

// An open list of people goes with its caret when the page scrolls or the window changes.
const follow = () => {
  for (const one of ui.composers.values()) one.reposition();
};
window.addEventListener("scroll", follow, { capture: true, passive: true });
window.addEventListener("resize", follow);

spot.on("github:state", (state) => {
  const was = ui.state;
  ui.state = state;
  // Connected for real: the ways are put away.
  if (state.connected && state.how !== "made-up") ui.real = false;
  if (!state.connected || (was?.connected && was.how !== state.how)) {
    ui.repos = null;
    ui.open.clear();
    ui.composers.clear();
  }
  if (connecting() && !ui.ways) void loadWays();
  draw();
});
spot.on("github:feed", (feed) => {
  ui.feed = feed;
  drawTrouble();
  drawFeed();
});

async function start() {
  try {
    [ui.state, ui.feed] = await Promise.all([call("GET", "state"), call("GET", "feed")]);
  } catch (error) {
    document.querySelector(".trouble").hidden = false;
    document.querySelector(".trouble").textContent = error.message;
    return;
  }
  draw();
  if (connecting()) void loadWays();
  // Asked again at once when the page opens; the answer comes as github:feed.
  if (ui.state.connected) void call("POST", "refresh").catch(() => {});
}

void start();
