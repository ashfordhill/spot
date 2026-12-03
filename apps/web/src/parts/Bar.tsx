import type { ReactNode } from "react";

/*
 * The small bar each screen begins with (Inbox, Dashboard, Sent, Settings): the screen's name, what
 * goes right after it (the inbox's number waiting), and at the right the screen's controls.
 */

type BarProps = {
  name: string;
  description?: string;
  badge?: ReactNode;
  after?: ReactNode;
  children?: ReactNode;
};

export function Bar({ name, description, badge, after, children }: BarProps) {
  return (
    <header className="topbar">
      <div className="heading">
        <div className="heading-line">
          <h1>{name}</h1>
          {badge}
        </div>
        {description && <p>{description}</p>}
      </div>
      {after}
      {children && <div className="tools">{children}</div>}
    </header>
  );
}
