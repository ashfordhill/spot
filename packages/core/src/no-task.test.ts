import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/*
 * What one person sends another is "a Spot" in every word a person reads, never "task" (unit S33;
 * the owner: "Spot should be used, never Task"). Names in the code, the routes, the events, what
 * is stored and the extension API keep `task`, since no person reads them.
 *
 * This test reads what a person reads and fails on "task" or "tasks" as a whole word, in any case:
 * the sources of the web app (apps/web: src and index.html), of the extensions this repository
 * keeps (extensions/), of @spot/core (the names of states, the refusals and what Spot writes to the
 * agent reach the screens and the agent), of the desk and the hub (their errors and start lines
 * reach a screen or the terminal; the scripted agent's lines, a run's screen), of tools/ (the demo
 * and its examples), and docs/guide.md and docs/rules.md. Tests and their helpers are left out:
 * they are not read on a screen.
 *
 * How it tells words from code:
 * - Comments are skipped in every file (comments in the code are not touched by S33).
 * - In TypeScript and JavaScript a small scanner walks the source as the compiler would, past
 *   comments, regular expressions and the insides of strings, and collects four things:
 *   - text between JSX tags: always words;
 *   - a JSX attribute's value, as a string or as the strings of its expression: words when the
 *     attribute is one that reaches the screen as words (`title`, `aria-label`, `placeholder`,
 *     `alt`, `label`), code when it is one that names things for the code (`className`, `href`,
 *     `key`, `data-*`, `role`, `type` and the rest of `CODE_ATTR`), and otherwise as a string is;
 *   - a string: words when it reads as words, two words with a space between ("Remove this
 *     Spot?") or one word with a capital ("Tasks"); code when it is one lowercase word or name
 *     ("task", "send-task", "tasks?box=inbox"), a route or a path (it starts with "/"), or SQL;
 *   - a template: its fixed text, each `${…}` read as one word, judged as a string is
 *     (`/api/tasks/${id}` is a route; `Open the Spot: ${title}` is words); when it is words, the
 *     strings inside its `${…}` are words too (`${n === 1 ? "Spot" : "Spots"}`).
 * - In HTML and SVG: the text between tags and the values of the attributes that are words
 *   (`title`, `aria-label`, `placeholder`, `alt`, `label`, a meta's `content`); a script inside is
 *   read as JavaScript; a style is skipped.
 * - In a manifest (`spot-extension.json`): its `name` and `description`.
 * - In CSS: what a `content:` puts on the screen.
 * - In Markdown: every line, but code blocks, code spans (`task`, `/api/tasks`), link addresses
 *   and HTML comments.
 *
 * Identifiers, imports, object keys, routes, event names and test ids are never words, so `taskId`,
 * `useDesk((desk) => desk.tasks)`, `"task"` as an event and `/api/tasks` all pass.
 *
 * Exceptions: none.
 */

const repo = fileURLToPath(new URL("../../../", import.meta.url));
const WORD = /\btasks?\b/i;
const EXCEPTIONS = new Set<string>([]);

type Found = {
  text: string;
  /** Where it starts in the source. */
  at: number;
  how: "text" | "attr" | "string" | "template";
  /** The JSX attribute it is the value of, or inside the expression of. */
  attr: string | null;
  /** A template's strings inside its `${…}`. */
  inner?: Found[];
};

/** Attributes whose value names something for the code, never words on the screen. */
const CODE_ATTR =
  /^(?:className|class|id|key|ref|href|src|type|role|htmlFor|for|rel|target|method|accept|autoComplete|inputMode|enterKeyHint|viewBox|d|fill|stroke|style|tone|kind|of|lang|dir|draggable|xmlns|charset|name|media|width|height|data-[\w-]+|aria-(?:controls|labelledby|describedby|hidden|pressed|checked|current|live|expanded|haspopup|modal))$/;
/** Attributes whose value reaches the screen as words. */
const WORDS_ATTR = /^(?:title|aria-label|placeholder|alt|label|aria-description)$/;
const SQL = /^\s*(?:SELECT|INSERT|UPDATE|DELETE|CREATE|ALTER|DROP|PRAGMA)\b/;
const KEYWORDS = new Set([
  "return",
  "typeof",
  "case",
  "do",
  "else",
  "in",
  "of",
  "new",
  "delete",
  "void",
  "throw",
  "yield",
  "await",
  "instanceof",
]);

