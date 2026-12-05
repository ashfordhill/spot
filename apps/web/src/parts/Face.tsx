import { type Avatar, avatarSvg, called, type Person } from "@spot/core";
import { type ReactNode, useMemo } from "react";

/* A person's face (design section 8, "Faces"): their portrait in a circle of their colour. */

/**
 * `tiny` is 20px (in the Forwarded badge), `mini` 32px (the faces to pass a task to, and the way
 * at the head of a box: unit S40),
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

/**
 * A person as a screen names them: I am "You" (unit S19; on every screen since unit S37), with my
 * face; `called` (@spot/core) is the one rule, and `usePerson` and `usePeople` give people so.
 */
export const you = (person: Person | null, me: string | null | undefined): Person | null =>
  person && me && person.id === me ? { ...person, name: called(person, me) } : person;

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
