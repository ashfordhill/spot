import { createRequire } from "node:module";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { safeBody, safeHref, safeSrc } from "./view/safe.js";

/*
 * A comment as GitHub draws it is other people's content: the page never puts it in as it comes
 * (view/safe.js). Here, in a document that would run scripts if any came through. The mouse tests
 * show the same in a real browser.
 */

// jsdom is the web app's (its tests' document); the extension has no packages of its own.
const { JSDOM } = createRequire(new URL("../../apps/web/package.json", import.meta.url))("jsdom");

let dom;
let doc;
beforeAll(() => {
  dom = new JSDOM("<!doctype html><body></body>", {
    runScripts: "dangerously",
    url: "http://127.0.0.1:4510/",
  });
  doc = dom.window.document;
  globalThis.DOMParser = dom.window.DOMParser;
});
afterAll(() => {
  delete globalThis.DOMParser;
  dom.window.close();
});

/** The body made safe and put in the document: its HTML. */
function shown(html) {
  const box = doc.createElement("div");
  box.append(safeBody(html, doc));
  doc.body.append(box);
  return box;
}

const HOSTILE = [
  "<p>Hello <script>window.ran = 'script'</script>there</p>",
  `<img src="https://avatars.githubusercontent.com/u/1" onerror="window.ran = 'onerror'">`,
  `<img src="x" onerror="window.ran = 'onerror'">`,
  `<a href="javascript:window.ran = 'link'">press</a>`,
  `<a href=" JaVaScRiPt:window.ran = 'link'">press</a>`,
  `<form action="https://example.com/steal"><input name="token"><button>Send</button></form>`,
  `<iframe src="https://example.com/"></iframe><frame src="https://example.com/">`,
  `<object data="x.swf"></object><embed src="x.swf">`,
  `<svg><script>window.ran = 'svg'</script></svg>`,
  `<p style="position:fixed;inset:0" class="overlay" id="x" onclick="window.ran = 'click'">words</p>`,
  `<a href="data:text/html,<script>alert(1)</script>">data</a>`,
  `<meta http-equiv="refresh" content="0;url=https://example.com/"><base href="https://example.com/">`,
  `<style>body { display: none }</style><link rel="stylesheet" href="https://example.com/x.css">`,
  `<math><mi xlink:href="javascript:alert(1)">x</mi></math>`,
  `<template><script>window.ran = 'template'</script></template>`,
  `<noscript><p title="</noscript><img src=x onerror=window.ran='nos'>"></p></noscript>`,
];

describe("a comment's body", () => {
  it("runs nothing, loads nothing from elsewhere and holds no form, frame or handler", () => {
    for (const html of HOSTILE) {
      const box = shown(html);
      expect(dom.window.ran, html).toBeUndefined();
      expect(
        box.querySelector(
          "script, iframe, frame, form, input, button, object, embed, svg, style, link, meta, base, template, noscript, math",
        ),
        html,
      ).toBeNull();
      for (const node of box.querySelectorAll("*")) {
        for (const { name, value } of node.attributes) {
          expect(name.startsWith("on"), `${html}: ${name}`).toBe(false);
          expect(["style", "class", "id"], `${html}: ${name}`).not.toContain(name);
          expect(value.toLowerCase(), html).not.toContain("javascript:");
        }
      }
      for (const link of box.querySelectorAll("a[href]")) {
        expect(["http:", "https:", "mailto:"], html).toContain(new URL(link.href).protocol);
      }
      for (const image of box.querySelectorAll("img")) {
        expect(image.getAttribute("src"), html).toMatch(
          /^\/extensions\/github\/api\/picture\?src=https%3A/,
        );
      }
    }
  });

  it("keeps the words and the shape of written text", () => {
    const box = shown(
      '<p dir="auto">Use <code class="notranslate">cache.clear()</code> <strong>first</strong>; see <a href="https://github.com/o/r/pull/1">#1</a>.</p><ul><li>one</li></ul><pre><code>a\nb</code></pre><blockquote><p>quoted</p></blockquote>',
    );
    expect(box.innerHTML).toBe(
      '<p>Use <code>cache.clear()</code> <strong>first</strong>; see <a href="https://github.com/o/r/pull/1" target="_blank" rel="noopener noreferrer">#1</a>.</p><ul><li>one</li></ul><pre><code>a\nb</code></pre><blockquote><p>quoted</p></blockquote>',
    );
  });

  it("opens links in a new tab, and keeps the text of tags it does not know", () => {
    const box = shown(
      '<g-emoji class="g-emoji" alias="tada">🎉</g-emoji> <a href="/o/r/issues/2">#2</a>',
    );
    expect(box.textContent).toBe("🎉 #2");
    const link = box.querySelector("a");
    expect([link.getAttribute("href"), link.target, link.rel]).toEqual([
      "https://github.com/o/r/issues/2",
      "_blank",
      "noopener noreferrer",
    ]);
  });

  it("shows a picture through the extension's own route, and the words of one it cannot show", () => {
    const box = shown(
      '<img src="https://user-images.githubusercontent.com/1/a.png" alt="the chart"><img src="http://x/y.png" alt="plain">',
    );
    const [image] = box.querySelectorAll("img");
    expect(image.getAttribute("src")).toBe(
      "/extensions/github/api/picture?src=https%3A%2F%2Fuser-images.githubusercontent.com%2F1%2Fa.png",
    );
    expect([
      image.alt,
      image.getAttribute("referrerpolicy"),
      image.getAttribute("loading"),
    ]).toEqual(["the chart", "no-referrer", "lazy"]);
    expect(box.querySelectorAll("img")).toHaveLength(1);
    expect(box.textContent).toBe("plain");
  });

  it("checks each address on its own", () => {
    expect(safeHref("javascript:alert(1)")).toBeNull();
    expect(safeHref("vbscript:x")).toBeNull();
    expect(safeHref("mailto:someone@example.com")).toBe("mailto:someone@example.com");
    expect(safeSrc("data:image/png;base64,AAAA")).toBeNull();
    expect(safeSrc("http://example.com/a.png")).toBeNull();
  });
});
