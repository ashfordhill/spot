import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import page from "../../index.html?raw";
import {
  currentTheme,
  setTheme,
  startTheme,
  storedTheme,
  THEME_KEY,
  themeOf,
  useTheme,
} from "./theme.ts";

/* The two themes (design section 8): dark by default, light when chosen; kept in localStorage. */

const root = document.documentElement;

function forget() {
  localStorage.removeItem(THEME_KEY);
  delete root.dataset.theme;
}

/** The script in index.html's head, which sets the theme before the first paint. */
function headScript(): () => void {
  const head = page.slice(0, page.indexOf("</head>"));
  const inline = /<script>([\s\S]*?)<\/script>/.exec(head)?.[1];
  if (!inline) throw new Error("index.html's head has no inline script.");
  return new Function(inline) as () => void;
}

describe("the theme", () => {
  beforeEach(forget);
  afterEach(forget);

  it("is dark with nothing stored, and with anything but light stored", () => {
    expect(themeOf(null)).toBe("dark");
    expect(storedTheme()).toBe("dark");
    for (const stored of ["dark", "Light", "light ", "blue", ""]) {
      localStorage.setItem(THEME_KEY, stored);
      expect(storedTheme()).toBe("dark");
    }
    localStorage.setItem(THEME_KEY, "light");
    expect(storedTheme()).toBe("light");
  });

  it("is set by index.html's head before anything is drawn, by the same rule", () => {
    expect(page).toContain('<html lang="en" data-theme="dark">');
    const run = headScript();
    run();
    expect(root.dataset.theme).toBe("dark");
    for (const stored of ["dark", "LIGHT", "sepia"]) {
      localStorage.setItem(THEME_KEY, stored);
      run();
      expect(root.dataset.theme).toBe("dark");
    }
    localStorage.setItem(THEME_KEY, "light");
    run();
    expect(root.dataset.theme).toBe("light");
  });

  it("is shown at once and remembered when chosen, and every screen that reads it follows", () => {
    function Shown() {
      return <p>{useTheme()}</p>;
    }
    startTheme();
    expect(root.dataset.theme).toBe("dark");
    render(<Shown />);
    expect(screen.getByText("dark")).toBeTruthy();

    act(() => setTheme("light"));
    expect(root.dataset.theme).toBe("light");
    expect(localStorage.getItem(THEME_KEY)).toBe("light");
    expect(screen.getByText("light")).toBeTruthy();

    act(() => setTheme("dark"));
    expect(root.dataset.theme).toBe("dark");
    expect(localStorage.getItem(THEME_KEY)).toBe("dark");
    expect(screen.getByText("dark")).toBeTruthy();
  });

  it("follows a change made in another window of the desk", () => {
    startTheme();
    expect(currentTheme()).toBe("dark");
    localStorage.setItem(THEME_KEY, "light");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY, newValue: "light" }));
    });
    expect(root.dataset.theme).toBe("light");
  });
});
