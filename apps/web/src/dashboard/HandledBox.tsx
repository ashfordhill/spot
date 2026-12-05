import { type Handled, recordWay } from "@spot/core";
import { when } from "../parts/ago.ts";
import { Badge } from "../parts/Badge.tsx";
import { Box } from "../parts/Box.tsx";
import { Who, you } from "../parts/Face.tsx";
import { WayFaces } from "../parts/Lanes.tsx";
import { useWay } from "../parts/Passed.tsx";
import { ProofLink } from "../parts/Proofs.tsx";
import { Slot } from "../parts/Slot.tsx";
import { useDesk, usePerson } from "../store.ts";

/*
 * The small box of a task I sent back or passed on (unit S16), or did by hand (unit S19), from its
 * record (In's "Forwarded" and "Sent back" since unit S31; a task done by hand from the Dashboard's
 * "Done"). It reads the title, from whom, what I did and when, to whom, and my reason; done by
 * hand, what I did and its artifact. Nothing can be done in it: the task is no longer mine, or is
 * done. One done by hand that waits for its sender's review (unit S22) says so at its head, "Under
 * review by" its sender, with the "Under review" badge (unit S31). Pressing the shade or Escape
 * closes it. One that was passed on (by me, or to me before I sent it back or did it) has the way
 * it went in faces at its head in place of "from" and the sender (unit S40).
 */

const captions: Record<Handled["what"], string> = {
  "sent-back": "I sent it back",
  forwarded: "I passed it on",
  "by-hand": "I did it by hand",
};

export function HandledBox({ record, onClose }: { record: Handled; onClose: () => void }) {
  const me = useDesk((desk) => desk.state?.me?.id);
  const sender = you(usePerson(record.from), me);
  const to = usePerson(record.to ?? "");
  const byHand = record.what === "by-hand";
  const inReview = useDesk((desk) => desk.tasks[record.taskId]?.status === "in-review");
  const way = useWay(null, (me, name) => recordWay(record, me, name));
  return (
    <Box label={record.title} onClose={onClose} className="handled">
      <div className="top">
        <h2>{record.title}</h2>
        {way && !(byHand && inReview) ? (
          <WayFaces way={way} large />
        ) : (
          <div className="whom">
            <span className="from">{byHand && inReview ? "Under review by" : "from"}</span>
            <Who person={sender} />
          </div>
        )}
      </div>
      <Slot caption={captions[record.what]}>
        <div className="did">
          <Badge
            kind={record.what === "by-hand" ? (inReview ? "in-review" : "done") : record.what}
            to={to}
          />
          <time dateTime={record.at}>{when(record.at, true)}</time>
        </div>
      </Slot>
      {record.reason !== null && (
        <Slot caption="Why?">
          <p className="text">{record.reason}</p>
        </Slot>
      )}
      {byHand && (
        <Slot caption="What I did">
          {record.summary && <p className="text">{record.summary}</p>}
          {record.artifact && (
            <div className="proofs artifact">
              <ProofLink proof={record.artifact} />
              <span className="dim">{record.artifact.name ?? record.artifact.value}</span>
            </div>
          )}
        </Slot>
      )}
    </Box>
  );
}
