import { type AgentInfo, type Avatar, avatarSvg, type Settings as SettingsShape } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, extensionInfo, fakeDesk, lady, resetDesk } from "../testing.ts";
import { THEME_KEY } from "../theme/theme.ts";
import { addsWords, Settings } from "./Settings.tsx";

const saved = (more: Partial<SettingsShape> = {}): SettingsShape => ({
  agent: "claude-code",
  model: null,
  permission: "edits",
  folders: ["/home/ash/projects/feed-service"],
  extensions: [],
  ...more,
});

const agent = (id: string, name: string, more: Partial<AgentInfo> = {}): AgentInfo => ({
  id,
  name,
  ok: true,
  version: "1.0.0",
  reason: null,
  models: [],
  ...more,
});

const agents = [
  agent("claude-code", "Claude Code", { version: "2.1.332", models: ["opus", "sonnet", "haiku"] }),
  agent("codex", "Codex", { ok: false, version: null, reason: "codex was not found on PATH." }),
  agent("fake", "Scripted agent", { models: ["demo-1"] }),
];

/** The desk's answers for Settings, and anything more the test needs. */
function desk(more: Record<string, unknown> = {}) {
  return fakeDesk({
    "GET /api/settings": saved(),
    "GET /api/agents": agents,
    "GET /api/folders": { path: "/home/ash", parent: "/home", folders: ["projects"] },
    ...more,
  });
}

const well = (name: string) => screen.getByRole("region", { name });

