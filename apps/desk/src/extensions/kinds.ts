import {
  type ArtifactAsk,
  type ArtifactKindInfo,
  ArtifactAsk as AskSchema,
  formHolds,
  REPORT_FIELDS,
  type Task,
} from "@spot/core";

/*
 * The kinds of artifact this desk has (unit S27): one registry, which Spot's own kinds (File, Link
 * and Email, apps/desk/src/spot-artifacts) and each extension's are added to the same way, by
 * `spot.artifacts.register(kind)`. The rest of the desk, the hub, @spot/core and the screens read
 * this list (`GET /api/artifact-kinds`) and know no kind by name.
 *
 * An extension's kind is named `<extension id>:<id>`; Spot's own have no prefix. A kind is
 * checked here, in the desk, when it is handed back and on "check again": the form its `ask` names
 * first (an http or https address, a file uploaded to the hub, one line of text), then its own
 * `check`, which has 10 s. Without a check it holds when it is given and is "not checked"; a check
 * that throws or takes too long is "not checked" too, with a note, and does not hold.
 */

/** What is handed back, as a kind's check is given it. */
export type Given = {
  /** The address, the line of text, or for a file its id at the hub. */
  value: string;
  /** A file's name. */
  name?: string;
  /** A file the agent handed back: where it is on this machine. */
  path?: string;
};

/** What a kind's check is told besides what was handed back. */
export type CheckContext = {
  /** The task it is handed back for, when the desk knows it. */
  task: Task | null;
  /** The run's folder, for a run's artifact; null by hand. */
  folder: string | null;
};

export type CheckResult = { holds: boolean; note?: string };

/** What `spot.artifacts.register(kind)` takes. */
export type ArtifactKind = {
  /** The kind's name inside the extension: lowercase letters, digits and dashes. */
  id: string;
  /** The chip's words. */
  label: string;
  /** A file of the extension (an SVG), served like its other files. */
  icon?: string;
  /**
   * Its colour, as a hue alone: 0 to 360. Spot sets the lightness and the strength, the same for
   * every kind in a theme (unit S38), so no kind is louder than another.
   */
  hue?: number;
  /** What is handed back: an address, a file, or a line of text. */
  ask: ArtifactAsk;
  /** The field's dim words. */
  hint: string;
  /** One sentence for the run prompt: how an agent hands this kind back. */
  report: string;
  /** The word the agent's report line begins with; the id in capitals when left out. */
  line?: string;
  /** Whether what was handed back holds. Left out: it holds when it is given, "not checked". */
  check?: (given: Given, context: CheckContext) => CheckResult | Promise<CheckResult>;
};

/** A kind as the registry keeps it. */
export type Registered = {
  /** Its whole id: `<extension>:<id>`, or the id alone for Spot's own. */
  id: string;
  /** The extension's id, or "spot". */
  from: string;
  label: string;
  /** Its icon's address, or null. */
  icon: string | null;
  /** Its hue, 0 to 360, or null when it has none. */
  hue: number | null;
  ask: ArtifactAsk;
  hint: string;
  report: string;
  line: string;
  check: ArtifactKind["check"] | null;
};

/** What a check came to: holds (`ok`), whether anyone checked it, and its note. */
export type Checked = { ok: boolean; checked: boolean; note?: string };

/** How long a kind's check may take. */
export const CHECK_MS = 10_000;

const NAME = /^[a-z0-9-]+$/;
const LINE = /^[A-Z][A-Z0-9-]*$/;
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** A note: one line, 200 characters at most. */
const noteOf = (text: string): string => {
  const line = text.replace(/\s+/g, " ").trim();
  return line.length > 200 ? `${line.slice(0, 198)} …` : line;
};

class Late extends Error {}

function within<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Late()), ms);
  });
  return Promise.race([work, late]).finally(() => clearTimeout(timer));
}

export class ArtifactKinds {
  private kinds: Registered[] = [];

  constructor(
    /** Told whenever the list changed. */
    private readonly changed: () => void = () => {},
    /** How long a check may take (tests: less). */
    private readonly checkMs = CHECK_MS,
  ) {}

