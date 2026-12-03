import type { Signals } from "@spot/core";
import { type ComponentType, useEffect, useRef, useState } from "react";
import { DashboardIcon, InboxIcon, SentIcon, SettingsIcon } from "../icons/index.tsx";

/*
 * The rail (design section 8): Inbox, Dashboard and Sent at the top, Settings at the bottom as the
 * quiet tile. The tile of the screen you are on is mint. The spot shows on a tile whose signal is
 * above zero, and beats for the first 10 seconds after its number goes up.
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
  icon: ComponentType;
  on: boolean;
  /** The tile's signal: the spot shows above zero. */
  spot?: number;
  className?: string;
};

function Tile({ href, label, icon: Icon, on, spot = 0, className }: TileProps) {
  const live = useBeat(spot);
  const classes = ["tile", "sticker", "press", className, on && "on"].filter(Boolean).join(" ");
  return (
    <a
      href={href}
      className={classes}
      title={label}
      aria-label={label}
      aria-current={on ? "page" : undefined}
    >
      <Icon />
      {spot > 0 && <span className={live ? "dot live" : "dot"} aria-hidden="true" />}
    </a>
  );
}

export function Rail({ screen, signals }: { screen: string; signals: Signals }) {
  return (
    <nav className="rail" aria-label="Screens">
      <Tile
        href="#/inbox"
        label="Inbox"
        icon={InboxIcon}
        on={screen === "inbox"}
        spot={signals.inbox}
        className="inbox"
      />
      <Tile
        href="#/dashboard"
        label="Dashboard"
        icon={DashboardIcon}
        on={screen === "dashboard" || screen === "run"}
        spot={signals.dashboard}
      />
      <Tile href="#/sent" label="Sent" icon={SentIcon} on={screen === "sent"} spot={signals.sent} />
      <Tile
        href="#/settings"
        label="Settings"
        icon={SettingsIcon}
        on={screen === "settings"}
        className="quiet"
      />
    </nav>
  );
}
