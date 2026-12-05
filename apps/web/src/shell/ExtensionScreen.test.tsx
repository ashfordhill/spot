import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { useDesk } from "../store.ts";
import { extensionInfo, resetDesk } from "../testing.ts";
import { setTheme, THEME_KEY } from "../theme/theme.ts";
import { ExtensionScreen } from "./ExtensionScreen.tsx";

/* An extension's page follows the theme (design section 9): the same data-theme on its <html>. */

const pageTheme = (frame: HTMLIFrameElement) =>
  frame.contentDocument?.documentElement.getAttribute("data-theme");

describe("an extension's screen", () => {
  beforeEach(() => {
    resetDesk();
    useDesk.setState({ extensions: [extensionInfo("tally")] });
  });
  afterEach(() => {
    localStorage.removeItem(THEME_KEY);
    delete document.documentElement.dataset.theme;
  });

  it("gives the extension's page the theme when it loads, and follows a change", () => {
    setTheme("dark");
    const { container } = render(<ExtensionScreen id="tally" />);
    const frame = container.querySelector("iframe") as HTMLIFrameElement;
    expect(frame.getAttribute("src")).toBe("/extensions/tally/view/index.html");

    // Its page loads (jsdom loads nothing: the test puts the page's <html> there itself).
    const page = frame.contentDocument as Document;
    if (!page.documentElement) page.appendChild(page.createElement("html"));
    expect(pageTheme(frame)).toBeNull();
    fireEvent.load(frame);
    expect(pageTheme(frame)).toBe("dark");

    act(() => setTheme("light"));
    expect(pageTheme(frame)).toBe("light");
    act(() => setTheme("dark"));
    expect(pageTheme(frame)).toBe("dark");
  });
});
