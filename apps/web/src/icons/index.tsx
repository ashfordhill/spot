import type { ComponentType, SVGProps } from "react";
import type { Theme } from "../theme/theme.ts";
import artifacts from "./artifacts.svg?raw";
import dashboard from "./dashboard.svg?raw";
import mark from "./mark.svg?raw";
import settings from "./settings.svg?raw";
import spot from "./spot.svg?raw";
import spotBack from "./spot-back.svg?raw";
import spotForward from "./spot-forward.svg?raw";
import spotIn from "./spot-in.svg?raw";
import spotNew from "./spot-new.svg?raw";
import spotOut from "./spot-out.svg?raw";

/*
 * The rail's icons, design/icons/*.svg copied here unchanged, used as components: one set of line
 * icons, drawn in the text's colour, for both themes (unit S26: the Inbox is the spot coming in,
 * Sent the spot going out, the Dashboard's top-left square is filled in the spot's colour). The
 * product's mark at the top of the rail is the theme's own: the spot in the dark, the redesign's
 * mark in the light. The file's own <svg> attributes become the element's; what is inside it is
 * put in as it is.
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
  // No text between the shapes: an icon adds nothing to the words it stands among.
  const inside = { __html: (match[2] ?? "").replace(/>\s+</g, "><").trim() };
  const Icon = (props: SvgProps) => (
    // biome-ignore lint/security/noDangerouslySetInnerHtml: our own files, copied from design/icons.
    <svg aria-hidden="true" {...attributes} {...props} dangerouslySetInnerHTML={inside} />
  );
  Icon.displayName = name;
  return Icon;
}

/** A spot icon with its dot drawn hollow: a ring in the line's colour, not the spot's. */
export const hollow = (markup: string): string =>
  markup.replace(
    /<circle([^>]*?) fill="[^"]*" stroke="none" style="[^"]*"\/>/,
    '<circle$1 fill="none" stroke="currentColor" stroke-width="1.6"/>',
  );

export const icons = {
  /** In (the Inbox before S31): the spot coming in; its dot hollow while "New" holds nothing. */
  inbox: fromFile(spotIn, "InboxIcon"),
  inboxEmpty: fromFile(hollow(spotIn), "InboxIcon"),
  dashboard: fromFile(dashboard, "DashboardIcon"),
  /** Out (Sent before S31): the spot going out, its dot always orange (unit S26). */
  sent: fromFile(spotOut, "SentIcon"),
  /** Artifacts (unit S31): two sheets, one over the other: the files handed back. */
  artifacts: fromFile(artifacts, "ArtifactsIcon"),
  /**
   * "Send a task", at the head of the menu (unit S30): the spot, large, with a dark plus inside: a
   * new dot is a new task.
   */
  send: fromFile(spotNew, "SendIcon"),
  settings: fromFile(settings, "SettingsIcon"),
};

/** An icon that always carries its own class besides any it is given. */
function named(Icon: ComponentType<SvgProps>, name: string): ComponentType<SvgProps> {
  const Named = ({ className, ...props }: SvgProps) => (
    <Icon className={className ? `${className} ${name}` : name} {...props} />
  );
  Named.displayName = Icon.displayName;
  return Named;
}

/**
 * The two spot icons (unit S21): the task itself being moved. The spot (always --spot) at the
 * right with an arrow that leaves it, curves over and points back to the left: sent back; the spot
 * at the left with a straight arrow leaving it to the right: passed on (forwarded). The arrow takes
 * the colour of the words around it. They take the place of Tabler's arrows, with its class "i", so
 * the sizes and strokes of the place they stand in apply to them.
 */
export const SpotBack = named(fromFile(spotBack, "SpotBack"), "spot-back");
export const SpotForward = named(fromFile(spotForward, "SpotForward"), "spot-forward");

/**
 * The spot coming in (unit S26): an arrow down into a tray, the spot above it. The New tile, and
 * the Inbox in the rail. Its opposite, the spot going out, is Sent's.
 */
export const SpotIn = named(fromFile(spotIn, "SpotIn"), "spot-in");

/** The product's mark at the top of the rail, for each theme. */
export const marks: Record<Theme, ComponentType<SvgProps>> = {
  dark: fromFile(spot, "SpotMark"),
  light: fromFile(mark, "SpotMark"),
};