/** A string that reads as words: two words with a space between, or a word with a capital. */
export const reads = (text: string): boolean =>
  !SQL.test(text) &&
  !/^\s*\//.test(text) &&
  (/[A-Za-z][,.:;!?)'"…]?\s+["'(“]?[A-Za-z]/.test(text) || /^[A-Z][a-z]+$/.test(text.trim()));

/** What of a TypeScript or JavaScript source is a string, a template or, in JSX, text. */
export function scanScript(s: string, jsx: boolean): Found[] {
  let i = 0;
  const out: Found[] = [];

  const read = (pattern: RegExp): string => {
    const sticky = new RegExp(pattern.source, "y");
    sticky.lastIndex = i;
    const found = sticky.exec(s)?.[0] ?? "";
    i += found.length;
    return found;
  };
  const skipSpace = () => {
    read(/\s*/);
  };

  const quoted = (quote: string): string => {
    let text = "";
    i++;
    while (i < s.length && s[i] !== quote && s[i] !== "\n") {
      if (s[i] === "\\") {
        text += s[i + 1] ?? "";
        i += 2;
        continue;
      }
      text += s[i];
      i++;
    }
    i++;
    return text;
  };

  const regex = () => {
    i++;
    let inClass = false;
    while (i < s.length && s[i] !== "\n") {
      const c = s[i];
      if (c === "\\") {
        i += 2;
        continue;
      }
      i++;
      if (inClass) {
        if (c === "]") inClass = false;
      } else if (c === "[") inClass = true;
      else if (c === "/") break;
    }
    read(/[a-z]*/);
  };

  const template = (attr: string | null, into: Found[]) => {
    const at = i;
    const inner: Found[] = [];
    let text = "";
    i++;
    while (i < s.length && s[i] !== "`") {
      if (s[i] === "\\") {
        text += s[i + 1] ?? "";
        i += 2;
        continue;
      }
      if (s[i] === "$" && s[i + 1] === "{") {
        i += 2;
        code("}", attr, inner);
        text += "X";
        continue;
      }
      text += s[i];
      i++;
    }
    i++;
    into.push({ text, at, how: "template", attr, inner });
  };

  /** Code until `close` at its own depth (or the end): strings, templates, JSX. */
  const code = (close: string | null, attr: string | null, into: Found[]) => {
    let depth = 0;
    let prev = "";
    let word = "";
    while (i < s.length) {
      const c = s[i] ?? "";
      const next = s[i + 1] ?? "";
      if (/\s/.test(c)) {
        i++;
        continue;
      }
      if (c === "/" && next === "/") {
        const end = s.indexOf("\n", i);
        i = end < 0 ? s.length : end;
        continue;
      }
      if (c === "/" && next === "*") {
        const end = s.indexOf("*/", i + 2);
        i = end < 0 ? s.length : end + 2;
        continue;
      }
      if (c === '"' || c === "'") {
        const at = i;
        into.push({ text: quoted(c), at, how: "string", attr });
        prev = c;
        word = "";
        continue;
      }
      if (c === "`") {
        template(attr, into);
        prev = c;
        word = "";
        continue;
      }
      const expressionStarts =
        prev === "" || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || (prev === "a" && KEYWORDS.has(word));
      if (c === "/" && expressionStarts) {
        regex();
        prev = "/";
        word = "";
        continue;
      }
      // A generic arrow function's `<T extends …>` or `<T,>` is a type, not JSX.
      const generic = /<[\w$]+\s*(?:extends\b|,)/y;
      generic.lastIndex = i;
      if (jsx && c === "<" && /[A-Za-z>]/.test(next) && expressionStarts && !generic.test(s)) {
        element(into);
        prev = ")";
        word = "";
        continue;
      }
      if (/[\w$]/.test(c)) {
        word = read(/[\w$]+/);
        prev = "a";
        continue;
      }
      if (c === "{") depth++;
      else if (c === "}") {
        if (depth === 0 && close === "}") {
          i++;
          return;
        }
        depth--;
      }
      prev = c;
      word = "";
      i++;
    }
  };

  const children = (into: Found[]) => {
    while (i < s.length) {
      const at = i;
      let text = "";
      while (i < s.length && s[i] !== "<" && s[i] !== "{") {
        text += s[i];
        i++;
      }
      if (text.trim() !== "") {
        into.push({ text: text.replace(/\s+/g, " ").trim(), at, how: "text", attr: null });
      }
      if (s[i] === "{") {
        i++;
        code("}", null, into);
      } else if (s[i] === "<" && s[i + 1] === "/") {
        const end = s.indexOf(">", i);
        i = end < 0 ? s.length : end + 1;
        return;
      } else if (s[i] === "<") element(into);
    }
  };

  const element = (into: Found[]) => {
    i++;
    if (s[i] === ">") {
      i++;
      children(into);
      return;
    }
    read(/[\w.:-]+/);
    while (i < s.length) {
      skipSpace();
      if (s.startsWith("/>", i)) {
        i += 2;
        return;
      }
      if (s[i] === ">") {
        i++;
        children(into);
        return;
      }
      if (s[i] === "{") {
        i++;
        code("}", null, into);
        continue;
      }
      const attr = read(/[\w:-]+/);
      if (attr === "") {
        i++;
        continue;
      }
      skipSpace();
      if (s[i] !== "=") continue;
      i++;
      skipSpace();
      const c = s[i];
      if (c === '"' || c === "'") {
        const at = i;
        into.push({ text: quoted(c), at, how: "attr", attr });
      } else if (c === "{") {
        i++;
        code("}", attr, into);
      } else if (c === "<") element(into);
    }
  };

  code(null, null, out);
  return out;
}

