import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

/*
 * What the desk serves for extensions' pages: `/spot-client.js` (the desk API for a page) and
 * `/spot-tokens.css` (Spot's look: design/tokens.css, both themes, with the fonts inside it: the
 * dark theme's title font and the content's, Figtree, which both themes use (unit S38), so an
 * extension's page that links it looks like Spot without anything else; the light theme's titles
 * are in the system's type).
 */

const require = createRequire(import.meta.url);

/** design/tokens.css. */
export const tokensFile = fileURLToPath(new URL("../../../../design/tokens.css", import.meta.url));
export const clientFile = fileURLToPath(new URL("./spot-client.js", import.meta.url));

const fonts = [
  {
    family: "Space Grotesk Variable",
    weight: "300 700",
    file: "@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  },
  {
    family: "Figtree Variable",
    weight: "300 900",
    file: "@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2",
  },
];

let sheet: string | null = null;

/** The tokens stylesheet, with the fonts as data. Read once. */
export function tokensSheet(): string {
  if (sheet !== null) return sheet;
  const faces = fonts.map(({ family, weight, file }) => {
    const data = readFileSync(require.resolve(file)).toString("base64");
    return [
      "@font-face {",
      `  font-family: "${family}";`,
      "  font-style: normal;",
      "  font-display: swap;",
      `  font-weight: ${weight};`,
      `  src: url("data:font/woff2;base64,${data}") format("woff2");`,
      "}",
    ].join("\n");
  });
  sheet = `${faces.join("\n\n")}\n\n${readFileSync(tokensFile, "utf8")}`;
  return sheet;
}

/** `/spot-client.js`, as it is in the repository. */
export function clientScript(): string {
  return readFileSync(clientFile, "utf8");
}
