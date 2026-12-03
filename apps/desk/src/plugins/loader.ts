import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { DUPLICATE_PLUGIN, type PluginInfo, PluginManifest, type PluginSetting } from "@spot/core";
import { HttpError, parse } from "../errors.ts";
import { inside } from "../static.ts";
import { type PluginHost, PluginRuntime } from "./api.ts";

/*
 * Plugins (design section 9): folders with a `spot-plugin.json`, found in `<SPOT_HOME>/plugins/*`
 * and at the paths in `Settings.plugins`. Each that is on and has a `main` is imported and its
 * `activate(spot)` called; switched off, its `deactivate()` is called and what it added to the
 * desk is taken away. A plugin that cannot be read or throws is listed with its error; the desk
 * goes on without it.
 *
 * The list is the plugins folder's plugins (by folder name), then the added paths (in the order
 * they were added). An id belongs to the first plugin listed with it; another with the same id is
 * listed with the error "another plugin has this id" and is not loaded.
 *
 * `Settings.plugins` holds `{ path, enabled }` for each added path, and for a plugin of the
 * plugins folder once it has been switched (it is on until then).
 */

export const MANIFEST = "spot-plugin.json";
export const DUPLICATE = DUPLICATE_PLUGIN;

/** How long `activate` and `deactivate` may take. */
const ACTIVATE_MS = 10_000;
const DEACTIVATE_MS = 5_000;

type Module = { activate?: unknown; deactivate?: unknown };

type Entry = {
  path: string;
  /** Found in `<SPOT_HOME>/plugins/`: it can be switched off, not removed. */
  inHome: boolean;
  enabled: boolean;
  manifest: PluginManifest | null;
  /** Why the folder or its manifest cannot be used. */
  problem: string | null;
  /** Another plugin listed before it has its id. */
  duplicate: boolean;
  /** Why it did not load (its main could not be imported, or activate threw). */
  failed: string | null;
  /** Set while it is on. */
  runtime: PluginRuntime | null;
  module: Module | null;
  /** On and loaded (a plugin with no main is loaded once it is on). */
  live: boolean;
};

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

/** A plugin's id from its folder's name, for one whose manifest cannot be read. */
const slug = (path: string): string =>
  basename(path)
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, "-")
    .replace(/^-+|-+$/g, "") || "plugin";

/** The manifest of the plugin in `path`, or why there is none to use. */
export function readManifest(
  path: string,
): { manifest: PluginManifest; problem: null } | { manifest: null; problem: string } {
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
  let manifest: PluginManifest;
  try {
    manifest = parse(PluginManifest, json);
  } catch (error) {
    return fail(`${MANIFEST}: ${message(error)}`);
  }
  for (const key of ["icon", "view", "main"] as const) {
    const file = manifest[key];
    if (file === undefined) continue;
    const full = resolve(path, file);
    if (!inside(path, full)) return fail(`${key} leaves the plugin's folder.`);
    if (!isFile(full)) return fail(`${key}: ${file} is not in the folder.`);
  }
  return { manifest, problem: null };
}

/** A URL under `/plugins/<id>/` for one of the plugin's files. */
const fileUrl = (id: string, file: string): string =>
  `/plugins/${id}/${file.split("/").filter(Boolean).map(encodeURIComponent).join("/")}`;

let loads = 0;

export class Plugins {
  private entries: Entry[] = [];
  /** One change at a time. */
  private queue: Promise<unknown> = Promise.resolve();
  private lastSent = "";
  private closed = false;

  constructor(
    private readonly host: PluginHost,
    /** Saves `Settings.plugins`. */
    private readonly save: (plugins: PluginSetting[]) => void,
    /** Told the list whenever it changed. */
    private readonly changed: (list: PluginInfo[]) => void,
  ) {}

  /** `<SPOT_HOME>/plugins`. */
  get folder(): string {
    return join(this.host.home, "plugins");
  }

  list(): PluginInfo[] {
    return this.entries.map((entry) => this.info(entry));
  }

  /** Finds the plugins and switches on those that are on. */
  start(): Promise<void> {
    mkdirSync(this.folder, { recursive: true });
    return this.serial(() => this.reconcile());
  }

  /** Brings the plugins in line with the settings, after they were changed. */
  sync(): Promise<void> {
    return this.serial(() => this.reconcile());
  }

  /** Adds the plugin in the folder `path` and loads it. */
  add(path: string): Promise<PluginInfo> {
    return this.serial(async () => {
      if (!isAbsolute(path)) throw new HttpError(400, "path is an absolute path.");
      const full = resolve(path);
      if (!isFolder(full)) throw new HttpError(400, `${full} is not a folder.`);
      if (dirname(full) === this.folder || this.entries.some((entry) => entry.path === full)) {
        throw new HttpError(409, "That plugin is added already.");
      }
      this.save([...this.host.settings().plugins, { path: full, enabled: true }]);
      await this.reconcile();
      const entry = this.entries.find((one) => one.path === full);
      if (!entry) throw new HttpError(500, "The plugin was not listed.");
      return this.info(entry);
    });
  }

