import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ash, bob, fakeDesk, lady, resetDesk, task } from "../testing.ts";
import { TaskBox, toggleProof } from "./TaskBox.tsx";

const settings = { agent: "fake", model: null, permission: "edits", folders: [], plugins: [] };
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
    models: ["fake-1"],
  },
];

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

describe("the task box: compose", () => {
  beforeEach(() => resetDesk(ash));

  it("shows a face for everyone, me first", () => {
    render(<TaskBox use="compose" onClose={() => {}} />);
    expect(screen.getAllByRole("radio").map((r) => r.getAttribute("aria-label"))).toEqual([
      "Ash",
      "Bob",
      "Lady Allady",
    ]);
  });

  it("keeps ▶ dull until there is a receiver, a title and a Definition of Done, then sends", async () => {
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

    fireEvent.click(button("pull request open"));
    type("Prompt", "Use the limiter in the gateway.");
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
          done: { text: "Every route answers 429 past 60 calls a minute.", proofs: ["pr-open"] },
          fileIds: [],
        },
      },
    ]);
  });

  it("does nothing when the dull ▶ is pressed", () => {
    const calls = fakeDesk({});
    render(<TaskBox use="compose" onClose={() => {}} />);
    fireEvent.click(button("Send"));
    expect(calls).toEqual([]);
  });

  it("clears 'pull request open' when 'pull request merged' is chosen, and the other way", () => {
    render(<TaskBox use="compose" onClose={() => {}} />);
    const pressed = (name: string) => button(name).getAttribute("aria-pressed");

    fireEvent.click(button("pull request open"));
    fireEvent.click(button("file"));
    expect([pressed("pull request open"), pressed("pull request merged")]).toEqual([
      "true",
      "false",
    ]);

    fireEvent.click(button("pull request merged"));
    expect([pressed("pull request open"), pressed("pull request merged")]).toEqual([
      "false",
      "true",
    ]);
    expect(pressed("file")).toBe("true");

    fireEvent.click(button("pull request open"));
    expect([pressed("pull request open"), pressed("pull request merged")]).toEqual([
      "true",
      "false",
    ]);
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
    fireEvent.drop(screen.getByRole("dialog", { name: "New task" }), { dataTransfer: { files } });
    await waitFor(() =>
      expect(screen.getByRole("link", { name: "notes.txt" }).getAttribute("href")).toBe(
        "/api/files/f9",
      ),
    );
  });

  it("toggleProof keeps the four proofs in their order", () => {
    expect(toggleProof(["link"], "pr-open")).toEqual(["pr-open", "link"]);
    expect(toggleProof(["pr-open", "file"], "pr-merged")).toEqual(["pr-merged", "file"]);
    expect(toggleProof(["pr-merged"], "pr-merged")).toEqual([]);
  });
});

describe("the task box: receive", () => {
  beforeEach(() => resetDesk(ash));

  const incoming = () =>
    task({
      id: "t1",
      title: "Fix the flaky test",
      prompt: "It fails one run in ten.",
      done: { text: "It passes 50 runs in a row.", proofs: ["pr-open"] },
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
    expect(screen.getByRole("img", { name: "pull request open" })).toBeTruthy();
    expect((screen.getByLabelText("Prompt") as HTMLTextAreaElement).value).toBe(
      "It fails one run in ten.",
    );
    // The agent chip shows only installed agents; the ask chip is drawn but dull.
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
