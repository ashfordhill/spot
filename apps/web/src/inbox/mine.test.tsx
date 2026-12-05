import type { FileRef, Task } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Create } from "../create/Create.tsx";
import { useDesk } from "../store.ts";
import { goodLink, goodText, TaskBox } from "../taskbox/TaskBox.tsx";
import { GITHUB_LABELS, withGithubKinds } from "../test/github.ts";
import { ash, bob, fakeDesk, resetDesk, SPOT_KINDS, task } from "../testing.ts";
import { Inbox } from "./Inbox.tsx";

/*
 * Tasks for myself (unit S19): written in the new-task box to "You" (the quick line that was at the
 * top of the inbox went in unit S30), the task box of a task of my own (its Definition of Done to
 * write, remove in the place of send back), and done by hand from the task box of any waiting task.
 */

const settings = {
  agent: "fake",
  model: null,
  permission: "edits",
  folders: ["/work/feed-service"],
  extensions: [],
};
const agents = [
  { id: "fake", name: "Scripted agent", ok: true, version: "1.0.0", reason: null, models: [] },
];
const desk = {
  "GET /api/settings": settings,
  "GET /api/agents": agents,
  "GET /api/folders": { path: "/home/ash", parent: "/home", folders: ["work"] },
};

/** A task I gave myself: no Definition of Done yet. */
const mine = (more: Partial<Task> = {}) =>
  task({ from: ash.id, to: ash.id, prompt: "", done: { text: "", proofs: [] }, ...more });

const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;
const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const card = (title: string) => screen.getByRole("button", { name: new RegExp(title) });

