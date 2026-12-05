import { useEffect, useRef } from "react";
import { useDesk } from "../store.ts";
import { type Theme, useTheme } from "../theme/theme.ts";
import { tiled } from "./Rail.tsx";

/*
 * An extension's screen (`#/extension/<id>`, design section 9): its page, served by the desk, in a
 * frame that fills the main area and has no frame of its own. Nothing shows for an extension that
 * is off, has no page, or is not installed.
 *
 * The page follows the theme: the same `data-theme` is put on its <html> when it loads and
 * whenever the person changes the theme (/spot-client.js does the same from inside the page).
 */

/** Puts the theme on the extension's page; a page the desk does not serve cannot be reached. */
export function tellTheme(frame: HTMLIFrameElement | null, theme: Theme) {
  try {
    const root = frame?.contentDocument?.documentElement;
    if (root && root.dataset.theme !== theme) root.dataset.theme = theme;
  } catch {
    // Another origin: the page keeps its own.
  }
}

export function ExtensionScreen({ id }: { id: string }) {
  const extension = useDesk((desk) => tiled(desk.extensions).find((one) => one.id === id) ?? null);
  const theme = useTheme();
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => tellTheme(frame.current, theme), [theme]);
  if (!extension?.view) return null;
  return (
    <iframe
      ref={frame}
      key={extension.view}
      className="view"
      src={extension.view}
      title={extension.name}
      onLoad={() => tellTheme(frame.current, theme)}
    />
  );
}
