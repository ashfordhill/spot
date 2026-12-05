/*
 * A comment, as GitHub draws it (`bodyHTML`), made safe to show on this page (unit S28). It is other
 * people's content on a page that can use the whole desk API, so it is never put into the page as it
 * comes: it is read by a DOMParser (whose document runs nothing and loads nothing), and only what an
 * allow-list keeps is built again, node by node, in the page's own document.
 *
 *   kept         the tags of written text (paragraphs, emphasis, code, lists, quotes, tables, …)
 *                and of their attributes only a few: a link's address (http, https or mailto, and
 *                it opens in a new tab), a picture's address (https, shown through the extension's
 *                own route) and its words, a table cell's span and alignment, a list's start
 *   unwrapped    any other tag (GitHub's own, such as g-emoji): its text is kept, the tag is not
 *   dropped      with all inside it: script, style, frames, forms and their fields, objects, media,
 *                SVG, templates
 *
 * Every attribute not named is dropped: no `on…`, no `style`, no `class`, no `id`. The page's
 * Content-Security-Policy (index.html) is a second wall: no script but the page's own, no frame, no
 * form, pictures only from the desk.
 */

const KEEP = new Set(
  (
    "a abbr b bdi bdo blockquote br caption cite code dd del details dfn div dl dt em figcaption " +
    "figure h1 h2 h3 h4 h5 h6 hr i img ins kbd li mark ol p pre q rp rt ruby s samp small span " +
    "strike strong sub summary sup table tbody td tfoot th thead time tr tt u ul var wbr"
  ).split(" "),
);

const DROP = new Set(
  (
    "script style iframe frame frameset object embed applet form input button select option " +
    "optgroup textarea label fieldset legend output datalist meter progress link meta base " +
    "template noscript svg math canvas video audio source track picture map area dialog slot " +
    "portal head title"
  ).split(" "),
);

/** What each kept tag may keep of its attributes. */
const ATTRIBUTES = {
  a: ["href", "title"],
  img: ["src", "alt", "title", "width", "height"],
  td: ["colspan", "rowspan", "align"],
  th: ["colspan", "rowspan", "align"],
  ol: ["start"],
  abbr: ["title"],
  time: ["datetime"],
  details: ["open"],
};

/** Where a link may lead: the web and mail. Anything else (javascript:, data:, …) is no link. */
export function safeHref(value, base = "https://github.com/") {
  try {
    const url = new URL(String(value).trim(), base);
    return ["http:", "https:", "mailto:"].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** A picture's address on this page: an https one, through the extension's own route. */
export function safeSrc(value) {
  try {
    const url = new URL(String(value).trim());
    if (url.protocol !== "https:") return null;
    return `/extensions/github/api/picture?src=${encodeURIComponent(url.href)}`;
  } catch {
    return null;
  }
}

/** The nodes of `html` that are kept, made in `doc` (the page's document). */
export function safeBody(html, doc = document) {
  const parsed = new DOMParser().parseFromString(String(html ?? ""), "text/html");
  const out = doc.createDocumentFragment();
  for (const child of [...parsed.body.childNodes]) copy(child, out, doc);
  return out;
}

function copy(node, into, doc) {
  // Text, as text: whatever it says, it is never read as HTML.
  if (node.nodeType === 3) {
    into.append(doc.createTextNode(node.nodeValue ?? ""));
    return;
  }
  if (node.nodeType !== 1) return;
  const tag = node.localName.toLowerCase();
  if (DROP.has(tag)) return;
  if (!KEEP.has(tag)) {
    for (const child of [...node.childNodes]) copy(child, into, doc);
    return;
  }
  const made = doc.createElement(tag);
  for (const name of ATTRIBUTES[tag] ?? []) {
    const value = node.getAttribute(name);
    if (value === null) continue;
    if (name === "href") {
      const href = safeHref(value);
      if (href) made.setAttribute("href", href);
    } else if (name === "src") {
      const src = safeSrc(value);
      if (src) made.setAttribute("src", src);
    } else if (/^(?:colspan|rowspan|start|width|height)$/.test(name)) {
      if (/^\d{1,4}$/.test(value)) made.setAttribute(name, value);
    } else if (name === "align") {
      if (/^(?:left|right|center)$/.test(value)) made.setAttribute(name, value);
    } else {
      made.setAttribute(name, value.slice(0, 300));
    }
  }
  if (tag === "a" && made.hasAttribute("href")) {
    // Opens in the browser, in a new tab, telling the page it came from nothing.
    made.setAttribute("target", "_blank");
    made.setAttribute("rel", "noopener noreferrer");
  }
  if (tag === "img") {
    if (!made.hasAttribute("src")) {
      // No picture to show: its words, if it has any.
      const alt = node.getAttribute("alt");
      if (alt) into.append(doc.createTextNode(alt));
      return;
    }
    made.setAttribute("loading", "lazy");
    made.setAttribute("referrerpolicy", "no-referrer");
  }
  for (const child of [...node.childNodes]) copy(child, made, doc);
  into.append(made);
}
