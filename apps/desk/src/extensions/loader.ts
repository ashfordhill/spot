import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import type { ServerResponse } from "node:http";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  DUPLICATE_EXTENSION,
  type ExtensionAdds,
  type ExtensionInfo,
  ExtensionManifest,
  type ExtensionSetting,
} from "@spot/core";
import { HttpError, parse } from "../errors.ts";
import { Events } from "../events.ts";
import { inside } from "../static.ts";
import { type ExtensionHost, ExtensionRuntime, fileUrl, type Spot } from "./api.ts";

/*
 * Extensions (design section 9, docs/extensions.md): folders with a `spot-extension.json`. An
 * extension is installed by choice (unit S27): Spot ships some in the repository's `extensions/`
 * folder, each available until the person installs it; a person adds their own
 * from a folder; and any folder dropped in `<SPOT_HOME>/extensions/` is found at start. Each
 * installed one that is on and has a `main` is imported and its `activate(spot)` called; switched
 * off or removed, its `deactivate()` is called and what it added to the desk is taken away. One
 * that cannot be read or throws is listed with its error; the desk goes on without it.
 *
 * The installed list is the extensions folder's (by folder name), then those of
 * `Settings.extensions`, in the order installed: `{ id, enabled }` for one Spot ships, `{ path,
 * enabled }` for a folder (and for one of the extensions folder once it has been switched; it is on
 * until then). An id belongs to the first listed with it; another with the same id is listed with
 * the error "another extension has this id" and is not loaded. Then come the ones Spot ships that
 * are not installed, as available.
 *
 * Spot's own kinds of artifact (apps/desk/src/spot-artifacts) are activated here too, as an
 * extension's main would be, with the id "spot"; they are not listed and cannot be switched off.
 */

export const MANIFEST = "spot-extension.json";
export const DUPLICATE = DUPLICATE_EXTENSION;

/** How long `activate` and `deactivate` may take. */
const ACTIVATE_MS = 10_000;
const DEACTIVATE_MS = 5_000;

type Module = { activate?: unknown; deactivate?: unknown };

/** Where an installed extension comes from. */
type Origin =
  /** Found in `<SPOT_HOME>/extensions/`: it can be switched off, not removed. */
  | { kind: "home" }
  /** Installed from the ones Spot ships, by its id. */
  | { kind: "shipped"; id: string }
  /** Added from a folder, by its path. */
  | { kind: "path" };

type Entry = {
  path: string;
  origin: Origin;
  enabled: boolean;
  manifest: ExtensionManifest | null;
  /** Why the folder or its manifest cannot be used. */
  problem: string | null;
  /** Another extension listed before it has its id. */
  duplicate: boolean;
  /** Why it did not load (its main could not be imported, or activate threw). */
  failed: string | null;
  /** Set while it is on. */
  runtime: ExtensionRuntime | null;
  module: Module | null;
  /** On and loaded (an extension with no main is loaded once it is on). */
  live: boolean;
  /** What it registered when it was last on, while the desk has run (unit S37). */
  known: ExtensionAdds | null;
};

/** One that Spot ships. */
export type Shipped = { id: string; path: string; manifest: ExtensionManifest };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function within<T>(work: Promise<T>, ms: number, late: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(late)), ms);
  });
  return Promise.race([work, timeout]).finally(() => clearTimeout(timer));
}

const isFolder = (path: string): boolean => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** An extension's id from its folder's name, for one whose manifest cannot be read. */
const slug = (path: string): string =>
  basename(path)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "extension";

/** The folders inside `folder`, by name, hidden ones left out. */
const foldersIn = (folder: string): string[] => {
  let names: string[];
  try {
    names = readdirSync(folder).filter((name) => !name.startsWith("."));
  } catch {
    return [];
  }
  return names
    .sort((a, b) => a.localeCompare(b))
    .map((name) => join(folder, name))
    .filter(isFolder);
};

