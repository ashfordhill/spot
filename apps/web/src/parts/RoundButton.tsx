import type { ReactNode } from "react";

/* The big round buttons of the task box: red (send back) and mint (run, send). */

type RoundProps = {
  tone: "go" | "no";
  /** What it does; the button shows only its icon. */
  label: string;
  onPress: () => void;
  disabled?: boolean;
  children: ReactNode;
};

export function RoundButton({ tone, label, onPress, disabled = false, children }: RoundProps) {
  return (
    <button
      type="button"
      className={`round ${tone} sticker press`}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={onPress}
    >
      {children}
    </button>
  );
}
