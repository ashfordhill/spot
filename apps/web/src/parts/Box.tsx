import { type DragEvent, type ReactNode, useEffect, useRef } from "react";
import { createPortal } from "react-dom";

/*
 * The centre box over a shade (design section 8, "The task box"). Pressing the shade or Escape
 * closes it. Boxes can be stacked (the folder picker over the task box): Escape closes the top one.
 * A box is put at the end of the page, so no box inside another is held in its frame.
 */

const open: Array<{ close: () => void }> = [];

const onKey = (event: KeyboardEvent) => {
  if (event.key !== "Escape") return;
  const top = open.at(-1);
  if (!top) return;
  event.preventDefault();
  top.close();
};

type BoxProps = {
  /** What the box is, for those who cannot see it. */
  label: string;
  onClose: () => void;
  className?: string;
  /** Dropping files on the shade must not open them in place of the screens. */
  onDropFiles?: (files: File[]) => void;
  children: ReactNode;
};

export function Box({ label, onClose, className, onDropFiles, children }: BoxProps) {
  const entry = useRef({ close: onClose });
  entry.current.close = onClose;

  useEffect(() => {
    const me = entry.current;
    if (open.length === 0) document.addEventListener("keydown", onKey);
    open.push(me);
    return () => {
      open.splice(open.indexOf(me), 1);
      if (open.length === 0) document.removeEventListener("keydown", onKey);
    };
  }, []);

  const drop = (event: DragEvent) => {
    event.preventDefault();
    if (onDropFiles && event.dataTransfer.files.length > 0) {
      onDropFiles([...event.dataTransfer.files]);
    }
  };

  return createPortal(
    <>
      {/* The shade is pressed by mouse; Escape does the same from the keyboard. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape closes the box too. */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes the box too. */}
      <div
        className="shade"
        onClick={onClose}
        onDragOver={(event) => event.preventDefault()}
        onDrop={(event) => event.preventDefault()}
      />
      <div
        className={className ? `box sticker ${className}` : "box sticker"}
        role="dialog"
        aria-modal="true"
        aria-label={label}
        onDragOver={(event) => event.preventDefault()}
        onDrop={drop}
      >
        {children}
      </div>
    </>,
    document.body,
  );
}