/** HTML or SVG: its text, the attributes that are words, and its scripts read as JavaScript. */
export function scanMarkup(s: string): Found[] {
  const out: Found[] = [];
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  let rest = s.replace(/<!--[\s\S]*?-->/g, blank);
  rest = rest.replace(/(<style\b[^>]*>)([\s\S]*?)(<\/style>)/gi, (_, a, b, c) => a + blank(b) + c);
  rest = rest.replace(/(<script\b[^>]*>)([\s\S]*?)(<\/script>)/gi, (_whole, a, b, c, offset) => {
    for (const found of scanScript(b, false)) {
      out.push({ ...found, at: found.at + offset + a.length });
    }
    return a + blank(b) + c;
  });
  for (const match of rest.matchAll(/>([^<>]+)</g)) {
    const text = match[1] ?? "";
    if (text.trim() !== "") {
      out.push({ text: text.trim(), at: (match.index ?? 0) + 1, how: "text", attr: null });
    }
  }
  for (const tag of rest.matchAll(/<[A-Za-z][^>]*>/g)) {
    for (const match of tag[0].matchAll(/\s([\w:-]+)\s*=\s*(["'])(.*?)\2/g)) {
      const attr = match[1] ?? "";
      const words = WORDS_ATTR.test(attr) || (attr === "content" && /<meta\b/i.test(tag[0]));
      if (!words) continue;
      out.push({
        text: match[3] ?? "",
        at: (tag.index ?? 0) + (match.index ?? 0),
        how: "attr",
        attr,
      });
    }
  }
  return out;
}

/** Markdown: every line, but code blocks, code spans, link addresses and HTML comments. */
export function scanMarkdown(s: string): Found[] {
  const blank = (text: string) => text.replace(/[^\n]/g, " ");
  const prose = s
    .replace(/^[ \t]*(```|~~~)[\s\S]*?^[ \t]*\1/gm, blank)
    .replace(/<!--[\s\S]*?-->/g, blank)
    .replace(/`[^`\n]*`/g, blank)
    .replace(/\]\([^)\n]*\)/g, (link) => `]${blank(link.slice(1))}`);
  const out: Found[] = [];
  let at = 0;
  for (const line of prose.split("\n")) {
    if (line.trim() !== "") out.push({ text: line.trim(), at, how: "text", attr: null });
    at += line.length + 1;
  }
  return out;
}

/** A manifest: its name and description. */
export function scanManifest(s: string): Found[] {
  const manifest = JSON.parse(s) as { name?: unknown; description?: unknown };
  return [manifest.name, manifest.description]
    .filter((text): text is string => typeof text === "string")
    .map((text) => ({ text, at: Math.max(0, s.indexOf(text)), how: "text" as const, attr: null }));
}

/** CSS: what `content:` puts on the screen. */
export function scanStyle(s: string): Found[] {
  const rest = s.replace(/\/\*[\s\S]*?\*\//g, (text) => text.replace(/[^\n]/g, " "));
  return [...rest.matchAll(/content:\s*(["'])(.*?)\1/g)].map((match) => ({
    text: match[2] ?? "",
    at: match.index ?? 0,
    how: "text" as const,
    attr: null,
  }));
}

/** Whether what was found is words a person reads. */
export function isWords(found: Found): boolean {
  if (found.how === "text") return true;
  if (found.attr && CODE_ATTR.test(found.attr)) return false;
  if (found.attr && WORDS_ATTR.test(found.attr)) return true;
  if (found.how === "attr") return true;
  return reads(found.text);
}

/** The words that say "task": each a text that is words, and every string inside a template that is. */
export function said(found: readonly Found[]): Found[] {
  const hits: Found[] = [];
  const all = (one: Found): Found[] => [one, ...(one.inner ?? []).flatMap(all)];
  for (const one of found) {
    if (one.how === "template" && isWords(one)) {
      hits.push(...all(one).filter((each) => WORD.test(each.text)));
    } else {
      if (isWords(one) && WORD.test(one.text)) hits.push(one);
      hits.push(...said(one.inner ?? []));
    }
  }
  return hits;
}

/** A test, or a test's own helpers. */
const isTest = (path: string) =>
  /\.(?:test|spec)\.[a-z]+$/.test(path) ||
  /(?:^|\/)(?:e2e|test)\//.test(path) ||
  /(?:^|\/)test(?:ing|-setup)\.[a-z]+$/.test(path);

function filesIn(folder: string): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === "dist" || entry.name.startsWith(".")) {
      continue;
    }
    const path = join(folder, entry.name);
    if (entry.isDirectory()) found.push(...filesIn(path));
    else found.push(path);
  }
  return found;
}

/** What of a file a person reads, by its kind; null for a file that is not read. */
export function scanFile(name: string, source: string): Found[] | null {
  if (/\.(?:tsx|jsx)$/.test(name)) return scanScript(source, true);
  if (/\.(?:ts|js|mjs|cjs)$/.test(name)) return scanScript(source, false);
  if (/\.(?:html|svg)$/.test(name)) return scanMarkup(source);
  if (/(?:^|\/)spot-extension\.json$/.test(name)) return scanManifest(source);
  if (/\.css$/.test(name)) return scanStyle(source);
  if (/\.md$/.test(name)) return scanMarkdown(source);
  return null;
}

/**
 * The files read: the web app's, @spot/core's, the extensions', the desk's and the hub's (their
 * errors reach a screen or the terminal, and the scripted agent's lines a run's screen), the demo's
 * tools and examples, the guide and the rules.
 */
function readFiles(): string[] {
  return [
    ...filesIn(join(repo, "apps/web/src")),
    join(repo, "apps/web/index.html"),
    ...filesIn(join(repo, "packages/core/src")),
    ...filesIn(join(repo, "extensions")),
    ...filesIn(join(repo, "apps/desk/src")),
    ...filesIn(join(repo, "apps/hub/src")),
    ...filesIn(join(repo, "tools")),
    join(repo, "docs/guide.md"),
    join(repo, "docs/rules.md"),
  ];
}

const lineOf = (source: string, at: number) => source.slice(0, at).split("\n").length;

describe("what is sent is a Spot, never a task, in every word a person reads", () => {
  it("no word a person reads says task", () => {
    const named: string[] = [];
    for (const path of readFiles()) {
      const name = relative(repo, path);
      if (isTest(name)) continue;
      const source = readFileSync(path, "utf8");
      const found = scanFile(name, source);
      if (!found) continue;
      for (const hit of said(found)) {
        const where = `${name}:${lineOf(source, hit.at)}`;
        if (!EXCEPTIONS.has(where)) named.push(`${where}: ${hit.text}`);
      }
    }
    expect(named).toEqual([]);
  });

  const words = (name: string, source: string) =>
    said(scanFile(name, source) ?? []).map((hit) => hit.text);

  it("finds the word in text between tags, and in the attributes a person reads", () => {
    expect(words("a.tsx", "const a = <p>Remove this task?</p>;")).toEqual(["Remove this task?"]);
    expect(words("a.tsx", 'const a = <b title="Send a task" aria-label="Tasks" />;')).toEqual([
      "Send a task",
      "Tasks",
    ]);
    expect(words("a.tsx", 'const a = <input placeholder={busy ? "wait" : "a task"} />;')).toEqual([
      "a task",
    ]);
    expect(words("a.tsx", 'const a = <Box label="Send a task" empty="No tasks" />;')).toEqual([
      "Send a task",
      "No tasks",
    ]);
    expect(words("a.tsx", "const a = cond ? <span>Task</span> : null;")).toEqual(["Task"]);
    expect(words("a.tsx", "return (\n  <>\n    <h2>\n      A task\n    </h2>\n  </>\n);")).toEqual([
      "A task",
    ]);
  });

  it("finds the word in strings and templates that read as words", () => {
    expect(words("a.ts", 'export const NOT_FOR_ME = "Not for a task to yourself.";')).toEqual([
      "Not for a task to yourself.",
    ]);
    expect(words("a.ts", 'const head = ["File", "Task", "When"];')).toEqual(["Task"]);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a source under test, not a template.
    expect(words("a.ts", "const t = `Open the task: ${file.title}`;")).toEqual([
      "Open the task: X",
    ]);
    // biome-ignore lint/suspicious/noTemplateCurlyInString: a source under test, not a template.
    expect(words("a.ts", 'const t = `${n} withdrawn ${n === 1 ? "task" : "tasks"}`;')).toEqual([
      "task",
      "tasks",
    ]);
    expect(words("a.js", "throw new Error('A task is sent back with a reason.');")).toEqual([
      "A task is sent back with a reason.",
    ]);
  });

  it("lets names in code through", () => {
    const code = [
      'import type { Task } from "@spot/core";',
      "const task = useDesk((desk) => desk.tasks[taskId]);",
      'const DRAGGED = "application/x-spot-task";',
      'api.call("GET", "/api/tasks?box=inbox");',
      // biome-ignore lint/suspicious/noTemplateCurlyInString: a source under test, not a template.
      "api.call('POST', `/api/tasks/${id(taskId)}/revise`);",
      'if (event === "task") put(data as Task);',
      'for (const event of ["task", "run", "state"]) spot.on(event, again);',
      'db.prepare("SELECT body FROM tasks WHERE id = ?");',
      "const re = /tasks?/i; // a task in a comment",
      "/* the task box */ const n = a / b; // tasks",
      'const k = { task: 1, "done-by-hand": 2 };',
    ].join("\n");
    expect(words("a.ts", code)).toEqual([]);
    const jsx = [
      'const a = <section className="task-queue" data-testid="task-box" key={task.id}>',
      '  {/* a task */}<span className={on ? "task card" : "task"}>{task.title}</span>',
      "</section>;",
      "const b = list.filter((x) => x < tasks.length && x > 0);",
      "const c = useState<Task[]>([]);",
      "const d = <T extends { task: Task }>(items: T[]) => items.filter((x) => x.task.id > 'b');",
    ].join("\n");
    expect(words("a.tsx", jsx)).toEqual([]);
  });

  it("reads HTML, manifests, CSS and Markdown as a person would", () => {
    expect(
      words(
        "view/index.html",
        '<!-- a task --><title>Tasks</title><b title="My tasks" class="task">x</b><style>.task{}</style><script>el.textContent = "One task";</script>',
      ),
    ).toEqual(["One task", "Tasks", "My tasks"]);
    expect(
      words(
        "x/spot-extension.json",
        '{ "id": "tally", "name": "Tally", "description": "Tasks sent" }',
      ),
    ).toEqual(["Tasks sent"]);
    expect(words("a.css", '/* a task */ .task::after { content: "a task"; }')).toEqual(["a task"]);
    expect(
      words(
        "guide.md",
        "A Spot is sent.\n`GET /api/tasks` lists them, [as here](../tasks.md).\n```\n# Task: x\n```\nNo task.",
      ),
    ).toEqual(["No task."]);
  });

  it("leaves tests out", () => {
    expect(isTest("apps/web/src/inbox/Inbox.test.tsx")).toBe(true);
    expect(isTest("apps/web/e2e/tasks.spec.ts")).toBe(true);
    expect(isTest("apps/web/src/testing.ts")).toBe(true);
    expect(isTest("apps/web/src/test-setup.ts")).toBe(true);
    expect(isTest("extensions/github/main.test.js")).toBe(true);
    expect(isTest("apps/web/src/taskbox/TaskBox.tsx")).toBe(false);
  });
});
