import { type Dirent, readdirSync, statSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import type { FolderList } from "@spot/core";
import { HttpError } from "./errors.ts";

/*
 * Folders on this machine, for the folder picker (`GET /api/folders`) and for the folders saved in
 * the settings.
 */

const isFolder = (path: string): boolean => {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
};

/** A link counts when it leads to a folder. */
const leadsToFolder = (under: string, entry: Dirent): boolean =>
  entry.isDirectory() || (entry.isSymbolicLink() && isFolder(join(under, entry.name)));

/**
 * The folders inside `under` (resolved from `base` when it is relative): their names only, never
 * files, none whose name begins with a dot, sorted by name. 400 when `under` is not a folder.
 */
export function listFolders(under: string, base: string): FolderList {
  const path = resolve(base, under);
  let entries: Dirent[];
  try {
    entries = readdirSync(path, { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const why = code === "EACCES" || code === "EPERM" ? "cannot be read" : "is not a folder";
    throw new HttpError(400, `${path} ${why}.`);
  }
  const folders = entries
    .filter((entry) => !entry.name.startsWith(".") && leadsToFolder(path, entry))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));
  const parent = dirname(path);
  return { path, parent: parent === path ? null : parent, folders };
}

/** The folders, each an absolute path to a folder that exists, without repeats; 400 otherwise. */
export function checkFolders(folders: string[]): string[] {
  const checked = folders.map((folder) => {
    if (!isAbsolute(folder) || !isFolder(folder)) {
      throw new HttpError(400, `${folder} is not a folder on this machine.`);
    }
    return resolve(folder);
  });
  return [...new Set(checked)];
}
