import {
  IconGridDots,
  IconLayoutGrid,
  IconListDetails,
  type TablerIcon,
} from "@tabler/icons-react";
import { useState } from "react";
import { I } from "./Icon.tsx";

/*
 * The view switch of the Dashboard and Sent: Large, Thumbnails, List, as three icon buttons in one
 * bordered group; the one chosen is filled --accent-soft. Each screen keeps its own choice in localStorage
 * (`spot.view.dashboard`, `spot.view.sent`); Large until one is chosen.
 */

export type View = "large" | "thumbnails" | "list";

export const views: { id: View; word: string; icon: TablerIcon }[] = [
  { id: "large", word: "Large", icon: IconLayoutGrid },
  { id: "thumbnails", word: "Thumbnails", icon: IconGridDots },
  { id: "list", word: "List", icon: IconListDetails },
];

export type ViewScreen = "dashboard" | "sent";

const key = (screen: ViewScreen) => `spot.view.${screen}`;

/** The view kept for the screen, or Large. */
export function keptView(screen: ViewScreen): View {
  try {
    const kept = localStorage.getItem(key(screen));
    return views.find((view) => view.id === kept)?.id ?? "large";
  } catch {
    return "large";
  }
}

/** The screen's view, and a function that chooses another and keeps it. */
export function useView(screen: ViewScreen): [View, (view: View) => void] {
  const [view, setView] = useState(() => keptView(screen));
  const choose = (next: View) => {
    setView(next);
    try {
      localStorage.setItem(key(screen), next);
    } catch {
      // Not kept (storage refused): the choice holds until the page is left.
    }
  };
  return [view, choose];
}

export function ViewSwitch({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: three buttons in one group, not a form's fieldset.
    <div className="views" role="group" aria-label="View">
      {views.map(({ id, word, icon }) => (
        <button
          key={id}
          type="button"
          className={id === view ? "view on" : "view"}
          title={word}
          aria-label={word}
          aria-pressed={id === view}
          onClick={() => onChange(id)}
        >
          <I of={icon} />
        </button>
      ))}
    </div>
  );
}
