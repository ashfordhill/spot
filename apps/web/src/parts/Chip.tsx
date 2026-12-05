import type { ReactNode } from "react";

/*
 * A chip: a small paper label or button with an icon and a word or two. Pressable when it has `onPress`;
 * a toggle when it also has `pressed`.
 */

export type ChipTone = "mint" | "sky" | "yellow";

type ChipProps = {
  children: ReactNode;
  tone?: ChipTone | null;
  /** Said for the chip when its icon stands alone; also its title. */
  label?: string;
  title?: string;
  onPress?: () => void;
  pressed?: boolean;
  disabled?: boolean;
};

export function Chip({ children, tone, label, title, onPress, pressed, disabled }: ChipProps) {
  const className = tone ? `chip ${tone}` : "chip";
  if (!onPress) {
    // A chip that only shows: an icon standing alone is named, as a picture is.
    if (!label) {
      return (
        <span className={className} title={title}>
          {children}
        </span>
      );
    }
    return (
      <span className={className} role="img" title={title ?? label} aria-label={label}>
        {children}
      </span>
    );
  }
  return (
    <button
      type="button"
      className={`${className} press`}
      title={title ?? label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  );
}
