import { type Avatar, avatarSvg, type Person } from "@spot/core";
import { type ReactNode, useMemo } from "react";

/* A person's face (design section 8, "Faces"): their portrait in a circle of their colour. */

/**
 * `tiny` is 20px (in the Forwarded badge), `mini` 32px (the faces to pass a task to, and "via"),
 * `small` 38px, `large` 96px.
 */
type FaceProps = {
  avatar: Avatar;
  tiny?: boolean;
  mini?: boolean;
  small?: boolean;
  large?: boolean;
};

export function Face({
  avatar,
  tiny = false,
  mini = false,
  small = false,
  large = false,
}: FaceProps) {
  const inside = useMemo(() => ({ __html: avatarSvg(avatar) }), [avatar]);
  const size = tiny ? " tiny" : mini ? " mini" : small ? " small" : large ? " large" : "";
  return (
    <span className={`face${size}`} style={{ background: `var(--${avatar.colour})` }}>
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: avatarSvg draws it from the seed. */}
      <svg viewBox="0 0 40 40" aria-hidden="true" dangerouslySetInnerHTML={inside} />
    </span>
  );
}

/** I am "You" wherever a task of my own names me (unit S19): my face, that word. */
export const you = (person: Person | null, me: string | null | undefined): Person | null =>
  person && me && person.id === me ? { ...person, name: "You" } : person;

/**
 * A face with the name beside it; `children` (the small forward arrow) sit right after the face,
 * before the name, so a name on two lines never pushes them away.
 */
export function Who({ person, children }: { person: Person | null; children?: ReactNode }) {
  if (!person) return <span className="who" />;
  return (
    <span className="who">
      <Face avatar={person.avatar} />
      {children}
      <span className="name">{person.name}</span>
    </span>
  );
}

/**
 * The person on a Large card (unit S16): one unit at its top right, the face with the name under
 * it on one line, cut with "…" (the whole name as its `title`).
 */
export function PersonUnit({ person }: { person: Person }) {
  return (
    <span className="person-unit" title={person.name}>
      <Face avatar={person.avatar} small />
      <span className="name">{person.name}</span>
    </span>
  );
}
