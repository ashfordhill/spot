import type { ExtensionInfo, Person, Signals } from "@spot/core";
import { IconPuzzle } from "@tabler/icons-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { CREATE, CREATE_SPOT } from "../create/Create.tsx";
import { icons } from "../icons/index.tsx";
import { Face } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { useLessMotion } from "../parts/motion.ts";

/*
 * The rail, the menu (design section 8). From the top (unit S39; the owner: "it goes Create,
 * Dashboard, In, Out"): Create, Dashboard, In and Out; below them, after a thin line, an item for
 * each extension that is on and has a page (its icon, or the puzzle piece; unit S27); at the menu's
 * foot, together, Prompt metrics (unit S35; no count), Artifacts (unit S31) and Settings. The line
 * shows only when an extension has an item.
 *
 * Create (unit S39, the owner's M2; "Send a Spot", the menu's head drawn as a banner, from S30 to
 * S38): an item of the size and type of the others, the orange dot with its sparkle as its icon (a
 * Spot, a new one) and the word "Create", with a thin line round it the others do not have. Its
 * title and label are "Create a Spot". A link to its page, #/create, marked as the others are when
 * the page is open. Before the desk has joined a hub it is there, and off: there is nobody to send
 * to yet. Where the menu shows icons alone it is the dot with its sparkle, in its line.
 *
 * The Dashboard and In (unit S31: the Inbox before; In's address is still #/inbox, Out's #/sent).
 *
 * In's count (unit S26; unit S39: New's and Review's together, the owner: "the tally for 'In'
 * should include all stuff under New plus all stuff under Review"): at the right edge of its item,
 * a small round chip in the spot's colour, nothing at zero (`signals.inbox`); it beats for the first
 * 10 seconds after that number goes up. The Dashboard has one drawn the same way (unit S31): how
 * many of my runs need action (`signals.dashboard`). Where the rail shows icons alone, a count sits
 * on the icon's corner. In's icon is the spot coming in: its dot orange while In's count is above
 * zero, a hollow ring at zero. The orange in Out's icon is part of its drawing. The Dashboard's icon
 * is four boxes, the top-left one orange; while a run of mine is running (the Dashboard's "Running"
 * holds a card; unit S32) the orange goes round the four, clockwise, a box a second (app.css,
 * `.dash.go`): still, top left, with nothing running and for a person who asks for less motion. Its
 * count is not touched by it.
 *
 * An extension's item may have a count of its own (`spot.badge`, unit S27), drawn as In's is but
 * in quiet colours and never beating; it never changes In's count or its dot.
 *
 * Settings has my face at its right end, where another item has its count (unit S40, the owner: so
 * that it is clear at all times who "You" are): 24px, drawn by `avatarSvg` as everywhere, the
 * robot if that is my kind; it follows my face as it changes in Settings. No word is added to the
 * item or its title. Before the desk has joined there is none. Where the menu shows icons alone,
 * the item keeps its icon and my face, 16px, sits on its corner as a count does.
 *
 * One set of line icons (design/icons) in both themes.
 */

export const BEAT_MS = 10_000;

/** What In's count says, as its title and label (unit S39: New's and Review's together). */
export const inWords = (count: number): string => `${count} under In: New and Review`;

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
  /** Its page; left out, the item is there and off (Create before joining). */
  href?: string;
  label: string;
  /** Its title and label, when they say more than its word (Create's "Create a Spot"). */
  name?: string;
  icon: ReactNode;
  on: boolean;
  /** Its count: a chip shows it above zero. */
  count?: number;
  /** An extension's count (unit S27): quiet colours, no beat. */
  quietCount?: boolean;
  /** What the count says, as its title and label; "<n> in <label>" else. */
  said?: (count: number) => string;
  /** My face at its right end, where a count stands (Settings, unit S40). */
  face?: Person["avatar"] | null;
  className?: string;
};

function Tile({
  href,
  label,
  name = label,
  icon,
  on,
  count = 0,
  quietCount = false,
  said: saying,
  face = null,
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
      // Off (no page to go to yet), it is still a link, said to be off.
      role={href ? undefined : "link"}
      aria-disabled={href ? undefined : true}
      className={href ? classes : `${classes} off`}
      title={name}
      aria-label={name}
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
      {face && (
        <span className="tile-face" aria-hidden="true">
          <Face avatar={face} />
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
  /** The desk has joined a hub: Create can be pressed (before, it is there and off). */
  joined?: boolean;
  /** A run of mine is running (the Dashboard's "Running" holds a card): its icon moves. */
  running?: boolean;
  /** The extensions to show items for. */
  extensions?: ExtensionInfo[];
  /** The extension whose screen is open. */
  extension?: string | null;
  /** My face, on Settings (unit S40); none before the desk has joined. */
  me?: Person["avatar"] | null;
};

export function Rail({
  screen,
  signals,
  joined = true,
  running = false,
  extensions = [],
  extension = null,
  me = null,
}: RailProps) {
  const {
    dashboard: Dashboard,
    sent: Out,
    metrics: Chart,
    artifacts: Files,
    settings: Cog,
    create: New,
  } = icons;
  const In = signals.inbox > 0 ? icons.inbox : icons.inboxEmpty;
  const still = useLessMotion();
  const moving = running && !still;
  return (
    <nav className="rail" aria-label="Screens">
      <Tile
        href={joined ? "#/create" : undefined}
        label={CREATE}
        name={CREATE_SPOT}
        icon={<New className="spot-new" />}
        on={screen === "create"}
        className="create"
      />
      <Tile
        href="#/dashboard"
        label="Dashboard"
        icon={<Dashboard className={moving ? "dash go" : "dash"} />}
        on={screen === "dashboard" || screen === "run"}
        count={signals.dashboard}
        said={(n) => `${n} on the Dashboard need action`}
      />
      <Tile
        href="#/inbox"
        label="In"
        icon={<In className={signals.inbox > 0 ? "inbox-icon" : "inbox-icon empty"} />}
        on={screen === "inbox"}
        count={signals.inbox}
        said={inWords}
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
        face={me}
        className="quiet"
      />
    </nav>
  );
}
