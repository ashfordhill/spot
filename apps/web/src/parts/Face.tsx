import { type Avatar, avatarSvg, type Person } from "@spot/core";
import { type ReactNode, useMemo } from "react";

/* A person's face (design section 8, "Faces"): their drawing in a circle of their colour. */

/** `mini` is 32px (the faces to pass a task to, and "via"); `small` 38px; `large` 96px. */
type FaceProps = { avatar: Avatar; mini?: boolean; small?: boolean; large?: boolean };

export function Face({ avatar, mini = false, small = false, large = false }: FaceProps) {
  const inside = useMemo(() => ({ __html: avatarSvg(avatar) }), [avatar]);
  return (
    <span
      className={mini ? "face mini" : small ? "face small" : large ? "face large" : "face"}
      style={{ background: `var(--${avatar.colour})` }}
    >
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: avatarSvg draws it from the seed. */}
      <svg viewBox="0 0 40 40" aria-hidden="true" dangerouslySetInnerHTML={inside} />
    </span>
  );
}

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
