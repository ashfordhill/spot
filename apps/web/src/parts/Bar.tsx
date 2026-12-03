import type { ReactNode } from "react";

/*
 * The small bar each screen begins with (Inbox, Dashboard, Sent, Settings): the screen's name, what
 * goes right after it (the inbox's number waiting), and at the right the screen's controls.
 */

type BarProps = { name: string; after?: ReactNode; children?: ReactNode };

export function Bar({ name, after, children }: BarProps) {
  return (
    <header className="topbar">
      <h1>{name}</h1>
      {after}
      {children && <div className="tools">{children}</div>}
    </header>
  );
}