describe("Settings before joining", () => {
  beforeEach(() => resetDesk(null));

  it("shows only the Hub well, with the address, invite and name, and Join", () => {
    desk();
    render(<Settings />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Settings");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Hub"]);
    expect(screen.getByLabelText("Address")).toBeTruthy();
    expect(screen.getByLabelText("Invite")).toBeTruthy();
    expect(screen.getByLabelText("Name")).toBeTruthy();
    const join = screen.getByRole("button", { name: "Join" }) as HTMLButtonElement;
    expect(join.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Address"), { target: { value: "http://hub:4500" } });
    fireEvent.change(screen.getByLabelText("Invite"), { target: { value: "6f267e1f" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Lady Allady" } });
    expect(join.disabled).toBe(false);
  });

  it("joins, and opens the inbox", async () => {
    const calls = desk({ "POST /api/join": deskState(ash) });
    window.location.hash = "#/settings";
    render(<Settings />);
    fireEvent.change(screen.getByLabelText("Address"), { target: { value: "http://hub:4500 " } });
    fireEvent.change(screen.getByLabelText("Invite"), { target: { value: "6f267e1f" } });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Ash" } });
    fireEvent.click(screen.getByRole("button", { name: "Join" }));
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    expect(calls.find((call) => call.path === "/api/join")?.body).toEqual({
      hubUrl: "http://hub:4500",
      invite: "6f267e1f",
      name: "Ash",
    });
  });
});

describe("Settings, joined", () => {
  beforeEach(() => resetDesk(ash));

  it("begins with its bar, then has the six wells in order, in three groups for the columns", async () => {
    desk();
    render(<Settings />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Settings");
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "You",
      "Theme",
      "Hub",
      "Agent",
      "Folders",
      "Extensions",
    ]);
    // You, Theme and Hub; Agent; Folders and Extensions: app.css stands them in three columns from a
    // page area of 1300px, in two from 860px (the first two groups one under the other), in one below.
    const columns = [...document.querySelectorAll(".wells.cols > .col")];
    expect(columns.map((col) => [...col.querySelectorAll("h2")].map((h) => h.textContent))).toEqual(
      [["You", "Theme", "Hub"], ["Agent"], ["Folders", "Extensions"]],
    );
    await screen.findByRole("radio", { name: "Claude Code" });
  });

  it("Theme: Dark or Light, the one shown checked; a choice shows at once and is remembered", async () => {
    localStorage.removeItem(THEME_KEY);
    document.documentElement.dataset.theme = "dark";
    const calls = desk();
    render(<Settings />);
    const theme = within(well("Theme"));
    const dark = theme.getByRole("radio", { name: "Dark" });
    const light = theme.getByRole("radio", { name: "Light" });
    // The control Settings has for a choice of a few: the permission's chips, each icon titled.
    expect(theme.getByRole("radiogroup", { name: "Theme" }).className).toBe("perms");
    expect(dark.className).toBe("chip sky press");
    expect(dark.getAttribute("title")).toBe("Dark");
    expect(dark.getAttribute("aria-checked")).toBe("true");
    expect(light.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(light);
    expect(document.documentElement.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    expect(light.getAttribute("aria-checked")).toBe("true");
    expect(dark.getAttribute("aria-checked")).toBe("false");

    fireEvent.click(dark);
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(dark.getAttribute("aria-checked")).toBe("true");
    // Kept in this browser: nothing goes to the desk.
    expect(calls.filter((call) => call.method !== "GET")).toEqual([]);
    await screen.findByRole("radio", { name: "Claude Code" });
    localStorage.removeItem(THEME_KEY);
  });

  it("You: the face, the name saved when left, a colour, and the dice for a new face", async () => {
    const renamed = { ...ash, name: "Ashley" };
    const calls = desk({ "PATCH /api/me": (body: object) => ({ ...ash, ...body }) });
    render(<Settings />);
    const you = within(well("You"));
    expect(well("You").querySelector(".face.large svg")?.innerHTML).toContain("<g");

    const name = you.getByLabelText("Name") as HTMLInputElement;
    expect(name.value).toBe("Ash");
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: " Ashley " } });
    fireEvent.blur(name);
    await waitFor(() => expect(useDesk.getState().state?.me?.name).toBe("Ashley"));
    expect(calls.filter((call) => call.method === "PATCH").map((call) => call.body)).toEqual([
      { name: "Ashley" },
    ]);
    // The person is the new one in the people too, so every face and name follows.
    expect(useDesk.getState().state?.people.find((p) => p.id === ash.id)).toEqual(renamed);

    const colours = within(you.getByRole("radiogroup", { name: "Colour" })).getAllByRole("radio");
    expect(colours.map((dot) => dot.getAttribute("aria-label"))).toEqual([
      "lilac",
      "yellow",
      "pink",
      "peach",
      "aqua",
      "mint",
      "sky",
    ]);
    expect(you.getByRole("radio", { name: "lilac" }).getAttribute("aria-checked")).toBe("true");
    fireEvent.click(you.getByRole("radio", { name: "mint" }));
    await waitFor(() => expect(useDesk.getState().state?.me?.avatar.colour).toBe("mint"));
    expect(calls.at(-1)?.body).toEqual({ avatar: { seed: "Ash", colour: "mint" } });

    const before = calls.length;
    fireEvent.click(you.getByRole("button", { name: "New face" }));
    await waitFor(() => expect(calls).toHaveLength(before + 1));
    const dice = calls.at(-1)?.body as { avatar: { seed: string; colour: string } };
    expect(dice.avatar.colour).toBe("mint");
    expect(dice.avatar.seed).not.toBe("Ash");
    expect(dice.avatar.seed.length).toBeGreaterThan(3);
  });

  it("You: a person or a robot ninja, the chosen one marked; the dice and a colour keep it (unit S38)", async () => {
    const calls = desk({ "PATCH /api/me": (body: object) => ({ ...ash, ...body }) });
    render(<Settings />);
    const you = within(well("You"));
    const kinds = within(you.getByRole("radiogroup", { name: "Face" }));
    const person = kinds.getByRole("radio", { name: "A person" });
    const robot = kinds.getByRole("radio", { name: "A robot ninja" });
    // Beside the dice, an icon alone each, titled, as Theme's two choices; the chosen one marked.
    expect(person.closest(".my-face")?.querySelector(".dice")).toBeTruthy();
    for (const [chip, label] of [
      [person, "A person"],
      [robot, "A robot ninja"],
    ] as const) {
      expect(chip.getAttribute("title")).toBe(label);
      expect(chip.getAttribute("aria-label")).toBe(label);
      expect(chip.textContent).toBe("");
      expect(chip.querySelector("svg")).toBeTruthy();
    }
    // A face without a kind is a person.
    expect(person.className).toBe("chip sky press");
    expect(person.getAttribute("aria-checked")).toBe("true");
    expect(robot.className).toBe("chip press");
    expect(robot.getAttribute("aria-checked")).toBe("false");
    const face = () => well("You").querySelector(".face.large svg")?.innerHTML;
    // What the face would show for an avatar, as the page writes it.
    const drawn = (avatar: Avatar) => {
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.innerHTML = avatarSvg(avatar);
      return svg.innerHTML;
    };
    expect(face()).toBe(drawn(ash.avatar));

    // The chosen one again saves nothing; the other saves the kind, the seed and colour kept.
    fireEvent.click(person);
    fireEvent.click(robot);
    await waitFor(() => expect(useDesk.getState().state?.me?.avatar.kind).toBe("robot"));
    const patches = () => calls.filter((call) => call.method === "PATCH").map((call) => call.body);
    expect(patches()).toEqual([{ avatar: { seed: "Ash", colour: "lilac", kind: "robot" } }]);
    expect(robot.className).toBe("chip sky press");
    expect(robot.getAttribute("aria-checked")).toBe("true");
    expect(person.getAttribute("aria-checked")).toBe("false");
    expect(face()).toBe(drawn({ seed: "Ash", colour: "lilac", kind: "robot" }));
    expect(face()).not.toBe(drawn(ash.avatar));

    // The dice rolls a new robot; a colour keeps the robot too.
    fireEvent.click(you.getByRole("button", { name: "New face" }));
    await waitFor(() => expect(useDesk.getState().state?.me?.avatar.seed).not.toBe("Ash"));
    const rolled = useDesk.getState().state?.me?.avatar as Avatar;
    expect(calls.at(-1)?.body).toEqual({ avatar: rolled });
    expect(rolled).toEqual({ seed: expect.any(String), colour: "lilac", kind: "robot" });
    expect(face()).toBe(drawn(rolled));
    fireEvent.click(you.getByRole("radio", { name: "mint" }));
    await waitFor(() => expect(useDesk.getState().state?.me?.avatar.colour).toBe("mint"));
    expect(calls.at(-1)?.body).toEqual({ avatar: { ...rolled, colour: "mint" } });
    expect(robot.getAttribute("aria-checked")).toBe("true");

    // Back to a person, the new seed and the colour kept.
    fireEvent.click(person);
    await waitFor(() => expect(useDesk.getState().state?.me?.avatar.kind).toBe("person"));
    expect(calls.at(-1)?.body).toEqual({ avatar: { ...rolled, colour: "mint", kind: "person" } });
    expect(person.getAttribute("aria-checked")).toBe("true");
    expect(patches()).toHaveLength(4);
  });

  it("You: a name that is taken is said, and an empty one goes back", async () => {
    desk();
    render(<Settings />);
    const name = within(well("You")).getByLabelText("Name") as HTMLInputElement;
    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "Bob" } });
    fireEvent.blur(name);
    expect((await screen.findByRole("alert")).textContent).toBe("nothing for PATCH /api/me");

    fireEvent.focus(name);
    fireEvent.change(name, { target: { value: "  " } });
    fireEvent.blur(name);
    expect(name.value).toBe("Ash");
  });

  it("You: a name or face changed elsewhere shows here", () => {
    desk();
    render(<Settings />);
    act(() =>
      useDesk.getState().setState(deskState({ ...ash, name: "Ash Two" }, { people: [bob, lady] })),
    );
    expect((within(well("You")).getByLabelText("Name") as HTMLInputElement).value).toBe("Ash Two");
  });

  it("Hub: the address, and a mint dot when connected, red when not", () => {
    desk();
    render(<Settings />);
    const hub = within(well("Hub"));
    expect(hub.getByText("http://127.0.0.1:4500")).toBeTruthy();
    expect(hub.getByRole("img", { name: "Connected" }).className).toBe("linked on");
    act(() => {
      const state = deskState(ash);
      useDesk.getState().setState({ ...state, hub: { ...state.hub, connected: false } });
    });
    expect(hub.getByRole("img", { name: "Not connected" }).className).toBe("linked");
  });

  it("Agent: a tile for each, one not installed dull with why; the model; the permission", async () => {
    const calls = desk({
      "PATCH /api/settings": (body: object) => saved(body as Partial<SettingsShape>),
    });
    render(<Settings />);
    const box = within(well("Agent"));
    const claude = await box.findByRole("radio", { name: "Claude Code" });
    expect(claude.getAttribute("aria-checked")).toBe("true");
    expect(claude.className).toContain("on");
    const codex = box.getByRole("radio", { name: "Codex" }) as HTMLButtonElement;
    expect(codex.disabled).toBe(true);
    expect(codex.textContent).toContain("codex was not found on PATH.");
    expect(codex.title).toBe("Codex: codex was not found on PATH.");

    const model = box.getByLabelText("Model") as HTMLSelectElement;
    expect([...model.options].map((option) => option.textContent)).toEqual([
      "default",
      "opus",
      "sonnet",
      "haiku",
    ]);
    fireEvent.change(model, { target: { value: "haiku" } });
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ model: "haiku" }));
    fireEvent.change(model, { target: { value: "" } });
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ model: null }));

    const permission = within(box.getByRole("radiogroup", { name: "Permission" }));
    expect(permission.getAllByRole("radio").map((chip) => chip.getAttribute("aria-label"))).toEqual(
      ["ask", "edits", "full"],
    );
    expect(permission.getByRole("radio", { name: "edits" }).className).toContain("sky");
    fireEvent.click(permission.getByRole("radio", { name: "ask" }));
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ permission: "ask" }));
    await waitFor(() =>
      expect(permission.getByRole("radio", { name: "ask" }).getAttribute("aria-checked")).toBe(
        "true",
      ),
    );

    fireEvent.click(box.getByRole("radio", { name: "Scripted agent" }));
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ agent: "fake", model: null }));
    await waitFor(() =>
      expect(
        [...(box.getByLabelText("Model") as HTMLSelectElement).options].map((o) => o.value),
      ).toEqual(["", "demo-1"]),
    );
  });

  it("Folders: the saved ones with a ✕ each, and + opens the folder picker", async () => {
    const calls = desk({
      "PATCH /api/settings": (body: object) => saved(body as Partial<SettingsShape>),
    });
    render(<Settings />);
    const folders = within(well("Folders"));
    expect(await folders.findByText("~/projects/feed-service")).toBeTruthy();
    fireEvent.click(
      folders.getByRole("button", { name: "Forget /home/ash/projects/feed-service" }),
    );
    await waitFor(() => expect(calls.at(-1)?.body).toEqual({ folders: [] }));
    await waitFor(() => expect(folders.queryByText("~/projects/feed-service")).toBeNull());

    fireEvent.click(folders.getByRole("button", { name: "Add a folder" }));
    expect(await screen.findByRole("dialog", { name: "Choose a folder" })).toBeTruthy();
  });

  it("Extensions: Installed, each with its icon, name, switch and ✕, its error in red; adding one by its path", async () => {
    const tally = extensionInfo("tally");
    const plain = extensionInfo("plain", { icon: null, view: null });
    const broken = extensionInfo("broken", { icon: null, view: null, error: "boom" });
    const twin = extensionInfo("tally", {
      path: "/elsewhere/tally",
      icon: null,
      view: null,
      error: "another extension has this id",
    });
    act(() => useDesk.setState({ extensions: [tally, plain, broken, twin] }));
    const calls = desk({
      "PATCH /api/extensions/tally": { ...tally, enabled: false },
      "DELETE /api/extensions/plain": null,
      "POST /api/extensions": extensionInfo("new"),
    });
    render(<Settings />);
    const box = within(well("Extensions"));
    const rows = box.getByRole("list", { name: "Installed" }).querySelectorAll("li");
    expect(rows).toHaveLength(4);
    // Its icon, drawn in the words' colour (a mask), so a black mark shows in the dark theme.
    const icon = rows[0]?.querySelector<HTMLElement>(".picture .kind-icon");
    expect(icon?.style.getPropertyValue("--kind-icon")).toBe('url("/extensions/tally/icon.svg")');
    expect(rows[1]?.querySelector(".kind-icon")).toBeNull();
    expect(rows[1]?.querySelector(".picture svg")).not.toBeNull();
    expect(rows[2]?.querySelector(".trouble")?.textContent).toBe("boom");
    expect(rows[0]?.querySelector(".trouble")).toBeNull();

    const switches = box.getAllByRole("switch");
    expect(switches.map((one) => one.getAttribute("aria-checked"))).toEqual([
      "true",
      "true",
      "true",
      "true",
    ]);
    // The second extension with one id cannot be switched: the first has the id.
    expect((switches[3] as HTMLButtonElement).disabled).toBe(true);
    expect((switches[0] as HTMLButtonElement).title).toBe("Switch Tally off");

    fireEvent.click(switches[0] as HTMLElement);
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: "PATCH",
        path: "/api/extensions/tally",
        body: { enabled: false },
      }),
    );
    fireEvent.click(box.getByRole("button", { name: "Remove Plain" }));
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/extensions/plain" }),
    );

    const add = box.getByRole("button", { name: "Add the extension" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    const field = box.getByLabelText("An extension's folder") as HTMLInputElement;
    fireEvent.change(field, { target: { value: " /home/ash/github/spot/extensions/tally " } });
    fireEvent.click(add);
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: "POST",
        path: "/api/extensions",
        body: { path: "/home/ash/github/spot/extensions/tally" },
      }),
    );
    await waitFor(() => expect(field.value).toBe(""));

    // The list follows the desk's extensions event.
    act(() => useDesk.getState().take("extensions", [tally]));
    expect(well("Extensions").querySelectorAll("li")).toHaveLength(1);
  });

  it("Extensions: Installed, Available and Add from a folder, from the store's extensions (unit S27)", async () => {
    const tally = extensionInfo("tally", {
      description: "Counts what you tell it to.",
      adds: { kinds: 2, agents: 0, routes: 1 },
    });
    const off = extensionInfo("quiet", {
      enabled: false,
      adds: { kinds: 1, agents: 0, routes: 0 },
    });
    const github = extensionInfo("github", {
      name: "GitHub",
      description: "Pull requests as artifacts.",
      shipped: true,
      installed: false,
      enabled: false,
      view: null,
      adds: { kinds: 2, agents: 0, routes: 0 },
    });
    act(() => useDesk.setState({ extensions: [tally, off, github] }));
    const calls = desk({
      "POST /api/extensions": { ...github, installed: true, enabled: true },
      "PATCH /api/extensions/quiet": { ...off, enabled: true },
      "DELETE /api/extensions/tally": null,
    });
    render(<Settings />);
    const box = within(well("Extensions"));
    expect(box.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Installed",
      "Available",
      "Add from a folder",
    ]);

    // Installed: the picture, the name and version, what it does, what it adds (when on).
    const installed = within(box.getByRole("list", { name: "Installed" }));
    const rows = installed.getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(
      rows[0]
        ?.querySelector<HTMLElement>(".picture .kind-icon")
        ?.style.getPropertyValue("--kind-icon"),
    ).toBe('url("/extensions/tally/icon.svg")');
    expect(rows[0]?.querySelector(".name")?.textContent).toBe("Tally 0.1.0");
    expect(rows[0]?.querySelector(".description")?.textContent).toBe("Counts what you tell it to.");
    expect(rows[0]?.querySelector(".description")?.getAttribute("title")).toBe(
      "Counts what you tell it to.",
    );
    expect(rows[0]?.querySelector(".adds")?.textContent).toBe("a page · 2 artifact kinds");
    expect(rows[0]?.querySelector(".adds")?.classList.contains("off")).toBe(false);
    // One that is off adds nothing: its line is still there (unit S37), dim, "Off" while the desk
    // does not know what it would add.
    expect(rows[1]?.querySelector(".adds")?.textContent).toBe("Off");
    expect(rows[1]?.querySelector(".adds")?.classList.contains("off")).toBe(true);
    expect(rows[1]?.querySelector(".description")).toBeNull();
    expect(installed.queryByRole("button", { name: /^Install/ })).toBeNull();

    // Available: the ones Spot ships, not installed, each with Install and no switch.
    const available = within(box.getByRole("list", { name: "Available" }));
    expect(available.getAllByRole("listitem")).toHaveLength(1);
    expect(available.queryByRole("switch")).toBeNull();
    expect(available.queryByRole("button", { name: /^Remove/ })).toBeNull();
    expect(available.getByText("Pull requests as artifacts.")).toBeTruthy();
    const install = available.getByRole("button", { name: "Install GitHub" });
    expect(install.textContent).toBe("Install");

    // The warning about adding one from a folder.
    const warning = well("Extensions").querySelector("p.warning");
    expect(warning?.textContent).toMatch(/runs with your own rights/);
    expect(warning?.textContent).toMatch(/Add only one you would run yourself\./);

    fireEvent.click(install);
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: "POST",
        path: "/api/extensions",
        body: { id: "github" },
      }),
    );
    fireEvent.click(installed.getByRole("switch", { name: "Quiet" }));
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: "PATCH",
        path: "/api/extensions/quiet",
        body: { enabled: true },
      }),
    );
    fireEvent.click(installed.getByRole("button", { name: "Remove Tally" }));
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/extensions/tally" }),
    );

    // Installed (the desk's extensions event): it moves from Available to Installed.
    act(() =>
      useDesk
        .getState()
        .take("extensions", [tally, off, { ...github, installed: true, enabled: true }]),
    );
    expect(box.queryByRole("list", { name: "Available" })).toBeNull();
    expect(box.queryByRole("heading", { name: "Available" })).toBeNull();
    expect(
      within(box.getByRole("list", { name: "Installed" })).getAllByRole("listitem"),
    ).toHaveLength(3);
  });

  it("Extensions: the line of what it adds is there on and off, so the switch stays put (unit S37)", () => {
    const adds = { kinds: 2, agents: 0, routes: 17 };
    const on = extensionInfo("github", { name: "GitHub", adds, wouldAdd: adds });
    // Off, after it was on: the desk knows what it would add without starting it.
    const known = extensionInfo("tally", {
      name: "Tally",
      enabled: false,
      wouldAdd: { kinds: 1, agents: 1, routes: 1 },
    });
    // Off, never on while the desk has run: "Off".
    const unknown = extensionInfo("quiet", { name: "Quiet", enabled: false });
    // On, and it did not load: its line is there, empty; its error says why.
    const broken = extensionInfo("broken", { name: "Broken", error: "boom", wouldAdd: adds });
    act(() => useDesk.setState({ extensions: [on, known, unknown, broken] }));
    render(<Settings />);
    const rows = [...well("Extensions").querySelectorAll<HTMLElement>("li.extension")];
    const line = (row: HTMLElement | undefined) => row?.querySelector<HTMLElement>(".what .adds");
    expect(rows.map((row) => line(row)?.textContent)).toEqual([
      "a page · 2 artifact kinds",
      "a page · 1 artifact kind · 1 agent",
      "Off",
      "\u00a0",
    ]);
    expect(rows.map((row) => line(row)?.classList.contains("off"))).toEqual([
      false,
      true,
      true,
      false,
    ]);
    expect(line(rows[1])?.title).toBe("a page · 1 artifact kind · 1 agent");
    expect(line(rows[2])?.hasAttribute("title")).toBe(false);
    expect(rows[3]?.querySelector(".trouble")?.textContent).toBe("boom");

    // Switched off, the same words, dim; on again, as they were.
    act(() =>
      useDesk
        .getState()
        .take("extensions", [{ ...on, enabled: false, adds: { kinds: 0, agents: 0, routes: 0 } }]),
    );
    const off = well("Extensions").querySelector<HTMLElement>("li.extension .adds");
    expect(off?.textContent).toBe("a page · 2 artifact kinds");
    expect(off?.classList.contains("off")).toBe(true);
    act(() => useDesk.getState().take("extensions", [on]));
    expect(well("Extensions").querySelector("li.extension .adds")?.classList.contains("off")).toBe(
      false,
    );

    // One Spot ships that is not installed has no such line.
    expect(addsWords({ ...on, installed: false, enabled: false })).toBe("");
  });

  it("Extensions: 'None yet.' when none is installed, and no Available when Spot ships none to install", () => {
    desk();
    render(<Settings />);
    const box = within(well("Extensions"));
    expect(box.getByText("None yet.")).toBeTruthy();
    expect(box.queryByRole("list", { name: "Installed" })).toBeNull();
    expect(box.queryByRole("list", { name: "Available" })).toBeNull();
    expect(box.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual([
      "Installed",
      "Add from a folder",
    ]);
    expect(well("Extensions").querySelector("p.warning")).not.toBeNull();
  });

  it("Extensions: what the desk refuses is said on a slip", async () => {
    desk();
    render(<Settings />);
    const box = within(well("Extensions"));
    fireEvent.change(box.getByLabelText("An extension's folder"), {
      target: { value: "relative" },
    });
    fireEvent.click(box.getByRole("button", { name: "Add the extension" }));
    expect((await box.findByRole("alert")).textContent).toBe("nothing for POST /api/extensions");
  });
});
