import type { TablerIcon } from "@tabler/icons-react";

/* Every icon but the rail's comes from Tabler at stroke 2.4 (design section 8, "Icons"). */

export function I({ of: Of, className }: { of: TablerIcon; className?: string }) {
  return <Of className={className ? `i ${className}` : "i"} stroke={2.4} aria-hidden="true" />;
}
