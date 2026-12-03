import type { ReactNode } from "react";

/* A slip of paper with a red edge: what went wrong, said in the box it went wrong in. */

export function Slip({ children }: { children: ReactNode }) {
  return (
    <p className="slip bad" role="alert">
      {children}
    </p>
  );
}
