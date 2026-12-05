import type { ArtifactFile, Handled, Metrics, PersonMeasures, Task } from "@spot/core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { App } from "./App.tsx";
import { useDesk } from "./store.ts";
import { FakeEventSource } from "./test-setup.ts";
import {
  ash,
  bob,
  deskState,
  extensionInfo,
  fakeDesk,
  lady,
  receipt,
  result,
  run,
  SPOT_KINDS,
  task,
} from "./testing.ts";

/*
 * "You", not my name (unit S37): every screen that names the desk's own person says "You" ("you"
 * in a sentence), with the face. Here the desk is Ash's, with what the demo has (Spots from Bob and
 * from Lady, Spots of Ash's own, Spots Ash sent, passed on, withdrawn and removed, runs, records,
 * files, the numbers), and each screen and box is drawn and read: no word, title or label on it
 * says "Ash". Ash's own name stays in the one place it is Ash's to read and change, Settings' name
 * field (a field's value, which is not read here); and in what another desk shows, and what goes
 * to an agent or the hub, which no screen of Ash's draws.
 */

const AT = "2026-12-04T10:00:00.000Z";
const later = (minutes: number) => new Date(Date.parse(AT) + minutes * 60_000).toISOString();

// In: a Spot from Bob; one of my own; one Lady sent Bob that Bob passed to me.
const fromBob = task({ id: "t-bob", title: "Fix the flaky checkout test", from: bob.id });
const mine = task({ id: "t-mine", title: "Write the release notes", from: ash.id, to: ash.id });
const passedToMe = task({
  id: "t-passed",
  title: "Rotate the API keys",
  from: lady.id,
  via: [bob.id],
  events: [{ at: AT, by: bob.id, kind: "passed", text: ash.id }],
});
// A Spot of my own I removed: In's bin.
const removed = task({
  id: "t-removed",
  title: "Tidy the old branches",
  from: ash.id,
  to: ash.id,
  status: "withdrawn",
  events: [{ at: later(5), by: ash.id, kind: "withdrawn", text: "" }],
});

// Out: to Bob, waiting; to Lady, done with a result; to Bob, who passed it to Lady; withdrawn.
const toBob = task({
  id: "t-to-bob",
  title: "Chart checkout p95 by hour",
  from: ash.id,
  to: bob.id,
});
const toLady = task({
  id: "t-to-lady",
  title: "Share the load test report",
  from: ash.id,
  to: lady.id,
  status: "done",
  result: result({ note: "The p99 is in the second table." }),
});
const passedOn = task({
  id: "t-passed-on",
  title: "Backfill the currency column",
  from: ash.id,
  to: lady.id,
  via: [bob.id],
  events: [{ at: AT, by: bob.id, kind: "passed", text: lady.id }],
});
const withdrawn = task({
  id: "t-withdrawn",
  title: "Rename the queue",
  from: ash.id,
  to: bob.id,
  status: "withdrawn",
  events: [{ at: later(9), by: ash.id, kind: "withdrawn", text: "" }],
});
// Out's lane of done: one of mine, done by me (so its row of faces has me in it).
const mineDone = task({
  id: "t-mine-done",
  title: "Update the changelog",
  from: ash.id,
  to: ash.id,
  status: "done",
  result: result(),
});

// My runs: one for a Spot of my own, asking me something; one for Bob's, done, under his review.
const mineRunning = task({
  id: "t-mine-running",
  title: "Bump the node version",
  from: ash.id,
  to: ash.id,
  status: "running",
  needs: "input",
});
const myRun = run({
  id: "r-mine",
  taskId: mineRunning.id,
  title: mineRunning.title,
  from: ash.id,
  state: "needs-input",
  question: "Which version goes first?",
});
const reviewed = task({
  id: "t-reviewed",
  title: "Add the health check",
  from: bob.id,
  status: "in-review",
  review: true,
  result: result(),
});
const bobsRun = run({
  id: "r-bob",
  taskId: reviewed.id,
  title: reviewed.title,
  from: bob.id,
  state: "done",
  endedAt: later(20),
});

