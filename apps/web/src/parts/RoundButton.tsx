import type { ReactNode } from "react";

/* The task box uses distinct icon buttons for primary, destructive, and secondary actions. */

type RoundProps = {
  tone: "go" | "no" | "paper";
  /** What it does; the button shows only its icon. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  /** A button that opens something stays pressed in while it is open. */
  pressed?: boolean;
  children: ReactNode;
};

export function RoundButton({
  tone,
  label,
  onPress,
  disabled = false,
  pressed,
  children,
}: RoundProps) {
  return (
    <button
      type="button"
      className={`round ${tone} sticker press`}
      title={label}
      aria-label={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  );
}
