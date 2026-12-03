import type { ComponentType, SVGProps } from "react";
import dashboard from "./dashboard.svg?raw";
import inbox from "./inbox.svg?raw";
import sent from "./sent.svg?raw";
import settings from "./settings.svg?raw";
import spot from "./spot.svg?raw";

/*
 * The rail icons, design/icons/*.svg copied here unchanged, used as components. The file's own
 * <svg> attributes become the element's; what is inside it is put in as it is.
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

export const InboxIcon = fromFile(inbox, "InboxIcon");
export const DashboardIcon = fromFile(dashboard, "DashboardIcon");
export const SentIcon = fromFile(sent, "SentIcon");
export const SettingsIcon = fromFile(settings, "SettingsIcon");
export const SpotIcon = fromFile(spot, "SpotIcon");
