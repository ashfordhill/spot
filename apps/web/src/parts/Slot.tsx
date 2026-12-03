import type { ReactNode, Ref } from "react";

/* The cream slot of the task box, with its caption in the title font (or none: the pass row). */

type SlotProps = {
  caption?: ReactNode;
  className?: string;
  /** At least this tall, its edges included: the height the slot it takes the place of had. */
  height?: number | null;
  ref?: Ref<HTMLElement>;
  children?: ReactNode;
};

export function Slot({ caption, className, height, ref, children }: SlotProps) {
  const style = height ? { minHeight: height, boxSizing: "border-box" as const } : undefined;
  return (
    <section ref={ref} className={className ? `slot ${className}` : "slot"} style={style}>
      {caption !== undefined && <div className="cap">{caption}</div>}
      {children}
    </section>
  );
}
