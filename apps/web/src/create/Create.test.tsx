import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { toggleProof } from "../taskbox/TaskBox.tsx";
import { github, withGithubKinds } from "../test/github.ts";
import { ash, bob, fakeDesk, lady, resetDesk, SPOT_KINDS, task } from "../testing.ts";
import { CREATE_SPOT, Create, readyToSend } from "./Create.tsx";

/*
 * The Create page (unit S39): everything the box for a new Spot did (its tests, moved here), on a
 * page of its own, its labels at the left; and what a page adds: a label that reaches its field,
 * what is typed kept across screens, and where the app goes after Send.
 */

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const form = () => screen.getByRole("region", { name: CREATE_SPOT });

describe("the Create page", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/create";
  });

  it("says Create in its bar; under it one panel of rows, each its label at the left and its control at the right, in the owner's order", () => {
    render(<Create />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Create");
    const labels = [...form().querySelectorAll(":scope > .label")].map((label) =>
      label.textContent?.trim(),
    );
    expect(labels).toEqual([
      "To",
      "Attachments",
      "Title",
      "The Definition of Done",
      "Prompt",
      "Needs",
      "Review before done",
      "",
    ]);
    // Each label is followed by its control: the two columns of one row.
    const parts = [...form().children].map((part) => part.className.split(" ")[0]);
    expect(parts).toEqual(Array.from({ length: 8 }, () => ["label", "control"]).flat());
    // No box: the page is no dialog.
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("has real labels: pressing one puts the caret in its field", () => {
    render(<Create />);
    for (const [words, id] of [
      ["Title", "create-title"],
      ["The Definition of Done", "create-done"],
      ["Prompt", "create-prompt"],
    ] as const) {
      const label = [...form().querySelectorAll("label")].find(
        (one) => one.textContent === words,
      ) as HTMLLabelElement;
      expect(label.control?.id).toBe(id);
      expect(label.control?.tagName).toMatch(/^(INPUT|TEXTAREA)$/);
    }
    // Review before done's label is the switch's.
    const switchLabel = [...form().querySelectorAll("label")].find(
      (one) => one.textContent === "Review before done",
    ) as HTMLLabelElement;
    expect(switchLabel.control).toBe(screen.getByRole("switch", { name: "Review before done" }));
  });

  it("shows a face for everyone, me first, named You (unit S19)", () => {
    render(<Create />);
    const faces = within(screen.getByRole("radiogroup", { name: "To" }));
    expect(faces.getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual([
      "You",
      "Bob",
      "Lady Allady",
    ]);
  });

  it("keeps Send off until there is a receiver, a title and a Definition of Done, then sends and goes to Out", async () => {
    withGithubKinds();
    const sent = task({ from: ash.id, to: bob.id, title: "Add rate limits" });
    const calls = fakeDesk({ "POST /api/tasks": sent });
    render(<Create />);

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

    // Pressing an off Send did nothing: no request went out.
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

    // Out, where the Spot now is; the page empty again.
    await waitFor(() => expect(window.location.hash).toBe("#/sent"));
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
    expect(useDesk.getState().sent.map((one) => one.id)).toEqual([sent.id]);
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("");
    expect(useDesk.getState().draft).toMatchObject({ to: null, title: "", proofs: [] });
  });

  it("sends a Spot for myself without a Definition of Done, never for review, and goes to In", async () => {
    const mine = task({ from: ash.id, to: ash.id, title: "Water the plants" });
    const calls = fakeDesk({ "POST /api/tasks": mine });
    render(<Create />);
    fireEvent.click(screen.getByRole("radio", { name: "You" }));
    // The Definition of Done is optional for myself, said under its label.
    expect(screen.getByText("optional for yourself").closest("label")?.htmlFor).toBe("create-done");
    type("Title", "Water the plants");
    expect(button("Send").disabled).toBe(false);
    fireEvent.click(button("Send"));
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    expect(calls.at(-1)?.body).toMatchObject({ to: ash.id, review: false, done: { text: "" } });
  });

  it("has Review before done as the last row before Send, the box's dim line beside the switch", () => {
    render(<Create />);
    const review = screen.getByRole("switch", { name: "Review before done" });
    const control = review.closest(".control") as HTMLElement;
    expect(control.previousElementSibling?.textContent).toBe("Review before done");
    expect(control.nextElementSibling?.className).toBe("label foot");
    expect(within(control).getByText("You sign off before it counts as done.")).toBeTruthy();
    // Its name is the row's label: not said again beside the switch.
    expect(within(control).queryByText("Review before done")).toBeNull();
  });

  it("keeps the switch where it is for You, off, dim and fixed; choosing You or Bob moves nothing", () => {
    render(<Create />);
    const review = () =>
      screen.getByRole("switch", { name: "Review before done" }) as HTMLButtonElement;
    /** The page's parts in their order, each with its classes but those that only colour it. */
    const colouring = new Set(["on", "needed", "fixed"]);
    const layout = () =>
      [...form().querySelectorAll("*")]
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
    // Neither the switch, its words nor its label turn it on.
    fireEvent.click(review());
    fireEvent.click(screen.getByText("Not for a Spot to yourself."));
    fireEvent.click(screen.getByText("Review before done"));
    expect(review().getAttribute("aria-checked")).toBe("false");
    expect(layout()).toEqual(forBob);

    // Back to Bob: as it was; its label turns it too.
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    expect(review().getAttribute("aria-checked")).toBe("true");
    expect(review().disabled).toBe(false);
    fireEvent.click(screen.getByText("Review before done"));
    expect(review().getAttribute("aria-checked")).toBe("false");
    expect(layout()).toEqual(forBob);
  });

  it("does nothing when the off Send is pressed", () => {
    const calls = fakeDesk({});
    render(<Create />);
    fireEvent.click(button("Send"));
    expect(calls).toEqual([]);
    expect(window.location.hash).toBe("#/create");
  });

  it("offers File, Link and Email alone on a new desk; with GitHub's kinds, GitHub as a small head over its two kinds, every line from the same left edge (unit S27; unit S39)", () => {
    const { unmount } = render(<Create />);
    const picker = () => screen.getByRole("group", { name: "Needs" });
    const offered = () =>
      within(picker())
        .getAllByRole("button")
        .map((chip) => chip.getAttribute("aria-label"));
    expect(offered()).toEqual(["File", "Link", "Email"]);
    expect(picker().querySelector(".pick-head")).toBeNull();
    // Each chip draws its kind's own icon, not a word.
    const file = within(picker()).getByRole("button", { name: "File" });
    expect(file.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/spot/file.svg",
    );
    unmount();

    withGithubKinds();
    useDesk.setState({ extensions: [github({ installed: true, enabled: true })] });
    render(<Create />);
    expect(offered()).toEqual([
      "File",
      "Link",
      "Email",
      "Pull request · open",
      "Pull request · merged",
    ]);
    // GitHub's name is a head of its own over its line, not the start of the line.
    const parts = [...picker().children].map((part) => `${part.className}:${part.textContent}`);
    expect(parts).toEqual([
      "proofs pick-line:FileLinkEmail",
      "pick-head:GitHub",
      "proofs pick-line:Pull request · openPull request · merged",
    ]);
    expect(picker().querySelector(".pick-line .pick-from")).toBeNull();
    // The page's label names the group; no second "Needs" inside it.
    expect(within(picker()).queryByText("Needs")).toBeNull();
    const merged = within(picker()).getByRole("button", { name: "Pull request · merged" });
    expect(merged.querySelector(".kind-icon")?.getAttribute("style")).toContain(
      "/extensions/github/github.svg",
    );
  });

  it("turns each kind on and off, any of them at once, kept in the desk's order (unit S27)", async () => {
    withGithubKinds();
    const calls = fakeDesk({ "POST /api/tasks": task({ from: ash.id, to: bob.id }) });
    render(<Create />);
    const pressed = (name: string) => button(name).getAttribute("aria-pressed");

    fireEvent.click(button("Pull request · merged"));
    fireEvent.click(button("Pull request · open"));
    fireEvent.click(button("File"));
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
    await waitFor(() => expect(window.location.hash).toBe("#/sent"));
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
    render(<Create />);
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
    await waitFor(() => expect(window.location.hash).toBe("#/sent"));
    expect(calls.at(-1)?.body).toMatchObject({ to: lady.id, fileIds: ["f2"] });
  });

  it("keeps Send off while a file is on its way, and says why an upload was refused", async () => {
    let finish: (value: Response) => void = () => {};
    const calls = fakeDesk({});
    const original = globalThis.fetch;
    globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
      String(input).startsWith("/api/files")
        ? new Promise<Response>((resolve) => {
            finish = resolve;
          })
        : original(input, init)) as typeof fetch;
    render(<Create />);
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    type("Title", "Read the log");
    type("The Definition of Done", "Say what broke.");
    fireEvent.change(screen.getByLabelText("Files to attach"), {
      target: { files: [new File(["x"], "big.log")] },
    });
    expect(button("Send").disabled).toBe(true);
    await act(async () =>
      finish(Response.json({ error: "The file is larger than 25 MB." }, { status: 413 })),
    );
    await waitFor(() => expect(screen.getByText("The file is larger than 25 MB.")).toBeTruthy());
    expect(screen.queryByText("big.log")).toBeNull();
    expect(button("Send").disabled).toBe(false);
    expect(calls).toEqual([]);
  });

  it("takes files dropped on the page", async () => {
    fakeDesk({
      "POST /api/files?name=notes.txt": {
        id: "f9",
        name: "notes.txt",
        size: 2,
        mime: "text/plain",
      },
    });
    render(<Create />);
    const files = [new File(["hi"], "notes.txt", { type: "text/plain" })];
    fireEvent.drop(form(), { dataTransfer: { files } });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "notes.txt" }).getAttribute("href")).toBe(
        "/api/files/f9",
      ),
    );
  });

  it("says the hub's refusal in its own words, keeps what was typed and stays", async () => {
    let answer = { error: "The hub at http://127.0.0.1:4500 cannot be reached.", status: 502 };
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calls.push(String(input));
      return Response.json({ error: answer.error }, { status: answer.status });
    }) as typeof fetch;
    render(<Create />);
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    type("Title", "Rotate the keys");
    type("The Definition of Done", "Every key is new.");
    fireEvent.click(button("Send"));
    await waitFor(() =>
      expect(screen.getByText("The hub at http://127.0.0.1:4500 cannot be reached.")).toBeTruthy(),
    );
    expect(window.location.hash).toBe("#/create");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Rotate the keys");
    expect(button("Send").disabled).toBe(false);
    // Another refusal: its words in place of the first.
    answer = { error: "Write The Definition of Done before sending this Spot.", status: 400 };
    fireEvent.click(button("Send"));
    await waitFor(() =>
      expect(
        screen.getByText("Write The Definition of Done before sending this Spot."),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/cannot be reached/)).toBeNull();
    expect(calls).toEqual(["/api/tasks", "/api/tasks"]);
  });

  it("keeps what is typed while the app is open: leaving the page and coming back finds it as it was", () => {
    withGithubKinds();
    const first = render(<Create />);
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    type("Title", "Bump the SDK");
    type("The Definition of Done", "Merged.");
    type("Prompt", "In billing.");
    fireEvent.click(button("Pull request · merged"));
    fireEvent.click(screen.getByRole("switch", { name: "Review before done" }));
    first.unmount();

    render(<Create />);
    expect(screen.getByRole("radio", { name: "Bob" }).getAttribute("aria-checked")).toBe("true");
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("Bump the SDK");
    expect((screen.getByLabelText("The Definition of Done") as HTMLTextAreaElement).value).toBe(
      "Merged.",
    );
    expect((screen.getByLabelText("Prompt") as HTMLTextAreaElement).value).toBe("In billing.");
    expect(button("Pull request · merged").getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByRole("switch", { name: "Review before done" }).getAttribute("aria-checked"),
    ).toBe("true");
    expect(button("Send").disabled).toBe(false);
  });

  it("readyToSend: someone, a title, a Definition of Done but for myself, every file uploaded", () => {
    const empty = useDesk.getState().draft;
    const ready = { ...empty, to: bob.id, title: "A", doneText: "B" };
    expect(readyToSend(empty, ash.id)).toBe(false);
    expect(readyToSend(ready, ash.id)).toBe(true);
    expect(readyToSend({ ...ready, doneText: " " }, ash.id)).toBe(false);
    expect(readyToSend({ ...ready, to: ash.id, doneText: "" }, ash.id)).toBe(true);
    expect(readyToSend({ ...ready, title: "  " }, ash.id)).toBe(false);
    expect(readyToSend({ ...ready, files: [{ key: 1, name: "a.md", ref: null }] }, ash.id)).toBe(
      false,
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
