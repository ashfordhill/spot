import { type Avatar, avatarSvg, type Person } from "@spot/core";
import { useMemo } from "react";

/* A person's face (design section 8, "Faces"): their drawing in a circle of their colour. */

export function Face({ avatar, small = false }: { avatar: Avatar; small?: boolean }) {
  const inside = useMemo(() => ({ __html: avatarSvg(avatar) }), [avatar]);
  return (
    <span
      className={small ? "face small" : "face"}
      style={{ background: `var(--${avatar.colour})` }}
    >
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: avatarSvg draws it from the seed. */}
      <svg viewBox="0 0 40 40" aria-hidden="true" dangerouslySetInnerHTML={inside} />
    </span>
  );
}

/** A face with the name under it. */
export function Who({ person }: { person: Person | null }) {
  if (!person) return <span className="who" />;
  return (
    <span className="who">
      <Face avatar={person.avatar} />
      <span className="name">{person.name}</span>
    </span>
  );
}
