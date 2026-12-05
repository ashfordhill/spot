import { useEffect, useSyncExternalStore } from "react";
import { Artifacts } from "./artifacts/Artifacts.tsx";
import { Create } from "./create/Create.tsx";
import { Dashboard } from "./dashboard/Dashboard.tsx";
import { Inbox } from "./inbox/Inbox.tsx";
import { Metrics } from "./metrics/Metrics.tsx";
import { RunScreen } from "./run/Run.tsx";
import { Sent } from "./sent/Sent.tsx";
import { Settings } from "./settings/Settings.tsx";
import { ExtensionScreen } from "./shell/ExtensionScreen.tsx";
import { Rail, tiled } from "./shell/Rail.tsx";
import { follow, useDesk, useRunning } from "./store.ts";

/*
 * The screens and their hash routes (design section 8): #/create (Create, unit S39), #/dashboard,
 * #/run/<id>, #/inbox (In), #/sent (Out), #/metrics (Prompt metrics, unit S35), #/artifacts (unit
 * S31), #/settings, #/extension/<id>. The addresses keep the names In and Out had before unit S31.
 * The app opens on #/inbox, or on #/settings while the desk has not joined a hub.
 *
 * A new Spot is written on the Create page (unit S39; in a box over the screen, from "Send a Spot"
 * at the head of the menu, from S30 to S38). While a run of mine is running, the menu's Dashboard
 * icon moves (unit S32).
 */

type Plain = "create" | "inbox" | "dashboard" | "sent" | "metrics" | "artifacts" | "settings";

export type Route = { screen: Plain } | { screen: "run" | "extension"; id: string };

export function parseRoute(hash: string): Route | null {
  const plain = /^#\/(create|inbox|dashboard|sent|metrics|artifacts|settings)$/.exec(hash);
  if (plain) return { screen: plain[1] as Plain };
  const withId = /^#\/(run|extension)\/([^/]+)$/.exec(hash);
  if (withId?.[2]) {
    return { screen: withId[1] as "run" | "extension", id: decodeURIComponent(withId[2]) };
  }
  return null;
}

const onHash = (change: () => void) => {
  window.addEventListener("hashchange", change);
  return () => window.removeEventListener("hashchange", change);
};

function useHash(): string {
  return useSyncExternalStore(onHash, () => window.location.hash);
}

const mainClass: Record<string, string> = { run: "runview", extension: "extension" };

export function App() {
  const state = useDesk((desk) => desk.state);
  const extensions = useDesk((desk) => desk.extensions);
  const route = parseRoute(useHash());
  const screen = route?.screen ?? null;
  const joined = Boolean(state?.me);
  const running = useRunning();

  useEffect(() => follow(), []);

  useEffect(() => {
    if (!state) return;
    if (!joined && screen !== "settings") window.location.replace("#/settings");
    else if (!screen) window.location.replace("#/inbox");
  }, [state, joined, screen]);

  // The desk has not answered yet: the empty desk.
  if (!state) return <div className="app" />;

  return (
    <div className="app">
      <Rail
        screen={screen ?? "inbox"}
        signals={state.signals}
        joined={joined}
        running={joined && running}
        extensions={joined ? tiled(extensions) : []}
        extension={route?.screen === "extension" ? route.id : null}
        me={state.me?.avatar ?? null}
      />
      <main className={mainClass[screen ?? ""] ?? "main"}>
        {screen === "create" && joined && <Create />}
        {screen === "inbox" && joined && <Inbox />}
        {screen === "dashboard" && joined && <Dashboard />}
        {route?.screen === "run" && joined && <RunScreen key={route.id} id={route.id} />}
        {screen === "sent" && joined && <Sent />}
        {screen === "metrics" && joined && <Metrics />}
        {screen === "artifacts" && joined && <Artifacts />}
        {screen === "settings" && <Settings />}
        {route?.screen === "extension" && joined && <ExtensionScreen id={route.id} />}
      </main>
    </div>
  );
}
