import type { PluginInfo, Signals } from "@spot/core";
import { IconPuzzle } from "@tabler/icons-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { icons, marks } from "../icons/index.tsx";
import { I } from "../parts/Icon.tsx";
import { useTheme } from "../theme/theme.ts";

/*
 * The rail (design section 8): Inbox, Dashboard and Sent at the top; below them a tile for each
 * plugin that is on and has a view (its icon, or the puzzle piece); Settings at the bottom as the
 * bottom link. The spot shows on Inbox alone (unit S21), while anything needs me (the todo set,
 * `signals.inbox`), and beats for the first 10 seconds after that number goes up. Dashboard and
 * Sent never show one.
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
  /** The tile's signal: the spot shows above zero. */
  spot?: number;
  className?: string;
};

function Tile({ href, label, icon, on, spot = 0, className }: TileProps) {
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
      {icon}
      <span className="tile-label">{label}</span>
      {dot}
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
  const Mark = marks[useTheme()];
  const { inbox: Inbox, dashboard: Dashboard, sent: Sent, settings: Cog } = icons;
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
      />
      <Tile
        href="#/dashboard"
        label="Dashboard"
        icon={<Dashboard />}
        on={screen === "dashboard" || screen === "run"}
      />
      <Tile href="#/sent" label="Sent" icon={<Sent />} on={screen === "sent"} />
      {plugins.map((one) => (
        <Tile
          key={one.id}
          href={`#/plugin/${encodeURIComponent(one.id)}`}
          label={one.name}
          icon={one.icon ? <img src={one.icon} alt="" /> : <I of={IconPuzzle} />}
          on={screen === "plugin" && plugin === one.id}
          className="plugin"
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
