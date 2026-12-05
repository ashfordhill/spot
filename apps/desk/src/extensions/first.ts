import { join } from "node:path";
import type { ExtensionSetting } from "@spot/core";
import type { Store } from "../store.ts";
import { readManifest } from "./loader.ts";

/*
 * Where a desk starts (unit S40; the owner: "take out Tally so it's not enabled by default (but
 * GitHub should be enabled by default)"). A desk whose home is made for the first time (no
 * `desk.db` yet) starts with these extensions Spot ships installed and switched on: GitHub alone.
 * It is where a desk starts, not a rule: switched off or removed, an extension stays so across
 * restarts (the settings keep it), and a desk that exists already keeps what it has. Every other
 * extension Spot ships, Tally among them, is installed by choice from Settings, Extensions.
 */

/** The extensions Spot ships that a new desk starts with, by id, in the order installed. */
export const FIRST_EXTENSIONS: readonly string[] = ["github"];

/**
 * Installs `ids` (each one Spot ships, in `shippedFolder`) on a desk whose home was just made:
 * `fresh` is true only when its `desk.db` did not exist before the desk opened it. Ones Spot does
 * not ship there are left out. Says in the log what it installed.
 */
export function startWith(
  store: Store,
  shippedFolder: string,
  ids: readonly string[],
  fresh: boolean,
  log: (line: string) => void = () => {},
): void {
  if (!fresh || ids.length === 0) return;
  const shipped = ids.filter((id) => readManifest(join(shippedFolder, id)).manifest?.id === id);
  if (shipped.length === 0) return;
  const list: ExtensionSetting[] = shipped.map((id) => ({ id, enabled: true }));
  store.patchSettings({ extensions: list });
  log(`A new desk: ${shipped.join(", ")} installed and on.`);
}
