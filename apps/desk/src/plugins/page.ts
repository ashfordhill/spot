import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** design/tokens.css. */
export const tokensFile = fileURLToPath(new URL("../../../../design/tokens.css", import.meta.url));
export const clientFile = fileURLToPath(new URL("./spot-client.js", import.meta.url));

/** Serve the same theme used by the app and offline mock. */
export function tokensSheet(): string {
  return readFileSync(tokensFile, "utf8");
}

/** `/spot-client.js`, as it is in the repository. */
export function clientScript(): string {
  return readFileSync(clientFile, "utf8");
}
