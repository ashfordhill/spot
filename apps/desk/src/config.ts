import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Person } from "@spot/core";
import { z } from "zod";

/*
 * `config.json` in the desk's home: the hub this desk joined and its token there. `me` is the
 * person as last seen, so the desk knows who it is while the hub cannot be reached.
 */

export const Config = z.object({
  hubUrl: z.string().min(1),
  token: z.string().min(1),
  me: Person,
});
export type Config = z.infer<typeof Config>;

const file = (home: string) => join(home, "config.json");

/** The saved config, or null before joining. A file that cannot be read is an error. */
export function readConfig(home: string): Config | null {
  const path = file(home);
  if (!existsSync(path)) return null;
  const result = Config.safeParse(JSON.parse(readFileSync(path, "utf8")));
  if (!result.success) throw new Error(`${path} is not a desk's config: ${result.error.message}`);
  return result.data;
}

/** Saves the config, readable by its owner only (it holds the token). */
export function writeConfig(home: string, config: Config): void {
  mkdirSync(home, { recursive: true });
  const path = file(home);
  const next = `${path}.next`;
  writeFileSync(next, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
  renameSync(next, path);
}
