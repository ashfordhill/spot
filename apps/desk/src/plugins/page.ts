import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

/*
 * What the desk serves for plugins' pages: `/spot-client.js` (the desk API for a page) and
 * `/spot-tokens.css` (Spot's look: design/tokens.css, both themes, with the two fonts the dark theme
 * names inside it, so a plugin's page that links it looks like Spot without anything else; the light
 * theme uses the system's type).
 */

const require = createRequire(import.meta.url);

/** design/tokens.css. */
export const tokensFile = fileURLToPath(new URL("../../../../design/tokens.css", import.meta.url));
export const clientFile = fileURLToPath(new URL("./spot-client.js", import.meta.url));

const fonts = [
  {
    family: "Lilita One",
    weight: "400",
    file: "@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2",
  },
  {
    family: "Nunito Variable",
    weight: "200 1000",
    file: "@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2",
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
