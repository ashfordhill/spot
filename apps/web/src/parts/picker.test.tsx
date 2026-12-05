import type { ArtifactKindInfo } from "@spot/core";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { useState } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { GITHUB_KINDS, github, withGithubKinds } from "../test/github.ts";
import { ash, extensionInfo, resetDesk, SPOT_KINDS } from "../testing.ts";
import { ArtifactPicker, ProofLink, pickLines, Requested } from "./Proofs.tsx";

/*
 * "Needs" ("Requested artifact" until unit S38), in lines (unit S33; the owner: "the core ones should be on their own line
 * and additional types beneath that. Since GitHub is a plugin/extension (or will be) then just show
 * that on its own lines"): Spot's own kinds alone on the first line, a line for each extension
 * that brings kinds under it, its icon and name at its start, and last a kind the Spot asks for
 * that this desk does not have. Turning a chip on and off keeps the kinds as before.
 */

/** Another extension's kind, for a desk with two extensions that bring kinds. */
const DEPLOY: ArtifactKindInfo = {
  id: "acme:deploy",
  label: "Deploy",
  icon: "/extensions/acme/deploy.svg",
  ask: "link",
  hint: "The deploy's address",
  from: "acme",
};

/** GitHub installed and on, as the desk lists it then. */
const githubOn = () => github({ installed: true, enabled: true });

/** The picker as the box has it: the kinds it holds, kept as the picker gives them back. */
function Picker({ start = [], labels }: { start?: string[]; labels?: Record<string, string> }) {
  const [kinds, setKinds] = useState(start);
  return (
    <>
      <ArtifactPicker kinds={kinds} labels={labels} onChange={setKinds} />
      <output aria-label="kept">{kinds.join(",")}</output>
    </>
  );
}

const picker = () => screen.getByRole("group", { name: "Needs" });
/** Each line: its head's words, if any, then its chips' labels. */
const lines = () =>
  [...picker().querySelectorAll(".pick-line")].map((line) => [
    line.querySelector(".pick-from")?.textContent ?? "",
    ...[...line.querySelectorAll("button")].map((chip) => chip.getAttribute("aria-label")),
  ]);
const kept = () => screen.getByLabelText("kept").textContent;
const press = (name: string) =>
  fireEvent.click(within(picker()).getByRole("button", { name }) as HTMLButtonElement);

