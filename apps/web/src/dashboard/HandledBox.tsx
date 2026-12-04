import type { Handled } from "@spot/core";
import { when } from "../parts/ago.ts";
import { Badge } from "../parts/Badge.tsx";
import { Box } from "../parts/Box.tsx";
import { Who } from "../parts/Face.tsx";
import { Slot } from "../parts/Slot.tsx";
import { usePerson } from "../store.ts";

/*
 * The small box of a task I sent back or passed on (unit S16), from its card on my Dashboard. It
 * reads the title, from whom, what I did and when, to whom, and my reason. Nothing can be done in
 * it: the task is no longer mine. Pressing the shade or Escape closes it.
 */

export function HandledBox({ record, onClose }: { record: Handled; onClose: () => void }) {
  const sender = usePerson(record.from);
  const to = usePerson(record.to ?? "");
  return (
    <Box label={record.title} onClose={onClose} className="handled">
      <div className="top">
        <h2>{record.title}</h2>
        <div className="whom">
          <span className="from">from</span>
          <Who person={sender} />
        </div>
      </div>
      <Slot caption={record.what === "sent-back" ? "I sent it back" : "I passed it on"}>
        <div className="did">
          <Badge kind={record.what} to={to} />
          <time dateTime={record.at}>{when(record.at, true)}</time>
        </div>
      </Slot>
      {record.reason !== null && (
        <Slot caption="Why?">
          <p className="text">{record.reason}</p>
        </Slot>
      )}
    </Box>
  );
}
