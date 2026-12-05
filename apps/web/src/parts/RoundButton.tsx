import type { ReactNode } from "react";

/* The task box uses distinct icon buttons for primary, destructive, and secondary actions. */

type RoundProps = {
  tone: "go" | "no" | "paper";
  /** What it does; the button shows only its icon. */
  label: string;
  /** A longer title than its label, where one is needed ("Withdraw: moves it to the bin"). */
  title?: string;
  onPress: () => void;
  disabled?: boolean;
  /** A button that opens something stays pressed in while it is open. */
  pressed?: boolean;
  children: ReactNode;
};

export function RoundButton({
  tone,
  label,
  title,
  onPress,
  disabled = false,
  pressed,
  children,
}: RoundProps) {
  return (
    <button
      type="button"
      className={`round ${tone} sticker press`}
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