// What I handled: my own by hand, one I passed on, one I sent back.
const handled: Handled[] = [
  {
    taskId: mineDone.id,
    title: mineDone.title,
    from: ash.id,
    what: "by-hand",
    to: null,
    via: [],
    reason: null,
    summary: "Done by hand.",
    artifact: null,
    at: later(30),
  },
  {
    taskId: "t-forwarded",
    title: "Look at the slow search",
    from: bob.id,
    what: "forwarded",
    to: lady.id,
    via: [],
    reason: null,
    summary: null,
    artifact: null,
    at: later(31),
  },
];

const files: ArtifactFile[] = [
  {
    id: "f-1",
    name: "checkout-p95.csv",
    size: 2400,
    taskId: mineDone.id,
    title: mineDone.title,
    by: ash.id,
    agent: "Claude Code",
    byHand: false,
    at: later(40),
  },
  {
    id: "f-2",
    name: "notes.md",
    size: 800,
    taskId: mineDone.id,
    title: mineDone.title,
    by: ash.id,
    agent: null,
    byHand: true,
    at: later(41),
  },
  {
    id: "f-3",
    name: "runbook.md",
    size: 3100,
    taskId: toBob.id,
    title: toBob.title,
    by: bob.id,
    agent: "Claude Code",
    byHand: false,
    at: later(42),
  },
];

const measures = (who: { id: string; name: string }, n: number): PersonMeasures => ({
  id: who.id,
  name: who.name,
  handled: n,
  forwarded: 1,
  sentBack: 1,
  done: n - 2,
  tokensSpent: 1000 * n,
  promptsPerSpot: 1.5,
  tokensPerSpot: 900,
  sent: n,
  cameBack: 1,
  promptChanged: 1,
});
const numbers: Metrics = {
  period: "30d",
  since: "2026-11-04T10:00:00.000Z",
  until: AT,
  me: ash.id,
  people: [measures(ash, 6), measures(bob, 4), measures(lady, 3)],
  words: [
    { text: "maybe", count: 9 },
    { text: "also", count: 7 },
    { text: "but", count: 5 },
    { text: "tests", count: 4 },
    { text: "quickly", count: 3 },
  ],
};

const inbox: Task[] = [fromBob, mine, passedToMe, mineRunning, reviewed];
const sent: Task[] = [toBob, toLady, passedOn, withdrawn, mineDone, mine, mineRunning];
const all: Task[] = [...inbox, ...sent, removed];

function world() {
  const state = deskState(ash, { handled });
  return fakeDesk({
    "GET /api/state": state,
    "GET /api/extensions": [
      extensionInfo("tally", {
        name: "Tally",
        adds: { kinds: 0, agents: 0, routes: 1 },
        wouldAdd: { kinds: 0, agents: 0, routes: 1 },
      }),
    ],
    "GET /api/artifact-kinds": SPOT_KINDS,
    "GET /api/tasks?box=inbox": inbox,
    "GET /api/tasks?box=sent": sent,
    "GET /api/tasks": all,
    "GET /api/runs": [myRun, bobsRun],
    [`GET /api/runs/${myRun.id}/log?after=0`]: [],
    [`GET /api/runs/${bobsRun.id}/log?after=0`]: [],
    [`GET /api/tasks/${reviewed.id}/receipt`]: receipt({
      task: {
        id: reviewed.id,
        title: reviewed.title,
        from: bob.id,
        to: ash.id,
        via: [],
        done: reviewed.done,
      },
      note: "Look at the clock first.",
    }),
    [`GET /api/tasks/${toLady.id}/receipt`]: receipt({
      task: {
        id: toLady.id,
        title: toLady.title,
        from: ash.id,
        to: lady.id,
        via: [],
        done: toLady.done,
      },
      prompts: {
        sent: { at: AT, by: ash.id, text: "Share last week's report." },
        run: { at: later(1), by: lady.id, text: "Share last week's report." },
      },
      note: "The p99 is in the second table.",
    }),
    "GET /api/artifacts": files,
    "GET /api/metrics?period=30d": numbers,
    "GET /api/settings": {
      agent: "fake",
      model: null,
      permission: "edits",
      folders: ["/home/ash/projects/feed-service"],
      extensions: [],
    },
    "GET /api/agents": [{ id: "fake", name: "Demo agent", ok: true, reason: null, models: [] }],
    [`GET /api/tasks/${mine.id}/ask`]: [],
    [`GET /api/tasks/${mineRunning.id}/ask`]: [],
    [`GET /api/tasks/${fromBob.id}/ask`]: [],
  });
}

