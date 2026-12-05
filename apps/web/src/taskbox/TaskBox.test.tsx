import type { AskLine } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useDesk } from "../store.ts";
import { GITHUB_LABELS, github, withGithubKinds } from "../test/github.ts";
import {
  ash,
  bob,
  fakeDesk,
  lady,
  receipt,
  resetDesk,
  result,
  SPOT_KINDS,
  task,
} from "../testing.ts";
import { TaskBox, toggleProof } from "./TaskBox.tsx";

const settings = { agent: "fake", model: null, permission: "edits", folders: [], extensions: [] };
const agents = [
  {
    id: "claude-code",
    name: "Claude Code",
    ok: false,
    version: null,
    reason: "not installed",
    models: [],
  },
  {
    id: "fake",
    name: "Scripted agent",
    ok: true,
    version: "1.0.0",
    reason: null,
    models: ["demo-1"],
  },
];

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("the task box: compose", () => {
  beforeEach(() => resetDesk(ash));

  it("has the heading Send a Spot at its top left, above the row of faces", () => {
    render(<TaskBox use="compose" onClose={() => {}} />);
    const box = screen.getByRole("dialog", { name: "Send a Spot" });
    const heading = within(box).getByRole("heading", { name: "Send a Spot" });
    expect(heading.className).toBe("heading");
    expect(box.firstElementChild).toBe(heading);
    expect(heading.nextElementSibling?.className).toBe("top");
    expect(within(heading.nextElementSibling as HTMLElement).getAllByRole("radio")).toHaveLength(3);
  });

  it("shows a face for everyone, me first, named You (unit S19)", () => {
    render(<TaskBox use="compose" onClose={() => {}} />);
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual([
      "You",
      "Bob",
      "Lady Allady",
    ]);
  });

  it("keeps ▶ dull until there is a receiver, a title and a Definition of Done, then sends", async () => {
    withGithubKinds();
    const sent = task({ from: ash.id, to: bob.id, title: "Add rate limits" });
    const calls = fakeDesk({ "POST /api/tasks": sent });
    const onClose = vi.fn();
    render(<TaskBox use="compose" onClose={onClose} />);

    expect(button("Send").disabled).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    expect(screen.getByRole("radio", { name: "Bob" }).getAttribute("aria-checked")).toBe("true");
    expect(button("Send").disabled).toBe(true);
    type("Title", "Add rate limits");
    expect(button("Send").disabled).toBe(true);
    type("The Definition of Done", "   ");
    expect(button("Send").disabled).toBe(true);
    type("The Definition of Done", "Every route answers 429 past 60 calls a minute.");
    expect(button("Send").disabled).toBe(false);

    // Pressing a dull ▶ did nothing: no request went out.
    expect(calls).toEqual([]);

    fireEvent.click(button("Pull request · open"));
    type("Prompt", "Use the limiter in the gateway.");
    // Review before done (unit S22): off at first; on, I sign the work off.
    const review = screen.getByRole("switch", { name: "Review before done" });
    expect(review.getAttribute("aria-checked")).toBe("false");
    expect(screen.getByText("You sign off before it counts as done.")).toBeTruthy();
    fireEvent.click(review);
    expect(review.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(button("Send"));

    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls).toEqual([
      {
        method: "POST",
        path: "/api/tasks",
        body: {
          to: bob.id,
          title: "Add rate limits",
          prompt: "Use the limiter in the gateway.",
          done: {
            text: "Every route answers 429 past 60 calls a minute.",
            proofs: ["github:pr-open"],
          },
          fileIds: [],
          review: true,
        },
      },
    ]);
  });

  it("has Review before done at its foot, the last thing above the buttons (unit S30)", () => {
    render(<TaskBox use="compose" onClose={() => {}} />);
    const box = screen.getByRole("dialog", { name: "Send a Spot" });
    const review = screen.getByRole("switch", { name: "Review before done" });
    const foot = review.closest(".review-switch") as HTMLElement;
    // Out of the fields, right above the buttons.
    expect(foot.parentElement).toBe(box);
    expect(foot.nextElementSibling?.className).toBe("acts");
    expect(box.querySelector(".middle")?.contains(foot)).toBe(false);
    expect(within(foot).getByText("You sign off before it counts as done.")).toBeTruthy();
  });

  it("keeps the switch where it is for You, off, dim and fixed; choosing You or Bob moves nothing (unit S30)", () => {
    render(<TaskBox use="compose" onClose={() => {}} />);
    const box = screen.getByRole("dialog", { name: "Send a Spot" });
    const review = () =>
      screen.getByRole("switch", { name: "Review before done" }) as HTMLButtonElement;
    /** The box's parts in their order, each with its classes but those that only colour it. */
    const colouring = new Set(["on", "needed", "fixed"]);
    const layout = () =>
      [...box.querySelectorAll("*")]
        .filter((el) => el.closest(".people") === null && !el.classList.contains("hint"))
        .map((el) =>
          [
            el.tagName.toLowerCase(),
            ...[...el.classList].filter((name) => !colouring.has(name)),
          ].join("."),
        );

    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    fireEvent.click(review());
    expect(review().getAttribute("aria-checked")).toBe("true");
    const forBob = layout();

    fireEvent.click(screen.getByRole("radio", { name: "You" }));
    expect(review().getAttribute("aria-checked")).toBe("false");
    expect(review().disabled).toBe(true);
    expect(review().closest(".review-switch")?.className).toBe("review-switch fixed");
    expect(screen.getByText("Not for a Spot to yourself.")).toBeTruthy();
    expect(screen.queryByText("You sign off before it counts as done.")).toBeNull();
    // Neither the switch nor its words turn it on.
    fireEvent.click(review());
    fireEvent.click(screen.getByText("Review before done"));
    expect(review().getAttribute("aria-checked")).toBe("false");
    // The same parts in the same places: the hint in a caption is on the caption's own line.
    expect(layout()).toEqual(forBob);

    // Back to Bob: as it was.
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    expect(review().getAttribute("aria-checked")).toBe("true");
    expect(review().disabled).toBe(false);
    expect(layout()).toEqual(forBob);
  });

  it("does nothing when the dull ▶ is pressed", () => {
    const calls = fakeDesk({});
    render(<TaskBox use="compose" onClose={() => {}} />);
    fireEvent.click(button("Send"));
    expect(calls).toEqual([]);
  });

  it("offers File, Link and Email alone on a new desk; with GitHub's kinds, the two pull-request kinds too (unit S27)", () => {
    const { unmount } = render(<TaskBox use="compose" onClose={() => {}} />);
    const picker = () => screen.getByRole("group", { name: "Requested artifact" });
    const offered = () =>
      within(picker())
        .getAllByRole("button")
        .map((chip) => chip.getAttribute("aria-label"));
    expect(offered()).toEqual(["File", "Link", "Email"]);
    // Each chip draws its kind's own icon, not a word.
    const file = within(picker()).getByRole("button", { name: "File" });
    expect(file.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/spot/file.svg",
    );
    unmount();

    withGithubKinds();
    render(<TaskBox use="compose" onClose={() => {}} />);
    expect(offered()).toEqual([
      "File",
      "Link",
      "Email",
      "Pull request · open",
      "Pull request · merged",
    ]);
    const merged = within(picker()).getByRole("button", { name: "Pull request · merged" });
    expect(merged.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/github/github.svg",
    );
  });

  it("turns each kind on and off, any of them at once, kept in the desk's order (unit S27)", async () => {
    withGithubKinds();
    const calls = fakeDesk({ "POST /api/tasks": task({ from: ash.id, to: bob.id }) });
    const onClose = vi.fn();
    render(<TaskBox use="compose" onClose={onClose} />);
    const pressed = (name: string) => button(name).getAttribute("aria-pressed");

    fireEvent.click(button("Pull request · merged"));
    fireEvent.click(button("Pull request · open"));
    fireEvent.click(button("File"));
    // No more "open or merged, never both".
    expect([pressed("Pull request · open"), pressed("Pull request · merged")]).toEqual([
      "true",
      "true",
    ]);
    expect(pressed("File")).toBe("true");
    expect(pressed("Link")).toBe("false");

    fireEvent.click(button("Pull request · open"));
    expect(pressed("Pull request · open")).toBe("false");

    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    type("Title", "Merge it");
    type("The Definition of Done", "It is merged.");
    fireEvent.click(button("Send"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)?.body).toMatchObject({
      done: { text: "It is merged.", proofs: ["file", "github:pr-merged"] },
    });
  });

  it("sends attached files by their ids, and none that was taken off", async () => {
    let n = 0;
    const calls = fakeDesk({
      "POST /api/files?name=limits.md": () => ({
        id: `f${++n}`,
        name: "limits.md",
        size: 3,
        mime: "text/markdown",
      }),
      "POST /api/files?name=trace.png": () => ({
        id: `f${++n}`,
        name: "trace.png",
        size: 3,
        mime: "image/png",
      }),
      "POST /api/tasks": task({ from: ash.id, to: lady.id }),
    });
    const onClose = vi.fn();
    render(<TaskBox use="compose" onClose={onClose} />);
    const files = [
      new File(["# a"], "limits.md", { type: "text/markdown" }),
      new File(["png"], "trace.png", { type: "image/png" }),
    ];
    fireEvent.change(screen.getByLabelText("Files to attach"), { target: { files } });
    await waitFor(() => expect(screen.getByRole("link", { name: "trace.png" })).toBeTruthy());
    expect(screen.getByRole("link", { name: "limits.md" }).getAttribute("href")).toBe(
      "/api/files/f1",
    );
    fireEvent.click(button("Take off limits.md"));

    fireEvent.click(screen.getByRole("radio", { name: "Lady Allady" }));
    type("Title", "Look at the trace");
    type("The Definition of Done", "Say what is slow.");
    fireEvent.click(button("Send"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)?.body).toMatchObject({ to: lady.id, fileIds: ["f2"] });
  });

  it("takes files dropped on the box", async () => {
    fakeDesk({
      "POST /api/files?name=notes.txt": {
        id: "f9",
        name: "notes.txt",
        size: 2,
        mime: "text/plain",
      },
    });
    render(<TaskBox use="compose" onClose={() => {}} />);
    const files = [new File(["hi"], "notes.txt", { type: "text/plain" })];
    fireEvent.drop(screen.getByRole("dialog", { name: "Send a Spot" }), {
      dataTransfer: { files },
    });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "notes.txt" }).getAttribute("href")).toBe(
        "/api/files/f9",
      ),
    );
  });

  it("toggleProof keeps the kinds in the desk's order, others after them (unit S27)", () => {
    const order = [...SPOT_KINDS.map((kind) => kind.id), "github:pr-open", "github:pr-merged"];
    expect(toggleProof(["link"], "file", order)).toEqual(["file", "link"]);
    expect(toggleProof(["link"], "github:pr-open", order)).toEqual(["link", "github:pr-open"]);
    expect(toggleProof(["github:pr-merged", "file"], "github:pr-open", order)).toEqual([
      "file",
      "github:pr-open",
      "github:pr-merged",
    ]);
    expect(toggleProof(["github:pr-merged"], "github:pr-merged", order)).toEqual([]);
    // A kind this desk does not have stays after the desk's.
    expect(toggleProof(["acme:ticket"], "email", order)).toEqual(["email", "acme:ticket"]);
  });
});

