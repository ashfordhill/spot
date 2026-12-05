import type { ExtensionInfo, Signals } from "@spot/core";
import { IconPuzzle } from "@tabler/icons-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { icons, marks } from "../icons/index.tsx";
import { I } from "../parts/Icon.tsx";
import { useTheme } from "../theme/theme.ts";

/*
 * The rail, the menu (design section 8): Spot's own items, Inbox, Dashboard and Sent, at the top;
 * below them, after a thin line, an item for each extension that is on and has a page (its icon, or
 * the puzzle piece; unit S27); Settings at the bottom as the bottom link. The line shows only when
 * an extension has an item.
 *
 * The Inbox's count (unit S26): at the right edge of its item, a small round chip in the spot's
 * colour, how many things the Inbox holds (`signals.inbox`, both columns), nothing at zero; it
 * beats for the first 10 seconds after that number goes up. Where the rail shows icons alone, it
 * sits on the icon's corner. The Inbox's icon is the spot coming in: its dot orange while the
 * Inbox holds anything, a hollow ring when it is empty. The orange in the Dashboard's and Sent's
 * icons is part of their drawing; nothing changes them.
 *
 * An extension's item may have a count of its own (`spot.badge`, unit S27), drawn as the Inbox's
 * is but in quiet colours and never beating; it never changes the Inbox's count or its dot.
 *
 * One set of line icons (design/icons) in both themes; the mark at the top is the theme's own (the
 * spot in the dark, the redesign's mark in the light).
 */

export const BEAT_MS = 10_000;

/** True for BEAT_MS after `count` goes up; not for the count it starts with. */
export function useBeat(count: number): boolean {
  const last = useRef(count);
  const [live, setLive] = useState(false);
  useEffect(() => {
    const up = count > last.current;
    last.current = count;
    if (!up) {
      setLive(false);
      return;
    }
    setLive(true);
    const timer = setTimeout(() => setLive(false), BEAT_MS);
    return () => clearTimeout(timer);
  }, [count]);
  return live;
}

type TileProps = {
  href: string;
  label: string;
  icon: ReactNode;
  on: boolean;
  /** Its count: a chip shows it above zero. */
  count?: number;
  /** An extension's count (unit S27): quiet colours, no beat. */
  quietCount?: boolean;
  className?: string;
};

function Tile({ href, label, icon, on, count = 0, quietCount = false, className }: TileProps) {
  const beat = useBeat(count);
  const live = beat && !quietCount;
  const classes = ["tile", className, on && "on"].filter(Boolean).join(" ");
  const id = `count-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const said = quietCount ? `${count} in ${label}` : `${count} in the ${label}`;
  const countClass = ["count", quietCount && "quiet", live && "live"].filter(Boolean).join(" ");
  return (
    <a
      href={href}
      className={classes}
      title={label}
      aria-label={label}
      aria-describedby={count > 0 ? id : undefined}
      aria-current={on ? "page" : undefined}
    >
      {icon}
      <span className="tile-label">{label}</span>
      {count > 0 && (
        <span id={id} className={countClass} role="img" title={said} aria-label={said}>
          {count}
        </span>
      )}
    </a>
  );
}

/** The extensions that get an item: installed, on, loaded, with a page. */
export const tiled = (extensions: ExtensionInfo[]): ExtensionInfo[] =>
  extensions.filter((one) => one.installed && one.enabled && !one.error && one.view);

type RailProps = {
  screen: string;
  signals: Signals;
  /** The extensions to show items for. */
  extensions?: ExtensionInfo[];
  /** The extension whose screen is open. */
  extension?: string | null;
};

export function Rail({ screen, signals, extensions = [], extension = null }: RailProps) {
  const Mark = marks[useTheme()];
  const { dashboard: Dashboard, sent: Sent, settings: Cog } = icons;
  const Inbox = signals.inbox > 0 ? icons.inbox : icons.inboxEmpty;
  return (
    <nav className="rail" aria-label="Screens">
      <div className="rail-brand">
        <Mark />
        <span>Spot</span>
      </div>
      <Tile
        href="#/inbox"
        label="Inbox"
        icon={<Inbox className={signals.inbox > 0 ? "inbox-icon" : "inbox-icon empty"} />}
        on={screen === "inbox"}
        count={signals.inbox}
      />
      <Tile
        href="#/dashboard"
        label="Dashboard"
        icon={<Dashboard />}
        on={screen === "dashboard" || screen === "run"}
      />
      <Tile href="#/sent" label="Sent" icon={<Sent />} on={screen === "sent"} />
      {extensions.length > 0 && <hr className="rail-line" />}
      {extensions.map((one) => (
        <Tile
          key={one.id}
          href={`#/extension/${encodeURIComponent(one.id)}`}
          label={one.name}
          icon={one.icon ? <img src={one.icon} alt="" /> : <I of={IconPuzzle} />}
          on={screen === "extension" && extension === one.id}
          count={one.badge}
          quietCount
          className="extension"
        />
      ))}
      <Tile
        href="#/settings"
        label="Settings"
        icon={<Cog />}
        on={screen === "settings"}
        className="quiet"
      />
    </nav>
  );
}
