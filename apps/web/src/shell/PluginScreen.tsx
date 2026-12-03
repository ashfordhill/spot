import { useDesk } from "../store.ts";
import { tiled } from "./Rail.tsx";

/*
 * A plugin's screen (`#/plugin/<id>`, design section 9): its view, served by the desk, in a frame
 * that fills the main area and has no frame of its own. Nothing shows for a plugin that is off,
 * has no view, or is not there.
 */

export function PluginScreen({ id }: { id: string }) {
  const plugin = useDesk((desk) => tiled(desk.plugins).find((one) => one.id === id) ?? null);
  if (!plugin?.view) return null;
  return <iframe key={plugin.view} className="view" src={plugin.view} title={plugin.name} />;
}
