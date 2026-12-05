import { createReadStream, existsSync, realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, resolve } from "node:path";
import type { FastifyReply } from "fastify";
import { HttpError } from "./errors.ts";

/*
 * The built screens (`apps/web/dist`), served with plain Node: a file when the path names one,
 * index.html for any other path, and a refusal for a path that leaves the folder.
 */

const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

export const contentType = (path: string): string =>
  types[extname(path).toLowerCase()] ?? "application/octet-stream";

/** Is `path` the folder `root` or inside it? */
export const inside = (root: string, path: string): boolean => {
  const rel = relative(root, path);
  return rel === "" || (!rel.startsWith("..") && !isAbsolute(rel));
};

const isFile = (path: string): boolean => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** Does `root` hold built screens? */
export const hasScreens = (root: string): boolean => isFile(join(root, "index.html"));

/**
 * Answers `url` (the request's path and query) from the folder `root`. 400 for a path that cannot
 * be read, 403 for one that leaves the folder.
 */
export function sendStatic(root: string, url: string, reply: FastifyReply): FastifyReply {
  let path: string;
  try {
    path = decodeURIComponent(url.split(/[?#]/, 1)[0] ?? "/");
  } catch {
    throw new HttpError(400, "That path cannot be read.");
  }
  if (path.includes("\0")) throw new HttpError(400, "That path cannot be read.");
  const top = realpathSync(root);
  const asked = resolve(top, `.${path.startsWith("/") ? path : `/${path}`}`);
  if (!inside(top, asked)) throw new HttpError(403, "That path leaves the screens' folder.");
  let file = join(top, "index.html");
  if (isFile(asked)) {
    // A link inside the folder may lead out of it.
    const real = realpathSync(asked);
    if (!inside(top, real)) throw new HttpError(403, "That path leaves the screens' folder.");
    file = real;
  }
  if (!existsSync(file)) throw new HttpError(404, "Not found.");
  return sendFile(file, reply);
}

/**
 * Answers with the file `path` (decoded, from the folder) inside `root`, as `/extensions/<id>/…` does:
 * 403 for a path that leaves the folder (symbolic links included), 404 when there is no such file.
 */
export function sendFileIn(root: string, path: string, reply: FastifyReply): FastifyReply {
  if (path.includes("\0")) throw new HttpError(400, "That path cannot be read.");
  const top = realpathSync(root);
  const asked = resolve(top, `./${path}`);
  if (!inside(top, asked)) throw new HttpError(403, "That path leaves the extension's folder.");
  if (!isFile(asked)) throw new HttpError(404, "Not found.");
  const real = realpathSync(asked);
  if (!inside(top, real)) throw new HttpError(403, "That path leaves the extension's folder.");
  return sendFile(real, reply);
}

/** Sends one file, asked for again each time (it is served from this machine). */
export function sendFile(file: string, reply: FastifyReply): FastifyReply {
  return (
    reply
      .header("content-type", contentType(file))
      .header("content-length", statSync(file).size)
      // It is served from this machine: always ask again, so a new build shows at once.
      .header("cache-control", "no-cache")
      .header("x-content-type-options", "nosniff")
      .send(createReadStream(file))
  );
}