describe("the task box: receive", () => {
  beforeEach(() => {
    resetDesk(ash);
    withGithubKinds();
  });

  const incoming = () =>
    task({
      id: "t1",
      title: "Fix the flaky test",
      prompt: "It fails one run in ten.",
      done: {
        text: "It passes 50 runs in a row.",
        proofs: ["github:pr-open"],
        labels: GITHUB_LABELS,
      },
      files: [{ id: "file-1", name: "trace.png", size: 3, mime: "image/png" }],
    });

  it("shows the sender, the attachments, The Definition of Done and the prompt", async () => {
    fakeDesk({ "GET /api/settings": settings, "GET /api/agents": agents });
    render(<TaskBox use="receive" task={incoming()} onClose={() => {}} />);
    expect(screen.getByRole("heading", { name: "Fix the flaky test" })).toBeTruthy();
    expect(screen.getByText("Bob")).toBeTruthy();
    expect(screen.getByRole("link", { name: "trace.png" }).getAttribute("href")).toBe(
      "/api/files/file-1",
    );
    expect(screen.getByRole("link", { name: "trace.png" }).getAttribute("target")).toBe("_blank");
    expect(screen.getByText("It passes 50 runs in a row.")).toBeTruthy();
    // The kinds asked for, labelled, as chips (unit S26).
    const asked = screen.getByText("Requested artifact:").parentElement as HTMLElement;
    expect([...asked.children].map((child) => child.textContent)).toEqual([
      "Requested artifact:",
      "Pull request · open",
    ]);
    expect((screen.getByLabelText("Prompt") as HTMLTextAreaElement).value).toBe(
      "It fails one run in ten.",
    );
    // The agent chip shows only installed agents; the ask chip is dull until a folder is chosen.
    await waitFor(() => expect(button("Agent: Scripted agent")).toBeTruthy());
    expect(button("Ask my agent").disabled).toBe(true);
  });

  it("keeps the send-back arrow dull until a reason is written, then sends it back", async () => {
    const calls = fakeDesk({
      "GET /api/settings": settings,
      "GET /api/agents": agents,
      "POST /api/tasks/t1/reject": { ...incoming(), status: "rejected" },
    });
    const onClose = vi.fn();
    render(<TaskBox use="receive" task={incoming()} onClose={onClose} />);

    fireEvent.click(button("Send back"));
    expect(screen.queryByLabelText("Prompt")).toBeNull();
    expect(button("Send it back").disabled).toBe(true);
    // The spot-back icon on the button that sends it (unit S21).
    expect(button("Send it back").querySelector("svg.spot-back")).not.toBeNull();
    type("Why?", "  ");
    expect(button("Send it back").disabled).toBe(true);

    // ✕ again goes back to the prompt.
    fireEvent.click(button("Keep it"));
    expect(screen.getByLabelText("Prompt")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Send it back" })).toBeNull();

    fireEvent.click(button("Send back"));
    type("Why?", "Which queue? We have two.");
    expect(button("Send it back").disabled).toBe(false);
    fireEvent.click(button("Send it back"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/tasks/t1/reject",
      body: { reason: "Which queue? We have two." },
    });
  });

  it("puts the focus in the Why? slot when ✕ is pressed, and keeps the prompt for coming back", async () => {
    // Found by use (unit S9): the prompt's field was reused for Why?, so its autoFocus never ran
    // and the focus stayed on ✕, where a space typed pressed ✕ again.
    fakeDesk({ "GET /api/settings": settings, "GET /api/agents": agents });
    render(<TaskBox use="receive" task={incoming()} onClose={() => {}} />);
    type("Prompt", "It fails one run in ten. Look at the retry first.");
    const cross = button("Send back");
    cross.focus();
    fireEvent.click(cross);
    expect(document.activeElement).toBe(screen.getByLabelText("Why?"));
    expect((screen.getByLabelText("Why?") as HTMLTextAreaElement).value).toBe("");

    fireEvent.click(button("Keep it"));
    expect((screen.getByLabelText("Prompt") as HTMLTextAreaElement).value).toBe(
      "It fails one run in ten. Look at the retry first.",
    );
  });

  it("keeps ▶ dull until a folder is chosen, then runs the prompt as edited", async () => {
    const calls = fakeDesk({
      "GET /api/settings": { ...settings, folders: ["/work/feed-service"] },
      "GET /api/agents": agents,
      "GET /api/folders": { path: "/home/ash", parent: "/home", folders: ["work"] },
      "POST /api/tasks/t1/execute": { id: "run-1" },
    });
    const onClose = vi.fn();
    render(<TaskBox use="receive" task={incoming()} onClose={onClose} />);
    await waitFor(() => expect(button("Agent: Scripted agent")).toBeTruthy());
    expect(button("Run").disabled).toBe(true);

    fireEvent.click(button("Permission: edits"));
    expect(button("Permission: full")).toBeTruthy();
    type("Prompt", "It fails one run in ten. Look at the clock.");

    fireEvent.click(button("Choose a folder"));
    fireEvent.click(await screen.findByRole("button", { name: "/work/feed-service" }));
    await waitFor(() => expect(button("Folder: /work/feed-service")).toBeTruthy());
    expect(button("Run").disabled).toBe(false);

    fireEvent.click(button("Run"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/tasks/t1/execute",
      body: {
        prompt: "It fails one run in ten. Look at the clock.",
        folder: "/work/feed-service",
        agent: "fake",
        permission: "full",
      },
    });
  });
});

describe("the task box: a kind this desk does not have (unit S27)", () => {
  beforeEach(() => resetDesk(ash));

  const asking = () =>
    task({
      id: "t2",
      title: "Merge the fix",
      done: {
        text: "The fix is merged.",
        proofs: ["github:pr-merged", "link"],
        labels: { "github:pr-merged": "Pull request · merged" },
      },
    });
  const requested = () => screen.getByText("Requested artifact:").parentElement as HTMLElement;
  const chipOf = (label: string) =>
    [...requested().querySelectorAll(".chip")].find((chip) => chip.textContent === label);

  it("draws it dim, in the label the task carries, with the puzzle and a title saying why", () => {
    fakeDesk({ "GET /api/settings": settings, "GET /api/agents": agents });
    render(<TaskBox use="receive" task={asking()} onClose={() => {}} />);
    const merged = chipOf("Pull request · merged");
    expect(merged?.className).toBe("chip unknown");
    expect(merged?.getAttribute("title")).toBe("From an extension this desk does not have");
    expect(merged?.querySelector("svg")?.getAttribute("class")).toContain("tabler-icon-puzzle");
    expect(merged?.querySelector(".kind-icon")).toBeNull();
    // A kind the desk has is drawn as ever.
    const link = chipOf("Link");
    expect(link?.className).not.toContain("unknown");
    expect(link?.querySelector(".kind-icon")).not.toBeNull();
    // GitHub is not in the store's extensions: nothing to install.
    expect(within(requested()).queryByRole("button", { name: /^Install/ })).toBeNull();
  });

  it("with GitHub there to install, ends the row with 'Install GitHub'; one press installs it; once the desk has the kind, the chip is drawn and the button goes", async () => {
    useDesk.setState({ extensions: [github()] });
    const calls = fakeDesk({
      "GET /api/settings": settings,
      "GET /api/agents": agents,
      "POST /api/extensions": github({ installed: true, enabled: true }),
    });
    render(<TaskBox use="receive" task={asking()} onClose={() => {}} />);
    const install = within(requested()).getByRole("button", { name: "Install GitHub" });
    expect(requested().lastElementChild).toBe(install);
    fireEvent.click(install);
    await waitFor(() =>
      expect(calls.filter((call) => call.path === "/api/extensions")).toEqual([
        { method: "POST", path: "/api/extensions", body: { id: "github" } },
      ]),
    );

    // The desk's kinds now have it (the artifact-kinds event).
    act(() => withGithubKinds());
    const merged = chipOf("Pull request · merged");
    expect(merged?.className).not.toContain("unknown");
    expect(merged?.getAttribute("title")).toBeNull();
    expect(merged?.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/github/github.svg",
    );
    expect(within(requested()).queryByRole("button", { name: /^Install/ })).toBeNull();
  });

  it("in my own Spot's box, where the Definition of Done is written, the line of kinds it does not have ends with 'Install GitHub' too (S29's review)", async () => {
    useDesk.setState({ extensions: [github()] });
    const calls = fakeDesk({
      "GET /api/settings": settings,
      "GET /api/agents": agents,
      "POST /api/extensions": github({ installed: true, enabled: true }),
    });
    const mine = { ...asking(), from: ash.id, to: ash.id };
    render(<TaskBox use="receive" task={mine} onClose={() => {}} />);
    const picker = screen.getByRole("group", { name: "Requested artifact" });
    const line = picker.querySelector(".unknown-line") as HTMLElement;
    expect(line.textContent).toContain("Pull request · merged");
    const install = within(line).getByRole("button", { name: "Install GitHub" });
    expect(line.lastElementChild).toBe(install);
    fireEvent.click(install);
    await waitFor(() =>
      expect(calls.filter((call) => call.path === "/api/extensions")).toEqual([
        { method: "POST", path: "/api/extensions", body: { id: "github" } },
      ]),
    );
  });

  it("offers no Install for an extension already installed (switched off, say)", () => {
    useDesk.setState({ extensions: [github({ installed: true, enabled: false })] });
    fakeDesk({ "GET /api/settings": settings, "GET /api/agents": agents });
    render(<TaskBox use="receive" task={asking()} onClose={() => {}} />);
    expect(chipOf("Pull request · merged")?.className).toBe("chip unknown");
    expect(within(requested()).queryByRole("button", { name: /^Install/ })).toBeNull();
  });
});

describe("the task box: the ask panel", () => {
  beforeEach(() => resetDesk(ash));

  const incoming = () =>
    task({
      id: "t1",
      title: "Fix the flaky test",
      prompt: "It fails one run in ten.",
      done: { text: "It passes 50 runs in a row.", proofs: [] },
    });
  const said = (seq: number, who: AskLine["who"], text: string, open = false): AskLine => ({
    seq,
    at: "2026-12-02T12:00:00.000Z",
    who,
    text,
    open,
  });

  /** Opens the box, chooses the saved folder and opens the panel. */
  async function openPanel(lines: AskLine[] = []) {
    const calls = fakeDesk({
      "GET /api/settings": { ...settings, folders: ["/work/feed-service"] },
      "GET /api/agents": agents,
      "GET /api/folders": { path: "/home/ash", parent: "/home", folders: [] },
      "GET /api/tasks/t1/ask": lines,
      "POST /api/tasks/t1/ask": null,
    });
    render(<TaskBox use="receive" task={incoming()} onClose={() => {}} />);
    await waitFor(() => expect(button("Agent: Scripted agent")).toBeTruthy());
    expect(button("Ask my agent").disabled).toBe(true);
    fireEvent.click(button("Choose a folder"));
    fireEvent.click(await screen.findByRole("button", { name: "/work/feed-service" }));
    await waitFor(() => expect(button("Ask my agent").disabled).toBe(false));
    expect(screen.queryByRole("region", { name: "Ask my agent" })).toBeNull();
    fireEvent.click(button("Ask my agent"));
    const panel = screen.getByRole("region", { name: "Ask my agent" });
    return { calls, panel };
  }

  it("opens from the chip once a folder is chosen, and shows the transcript", async () => {
    const { panel } = await openPanel([
      said(1, "me", "Where is the limiter?"),
      said(2, "agent", "In gateway/limit.ts."),
    ]);
    expect(button("Ask my agent").getAttribute("aria-pressed")).toBe("true");
    // The panel is part of the box's dialog.
    expect(screen.getByRole("dialog", { name: "Fix the flaky test" }).contains(panel)).toBe(true);
    await waitFor(() =>
      expect(panel.querySelector(".me")?.textContent).toBe("Where is the limiter?"),
    );
    expect(panel.querySelector(".answer")?.textContent).toBe("In gateway/limit.ts.");

    fireEvent.click(button("Ask my agent"));
    expect(screen.queryByRole("region", { name: "Ask my agent" })).toBeNull();
  });

  it("asks in the chosen folder with the chosen agent, and fills as the answer arrives", async () => {
    const { calls, panel } = await openPanel();
    const field = screen.getByLabelText("Ask my agent about it") as HTMLTextAreaElement;
    // Opened, it says what it is for and takes the caret.
    expect(field.placeholder).toBe("Ask my agent about it");
    expect(document.activeElement).toBe(field);
    fireEvent.change(field, { target: { value: "Where is the limiter?" } });
    fireEvent.keyDown(field, { key: "Enter" });
    await waitFor(() =>
      expect(calls.at(-1)).toEqual({
        method: "POST",
        path: "/api/tasks/t1/ask",
        body: { text: "Where is the limiter?", folder: "/work/feed-service", agent: "fake" },
      }),
    );
    await waitFor(() => expect(field.value).toBe(""));

    const take = (line: AskLine) =>
      act(() => useDesk.getState().take("ask", { taskId: "t1", line }));
    take(said(1, "me", "Where is the limiter?"));
    take(said(2, "agent", "", true));
    // Still being written: the dots, no "use", and nothing more can be asked yet. The three
    // hopping dots stay here (unit S32): they are the agent writing, not the state Running.
    expect(panel.querySelectorAll(".answer .dots b")).toHaveLength(3);
    expect(panel.querySelector(".spot-running")).toBeNull();
    expect(screen.queryByRole("button", { name: "Use this answer" })).toBeNull();
    fireEvent.change(field, { target: { value: "And the reset?" } });
    expect(button("Send the question").disabled).toBe(true);

    take(said(2, "agent", "In gateway", true));
    take(said(2, "agent", "In gateway/limit.ts.", false));
    expect(panel.querySelector(".answer")?.textContent).toBe("In gateway/limit.ts.");
    expect(button("Send the question").disabled).toBe(false);
    // An answer for another task is not this one's.
    act(() =>
      useDesk.getState().take("ask", { taskId: "t2", line: said(3, "agent", "Elsewhere.") }),
    );
    expect(panel.querySelectorAll(".answer")).toHaveLength(1);
  });

  it('puts an answer into the prompt slot with "use"', async () => {
    await openPanel([said(1, "me", "Which clock?"), said(2, "agent", "Use the fake timers.")]);
    fireEvent.click(await screen.findByRole("button", { name: "Use this answer" }));
    expect((screen.getByLabelText("Prompt") as HTMLTextAreaElement).value).toBe(
      "It fails one run in ten.\n\nUse the fake timers.",
    );
  });
});

describe("the task box: revise", () => {
  beforeEach(() => {
    resetDesk(ash);
    withGithubKinds();
  });

  const back = () =>
    task({
      id: "t9",
      from: ash.id,
      to: lady.id,
      title: "Move the cron jobs",
      prompt: "Move every cron job.",
      done: {
        text: "Every cron job runs from the queue.",
        proofs: ["github:pr-open"],
        labels: GITHUB_LABELS,
      },
      files: [{ id: "f1", name: "trace.png", size: 3, mime: "image/png" }],
      status: "rejected",
      events: [
        { at: "2026-12-02T10:00:00.000Z", by: ash.id, kind: "sent", text: "" },
        { at: "2026-12-02T10:05:00.000Z", by: lady.id, kind: "rejected", text: "Which queue?" },
      ],
    });

  it("shows the reason at the top on a red-edged slip, and everything as it was sent", () => {
    fakeDesk({});
    render(<TaskBox use="revise" task={back()} onClose={() => {}} />);
    const reason = screen.getByText("Which queue?");
    expect(reason.className).toBe("slip bad reason");
    expect(reason.closest(".top")?.textContent).toContain("Lady Allady");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Move the cron jobs");
    expect((screen.getByLabelText("Prompt") as HTMLTextAreaElement).value).toBe(
      "Move every cron job.",
    );
    expect((screen.getByLabelText("The Definition of Done") as HTMLTextAreaElement).value).toBe(
      "Every cron job runs from the queue.",
    );
    expect(button("Pull request · open").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByRole("link", { name: "trace.png" }).getAttribute("href")).toBe(
      "/api/files/f1",
    );
  });

  it("sends the changed fields again with ▶", async () => {
    const calls = fakeDesk({
      "POST /api/tasks/t9/revise": { ...back(), status: "waiting" },
    });
    const onClose = vi.fn();
    render(<TaskBox use="revise" task={back()} onClose={onClose} />);
    type("Title", "Move the cron jobs to the jobs queue");
    type("The Definition of Done", "Every cron job runs from the jobs queue.");
    fireEvent.click(button("Pull request · open"));
    fireEvent.click(button("Pull request · merged"));
    type("Prompt", "Move every cron job to the jobs queue, not the mail queue.");
    fireEvent.click(button("Take off trace.png"));
    // The switch keeps what the task had, and may be changed (unit S22).
    const review = screen.getByRole("switch", { name: "Review before done" });
    expect(review.getAttribute("aria-checked")).toBe("false");
    // The words press it too.
    fireEvent.click(screen.getByText("Review before done"));
    expect(review.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(button("Send again"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/tasks/t9/revise",
      body: {
        title: "Move the cron jobs to the jobs queue",
        prompt: "Move every cron job to the jobs queue, not the mail queue.",
        done: { text: "Every cron job runs from the jobs queue.", proofs: ["github:pr-merged"] },
        fileIds: [],
        review: true,
      },
    });
    expect(useDesk.getState().sent.map((t) => t.status)).toEqual(["waiting"]);
  });

  it("keeps the files it had when they are left alone, and ▶ dull without a title", async () => {
    const calls = fakeDesk({ "POST /api/tasks/t9/revise": { ...back(), status: "waiting" } });
    render(<TaskBox use="revise" task={back()} onClose={() => {}} />);
    type("Title", " ");
    expect(button("Send again").disabled).toBe(true);
    type("Title", "Move the cron jobs");
    fireEvent.click(button("Send again"));
    await waitFor(() => expect(calls.at(-1)?.body).toMatchObject({ fileIds: ["f1"] }));
  });

  it("withdraws it with the bin", async () => {
    const calls = fakeDesk({ "POST /api/tasks/t9/withdraw": { ...back(), status: "withdrawn" } });
    const onClose = vi.fn();
    render(<TaskBox use="revise" task={back()} onClose={onClose} />);
    fireEvent.click(button("Withdraw"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toMatchObject({ method: "POST", path: "/api/tasks/t9/withdraw" });
  });
});

describe("the task box: look", () => {
  beforeEach(() => resetDesk(ash));

  const sent = (more: Parameters<typeof task>[0] = {}) =>
    task({
      id: "t5",
      from: ash.id,
      to: bob.id,
      title: "Add the health endpoint",
      prompt: "Add GET /health.",
      done: {
        text: "GET /health answers 200.",
        proofs: ["github:pr-open", "file", "link"],
        labels: GITHUB_LABELS,
      },
      ...more,
    });

  it("is read-only, with a bin to withdraw it while it waits", async () => {
    const calls = fakeDesk({ "POST /api/tasks/t5/withdraw": sent({ status: "withdrawn" }) });
    const onClose = vi.fn();
    render(<TaskBox use="look" task={sent()} onClose={onClose} />);
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByText("Prompt as run")).toBeNull();
    fireEvent.click(button("Withdraw"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)?.path).toBe("/api/tasks/t5/withdraw");
  });

  it("has no bin once the task has left waiting", () => {
    render(<TaskBox use="look" task={sent({ status: "running" })} onClose={() => {}} />);
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });

  it("shows the prompt as run when it differs, and only then", () => {
    const { unmount } = render(
      <TaskBox
        use="look"
        task={sent({ status: "running", runPrompt: "Add GET /health." })}
        onClose={() => {}}
      />,
    );
    expect(screen.queryByText("Prompt as run")).toBeNull();
    unmount();
    render(
      <TaskBox
        use="look"
        task={sent({ status: "running", runPrompt: "Add GET /health next to /ready." })}
        onClose={() => {}}
      />,
    );
    expect(screen.getByText("Prompt as run").closest(".slot")?.textContent).toContain(
      "Add GET /health next to /ready.",
    );
  });

  it("when done, shows the summary and the pull request and link as chips that open them; the file is the receipt's", () => {
    const done = sent({
      status: "done",
      runPrompt: "Add GET /health.",
      result: result({
        summary: "Added /health.",
        proofs: [
          {
            kind: "github:pr-open",
            value: "https://github.com/a/b/pull/7",
            ok: true,
            ask: "link",
            label: "Pull request · open",
          },
          { kind: "file", value: "file-3", ok: true, ask: "file", name: "health.md" },
          { kind: "link", value: "https://example.com/health", ok: true, ask: "link" },
        ],
        costUsd: 0.02,
        model: "demo-1",
      }),
    });
    render(<TaskBox use="look" task={done} onClose={() => {}} />);
    expect(screen.getByText("Added /health.")).toBeTruthy();
    const opens = (name: string) => screen.getByRole("link", { name }).getAttribute("href");
    expect(opens("Pull request · open")).toBe("https://github.com/a/b/pull/7");
    expect(opens("Link")).toBe("https://example.com/health");
    // The file handed back is a line of the receipt, with its name: not a chip here.
    const summary = screen.getByText("Summary").closest(".slot") as HTMLElement;
    expect(within(summary).queryByRole("link", { name: "File" })).toBeNull();
    expect(screen.getByRole("link", { name: "Link" }).getAttribute("target")).toBe("_blank");
    expect(screen.queryByRole("button", { name: "Withdraw" })).toBeNull();
  });

  it("the receipt is not drawn in the box (unit S17): its button stands beside the summary's heading", async () => {
    const calls = fakeDesk({ "GET /api/tasks/t5/receipt": receipt({ note: "Rebuilt first." }) });
    render(
      <TaskBox use="look" task={sent({ status: "done", result: result() })} onClose={() => {}} />,
    );
    expect(screen.queryByRole("region", { name: "The numbers" })).toBeNull();
    const opener = screen.getByRole("button", { name: "Receipt" });
    expect(opener.closest(".cap")?.textContent).toBe("SummaryReceipt");
    fireEvent.click(opener);
    const box = await screen.findByRole("dialog", { name: "Receipt" });
    const numbers = await within(box).findByRole("region", { name: "The numbers" });
    expect(calls.map((c) => c.path)).toContain("/api/tasks/t5/receipt");
    // The sender reads the receiver's note; there is nothing to write.
    expect(numbers.querySelector(".by")?.textContent).toBe("from Bob");
    expect(numbers.querySelector(".said")?.textContent).toBe("Rebuilt first.");
    expect(within(box).queryByRole("textbox")).toBeNull();
    // Escape closes the receipt, and the box under it stays.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Receipt" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Add the health endpoint" })).toBeTruthy();
  });

  it("a failed task: its reason as the summary, and the button; a stopped one: No summary; a waiting or running one: neither", () => {
    const failed = sent({
      status: "failed",
      events: [
        { at: "2026-12-03T13:00:00.000Z", by: ash.id, kind: "sent", text: "" },
        { at: "2026-12-03T13:10:00.000Z", by: bob.id, kind: "started", text: "" },
        {
          at: "2026-12-03T13:20:00.000Z",
          by: bob.id,
          kind: "failed",
          text: "The tests cannot pass.",
        },
      ],
      result: result({ summary: "" }),
    });
    const { rerender } = render(<TaskBox use="look" task={failed} onClose={() => {}} />);
    const slot = () => screen.queryByText("Summary")?.closest(".slot");
    expect(slot()?.textContent).toContain("The tests cannot pass.");
    expect(screen.getByRole("button", { name: "Receipt" })).toBeTruthy();
    rerender(
      <TaskBox
        use="look"
        task={sent({ status: "stopped", result: result({ summary: "" }) })}
        onClose={() => {}}
      />,
    );
    expect(slot()?.querySelector(".none")?.textContent).toBe("No summary");
    expect(screen.getByRole("button", { name: "Receipt" })).toBeTruthy();
    for (const status of ["waiting", "running"] as const) {
      rerender(<TaskBox use="look" task={sent({ status })} onClose={() => {}} />);
      expect(slot()).toBeFalsy();
      expect(screen.queryByRole("button", { name: "Receipt" })).toBeNull();
    }
  });
});
