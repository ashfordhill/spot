import type { ComponentType, SVGProps } from "react";
import type { Theme } from "../theme/theme.ts";
import darkDashboard from "./dark/dashboard.svg?raw";
import darkInbox from "./dark/inbox.svg?raw";
import darkSent from "./dark/sent.svg?raw";
import darkSettings from "./dark/settings.svg?raw";
import darkSpot from "./dark/spot.svg?raw";
import lightDashboard from "./light/dashboard.svg?raw";
import lightInbox from "./light/inbox.svg?raw";
import lightSent from "./light/sent.svg?raw";
import lightSettings from "./light/settings.svg?raw";
import lightSpot from "./light/spot.svg?raw";

/*
 * The rail icons, design/icons/<theme>/*.svg copied here unchanged, used as components: each theme
 * has its own set (dark: the owner's, from the sketch; light: the redesign's line icons). The
 * file's own <svg> attributes become the element's; what is inside it is put in as it is.
 */

type SvgProps = Omit<SVGProps<SVGSVGElement>, "dangerouslySetInnerHTML">;

const camel = (name: string): string =>
  name.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

function fromFile(markup: string, name: string): ComponentType<SvgProps> {
  const match = /^\s*<svg([^>]*)>([\s\S]*)<\/svg>\s*$/.exec(markup);
  if (!match) throw new Error(`${name} is not one <svg>.`);
  const attributes: Record<string, string> = {};
  for (const [, key, value] of (match[1] ?? "").matchAll(/([\w:-]+)="([^"]*)"/g)) {
    if (key && key !== "xmlns") attributes[camel(key)] = value ?? "";
  }
  const inside = { __html: match[2] ?? "" };
  const Icon = (props: SvgProps) => (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: our own files, copied from design/icons.
    <svg aria-hidden="true" {...attributes} {...props} dangerouslySetInnerHTML={inside} />
  );
  Icon.displayName = name;
  return Icon;
}

export type RailIcons = {
  /** The product's mark at the top of the rail (dark: the spot itself). */
  spot: ComponentType<SvgProps>;
  inbox: ComponentType<SvgProps>;
  dashboard: ComponentType<SvgProps>;
  sent: ComponentType<SvgProps>;
  settings: ComponentType<SvgProps>;
};

export const icons: Record<Theme, RailIcons> = {
  dark: {
    spot: fromFile(darkSpot, "SpotIcon"),
    inbox: fromFile(darkInbox, "InboxIcon"),
    dashboard: fromFile(darkDashboard, "DashboardIcon"),
    sent: fromFile(darkSent, "SentIcon"),
    settings: fromFile(darkSettings, "SettingsIcon"),
  },
  light: {
    spot: fromFile(lightSpot, "SpotIcon"),
    inbox: fromFile(lightInbox, "InboxIcon"),
    dashboard: fromFile(lightDashboard, "DashboardIcon"),
    sent: fromFile(lightSent, "SentIcon"),
    settings: fromFile(lightSettings, "SettingsIcon"),
  },
};