/** The extensions Spot ships in `folder`, by folder name: those with a good manifest, an id once. */
export function shippedIn(folder: string): Shipped[] {
  const found: Shipped[] = [];
  for (const path of foldersIn(folder)) {
    const read = readManifest(path);
    if (read.manifest && !found.some((one) => one.id === read.manifest.id)) {
      found.push({ id: read.manifest.id, path, manifest: read.manifest });
    }
  }
  return found;
}

/** The manifest of the extension in `path`, or why there is none to use. */
export function readManifest(
  path: string,
): { manifest: ExtensionManifest; problem: null } | { manifest: null; problem: string } {
  const fail = (problem: string) => ({ manifest: null, problem }) as const;
  if (!isFolder(path)) return fail(`${path} is not a folder.`);
  let text: string;
  try {
    text = readFileSync(join(path, MANIFEST), "utf8");
  } catch {
    return fail(`The folder has no ${MANIFEST}.`);
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return fail(`${MANIFEST} is not JSON.`);
  }
  let manifest: ExtensionManifest;
  try {
    manifest = parse(ExtensionManifest, json);
  } catch (error) {
    return fail(`${MANIFEST}: ${message(error)}`);
  }
  for (const key of ["icon", "view", "main"] as const) {
    const file = manifest[key];
    if (file === undefined) continue;
    const full = resolve(path, file);
    if (!inside(path, full)) return fail(`${key} leaves the extension's folder.`);
    if (!isFile(full)) return fail(`${key}: ${file} is not in the folder.`);
  }
  return { manifest, problem: null };
}

let loads = 0;

/** What the loader needs of the desk: the host every extension is given, less what it adds. */
export type LoaderHost = Omit<ExtensionHost, "changed" | "emit">;

export class Extensions {
  private entries: Entry[] = [];
  /** One change at a time. */
  private queue: Promise<unknown> = Promise.resolve();
  private lastSent = "";
  private closed = false;
  private readonly host: ExtensionHost;
  /** Each extension's own events, heard by its own page alone (`spot.emit`). */
  private readonly own = new Map<string, Events<string>>();
  /** Spot's own part (its kinds of artifact): its folder, while it is on. */
  private spotPart: ExtensionRuntime | null = null;

  constructor(
    host: LoaderHost,
    /** Saves `Settings.extensions`. */
    private readonly save: (extensions: ExtensionSetting[]) => void,
    /** Told the list whenever it changed. */
    private readonly changed: (list: ExtensionInfo[]) => void,
    /** The folder of the extensions Spot ships: the repository's `extensions/`. */
    readonly shippedFolder: string,
  ) {
    this.host = {
      ...host,
      changed: () => this.tell(),
      emit: (id, name, data) => this.ownEvents(id).emit(`${id}:${name}`, data),
    };
  }

  /** `<SPOT_HOME>/extensions`. */
  get folder(): string {
    return join(this.host.home, "extensions");
  }

  /** The installed ones, then the ones Spot ships that are not installed. */
  list(): ExtensionInfo[] {
    const installed = this.entries.map((entry) => this.info(entry));
    const ids = new Set(this.entries.map((entry) => this.idOf(entry)));
    const available = this.shipped()
      .filter((one) => !ids.has(one.id))
      .map((one) => this.availableInfo(one));
    return [...installed, ...available];
  }

  /** Activates Spot's own part (its kinds of artifact), as an extension's main would be. */
  startSpot(folder: string, activate: (spot: Spot) => void): void {
    const runtime = new ExtensionRuntime("spot", this.host, folder);
    activate(runtime.spot);
    this.spotPart = runtime;
  }

  /** Finds the extensions and switches on those that are on. */
  start(): Promise<void> {
    mkdirSync(this.folder, { recursive: true });
    return this.serial(() => this.reconcile());
  }

  /** Brings the extensions in line with the settings, after they were changed. */
  sync(): Promise<void> {
    return this.serial(() => this.reconcile());
  }