describe("the inbox without the quick line (unit S30)", () => {
  beforeEach(() => resetDesk(ash));

  it("has no line for a task for myself: the columns come right under the bar", () => {
    render(<Inbox />);
    expect(screen.queryByRole("textbox", { name: "A task for myself" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Add a task for myself" })).toBeNull();
    expect(screen.queryByPlaceholderText("A task for myself")).toBeNull();
    expect(document.querySelector(".quick")).toBeNull();
    const bar = document.querySelector(".page.inbox > .topbar") as HTMLElement;
    expect(bar.nextElementSibling?.className).toBe("panel");
    expect(screen.getByText("Nothing new.")).toBeTruthy();
  });

  it('puts a task for myself under In\'s "Sent to you", from "You" (unit S31)', () => {
    act(() => useDesk.setState({ inbox: [mine({ title: "Tidy the notes" })] }));
    render(<Inbox />);
    const group = screen.getByRole("region", { name: "Sent to you" });
    const row = within(group).getByRole("button", { name: /Tidy the notes/ });
    expect(row.querySelector(".who .name")?.textContent).toBe("You");
    // No tile on the row (unit S38): the group's head says it.
    expect(row.querySelector(".state")).toBeNull();
    expect(within(screen.getByRole("region", { name: "Review" })).queryByRole("button")).toBeNull();
  });

  it("adds nothing when several lines are pasted on it", () => {
    const calls = fakeDesk({});
    render(<Inbox />);
    const page = document.querySelector(".page.inbox") as HTMLElement;
    fireEvent.paste(page, { clipboardData: { getData: () => "Re-run the load test\nAfter it." } });
    expect(calls).toEqual([]);
  });

  it("cannot pick up a task of my own with no Definition of Done; one with it can be", () => {
    act(() =>
      useDesk.setState({
        inbox: [
          mine({ title: "Not yet" }),
          mine({ title: "Written", done: { text: "Done.", proofs: [] } }),
        ],
      }),
    );
    render(<Inbox />);
    expect(card("Not yet").getAttribute("draggable")).toBeNull();
    expect(card("Written").getAttribute("draggable")).toBe("true");
  });
});

describe("the task box of a task of my own (unit S19)", () => {
  beforeEach(() => resetDesk(ash));

  /** Opens the inbox's box of the task, its agent known. */
  async function open(own: Task, more: Record<string, unknown> = {}) {
    const calls = fakeDesk({ ...desk, ...more });
    act(() => useDesk.setState({ inbox: [own] }));
    render(<Inbox />);
    fireEvent.click(card(own.title));
    const box = screen.getByRole("dialog");
    await waitFor(() => expect(button("Agent: Scripted agent")).toBeTruthy());
    return { box, calls };
  }
  const chooseFolder = async () => {
    fireEvent.click(button("Choose a folder"));
    fireEvent.click(await screen.findByRole("button", { name: "/work/feed-service" }));
    await waitFor(() => expect(button("Folder: /work/feed-service")).toBeTruthy());
  };

  it("is from You; its Definition of Done is mine to write, marked while empty, and run and pass are off", async () => {
    const { box } = await open(mine({ id: "m1", title: "Reply to Dana" }));
    expect(box.querySelector(".top .who .name")?.textContent).toBe("You");
    const done = within(box).getByLabelText("The Definition of Done") as HTMLTextAreaElement;
    expect(done.value).toBe("");
    expect(done.getAttribute("aria-invalid")).toBe("true");
    expect(done.closest(".slot")?.className).toContain("needed");
    expect(within(box).getByText("needed to run it or pass it on")).toBeTruthy();
    await chooseFolder();
    expect(button("Run").disabled).toBe(true);
    expect(button("Pass it on").disabled).toBe(true);

    type("The Definition of Done", "Dana has an answer.");
    expect(done.getAttribute("aria-invalid")).toBeNull();
    expect(done.closest(".slot")?.className).not.toContain("needed");
    expect(button("Run").disabled).toBe(false);
    expect(button("Pass it on").disabled).toBe(false);
  });

  it("keeps the Definition of Done I wrote before it runs", async () => {
    const own = mine({ id: "m1", title: "Re-run the load test", prompt: "After the cache fix." });
    const { calls } = await open(own, {
      "POST /api/tasks/m1/revise": { ...own, done: { text: "p95 under 200 ms.", proofs: [] } },
      "POST /api/tasks/m1/execute": { id: "run-1" },
    });
    await chooseFolder();
    type("The Definition of Done", "p95 under 200 ms.");
    fireEvent.click(button("Link"));
    fireEvent.click(button("Run"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/tasks/m1/execute"));
    expect(calls.at(-2)).toEqual({
      method: "POST",
      path: "/api/tasks/m1/revise",
      body: {
        title: "Re-run the load test",
        prompt: "After the cache fix.",
        done: { text: "p95 under 200 ms.", proofs: ["link"] },
        fileIds: [],
      },
    });
  });

  it("has no send back: remove asks once, then withdraws it", async () => {
    const own = mine({ id: "m1", title: "Reply to Dana" });
    const { box, calls } = await open(own, {
      "POST /api/tasks/m1/withdraw": { ...own, status: "withdrawn" },
    });
    expect(within(box).queryByRole("button", { name: "Send back" })).toBeNull();
    const remove = button("Remove");
    // Unit S36: its title says where it goes; it asks once, as before.
    expect(remove.title).toBe("Remove: moves it to the bin");

    fireEvent.click(remove);
    expect(within(box).getByText("Remove this Spot?")).toBeTruthy();
    expect(button("Keep it").title).toBe("Keep it");
    // Only the two bins: keep it, or remove it.
    expect(within(box).queryByRole("button", { name: "Run" })).toBeNull();
    expect(within(box).queryByRole("button", { name: "Pass it on" })).toBeNull();
    expect(within(box).queryByRole("button", { name: "Done by hand" })).toBeNull();
    // Keep it: as it was.
    fireEvent.click(button("Keep it"));
    expect(within(box).queryByText("Remove this Spot?")).toBeNull();
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    fireEvent.click(button("Remove"));
    fireEvent.click(button("Remove it"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/tasks/m1/withdraw",
      body: undefined,
    });
    expect(useDesk.getState().inbox).toEqual([]);
  });

  it("passed on, keeps what I wrote, then goes to the one I chose", async () => {
    const own = mine({ id: "m1", title: "Bump the SDK" });
    const { calls } = await open(own, {
      "POST /api/tasks/m1/revise": { ...own, done: { text: "On 4.2.", proofs: [] } },
      "POST /api/tasks/m1/pass": { ...own, to: bob.id, done: { text: "On 4.2.", proofs: [] } },
    });
    type("The Definition of Done", "On 4.2.");
    fireEvent.click(button("Pass it on"));
    fireEvent.click(button("Pass it to Bob"));
    await waitFor(() => expect(calls.at(-1)?.path).toBe("/api/tasks/m1/pass"));
    expect(calls.at(-2)?.path).toBe("/api/tasks/m1/revise");
    expect(calls.at(-1)?.body).toEqual({ to: bob.id });
  });
});

describe("done by hand (unit S19)", () => {
  beforeEach(() => resetDesk(ash));

  const fromBob = () =>
    task({
      id: "t1",
      title: "Merge the hotfix branch",
      done: { text: "Merged to main.", proofs: [] },
    });
  async function open(waiting: Task, more: Record<string, unknown> = {}) {
    const calls = fakeDesk({ ...desk, ...more });
    const onClose = vi.fn();
    render(<TaskBox use="receive" task={waiting} onClose={onClose} />);
    await waitFor(() => expect(button("Agent: Scripted agent")).toBeTruthy());
    return { calls, onClose };
  }

  it("knows a good link: http or https, with a host", () => {
    expect(goodLink("https://git.example.test/shop-web/pull/482")).toBe(true);
    expect(goodLink("http://localhost:8080/x")).toBe(true);
    expect(goodLink("https://")).toBe(false);
    expect(goodLink("ftp://files.example.test/a")).toBe(false);
    expect(goodLink("javascript:alert(1)")).toBe(false);
    expect(goodLink("the pull request")).toBe(false);
  });

  it("is a round quiet button with the check beside run; pressed, its row takes the prompt's place", async () => {
    await open(fromBob());
    const hand = button("Done by hand");
    expect(hand.title).toBe("Done by hand");
    expect(hand.className).toContain("paper");
    expect(hand.nextElementSibling).toBe(button("Run"));
    fireEvent.click(hand);
    expect(hand.getAttribute("aria-pressed")).toBe("true");
    expect(screen.queryByLabelText("Prompt")).toBeNull();
    expect(screen.getByPlaceholderText("A link to what you did")).toBeTruthy();
    expect(screen.getByPlaceholderText("What you did (optional)")).toBeTruthy();
    expect(button("Attach a file instead").title).toBe("Attach a file instead");
    // Pressed again: the prompt is back.
    fireEvent.click(hand);
    expect(screen.getByLabelText("Prompt")).toBeTruthy();
  });

  it("keeps the arrow off until the link is good; Enter finishes with the link", async () => {
    const waiting = fromBob();
    const { calls, onClose } = await open(waiting, {
      "POST /api/tasks/t1/done-by-hand": { ...waiting, status: "done" },
    });
    fireEvent.click(button("Done by hand"));
    const go = button("Finish by hand");
    expect(go.disabled).toBe(true);
    type("A link to what you did", "ftp://git.example.test/482");
    expect(go.disabled).toBe(true);
    fireEvent.keyDown(screen.getByLabelText("A link to what you did"), { key: "Enter" });
    expect(calls.some((call) => call.path.endsWith("done-by-hand"))).toBe(false);

    type("A link to what you did", "https://git.example.test/shop-web/pull/482");
    expect(go.disabled).toBe(false);
    type("What you did (optional)", "Merged it myself after the review.");
    fireEvent.keyDown(screen.getByLabelText("What you did (optional)"), { key: "Enter" });
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/tasks/t1/done-by-hand",
      body: {
        summary: "Merged it myself after the review.",
        link: "https://git.example.test/shop-web/pull/482",
      },
    });
  });

  it("takes a file in the link's place, by the paperclip; the arrow finishes with it", async () => {
    const waiting = fromBob();
    const ref: FileRef = { id: "f1", name: "merged.png", size: 3, mime: "image/png" };
    const { calls, onClose } = await open(waiting, {
      "POST /api/files?name=merged.png": ref,
      "POST /api/tasks/t1/done-by-hand": { ...waiting, status: "done" },
    });
    fireEvent.click(button("Done by hand"));
    const file = new File(["png"], "merged.png", { type: "image/png" });
    fireEvent.change(screen.getByLabelText("A file that shows what you did"), {
      target: { files: [file] },
    });
    expect(screen.queryByLabelText("A link to what you did")).toBeNull();
    expect(screen.getByTitle("merged.png")).toBeTruthy();
    await waitFor(() => expect(button("Finish by hand").disabled).toBe(false));
    fireEvent.click(button("Finish by hand"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)?.body).toEqual({ summary: "", fileId: "f1" });
  });

  it("takes a line of text in the 'Sent to' field beside the link (unit S26, S27); the arrow finishes with it", async () => {
    const waiting = fromBob();
    const { calls, onClose } = await open(waiting, {
      "POST /api/tasks/t1/done-by-hand": { ...waiting, status: "done" },
    });
    fireEvent.click(button("Done by hand"));
    const sentTo = screen.getByLabelText("Sent to") as HTMLInputElement;
    // Its words are the text kind's hint; its title, the kind's label and hint.
    expect(sentTo.placeholder).toBe("Sent to");
    expect(sentTo.title).toBe("Email · Sent to");
    // Beside the link field, before the paperclip.
    expect(screen.getByLabelText("A link to what you did").nextElementSibling).toBe(sentTo);
    expect(sentTo.nextElementSibling).toBe(button("Attach a file instead"));
    const go = button("Finish by hand");
    expect(go.disabled).toBe(true);
    type("Sent to", "   ");
    expect(go.disabled).toBe(true);
    type("Sent to", "Dana <dana@shop.example.test> | Outage");
    expect(go.disabled).toBe(false);
    // A link and an email at once: one artifact only, so the arrow is off.
    type("A link to what you did", "https://git.example.test/shop-web/pull/482");
    expect(go.disabled).toBe(true);
    type("A link to what you did", "");
    type("What you did (optional)", "Told Dana the outage is over.");
    fireEvent.click(go);
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)).toEqual({
      method: "POST",
      path: "/api/tasks/t1/done-by-hand",
      body: {
        summary: "Told Dana the outage is over.",
        text: "Dana <dana@shop.example.test> | Outage",
      },
    });
  });

  it("knows a line of text handed back: one line of 1 to 500 characters (unit S27)", () => {
    expect(goodText("Dana")).toBe(true);
    expect(goodText("  Dana  ")).toBe(true);
    expect(goodText("Dana | Outage")).toBe(true);
    expect(goodText("")).toBe(false);
    expect(goodText("   ")).toBe(false);
    expect(goodText("Dana\nand Bob")).toBe(false);
    expect(goodText("x".repeat(500))).toBe(true);
    expect(goodText("x".repeat(501))).toBe(false);
  });

  it("draws the text field only when the desk has a text kind, the paperclip only when it has a file kind (unit S27)", async () => {
    useDesk.setState({ kinds: SPOT_KINDS.filter((kind) => kind.ask === "link") });
    await open(fromBob());
    fireEvent.click(button("Done by hand"));
    expect(screen.getByLabelText("A link to what you did")).toBeTruthy();
    expect(screen.queryByLabelText("Sent to")).toBeNull();
    expect(screen.queryByRole("button", { name: "Attach a file instead" })).toBeNull();

    act(() => useDesk.setState({ kinds: SPOT_KINDS }));
    expect(screen.getByLabelText("Sent to")).toBeTruthy();
    expect(button("Attach a file instead")).toBeTruthy();
  });

  it("says a kind's hint in the link field when the task asks for a kind of link of its own (unit S27)", async () => {
    withGithubKinds();
    const waiting = task({
      id: "t1",
      title: "Merge the hotfix branch",
      done: { text: "Merged to main.", proofs: ["github:pr-merged"], labels: GITHUB_LABELS },
    });
    const { calls, onClose } = await open(waiting, {
      "POST /api/tasks/t1/done-by-hand": { ...waiting, status: "done" },
    });
    fireEvent.click(button("Done by hand"));
    expect(screen.queryByLabelText("A link to what you did")).toBeNull();
    const field = screen.getByLabelText("The pull request's address") as HTMLInputElement;
    expect(field.placeholder).toBe("The pull request's address");
    type("The pull request's address", "https://git.example.test/shop-web/pull/482");
    fireEvent.click(button("Finish by hand"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.at(-1)?.body).toEqual({
      summary: "",
      link: "https://git.example.test/shop-web/pull/482",
    });
  });

  it("puts the file away with its ✕, and the link field is back", async () => {
    await open(fromBob(), {
      "POST /api/files?name=merged.png": { id: "f1", name: "merged.png", size: 3, mime: "" },
    });
    fireEvent.click(button("Done by hand"));
    fireEvent.change(screen.getByLabelText("A file that shows what you did"), {
      target: { files: [new File(["png"], "merged.png")] },
    });
    fireEvent.click(button("Take off merged.png"));
    expect(screen.getByLabelText("A link to what you did")).toBeTruthy();
    expect(button("Finish by hand").disabled).toBe(true);
  });

  it("finishes a task of my own with no Definition of Done", async () => {
    const own = mine({ id: "m1", title: "Merge the hotfix branch" });
    const { calls, onClose } = await open(own, {
      "POST /api/tasks/m1/done-by-hand": { ...own, status: "done" },
    });
    fireEvent.click(button("Done by hand"));
    type("A link to what you did", "https://git.example.test/shop-web/pull/482");
    fireEvent.click(button("Finish by hand"));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(calls.filter((call) => call.method === "POST").map((call) => call.path)).toEqual([
      "/api/tasks/m1/done-by-hand",
    ]);
  });
});

describe("a task for myself on the Create page (unit S19; unit S39, a box before)", () => {
  beforeEach(() => {
    resetDesk(ash);
    window.location.hash = "#/create";
  });

  it("needs no Definition of Done when I choose myself; Send is as before; after it, my own In", async () => {
    const calls = fakeDesk({ "POST /api/tasks": mine({ title: "Water the plants" }) });
    render(<Create />);
    type("Title", "Water the plants");
    fireEvent.click(screen.getByRole("radio", { name: "Bob" }));
    expect(button("Send").disabled).toBe(true);
    expect(screen.queryByText("optional for yourself")).toBeNull();

    fireEvent.click(screen.getByRole("radio", { name: "You" }));
    expect(screen.getByText("optional for yourself")).toBeTruthy();
    expect(button("Send").disabled).toBe(false);
    // A task for myself is not reviewed (unit S22): the switch stays, off and fixed (unit S30).
    const review = screen.getByRole("switch", { name: "Review before done" }) as HTMLButtonElement;
    expect(review.getAttribute("aria-checked")).toBe("false");
    expect(review.disabled).toBe(true);
    expect(screen.getByText("Not for a Spot to yourself.")).toBeTruthy();
    fireEvent.click(button("Send"));
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    expect(calls[0]?.body).toEqual({
      to: ash.id,
      title: "Water the plants",
      prompt: "",
      done: { text: "", proofs: [] },
      fileIds: [],
      review: false,
    });
  });
});