/**
 * Every place on the page that says "Ash" as a word: a text, a title, a label, an alt, a
 * placeholder. Each is given as where it is and what it says.
 */
function ashes(): string[] {
  const found: string[] = [];
  const said = /\bAsh\b/;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    if (said.test(text)) found.push(`text in <${node.parentElement?.tagName}>: ${text.trim()}`);
  }
  for (const element of document.body.querySelectorAll("*")) {
    for (const name of ["title", "aria-label", "alt", "placeholder"]) {
      const value = element.getAttribute(name);
      if (value && said.test(value)) found.push(`${name} of <${element.tagName}>: ${value}`);
    }
  }
  return found;
}

/** Goes to a screen as its menu's link would. */
async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

const closeBox = () => {
  const box = screen.getByRole("dialog");
  fireEvent.keyDown(box, { key: "Escape" });
};

describe("You, not my name (unit S37)", () => {
  beforeEach(() => {
    useDesk.setState({
      state: null,
      inbox: [],
      sent: [],
      tasks: {},
      seen: {},
      runs: [],
      logs: {},
      asks: {},
      extensions: [],
      kinds: [],
      outChosen: {},
      period: "30d",
    });
    window.location.hash = "";
  });

  it("no screen of Ash's says 'Ash': In, the Dashboard, Out, the boxes, a run, a receipt, the bins, pass it on, Prompt metrics, Artifacts, Settings", async () => {
    world();
    render(<App />);
    act(() => FakeEventSource.last?.onopen?.());
    await waitFor(() => expect(window.location.hash).toBe("#/inbox"));
    const page = () => screen.getByRole("main");

    // In: the cards, my own Spot from "You".
    await waitFor(() => expect(within(page()).getByText(mine.title)).toBeTruthy());
    expect(ashes()).toEqual([]);
    // My own Spot's box: from "You".
    fireEvent.click(within(page()).getByText(mine.title));
    await waitFor(() => expect(screen.getByRole("dialog", { name: mine.title })).toBeTruthy());
    expect(within(screen.getByRole("dialog")).getAllByText("You").length).toBeGreaterThan(0);
    expect(ashes()).toEqual([]);
    closeBox();
    // Bob's Spot's box, with "Pass to": the people to pass it to.
    fireEvent.click(within(page()).getByText(fromBob.title));
    await waitFor(() => expect(screen.getByRole("dialog", { name: fromBob.title })).toBeTruthy());
    expect(ashes()).toEqual([]);
    closeBox();
    // In's bin: the Spots of my own I removed.
    fireEvent.click(screen.getByRole("button", { name: /^The bin/ }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    expect(ashes()).toEqual([]);
    closeBox();

    // The Dashboard: my runs, my records.
    await go("#/dashboard");
    await waitFor(() => expect(within(page()).getByText(myRun.title)).toBeTruthy());
    expect(ashes()).toEqual([]);
    // My record of the one I did by hand: from "You".
    fireEvent.click(within(page()).getByRole("button", { name: mineDone.title }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    expect(ashes()).toEqual([]);
    closeBox();

    // A run of my own Spot: the sender is "You".
    await go(`#/run/${myRun.id}`);
    await waitFor(() => expect(screen.getByRole("heading", { name: myRun.title })).toBeTruthy());
    expect(ashes()).toEqual([]);
    // A run of Bob's: its receipt, with my line to him.
    await go(`#/run/${bobsRun.id}`);
    await waitFor(() => expect(screen.getByRole("heading", { name: bobsRun.title })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: /Receipt/ }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    await waitFor(() => expect(screen.getByRole("dialog").textContent).toMatch(/Claude Code/));
    expect(ashes()).toEqual([]);
    closeBox();

    // Out: the lanes, the rows of faces, the ways.
    await go("#/sent");
    await waitFor(() => expect(within(page()).getByText(toBob.title)).toBeTruthy());
    expect(ashes()).toEqual([]);
    // A done Spot's box and its receipt: what I asked, as "You".
    fireEvent.click(within(page()).getByRole("button", { name: toLady.title }));
    await waitFor(() => expect(screen.getByRole("dialog", { name: toLady.title })).toBeTruthy());
    expect(ashes()).toEqual([]);
    const receiptButton = within(screen.getByRole("dialog")).queryByRole("button", {
      name: /Receipt/,
    });
    if (receiptButton) {
      fireEvent.click(receiptButton);
      await waitFor(() => expect(screen.getAllByRole("dialog").length).toBe(2));
      await waitFor(() =>
        expect(screen.getAllByRole("dialog").at(-1)?.textContent).toMatch(/Claude Code/),
      );
      expect(ashes()).toEqual([]);
      fireEvent.keyDown(screen.getAllByRole("dialog").at(-1) as HTMLElement, { key: "Escape" });
    }
    await waitFor(() => expect(screen.getAllByRole("dialog").length).toBe(1));
    closeBox();
    // Out's bin.
    fireEvent.click(screen.getByRole("button", { name: /^The bin/ }));
    await waitFor(() => expect(screen.getByRole("dialog")).toBeTruthy());
    expect(ashes()).toEqual([]);
    closeBox();
    // The Create page (unit S39; a box before): the people to send to, me first as "You".
    fireEvent.click(screen.getAllByRole("link", { name: "Create a Spot" })[0] as HTMLElement);
    await go("#/create");
    const create = await screen.findByRole("region", { name: "Create a Spot" });
    expect(within(create).getByRole("radio", { name: "You" })).toBeTruthy();
    expect(ashes()).toEqual([]);

    // Prompt metrics: my row and my box are "You".
    await go("#/metrics");
    await waitFor(() => expect(within(page()).getAllByText("You").length).toBeGreaterThan(0));
    expect(ashes()).toEqual([]);

    // Artifacts: "You, with Claude Code", and "You" by hand.
    await go("#/artifacts");
    await waitFor(() => expect(within(page()).getByText("You, with Claude Code")).toBeTruthy());
    expect(within(page()).getByText("You")).toBeTruthy();
    expect(ashes()).toEqual([]);

    // Settings: my name is in its field, and nowhere else.
    await go("#/settings");
    const field = (await screen.findByLabelText("Name")) as HTMLInputElement;
    expect(field.value).toBe("Ash");
    expect(ashes()).toEqual([]);
  });

  it("a word that is mine in a sentence is 'you': the way, via, under review", async () => {
    const { called, wayWords } = await import("@spot/core");
    expect(called(ash, ash.id)).toBe("You");
    expect(called(ash, ash.id, true)).toBe("you");
    expect(called(bob, ash.id, true)).toBe("Bob");
    expect(called(null, ash.id)).toBe("");
    const name = (id: string) => [ash, bob, lady].find((one) => one.id === id)?.name ?? "";
    expect(wayWords([ash.id, bob.id, lady.id], ash.id, name)).toBe(
      "You sent it to Bob. Bob passed it to Lady Allady.",
    );
    expect(wayWords([lady.id, bob.id, ash.id], ash.id, name)).toBe(
      "Lady Allady sent it to Bob. Bob passed it to you.",
    );
  });
});
