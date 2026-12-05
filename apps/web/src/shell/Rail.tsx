import type { ExtensionInfo, Signals } from "@spot/core";
import { IconPuzzle } from "@tabler/icons-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { icons } from "../icons/index.tsx";
import { I } from "../parts/Icon.tsx";
import { useLessMotion } from "../parts/motion.ts";
import { SEND } from "../taskbox/TaskBox.tsx";

/*
 * The rail, the menu (design section 8). There is no banner (unit S32): the first thing in the menu
 * is "Send a Spot" (unit S30), drawn as the orange dot with its sparkle and the word "Spot" in the
 * type the banner had (the owner: the orange dot is a Spot, the task itself; the sparkle says a new
 * one). Its title and label are "Send a Spot". A button, not a screen: it opens the new-task box
 * over whatever screen is open, and no item changes. Where the menu shows icons alone it is the
 * dot with its sparkle. A little space parts it from the items under it. Before the desk has
 * joined a hub it is there, and off: there is nobody to send to yet.
 *
 * Then Spot's own items, In, Dashboard and Out (unit S31: the Inbox and Sent before; their
 * addresses are still #/inbox and #/sent); below them, after a thin line, an item for each
 * extension that is on and has a page (its icon, or the puzzle piece; unit S27). At the menu's
 * foot, together, Prompt metrics (unit S35; no count), Artifacts (unit S31) and Settings. The line shows only when an extension has an
 * item.
 *
 * In's count (unit S26; "New" alone since S31): at the right edge of its item, a small round chip
 * in the spot's colour, how many things wait for me in "New" (`signals.inbox`), nothing at zero; it
 * beats for the first 10 seconds after that number goes up. The Dashboard has one drawn the same
 * way (unit S31): how many of my runs need action (`signals.dashboard`). Where the rail shows icons
 * alone, a count sits on the icon's corner. In's icon is the spot coming in: its dot orange while
 * "New" holds anything, a hollow ring when it is empty. The orange in Out's icon is part of its
 * drawing. The Dashboard's icon is four boxes, the top-left one orange; while a run of mine is
 * running (the Dashboard's "Running" holds a card; unit S32) the orange goes round the four,
 * clockwise, a box a second (app.css, `.dash.go`): still, top left, with nothing running and for a
 * person who asks for less motion. Its count is not touched by it.
 *
 * An extension's item may have a count of its own (`spot.badge`, unit S27), drawn as In's is but
 * in quiet colours and never beating; it never changes In's count or its dot.
 *
 * One set of line icons (design/icons) in both themes.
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
  /** What the count says, as its title and label; "<n> in <label>" else. */
  said?: (count: number) => string;
  className?: string;
};

function Tile({
  href,
  label,
  icon,
  on,
  count = 0,
  quietCount = false,
  said: saying,
  className,
}: TileProps) {
  const beat = useBeat(count);
  const live = beat && !quietCount;
  const classes = ["tile", className, on && "on"].filter(Boolean).join(" ");
  const id = `count-${label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const said = saying ? saying(count) : `${count} in ${label}`;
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
  /** "Send a Spot", the menu's head: opens the new-task box. Left out before joining: it is off. */
  onSend?: () => void;
  /** A run of mine is running (the Dashboard's "Running" holds a card): its icon moves. */
  running?: boolean;
  /** The extensions to show items for. */
  extensions?: ExtensionInfo[];
  /** The extension whose screen is open. */
  extension?: string | null;
};

export function Rail({
  screen,
  signals,
  onSend,
  running = false,
  extensions = [],
  extension = null,
}: RailProps) {
  const {
    dashboard: Dashboard,
    sent: Out,
    metrics: Chart,
    artifacts: Files,
    settings: Cog,
    send: New,
  } = icons;
  const In = signals.inbox > 0 ? icons.inbox : icons.inboxEmpty;
  const still = useLessMotion();
  const moving = running && !still;
  return (
    <nav className="rail" aria-label="Screens">
      <button
        type="button"
        className="tile send-task"
        title={SEND}
        aria-label={SEND}
        disabled={!onSend}
        onClick={onSend}
      >
        <New className="spot-new" />
        <span className="tile-label">Spot</span>
      </button>
      <Tile
        href="#/inbox"
        label="In"
        icon={<In className={signals.inbox > 0 ? "inbox-icon" : "inbox-icon empty"} />}
        on={screen === "inbox"}
        count={signals.inbox}
        said={(n) => `${n} new under In`}
      />
      <Tile
        href="#/dashboard"
        label="Dashboard"
        icon={<Dashboard className={moving ? "dash go" : "dash"} />}
        on={screen === "dashboard" || screen === "run"}
        count={signals.dashboard}
        said={(n) => `${n} on the Dashboard need action`}
      />
      <Tile href="#/sent" label="Out" icon={<Out />} on={screen === "sent"} />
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
        href="#/metrics"
        label="Prompt metrics"
        icon={<Chart />}
        on={screen === "metrics"}
        className="quiet"
      />
      <Tile
        href="#/artifacts"
        label="Artifacts"
        icon={<Files />}
        on={screen === "artifacts"}
        className="quiet"
      />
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