  /** Installs one Spot ships, by its id, and loads it at once. */
  install(id: string): Promise<ExtensionInfo> {
    return this.serial(async () => {
      const shipped = this.shipped().find((one) => one.id === id);
      if (!shipped) throw new HttpError(404, `Spot ships no extension called ${id}.`);
      const settings = this.host.settings().extensions;
      if (
        settings.some((one) => one.id === id) ||
        this.entries.some((entry) => entry.path === shipped.path)
      ) {
        throw new HttpError(409, "That extension is installed already.");
      }
      this.save([...settings, { id, enabled: true }]);
      await this.reconcile();
      const entry = this.entries.find((one) => one.path === shipped.path);
      if (!entry) throw new HttpError(500, "The extension was not listed.");
      return this.info(entry);
    });
  }

  /** Adds the extension in the folder `path` and loads it. */
  add(path: string): Promise<ExtensionInfo> {
    return this.serial(async () => {
      if (!isAbsolute(path)) {
        throw new HttpError(400, `Give the folder's whole path, from the top: ${path} is not one.`);
      }
      const full = resolve(path);
      if (!isFolder(full)) throw new HttpError(400, `${full} is not a folder.`);
      if (dirname(full) === this.folder || this.entries.some((entry) => entry.path === full)) {
        throw new HttpError(409, "That extension is added already.");
      }
      this.save([...this.host.settings().extensions, { path: full, enabled: true }]);
      await this.reconcile();
      const entry = this.entries.find((one) => one.path === full);
      if (!entry) throw new HttpError(500, "The extension was not listed.");
      return this.info(entry);
    });
  }

  /** Switches the installed extension with this id on or off. */
  setEnabled(id: string, enabled: boolean): Promise<ExtensionInfo> {
    return this.serial(async () => {
      const entry = this.owner(id) ?? this.entries.find((one) => this.idOf(one) === id);
      if (!entry) throw new HttpError(404, `There is no extension called ${id} installed.`);
      // Switching it (on again, or off) gives an extension that failed another try.
      entry.failed = null;
      const settings = this.host.settings().extensions;
      const at = settings.findIndex((one) => this.isSettingOf(one, entry));
      const setting: ExtensionSetting =
        entry.origin.kind === "shipped"
          ? { id: entry.origin.id, enabled }
          : { path: entry.path, enabled };
      const next = settings.filter((_, i) => i !== at);
      next.splice(at === -1 ? next.length : at, 0, setting);
      this.save(next);
      await this.reconcile();
      return this.info(entry);
    });
  }

  /**
   * Removes an installed extension with this id: the last one listed with it, so a second copy
   * goes before the first. One Spot ships is available again. Its data folder is kept. One in the
   * extensions folder can only be switched off.
   */
  remove(id: string): Promise<void> {
    return this.serial(async () => {
      const named = this.entries.filter((entry) => this.idOf(entry) === id);
      if (named.length === 0)
        throw new HttpError(404, `There is no extension called ${id} installed.`);
      const entry = named.filter((one) => one.origin.kind !== "home").at(-1);
      if (!entry) {
        throw new HttpError(
          403,
          `${id} is in ${this.folder}: it can be switched off here, and removed from that folder.`,
        );
      }
      this.save(this.host.settings().extensions.filter((one) => !this.isSettingOf(one, entry)));
      await this.reconcile();
    });
  }

  /** The folder whose files `/extensions/<id>/…` serves: the installed extension with the id. */
  files(id: string): string | null {
    if (id === "spot") return this.spotPart?.folder ?? null;
    return this.owner(id)?.path ?? null;
  }

  /** The extension's route for this method and path, when it is on. */
  route(id: string, method: string, path: string) {
    return this.owner(id)?.runtime?.match(method, path) ?? null;
  }

  /** Starts a stream of the extension's own events on `out` (its page's `spot.on("<id>:…")`). */
  stream(id: string, out: ServerResponse): boolean {
    if (!this.owner(id)) return false;
    this.ownEvents(id).add(out);
    return true;
  }

  /** Switches every extension off, as the desk closes. */
  close(): Promise<void> {
    return this.serial(async () => {
      this.closed = true;
      for (const entry of [...this.entries].reverse()) await this.switchOff(entry);
      this.spotPart?.dispose();
      for (const events of this.own.values()) events.close();
      this.own.clear();
    });
  }