  /** Switches the plugin with this id on or off. */
  setEnabled(id: string, enabled: boolean): Promise<PluginInfo> {
    return this.serial(async () => {
      const entry = this.owner(id) ?? this.entries.find((one) => this.idOf(one) === id);
      if (!entry) throw new HttpError(404, `There is no plugin called ${id}.`);
      // Switching it (on again, or off) gives a plugin that failed another try.
      entry.failed = null;
      const plugins = this.host
        .settings()
        .plugins.filter((one) => resolve(one.path) !== entry.path);
      const at = this.host.settings().plugins.findIndex((one) => resolve(one.path) === entry.path);
      plugins.splice(at === -1 ? plugins.length : at, 0, { path: entry.path, enabled });
      this.save(plugins);
      await this.reconcile();
      return this.info(entry);
    });
  }

  /**
   * Removes an added plugin with this id: the last one listed with it, so a second copy goes
   * before the first. One in the plugins folder can only be switched off.
   */
  remove(id: string): Promise<void> {
    return this.serial(async () => {
      const named = this.entries.filter((entry) => this.idOf(entry) === id);
      if (named.length === 0) throw new HttpError(404, `There is no plugin called ${id}.`);
      const entry = named.filter((one) => !one.inHome).at(-1);
      if (!entry) {
        throw new HttpError(
          403,
          `${id} is in ${this.folder}: it can be switched off here, and removed from that folder.`,
        );
      }
      this.save(this.host.settings().plugins.filter((one) => resolve(one.path) !== entry.path));
      await this.reconcile();
    });
  }

  /** The folder whose files `/plugins/<id>/…` serves: the plugin that has the id. */
  files(id: string): string | null {
    return this.owner(id)?.path ?? null;
  }

  /** The plugin's route for this method and path, when it is on. */
  route(id: string, method: string, path: string) {
    return this.owner(id)?.runtime?.match(method, path) ?? null;
  }

  /** Switches every plugin off, as the desk closes. */
  close(): Promise<void> {
    return this.serial(async () => {
      this.closed = true;
      for (const entry of [...this.entries].reverse()) await this.switchOff(entry);
    });
  }

  // ── inside ────────────────────────────────────────────────────────────────

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const next = this.queue.then(work, work);
    this.queue = next.catch(() => {});
    return next;
  }

  private idOf(entry: Entry): string {
    return entry.manifest?.id ?? slug(entry.path);
  }

  /** The plugin an id belongs to: the first listed with it whose manifest is good. */
  private owner(id: string): Entry | null {
    return this.entries.find((entry) => entry.manifest?.id === id && !entry.duplicate) ?? null;
  }

  /** The plugins as the folder and the settings have them now. */
  private wanted(): { path: string; inHome: boolean; enabled: boolean }[] {
    const settings = this.host
      .settings()
      .plugins.map((one) => ({ ...one, path: resolve(one.path) }));
    const switched = new Map(settings.map((one) => [one.path, one.enabled]));
    let names: string[] = [];
    try {
      names = readdirSync(this.folder).filter((name) => !name.startsWith("."));
    } catch {
      names = [];
    }
    const found = names
      .sort((a, b) => a.localeCompare(b))
      .map((name) => join(this.folder, name))
      .filter(isFolder);
    const list = found.map((path) => ({ path, inHome: true, enabled: switched.get(path) ?? true }));
    const seen = new Set(found);
    for (const one of settings) {
      // A switch for a plugin of the plugins folder that is gone is left alone.
      if (seen.has(one.path) || dirname(one.path) === this.folder) continue;
      seen.add(one.path);
      list.push({ path: one.path, inHome: false, enabled: one.enabled });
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
        inHome: one.inHome,
        enabled: one.enabled,
        manifest: null,
        problem: null,
        duplicate: false,
        failed: null,
        runtime: null,
        module: null,
        live: false,
      };
      entry.inHome = one.inHome;
      entry.enabled = one.enabled;
      // A plugin that is not loaded is read again, so a manifest put right is seen.
      if (!entry.live) Object.assign(entry, readManifest(entry.path));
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
    const runtime = new PluginRuntime(manifest.id, this.host);
    try {
      loads += 1;
      // A new address each time, so a plugin switched on again runs its main as it is now.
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
      this.host.log(`The plugin ${manifest.id} did not load: ${entry.failed}`);
    }
  }

  private async switchOff(entry: Entry): Promise<void> {
    const { runtime, module } = entry;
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
          `The plugin ${entry.manifest?.id} did not switch off cleanly: ${message(error)}`,
        );
      }
    }
    runtime?.dispose();
  }

  private info(entry: Entry): PluginInfo {
    const { manifest } = entry;
    const id = this.idOf(entry);
    const own = manifest !== null && !entry.duplicate;
    return {
      id,
      name: manifest?.name ?? basename(entry.path),
      version: manifest?.version ?? "",
      path: entry.path,
      enabled: entry.enabled,
      icon: own && manifest.icon ? fileUrl(id, manifest.icon) : null,
      view: own && manifest.view ? fileUrl(id, manifest.view) : null,
      error: entry.problem ?? (entry.duplicate ? DUPLICATE : null) ?? entry.failed,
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