describe('Needs, the kinds in lines (unit S33; "Requested artifact" until S38)', () => {
  beforeEach(() => resetDesk(ash));

  it("has Spot's own kinds alone on its first line, in the desk's order, with no head", () => {
    withGithubKinds();
    useDesk.setState({ extensions: [githubOn()] });
    render(<Picker />);
    const first = picker().querySelector(".pick-line") as HTMLElement;
    expect(first.querySelector(".pick-from")).toBeNull();
    expect([...first.querySelectorAll("button")].map((chip) => chip.textContent)).toEqual([
      "File",
      "Link",
      "Email",
    ]);
    // The label stays first, above the lines.
    expect(picker().firstElementChild?.textContent).toBe("Needs");
  });

  it("has a line under it for each extension that brings kinds, its icon and name first", () => {
    withGithubKinds();
    useDesk.setState({ extensions: [githubOn()] });
    render(<Picker />);
    expect(lines()).toEqual([
      ["", "File", "Link", "Email"],
      ["GitHub", "Pull request · open", "Pull request · merged"],
    ]);
    const head = picker().querySelector(".pick-line + .pick-line .pick-from") as HTMLElement;
    // Its name in the label's dim type, after the extension's own icon.
    expect(head.className).toBe("artifacts-label pick-from");
    expect(head.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/github/github.svg",
    );
  });

  it("puts the extensions' lines in the order the menu lists the extensions", () => {
    // GitHub registered its kinds first, but the acme extension was installed before it.
    useDesk.setState((desk) => ({
      kinds: [...desk.kinds, ...GITHUB_KINDS, DEPLOY],
      extensions: [extensionInfo("acme", { name: "Acme", icon: null }), githubOn()],
    }));
    render(<Picker />);
    expect(lines()).toEqual([
      ["", "File", "Link", "Email"],
      ["Acme", "Deploy"],
      ["GitHub", "Pull request · open", "Pull request · merged"],
    ]);
    // An extension with no icon of its own has the puzzle piece.
    const acme = picker().querySelector('[data-from="acme"] .pick-from') as HTMLElement;
    expect(acme.querySelector("svg")).toBeTruthy();
    expect(acme.querySelector(".kind-icon")).toBeNull();
  });

  it("leaves out an extension that brings no kinds: with none, it is the one line, as before", () => {
    useDesk.setState({ extensions: [extensionInfo("tally", { name: "Tally" })] });
    render(<Picker />);
    expect(lines()).toEqual([["", "File", "Link", "Email"]]);
  });

  it("keeps a kind the Spot asks for that this desk does not have on a last line of its own, dim", () => {
    withGithubKinds();
    useDesk.setState({ extensions: [githubOn()] });
    render(<Picker start={["link", "acme:ticket"]} labels={{ "acme:ticket": "Ticket" }} />);
    expect(lines()).toEqual([
      ["", "File", "Link", "Email"],
      ["GitHub", "Pull request · open", "Pull request · merged"],
      ["", "Ticket"],
    ]);
    const last = picker().querySelector(".pick-line:last-child") as HTMLElement;
    expect(last.className).toContain("unknown-line");
    expect(within(last).getByRole("button", { name: "Ticket" }).getAttribute("title")).toBe(
      "Ticket: From an extension this desk does not have",
    );
    // Turned off, it is gone, and so is its line.
    press("Ticket");
    expect(kept()).toBe("link");
    expect(lines()).toHaveLength(2);
  });

  it("turns each chip on and off on any line, keeping the kinds in the desk's order", () => {
    withGithubKinds();
    useDesk.setState({ extensions: [githubOn()] });
    render(<Picker />);
    press("Pull request · merged");
    press("Email");
    press("File");
    expect(kept()).toBe("file,email,github:pr-merged");
    expect(
      within(picker()).getByRole("button", { name: "Email" }).getAttribute("aria-pressed"),
    ).toBe("true");
    press("Email");
    expect(kept()).toBe("file,github:pr-merged");
    expect(
      within(picker()).getByRole("button", { name: "Email" }).getAttribute("aria-pressed"),
    ).toBe("false");
  });
});

describe("pickLines", () => {
  it("groups the desk's kinds by where they come from, Spot's first, then the menu's order", () => {
    const desk = [...SPOT_KINDS, ...GITHUB_KINDS, DEPLOY];
    const extensions = [githubOn(), extensionInfo("acme", { name: "Acme" })];
    expect(
      pickLines(desk, extensions, []).map((line) => [
        line.from,
        line.extension?.name ?? null,
        line.chips.map((chip) => chip.id),
      ]),
    ).toEqual([
      ["spot", null, ["file", "link", "email"]],
      ["github", "GitHub", ["github:pr-open", "github:pr-merged"]],
      ["acme", "Acme", ["acme:deploy"]],
    ]);
  });

  it("keeps a kind from an extension the list does not hold yet, after the others, by its id", () => {
    const lines = pickLines([...SPOT_KINDS, DEPLOY], [], []);
    expect(lines.map((line) => [line.from, line.extension])).toEqual([
      ["spot", null],
      ["acme", { name: "acme", icon: null }],
    ]);
  });

  it("puts the kinds this desk does not have last, in the order asked, in the Spot's labels", () => {
    const lines = pickLines(SPOT_KINDS, [], ["acme:b", "file", "acme:a"], { "acme:a": "A" });
    expect(lines.map((line) => line.chips.map((chip) => [chip.label, chip.known]))).toEqual([
      [
        ["File", true],
        ["Link", true],
        ["Email", true],
      ],
      [
        ["acme:b", false],
        ["A", false],
      ],
    ]);
  });
});

