import { describe, expect, it } from "vitest";
import { PluginInfo, PluginManifest } from "./schemas.ts";

describe("a plugin's manifest", () => {
  const good = { id: "tally", name: "Tally", version: "0.1.0" };

  it("takes the example of the design, and icon, view and main may be left out", () => {
    const example = { ...good, icon: "icon.svg", view: "view/index.html", main: "main.js" };
    expect(PluginManifest.parse(example)).toEqual(example);
    expect(PluginManifest.parse(good)).toEqual(good);
  });

  it("wants an id of lowercase letters, digits and dashes, a name and a version", () => {
    for (const id of ["Tally", "tal ly", "tally_2", "", "tälly"]) {
      expect(PluginManifest.safeParse({ ...good, id }).success, id).toBe(false);
    }
    expect(PluginManifest.safeParse({ ...good, id: "my-plugin-2" }).success).toBe(true);
    expect(PluginManifest.safeParse({ ...good, name: " " }).success).toBe(false);
    expect(PluginManifest.safeParse({ id: "tally", name: "Tally" }).success).toBe(false);
  });

  it("refuses a file that is not named from the plugin's own folder", () => {
    for (const view of ["/etc/passwd", "../other/index.html", "view/../../x", "C:/x", "a\\b"]) {
      expect(PluginManifest.safeParse({ ...good, view }).success, view).toBe(false);
    }
    expect(PluginManifest.safeParse({ ...good, view: "./view/index.html" }).success).toBe(true);
  });

  it("gives PluginInfo the same ids", () => {
    const info = { ...good, path: "/p", enabled: true, icon: null, view: null, error: null };
    expect(PluginInfo.parse(info)).toEqual(info);
    expect(PluginInfo.safeParse({ ...info, id: "Tally" }).success).toBe(false);
  });
});
