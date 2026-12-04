import type { PluginInfo, Signals } from "@spot/core";
import { IconPuzzle } from "@tabler/icons-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { icons } from "../icons/index.tsx";
import { I } from "../parts/Icon.tsx";
import { useTheme } from "../theme/theme.ts";

/*
 * The rail (design section 8): Inbox, Dashboard and Sent at the top; below them a tile for each
 * plugin that is on and has a view (its icon, or the puzzle piece); Settings at the bottom as the
 * bottom link. The spot shows on a link whose signal is
 * above zero, and beats for the first 10 seconds after its number goes up.
 *
 * Each theme has its own icons (icons/dark, icons/light). In the dark each icon sits on its own
 * light tile (`mark`), with the spot on the tile's corner (the inbox's in the gap of its icon).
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
  /** The tile's signal: the spot shows above zero. */
  spot?: number;
  className?: string;
  /** The dark theme puts the icon on a tile of its own, with the spot on it. */
  marked: boolean;
};

function Tile({ href, label, icon, on, spot = 0, className, marked }: TileProps) {
  const live = useBeat(spot);
  const classes = ["tile", className, on && "on"].filter(Boolean).join(" ");
  const dot = spot > 0 && <span className={live ? "dot live" : "dot"} aria-hidden="true" />;
  return (
    <a
      href={href}
      className={classes}
      title={label}
      aria-label={label}
      aria-current={on ? "page" : undefined}
    >
      {marked ? (
        <span className="mark">
          {icon}
          {dot}
        </span>
      ) : (
        icon
      )}
      <span className="tile-label">{label}</span>
      {!marked && dot}
    </a>
  );
}

/** The plugins that get a tile: on, loaded, with a view. */
export const tiled = (plugins: PluginInfo[]): PluginInfo[] =>
  plugins.filter((plugin) => plugin.enabled && !plugin.error && plugin.view);

type RailProps = {
  screen: string;
  signals: Signals;
  /** The plugins to show tiles for. */
  plugins?: PluginInfo[];
  /** The plugin whose screen is open. */
  plugin?: string | null;
};

export function Rail({ screen, signals, plugins = [], plugin = null }: RailProps) {
  const theme = useTheme();
  const {
    spot: Mark,
    inbox: Inbox,
    dashboard: Dashboard,
    sent: Sent,
    settings: Cog,
  } = icons[theme];
  const marked = theme === "dark";
  return (
    <nav className="rail" aria-label="Screens">
      <div className="rail-brand">
        <Mark />
        <span>Spot</span>
      </div>
      <Tile
        href="#/inbox"
        label="Inbox"
        icon={<Inbox />}
        on={screen === "inbox"}
        spot={signals.inbox}
        className="inbox"
        marked={marked}
      />
      <Tile
        href="#/dashboard"
        label="Dashboard"
        icon={<Dashboard />}
        on={screen === "dashboard" || screen === "run"}
        spot={signals.dashboard}
        marked={marked}
      />
      <Tile
        href="#/sent"
        label="Sent"
        icon={<Sent />}
        on={screen === "sent"}
        spot={signals.sent}
        marked={marked}
      />
      {plugins.map((one) => (
        <Tile
          key={one.id}
          href={`#/plugin/${encodeURIComponent(one.id)}`}
          label={one.name}
          icon={one.icon ? <img src={one.icon} alt="" /> : <I of={IconPuzzle} />}
          on={screen === "plugin" && plugin === one.id}
          className="plugin"
          marked={marked}
        />
      ))}
      <Tile
        href="#/settings"
        label="Settings"
        icon={<Cog />}
        on={screen === "settings"}
        className="quiet"
        marked={marked}
      />
    </nav>
  );
}
