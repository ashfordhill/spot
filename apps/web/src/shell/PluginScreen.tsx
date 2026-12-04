import { useEffect, useRef } from "react";
import { useDesk } from "../store.ts";
import { type Theme, useTheme } from "../theme/theme.ts";
import { tiled } from "./Rail.tsx";

/*
 * A plugin's screen (`#/plugin/<id>`, design section 9): its view, served by the desk, in a frame
 * that fills the main area and has no frame of its own. Nothing shows for a plugin that is off,
 * has no view, or is not there.
 *
 * The page follows the theme: the same `data-theme` is put on its <html> when it loads and
 * whenever the person changes the theme (/spot-client.js does the same from inside the page).
 */

/** Puts the theme on the plugin's page; a page the desk does not serve cannot be reached. */
export function tellTheme(frame: HTMLIFrameElement | null, theme: Theme) {
  try {
    const root = frame?.contentDocument?.documentElement;
    if (root && root.dataset.theme !== theme) root.dataset.theme = theme;
  } catch {
    // Another origin: the page keeps its own.
  }
}

export function PluginScreen({ id }: { id: string }) {
  const plugin = useDesk((desk) => tiled(desk.plugins).find((one) => one.id === id) ?? null);
  const theme = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => tellTheme(frame.current, theme), [theme]);
  if (!plugin?.view) return null;
  return (
    <iframe
      ref={frame}
      key={plugin.view}
      className="view"
      src={plugin.view}
      title={plugin.name}
      onLoad={() => tellTheme(frame.current, theme)}
    />
  );
}