  // ── inside ────────────────────────────────────────────────────────────────

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }

  private ownEvents(id: string): Events<string> {
    let events = this.own.get(id);
    if (!events) {
      events = new Events<string>();
      this.own.set(id, events);
    }
    return events;
  }

  /** The ones Spot ships, read now: those with a good manifest. */
  private shipped(): Shipped[] {
    return shippedIn(this.shippedFolder);
  }

  private isSettingOf(setting: ExtensionSetting, entry: Entry): boolean {
    if (entry.origin.kind === "shipped") return setting.id === entry.origin.id;
    return setting.path !== undefined && resolve(setting.path) === entry.path;
  }

  private idOf(entry: Entry): string {
    return entry.manifest?.id ?? slug(entry.path);
  }

  /** The extension an id belongs to: the first listed with it whose manifest is good. */
  private owner(id: string): Entry | null {
    return this.entries.find((entry) => entry.manifest?.id === id && !entry.duplicate) ?? null;
  }

  /** The extensions as the folder and the settings have them now. */
  private wanted(): { path: string; origin: Origin; enabled: boolean; problem: string | null }[] {
    const settings = this.host.settings().extensions;
    const switched = new Map(
      settings.flatMap((one) => (one.path ? [[resolve(one.path), one.enabled] as const] : [])),
    );
    const found = foldersIn(this.folder);
    const list: { path: string; origin: Origin; enabled: boolean; problem: string | null }[] =
      found.map((path) => ({
        path,
        origin: { kind: "home" },
        enabled: switched.get(path) ?? true,
        problem: null,
      }));
    const seen = new Set(found);
    const shipped = this.shipped();
    for (const one of settings) {
      if (one.id !== undefined) {
        const ships = shipped.find((it) => it.id === one.id);
        const path = ships?.path ?? join(this.shippedFolder, one.id);
        if (seen.has(path)) continue;
        seen.add(path);
        list.push({
          path,
          origin: { kind: "shipped", id: one.id },
          enabled: one.enabled,
          problem: ships ? null : `Spot ships no extension called ${one.id} now.`,
        });
        continue;
      }
      const path = resolve(one.path ?? "");
      // A switch for an extension of the extensions folder that is gone is left alone.
      if (seen.has(path) || dirname(path) === this.folder) continue;
      seen.add(path);
      list.push({ path, origin: { kind: "path" }, enabled: one.enabled, problem: null });
    }
    return list;
  }

  private async reconcile(): Promise<void> {
    if (this.closed) return;
    const wanted = this.wanted();
    const keep = new Set(wanted.map((one) => one.path));
    for (const entry of this.entries) if (!keep.has(entry.path)) await this.switchOff(entry);

    const before = new Map(this.entries.map((entry) => [entry.path, entry]));
    this.entries = wanted.map((one) => {
      const entry = before.get(one.path) ?? {
        path: one.path,
        origin: one.origin,
        enabled: one.enabled,
        manifest: null,
        problem: null,
        duplicate: false,
        failed: null,
        runtime: null,
        module: null,
        live: false,
        known: null,
      };
      entry.origin = one.origin;
      entry.enabled = one.enabled;
      // One that is not loaded is read again, so a manifest put right is seen.
      if (!entry.live) {
        Object.assign(
          entry,
          one.problem ? { manifest: null, problem: one.problem } : readManifest(entry.path),
        );
      }
      return entry;
    });

    const ids = new Set<string>();
    for (const entry of this.entries) {
      entry.duplicate = false;
      if (!entry.manifest) continue;
      entry.duplicate = ids.has(entry.manifest.id);
      ids.add(entry.manifest.id);
    }

    for (const entry of this.entries) {
      const wantedOn = entry.enabled && entry.manifest !== null && !entry.duplicate;
      if (entry.live && !wantedOn) await this.switchOff(entry);
      else if (!entry.live && wantedOn && entry.failed === null) await this.switchOn(entry);
    }
    this.tell();
  }

  private async switchOn(entry: Entry): Promise<void> {
    const manifest = entry.manifest;
    if (!manifest) return;
    if (!manifest.main) {
      entry.live = true;
      return;
    }
    const runtime = new ExtensionRuntime(manifest.id, this.host, entry.path);
    try {
      loads += 1;
      // A new address each time, so an extension switched on again runs its main as it is now.
      const url = `${pathToFileURL(join(entry.path, manifest.main)).href}?load=${loads}`;
      const module = (await import(/* @vite-ignore */ url)) as Module;
      if (typeof module.activate !== "function") {
        throw new Error(`${manifest.main} does not export activate(spot).`);
      }
      await within(
        Promise.resolve(module.activate(runtime.spot)),
        ACTIVATE_MS,
        `activate did not finish in ${ACTIVATE_MS / 1000} s.`,
      );
      entry.runtime = runtime;
      entry.module = module;
      entry.live = true;
    } catch (error) {
      runtime.dispose();
      entry.failed = message(error);
      this.host.log(`The extension ${manifest.id} did not load: ${entry.failed}`);
    }
  }

  private async switchOff(entry: Entry): Promise<void> {
    const { runtime, module } = entry;
    // Kept, so Settings can say what it would add while it is off (unit S37).
    if (entry.live) entry.known = this.addsOf(entry);
    entry.live = false;
    entry.runtime = null;
    entry.module = null;
    if (module && typeof module.deactivate === "function") {
      try {
        await within(
          Promise.resolve(module.deactivate()),
          DEACTIVATE_MS,
          `deactivate did not finish in ${DEACTIVATE_MS / 1000} s.`,
        );
      } catch (error) {
        this.host.log(
          `The extension ${entry.manifest?.id} did not switch off cleanly: ${message(error)}`,
        );
      }
    }
    runtime?.dispose();
  }

  /** What it has registered while on: its kinds, its agents, its routes. */
  private addsOf(entry: Entry): ExtensionAdds {
    const live = entry.manifest !== null && !entry.duplicate && entry.live;
    return {
      kinds: live ? this.host.kinds.count(this.idOf(entry)) : 0,
      agents: entry.runtime?.adds.agents ?? 0,
      routes: entry.runtime?.adds.routes ?? 0,
    };
  }

  private info(entry: Entry): ExtensionInfo {
    const { manifest, runtime } = entry;
    const id = this.idOf(entry);
    const own = manifest !== null && !entry.duplicate;
    const live = own && entry.live;
    const adds = this.addsOf(entry);
    if (live) entry.known = adds;
    return {
      id,
      name: manifest?.name ?? basename(entry.path),
      version: manifest?.version ?? "",
      description: manifest?.description ?? "",
      path: entry.path,
      shipped: entry.origin.kind === "shipped" || dirname(entry.path) === this.shippedFolder,
      installed: true,
      enabled: entry.enabled,
      icon: own && manifest.icon ? fileUrl(id, manifest.icon) : null,
      view: own && manifest.view ? fileUrl(id, manifest.view) : null,
      error: entry.problem ?? (entry.duplicate ? DUPLICATE : null) ?? entry.failed,
      adds,
      wouldAdd: entry.known,
      badge: live ? (runtime?.count ?? 0) : 0,
    };
  }

  /** One Spot ships that is not installed: nothing of it is served or loaded. */
  private availableInfo({ id, path, manifest }: Shipped): ExtensionInfo {
    return {
      id,
      name: manifest.name,
      version: manifest.version,
      description: manifest.description,
      path,
      shipped: true,
      installed: false,
      enabled: false,
      icon: null,
      view: null,
      error: null,
      adds: { kinds: 0, agents: 0, routes: 0 },
      wouldAdd: null,
      badge: 0,
    };
  }

  /** Sends the list when it is not what was sent last. */
  private tell(): void {
    const list = this.list();
    const text = JSON.stringify(list);
    if (text === this.lastSent) return;
    this.lastSent = text;
    this.changed(list);
  }
}
