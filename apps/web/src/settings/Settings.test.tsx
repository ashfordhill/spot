import type { AgentInfo, Settings as SettingsShape } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { ash, bob, deskState, fakeDesk, lady, pluginInfo, resetDesk } from "../testing.ts";
import { THEME_KEY } from "../theme/theme.ts";
import { Settings } from "./Settings.tsx";

const saved = (more: Partial<SettingsShape> = {}): SettingsShape => ({
  agent: "claude-code",
  model: null,
  permission: "edits",
  folders: ["/home/ash/projects/feed-service"],
  plugins: [],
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
  agent("fake", "Scripted agent", { models: ["fake-1"] }),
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
      "Plugins",
    ]);
    // You, Theme and Hub; Agent; Folders and Plugins: app.css stands them in three columns from a
    // page area of 1300px, in two from 860px (the first two groups one under the other), in one below.
    const columns = [...document.querySelectorAll(".wells.cols > .col")];
    expect(columns.map((col) => [...col.querySelectorAll("h2")].map((h) => h.textContent))).toEqual(
      [["You", "Theme", "Hub"], ["Agent"], ["Folders", "Plugins"]],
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

    const colours = you.getAllByRole("radio");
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
      ).toEqual(["", "fake-1"]),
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

  it("Plugins: each with its icon, name, switch and ✕, its error in red; adding one by its path", async () => {
    const tally = pluginInfo("tally");
    const plain = pluginInfo("plain", { icon: null, view: null });
    const broken = pluginInfo("broken", { icon: null, view: null, error: "boom" });
    const twin = pluginInfo("tally", {
      path: "/elsewhere/tally",
      icon: null,
      view: null,
      error: "another plugin has this id",
    });
    act(() => useDesk.setState({ plugins: [tally, plain, broken, twin] }));
    const calls = desk({
      "PATCH /api/plugins/tally": { ...tally, enabled: false },
      "DELETE /api/plugins/plain": null,
      "POST /api/plugins": pluginInfo("new"),
    });
    render(<Settings />);
    const box = within(well("Plugins"));
    const rows = well("Plugins").querySelectorAll("li");
    expect(rows).toHaveLength(4);
    expect(rows[0]?.querySelector("img")?.getAttribute("src")).toBe("/plugins/tally/icon.svg");
    expect(rows[1]?.querySelector("img")).toBeNull();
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
    // The second plugin with one id cannot be switched: the first has the id.
    expect((switches[3] as HTMLButtonElement).disabled).toBe(true);
    expect((switches[0] as HTMLButtonElement).title).toBe("Switch Tally off");

    fireEvent.click(switches[0] as HTMLElement);
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: "PATCH",
        path: "/api/plugins/tally",
        body: { enabled: false },
      }),
    );
    fireEvent.click(box.getByRole("button", { name: "Remove Plain" }));
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({ method: "DELETE", path: "/api/plugins/plain" }),
    );

    const add = box.getByRole("button", { name: "Add the plugin" }) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    const field = box.getByLabelText("A plugin's folder") as HTMLInputElement;
    fireEvent.change(field, { target: { value: " /home/ash/github/spot/plugins/tally " } });
    fireEvent.click(add);
    await waitFor(() =>
      expect(calls.at(-1)).toMatchObject({
        method: "POST",
        path: "/api/plugins",
        body: { path: "/home/ash/github/spot/plugins/tally" },
      }),
    );
    await waitFor(() => expect(field.value).toBe(""));

    // The list follows the desk's plugins event.
    act(() => useDesk.getState().take("plugins", [tally]));
    expect(well("Plugins").querySelectorAll("li")).toHaveLength(1);
  });

  it("Plugins: what the desk refuses is said on a slip", async () => {
    desk();
    render(<Settings />);
    const box = within(well("Plugins"));
    fireEvent.change(box.getByLabelText("A plugin's folder"), { target: { value: "relative" } });
    fireEvent.click(box.getByRole("button", { name: "Add the plugin" }));
    expect((await box.findByRole("alert")).textContent).toBe("nothing for POST /api/plugins");
  });
});
