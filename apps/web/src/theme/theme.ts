import { useSyncExternalStore } from "react";

/*
 * The two themes (design section 8): `<html data-theme="dark">` or `"light"`. Dark is the default:
 * anything stored in localStorage `spot.theme` but "light" means dark. index.html's head sets it
 * before the first paint, with the same rule; Settings changes it here, at once, and it is
 * remembered. A change made in another window of the desk (another tab, a plugin's page) is
 * followed through the `storage` event.
 */

export type Theme = "dark" | "light";

export const THEME_KEY = "spot.theme";

/** Anything but "light" is dark. */
export const themeOf = (value: string | null | undefined): Theme =>
  value === "light" ? "light" : "dark";

/** The theme stored in this browser for the desk. */
export function storedTheme(): Theme {
  try {
    return themeOf(localStorage.getItem(THEME_KEY));
  } catch {
    return "dark";
  }
}

/** The theme the page shows now. */
export const currentTheme = (): Theme =>
  themeOf(document.documentElement.dataset.theme ?? storedTheme());

const listeners = new Set<() => void>();

function show(theme: Theme) {
  if (document.documentElement.dataset.theme === theme) return;
  document.documentElement.dataset.theme = theme;
  for (const listener of listeners) listener();
}

/** Shows `theme` now and remembers it. */
export function setTheme(theme: Theme) {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // Not remembered (storage refused); it still shows.
  }
  show(theme);
}

/** Puts the stored theme on the page (as index.html's head does) and follows other windows. */
export function startTheme() {
  show(storedTheme());
  window.addEventListener("storage", (event) => {
    if (event.key === THEME_KEY || event.key === null) show(storedTheme());
  });
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** The theme shown, kept up to date. */
export const useTheme = (): Theme => useSyncExternalStore(subscribe, currentTheme);
