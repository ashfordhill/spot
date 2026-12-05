/*
 * What the seeding scripts share (tools/seed-demo.mjs, tools/examples.mjs): calling a hub or a desk,
 * and waiting for something to happen.
 */

export const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

/**
 * Calls `base` + `path`. `body` goes as JSON, `raw` as text (or as `type` says: a PDF's bytes,
 * unit S31); `token` as the hub's bearer token;
 * `at` as the time of what it does (x-spot-at: honoured only in seed mode, SPOT_SEED=1; unit S23).
 * Answers the JSON (null for 204); throws with the status and the answer otherwise.
 */
export async function call(base, path, { method = "GET", body, token, raw, type, at } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (at) headers["x-spot-at"] = at;
  if (body !== undefined && !raw) headers["content-type"] = "application/json";
  if (raw) headers["content-type"] = type ?? "text/plain";
  const res = await fetch(`${base}${path}`, {
    method,
    headers,
    body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  if (!res.ok) throw new Error(`${method} ${base}${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

/** Reads until `ok` likes what `read` gives, and gives it; throws after `ms`. */
export async function until(what, read, ok, ms = 120_000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await read();
    if (ok(value)) return value;
    if (Date.now() > end) throw new Error(`Gave up after ${ms / 1000} s waiting for ${what}.`);
    await sleep(250);
  }
}