  /**
   * Adds a kind for `from` ("spot", or an extension's id, which prefixes the kind's id). `icon`
   * makes the address of one of its files, or null when the file is not there. Returns a function
   * that takes it away. Throws, saying why, for a kind that is not one or whose id is taken.
   */
  register(
    from: string,
    kind: ArtifactKind,
    icon: (file: string) => string | null = () => null,
  ): () => void {
    const say = (why: string) => new Error(`spot.artifacts.register: ${why}`);
    if (typeof kind !== "object" || kind === null) throw say("a kind is an object.");
    if (typeof kind.id !== "string" || !NAME.test(kind.id)) {
      throw say("id is lowercase letters, digits and dashes.");
    }
    const label = typeof kind.label === "string" ? kind.label.trim() : "";
    if (label === "" || label.length > 80) throw say("label is 1 to 80 characters.");
    if (!AskSchema.safeParse(kind.ask).success) throw say('ask is "link", "file" or "text".');
    if (typeof kind.hint !== "string") throw say("hint is the field's words.");
    const report = typeof kind.report === "string" ? kind.report.trim() : "";
    if (report === "" || /[\r\n]/.test(report)) throw say("report is one sentence, on one line.");
    const line = kind.line ?? kind.id.toUpperCase();
    if (typeof line !== "string" || !LINE.test(line) || REPORT_FIELDS.includes(line)) {
      throw say(`line is a word in capitals, not ${REPORT_FIELDS.join(", ")}.`);
    }
    if (kind.check !== undefined && typeof kind.check !== "function") {
      throw say("check is a function, or left out.");
    }
    if (kind.icon !== undefined && typeof kind.icon !== "string") {
      throw say("icon is one of the extension's files.");
    }
    const hue = kind.hue;
    if (
      hue !== undefined &&
      (typeof hue !== "number" || !Number.isFinite(hue) || hue < 0 || hue > 360)
    ) {
      throw say("hue is a number from 0 to 360, or left out.");
    }
    const id = from === "spot" ? kind.id : `${from}:${kind.id}`;
    if (this.kinds.some((one) => one.id === id)) throw say(`${id} is registered already.`);
    const registered: Registered = {
      id,
      from,
      label,
      icon: kind.icon ? icon(kind.icon) : null,
      hue: hue ?? null,
      ask: kind.ask,
      hint: kind.hint.trim(),
      report,
      line,
      check: kind.check ?? null,
    };
    this.kinds.push(registered);
    this.changed();
    let gone = false;
    return () => {
      if (gone) return;
      gone = true;
      this.kinds = this.kinds.filter((one) => one !== registered);
      this.changed();
    };
  }

  /** Every kind, in the order registered: Spot's own first. */
  list(): Registered[] {
    return [...this.kinds];
  }

  get(id: string): Registered | null {
    return this.kinds.find((one) => one.id === id) ?? null;
  }

  /** How many kinds `from` has registered. */
  count(from: string): number {
    return this.kinds.filter((one) => one.from === from).length;
  }

  /** `GET /api/artifact-kinds`. */
  info(): ArtifactKindInfo[] {
    return this.kinds.map(({ id, label, icon, hue, ask, hint, from }) => ({
      id,
      label,
      icon,
      hue,
      ask,
      hint,
      from,
    }));
  }

  /**
   * Checks what was handed back for `kind`: its form, then its own check. A kind with no check
   * holds when it is given, not checked; one whose check throws or takes too long does not hold,
   * not checked, with a note.
   */
  async check(kind: Registered, given: Given, context: CheckContext): Promise<Checked> {
    if (!formHolds(kind.ask, given.value)) return { ok: false, checked: kind.check !== null };
    if (!kind.check) return { ok: true, checked: false };
    try {
      const said = await within(Promise.resolve(kind.check(given, context)), this.checkMs);
      if (!said || typeof said.holds !== "boolean") {
        return { ok: false, checked: false, note: "Its check gave no answer." };
      }
      const note = typeof said.note === "string" ? noteOf(said.note) : "";
      return { ok: said.holds, checked: true, ...(note ? { note } : {}) };
    } catch (error) {
      const note =
        error instanceof Late
          ? `Its check took more than ${this.checkMs / 1000} s.`
          : noteOf(`Its check failed: ${message(error)}`);
      return { ok: false, checked: false, note };
    }
  }
}
