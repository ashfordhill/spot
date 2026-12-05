import { afterAll } from "vitest";

/*
 * Nothing a test does leaves this machine (unit S29). The desk's tests and the extensions' run the
 * GitHub extension, whose real source reaches GitHub with the global `fetch`: here that fetch
 * answers only for this machine (the test hubs and desks on 127.0.0.1). Anything else is refused
 * at once, noted, and the file fails at its end, naming what was asked: a test can never write to,
 * or read from, the real GitHub, even by mistake. `globalThis.spotReached` is the note, for the
 * test that checks this guard (extensions/github/no-network.test.js).
 */

const LOCAL = new Set(["127.0.0.1", "localhost", "[::1]"]);
const real = globalThis.fetch;
const reached = [];
globalThis.spotReached = reached;

globalThis.fetch = (input, init) => {
  const address = typeof input === "string" || input instanceof URL ? String(input) : input.url;
  let host = "";
  try {
    host = new URL(address).hostname;
  } catch {
    host = "";
  }
  if (LOCAL.has(host)) return real(input, init);
  reached.push(address);
  return Promise.reject(new TypeError(`A test asked ${address}: nothing leaves this machine.`));
};

afterAll(() => {
  if (reached.length > 0) {
    throw new Error(`A test reached the network: ${[...new Set(reached)].join(", ")}`);
  }
});