describe("an artifact handed back, as a Spot's box shows it (S29's review)", () => {
  beforeEach(() => resetDesk(ash));

  it("a line of text holds all its words in its title, however short the chip is drawn", () => {
    render(
      <ProofLink
        proof={{
          kind: "email",
          value: "the vendor's support desk | The nightly import is fixed",
          ok: true,
          ask: "text",
          label: "Email",
          checked: false,
        }}
      />,
    );
    const chip = document.querySelector(".proof-email .chip") as HTMLElement;
    expect(chip.textContent).toBe(
      "Email · sent to the vendor's support desk | The nightly import is fixed",
    );
    expect(chip.getAttribute("title")).toBe(chip.textContent);
  });
});

describe("a kind's colour (unit S38, the owner's C3)", () => {
  beforeEach(() => resetDesk(ash));

  /** A kind of an extension that gives no hue. */
  const NOTE: ArtifactKindInfo = {
    id: "acme:note",
    label: "Note",
    icon: "/extensions/acme/note.svg",
    ask: "text",
    hint: "",
    from: "acme",
  };

  /** Each chip of a row: its words, its classes, its square's classes and its square's style. */
  const shown = () =>
    [...document.querySelectorAll(".artifacts-row .chip")].map((chip) => {
      const square = chip.querySelector(".kind-square");
      return [
        chip.textContent,
        chip.className,
        square?.getAttribute("class") ?? null,
        square?.getAttribute("style") ?? null,
      ];
    });

  it("puts each kind's icon on a square of its own hue: File, Link, Email, a pull request open and merged", () => {
    withGithubKinds();
    render(
      <Requested
        done={{ proofs: ["file", "link", "email", "github:pr-open", "github:pr-merged"] }}
      />,
    );
    expect(shown()).toEqual([
      ["File", "chip kind", "kind-square", "--hue: 262;"],
      ["Link", "chip kind", "kind-square", "--hue: 195;"],
      ["Email", "chip kind", "kind-square", "--hue: 75;"],
      ["Pull request · open", "chip kind", "kind-square", "--hue: 150;"],
      ["Pull request · merged", "chip kind", "kind-square", "--hue: 310;"],
    ]);
    // The kind's own icon inside each square; the chip itself carries no colour of its own.
    for (const chip of document.querySelectorAll(".artifacts-row .chip")) {
      expect(chip.querySelector(".kind-square > .kind-icon")).not.toBeNull();
      expect(chip.getAttribute("style")).toBeNull();
    }
  });

  it("puts a kind with no hue on a square in the dim words' colour, and a kind this desk does not have on none", () => {
    useDesk.setState((desk) => ({ kinds: [...desk.kinds, NOTE] }));
    render(
      <Requested
        done={{
          proofs: ["acme:note", "zz:ticket"],
          labels: { "zz:ticket": "Ticket" },
        }}
      />,
    );
    expect(shown()).toEqual([
      ["Note", "chip kind", "kind-square plain", null],
      ["Ticket", "chip kind unknown", null, null],
    ]);
    // The puzzle piece, uncoloured, for the one this desk does not have.
    const unknown = document.querySelector(".chip.unknown") as HTMLElement;
    expect(unknown.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-puzzle");
  });

  it("keeps the square's colour on a chip of the picker, chosen or not; a chosen one is pressed", () => {
    render(<ArtifactPicker kinds={["link"]} onChange={() => {}} />);
    const picker = screen.getByRole("group", { name: "Needs" });
    const chips = within(picker).getAllByRole("button");
    expect(
      chips.map((chip) => [
        chip.getAttribute("aria-label"),
        chip.className,
        chip.getAttribute("aria-pressed"),
        chip.querySelector(".kind-square")?.getAttribute("style"),
      ]),
    ).toEqual([
      ["File", "chip kind pick press", "false", "--hue: 262;"],
      ["Link", "chip kind pick press", "true", "--hue: 195;"],
      ["Email", "chip kind pick press", "false", "--hue: 75;"],
    ]);
  });
});
