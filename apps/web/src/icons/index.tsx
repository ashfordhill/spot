import type { ComponentType, SVGProps } from "react";
import artifacts from "./artifacts.svg?raw";
import dashboard from "./dashboard.svg?raw";
import fileOther from "./file-other.svg?raw";
import filePicture from "./file-picture.svg?raw";
import fileTable from "./file-table.svg?raw";
import fileText from "./file-text.svg?raw";
import metrics from "./metrics.svg?raw";
import restore from "./restore.svg?raw";
import settings from "./settings.svg?raw";
import spotAwaiting from "./spot-awaiting.svg?raw";
import spotBack from "./spot-back.svg?raw";
import spotDone from "./spot-done.svg?raw";
import spotFailed from "./spot-failed.svg?raw";
import spotForward from "./spot-forward.svg?raw";
import spotIn from "./spot-in.svg?raw";
import spotNew from "./spot-new.svg?raw";
import spotOut from "./spot-out.svg?raw";
import spotReview from "./spot-review.svg?raw";
import spotRunning from "./spot-running.svg?raw";
import spotTo from "./spot-to.svg?raw";

/*
 * Spot's own icons, design/icons/*.svg copied here unchanged, used as components: one set of line
 * icons, drawn in the text's colour, for both themes (unit S26: In is the spot coming in, Out the
 * spot going out, the Dashboard's top-left square is filled in the spot's colour). Since unit S32
 * every state's icon is drawn on the orange dot, the task itself (parts/StateTile.tsx holds the
 * table of which state draws which), and the menu's Create is the dot with its sparkle (unit S39);
 * the menu has no banner, so the two marks (spot.svg, mark.svg) are no longer drawn here.
 * The file's own <svg> attributes become the element's; what is inside it is put in as it is.
 */

export type SvgProps = Omit<SVGProps<SVGSVGElement>, "dangerouslySetInnerHTML">;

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
  /** Prompt metrics (unit S35): a line rising over its base, the arrow at its end: the mock's i-chart. */
  metrics: fromFile(metrics, "MetricsIcon"),
  /**
   * Create (unit S39; "Send a Spot", the menu's head, from S30; drawn so since S32): the orange dot,
   * a Spot, with a small plus at its upper right in the text's colour, its sparkle: a new one.
   */
  create: fromFile(spotNew, "CreateIcon"),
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

/*
 * Every state's drawing (unit S32): the orange dot is the task, and what is drawn around it, or what
 * it has turned into, says where the task stands. Lines in the text's colour, 2 wide, round ends;
 * the dot in --spot; what is drawn on the dot in --on-spot, the same dark ink in both themes. Each
 * carries its file's name as its class, besides any it is given ("i" where it stands for an icon),
 * so the sizes and strokes of the place it stands in apply to it.
 *   SpotIn        New: the spot coming into the tray (unit S26, as it was).
 *   SpotReview    Review: under the glass, the dot in the lens.
 *   SpotBack      Sent back: a round hook, its arrow back to the left, the dot at its tail.
 *   SpotForward   Forwarded: Sent back's mirror image, its arrow on to the right; also the mark in
 *                 the way in faces (unit S40: wherever a Spot was passed on) and on the box's
 *                 pass-on button.
 *   SpotFailed    Stopped or failed: a big dot, the exclamation mark on it.
 *   SpotAwaiting  Awaiting: the hourglass, the dot the sand still at the top.
 *   SpotRunning   Running: a thin ring at a third of the text's strength, the dot riding on it at
 *                 the top; the ring turns (app.css), still for a person who asks for less motion.
 *   SpotDone      Done: a big dot, the check on it.
 */
export const SpotIn = named(fromFile(spotIn, "SpotIn"), "spot-in");
export const SpotReview = named(fromFile(spotReview, "SpotReview"), "spot-review");
export const SpotBack = named(fromFile(spotBack, "SpotBack"), "spot-back");
export const SpotForward = named(fromFile(spotForward, "SpotForward"), "spot-forward");
export const SpotFailed = named(fromFile(spotFailed, "SpotFailed"), "spot-failed");
export const SpotAwaiting = named(fromFile(spotAwaiting, "SpotAwaiting"), "spot-awaiting");
export const SpotRunning = named(fromFile(spotRunning, "SpotRunning"), "spot-running");
export const SpotDone = named(fromFile(spotDone, "SpotDone"), "spot-done");

/**
 * The first step of a forwarded Spot's way (unit S38; the owner: "a little orange dot on the left
 * side of the arrow to indicate the spot being passed"): the dot, then an arrow to the right, the
 * mock's `#w-to`. Between the sender's face and the first receiver's in `WayFaces`.
 */
export const SpotTo = named(fromFile(spotTo, "SpotTo"), "spot-to");

/** New's head (unit S38): the dot with its sparkle, as the menu's head draws a new Spot. */
export const SpotNew = named(fromFile(spotNew, "SpotNew"), "spot-new");

/**
 * Restore (unit S36): an arrow turning back on itself, the mock's `i-restore`, in the set's lines.
 * On each row of a bin and in the box of a Spot opened from one: out of the bin, back to where it
 * was.
 */
export const Restore = named(fromFile(restore, "Restore"), "restore");

/**
 * A file's type on Artifacts (unit S39), in the set's lines, each tinted by its type (app.css):
 *   FilePicture  a picture (PNG, JPEG, GIF, WebP, SVG): a frame, a sun and two hills.
 *   FileTable    a table (CSV, TSV, Excel): a frame, its first row and first column ruled.
 *   FileText     a text or document (Markdown, plain text, PDF, Word, HTML, JSON): a sheet with
 *                its corner turned down and three lines of writing.
 *   FileOther    any other file: the sheet with its corner turned down, no writing.
 */
export const FilePicture = named(fromFile(filePicture, "FilePicture"), "file-picture");
export const FileTable = named(fromFile(fileTable, "FileTable"), "file-table");
export const FileText = named(fromFile(fileText, "FileText"), "file-text");
export const FileOther = named(fromFile(fileOther, "FileOther"), "file-other");
