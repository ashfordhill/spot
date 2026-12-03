import type { ReactNode } from "react";

/* The cream slot of the task box, with its caption in the title font (or none: the pass row). */

type SlotProps = { caption?: ReactNode; className?: string; children?: ReactNode };

export function Slot({ caption, className, children }: SlotProps) {
  return (
    <section className={className ? `slot ${className}` : "slot"}>
      {caption !== undefined && <div className="cap">{caption}</div>}
      {children}
    </section>
  );
}
