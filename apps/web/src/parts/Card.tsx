import type { ReactNode } from "react";

/*
 * A sticker card that opens something: `task` is the inbox's long card, `run` the grid card of
 * Sent and the dashboard. `over` dims a card whose work is over; `dashed` is the outline of the
 * `+` card.
 */

type CardProps = {
  kind: "task" | "run";
  onPress: () => void;
  over?: boolean;
  dashed?: boolean;
  /** For a card with no words of its own. */
  label?: string;
  children: ReactNode;
};

export function Card({ kind, onPress, over, dashed, label, children }: CardProps) {
  const className = [kind, "sticker", "press", over && "over", dashed && "new"]
    .filter(Boolean)
    .join(" ");
  return (
    <button type="button" className={className} title={label} aria-label={label} onClick={onPress}>
      {children}
    </button>
  );
}
