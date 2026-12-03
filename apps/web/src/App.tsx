import { useEffect, useSyncExternalStore } from "react";
import { Dashboard } from "./dashboard/Dashboard.tsx";
import { Inbox } from "./inbox/Inbox.tsx";
import { RunScreen } from "./run/Run.tsx";
import { Sent } from "./sent/Sent.tsx";
import { Settings } from "./settings/Settings.tsx";
import { PluginScreen } from "./shell/PluginScreen.tsx";
import { Rail, tiled } from "./shell/Rail.tsx";
import { follow, useDesk } from "./store.ts";

/*
 * The screens and their hash routes (design section 8): #/inbox, #/dashboard, #/run/<id>, #/sent,
 * #/settings, #/plugin/<id>. The app opens on #/inbox, or on #/settings while the desk has not
 * joined a hub.
 */

export type Route =
  | { screen: "inbox" | "dashboard" | "sent" | "settings" }
  | { screen: "run" | "plugin"; id: string };

export function parseRoute(hash: string): Route | null {
  const plain = /^#\/(inbox|dashboard|sent|settings)$/.exec(hash);
  if (plain) return { screen: plain[1] as "inbox" | "dashboard" | "sent" | "settings" };
  const withId = /^#\/(run|plugin)\/([^/]+)$/.exec(hash);
  if (withId?.[2]) {
    return { screen: withId[1] as "run" | "plugin", id: decodeURIComponent(withId[2]) };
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

const mainClass: Record<string, string> = { run: "runview", plugin: "plugin" };

export function App() {
  const state = useDesk((desk) => desk.state);
  const plugins = useDesk((desk) => desk.plugins);
  const route = parseRoute(useHash());
  const screen = route?.screen ?? null;
  const joined = Boolean(state?.me);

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
        plugins={joined ? tiled(plugins) : []}
        plugin={route?.screen === "plugin" ? route.id : null}
      />
      <main className={mainClass[screen ?? ""] ?? "main"}>
        {screen === "inbox" && joined && <Inbox />}
        {screen === "dashboard" && joined && <Dashboard />}
        {route?.screen === "run" && joined && <RunScreen key={route.id} id={route.id} />}
        {screen === "sent" && joined && <Sent />}
        {screen === "settings" && <Settings />}
        {route?.screen === "plugin" && joined && <PluginScreen id={route.id} />}
      </main>
    </div>
  );
}
