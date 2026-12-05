import { formHolds } from "@spot/core";
import type { Spot } from "../extensions/api.ts";

/*
 * Spot's own kinds of artifact (unit S27): File, Link and Email. They are added to the desk's one
 * registry the way an extension's `main` adds its own (docs/extensions.md), through the same
 * `spot.artifacts.register`, and are the only kinds without an extension's prefix. Nothing else in
 * the desk, the hub, @spot/core or the screens names a kind: they read the registry.
 *
 * The desk activates this part when it starts, before any extension; its icons are served under
 * `/extensions/spot/`.
 */

/**
 * The sentence of the run prompt that asks for an artifact whatever the task (unit S22): a link or
 * a file, Spot's own two that any agent can hand back.
 */
export const ALWAYS =
  "Whatever the Spot, hand back at least one artifact that shows the work, a link or a file: LINK: <address> (http or https), or FILE: <path>.";

export function activate(spot: Spot): void {
  spot.artifacts.register({
    id: "file",
    label: "File",
    icon: "file.svg",
    hue: 262,
    ask: "file",
    hint: "A file that shows the work",
    report: "This Spot asks for a file: hand each one back on a line of its own, FILE: <its path>.",
    // The desk has uploaded it to the hub before asking: it is there.
    check: ({ value }) => ({ holds: value.trim() !== "" }),
  });
  spot.artifacts.register({
    id: "link",
    label: "Link",
    icon: "link.svg",
    hue: 195,
    ask: "link",
    hint: "A link that shows the work",
    report: "This Spot asks for a link: give it on a line LINK: <address> (http or https).",
    // A link holds by its form alone: an http or https address. It is never fetched.
    check: ({ value }) => ({ holds: formHolds("link", value) }),
  });
  spot.artifacts.register({
    id: "email",
    label: "Email",
    icon: "email.svg",
    hue: 75,
    ask: "text",
    hint: "Sent to",
    report:
      "This Spot asks for an email: once it is sent, say so with EMAIL: <who it went to> | <its subject> (the subject may be left out).",
    // No check: Spot sends no mail and reads none. The statement that it was sent is the artifact,
    // and every screen says "not checked" for it.
  });
}
