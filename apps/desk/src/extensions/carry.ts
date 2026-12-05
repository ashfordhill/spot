import { existsSync, readdirSync, renameSync, rmdirSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { type ExtensionSetting, ExtensionSetting as SettingSchema } from "@spot/core";
import type { Store } from "../store.ts";
import { readManifest } from "./loader.ts";

/*
 * A desk that starts on a home kept before unit S27, when an extension was a plugin, carries it
 * over once, so nothing a person had is lost:
 *
 *   <SPOT_HOME>/plugins/       becomes  <SPOT_HOME>/extensions/
 *   <SPOT_HOME>/plugin-data/   becomes  <SPOT_HOME>/extension-data/
 *   Settings.plugins           becomes  Settings.extensions
 *
 * A plugin added by its folder stays added by its folder; one of the plugins folder keeps its
 * switch under its new path. One whose folder is gone, and which Spot now ships under the same
 * folder name (Tally, from the repository's old `plugins/`), is installed as the shipped one.
 * Nothing is done twice: once `extensions` is there with something in it, the old folders are left
 * alone, and once Settings.extensions is kept, the old setting is.
 */

type OldSetting = { path?: unknown; enabled?: unknown };

/** A folder with nothing in it (one a desk made at start, before it had anything to keep). */
const emptyFolder = (path: string): boolean => {
  try {
    return readdirSync(path).length === 0;
  } catch {
    return false;
  }
};

/** Carries an old home over; says in the log what it carried. */
export function carryOver(
  home: string,
  store: Store,
  shippedFolder: string,
  log: (line: string) => void = () => {},
): void {
  for (const [old, now] of [
    ["plugins", "extensions"],
    ["plugin-data", "extension-data"],
  ] as const) {
    const from = join(home, old);
    const to = join(home, now);
    if (existsSync(from) && (!existsSync(to) || emptyFolder(to))) {
      if (existsSync(to)) rmdirSync(to);
      renameSync(from, to);
      log(`Carried ${from} over to ${to}.`);
    }
  }

  const rows = store.db
    .prepare("SELECT key, value FROM settings WHERE key IN ('plugins', 'extensions')")
    .all();
  const old = rows.find((row) => row.key === "plugins");
  if (!old) return;
  if (!rows.some((row) => row.key === "extensions")) {
    let list: OldSetting[] = [];
    try {
      const value = JSON.parse(String(old.value));
      if (Array.isArray(value)) list = value as OldSetting[];
    } catch {
      list = [];
    }
    const carried = list.flatMap((one) => {
      const setting = carriedSetting(one, home, shippedFolder);
      return setting ? [setting] : [];
    });
    store.patchSettings({ extensions: carried });
    log(`Carried ${carried.length} plugin setting(s) over to extensions.`);
  }
  store.db.prepare("DELETE FROM settings WHERE key = 'plugins'").run();
}

/** One old plugin setting as an extension's. */
function carriedSetting(
  old: OldSetting,
  home: string,
  shippedFolder: string,
): ExtensionSetting | null {
  if (typeof old.path !== "string" || typeof old.enabled !== "boolean") return null;
  const enabled = old.enabled;
  const path = resolve(old.path);
  if (dirname(path) === join(home, "plugins")) {
    return { path: join(home, "extensions", basename(path)), enabled };
  }
  if (!existsSync(path)) {
    const read = readManifest(join(shippedFolder, basename(path)));
    if (read.manifest) return { id: read.manifest.id, enabled };
  }
  const setting = SettingSchema.safeParse({ path, enabled });
  return setting.success ? setting.data : null;
}
