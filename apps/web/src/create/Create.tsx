import { IconPlayerPlayFilled } from "@tabler/icons-react";
import { type DragEvent, useState } from "react";
import { api } from "../api.ts";
import { Bar } from "../parts/Bar.tsx";
import { AddDiamond, Diamond } from "../parts/Diamond.tsx";
import { Face, you } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { usePeople } from "../parts/Passed.tsx";
import { ArtifactPicker } from "../parts/Proofs.tsx";
import { Slip } from "../parts/Slip.tsx";
import { type Attached, type Draft, EMPTY_DRAFT, useDesk } from "../store.ts";
import { ReviewSwitch } from "../taskbox/TaskBox.tsx";

/*
 * Create (design section 8; unit S39, the owner: "instead of a popup, we should just make the
 * Create page its own page in the app"): a new Spot is written here, at #/create, the menu's first
 * item. It took the place of the box for a new Spot (S30 to S38), and does everything the box did.
 *
 * The bar says "Create". Under it one panel, as wide as the page allows up to 1060px, of rows: a
 * label at the left (a column 190px wide, on the darker ground of a section's head; the owner: "I
 * want the labels on the left side, because clicking in the empty boxes is awkward right now"), its
 * control at the right. From the top, in the owner's order:
 *   To                     the faces to choose from, "You" first (unit S19).
 *   Attachments            what is attached (each with ✕), and "+"; files dropped on the page too.
 *   Title                  needed.
 *   The Definition of Done needed but for a Spot to myself ("optional for yourself" under the label).
 *   Prompt                 the tallest field.
 *   Needs                  the kinds of artifact (unit S38's chips): Spot's own on the first line,
 *                          then for each extension that brings kinds a small head (its icon and its
 *                          name) over its own line, every line beginning at the same left edge.
 *   Review before done     the switch, with the box's dim line beside it; off, dim and fixed for a
 *                          Spot to myself, "Not for a Spot to yourself."
 *   (foot)                 Send, at the right: off until there is someone to send it to, a title,
 *                          a Definition of Done (but for myself) and every file is uploaded.
 * A label is a real label: pressing it puts the caret in its field (and Review before done's turns
 * the switch). After Send the page is empty again and the app goes to where the Spot now is: Out,
 * or In for a Spot for myself. What is typed stays while the app is open (the store's `draft`): going
 * to another screen and coming back finds the page as it was left; a reload starts empty. When the
 * hub cannot be reached, the page says so on its slip, as the box did, and keeps what was typed.
 *
 * Narrow (420 wide), each label stands over its control, the panel's two grounds are one, and Send
 * is as wide as the page.
 */

/** The menu's item and the page's bar (unit S39; "Spot" before, as the menu's head). */
export const CREATE = "Create";

/** The menu item's title and label (unit S39; "Send a Spot" before). */
export const CREATE_SPOT = "Create a Spot";

/** "optional for yourself": under The Definition of Done's label, for a Spot to myself (unit S19). */
export const OPTIONAL = "optional for yourself";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

let attachedKeys = 0;

/** Changes the page's draft in the store; it outlives the page while the app is open. */
const change = (patch: Partial<Draft>) =>
  useDesk.getState().changeDraft((now) => ({ ...now, ...patch }));

const changeFiles = (fn: (files: Attached[]) => Attached[]) =>
  useDesk.getState().changeDraft((now) => ({ ...now, files: fn(now.files) }));

/** Uploads each file at once; Send stays off while one is on its way. */
function attach(list: File[], onError: (text: string) => void) {
  for (const file of list) {
    attachedKeys += 1;
    const key = attachedKeys;
    changeFiles((now) => [...now, { key, name: file.name, ref: null }]);
    api.upload(file).then(
      (ref) => changeFiles((now) => now.map((f) => (f.key === key ? { ...f, ref } : f))),
      (e) => {
        changeFiles((now) => now.filter((f) => f.key !== key));
        onError(message(e));
      },
    );
  }
}

/** Can the draft be sent: someone to send it to, a title, a Definition of Done (but for myself), files uploaded? */
export function readyToSend(draft: Draft, me: string | undefined): boolean {
  const mine = draft.to !== null && draft.to === me;
  return (
    draft.to !== null &&
    draft.title.trim() !== "" &&
    (mine || draft.doneText.trim() !== "") &&
    draft.files.every((file) => file.ref !== null)
  );
}

export function Create() {
  const me = useDesk((desk) => desk.state?.me ?? null);
  const draft = useDesk((desk) => desk.draft);
  const people = usePeople();
  // I come first, named "You" (unit S19; `you`, unit S37): a Spot for myself lands in my own In.
  const row = me ? [you(me, me.id) ?? me, ...people.filter((p) => p.id !== me.id)] : people;
  const mine = draft.to !== null && draft.to === me?.id;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const ready = readyToSend(draft, me?.id) && !busy;

  const send = async () => {
    if (!ready || !draft.to) return;
    setBusy(true);
    setError(null);
    try {
      const task = await api.send({
        to: draft.to,
        title: draft.title.trim(),
        prompt: draft.prompt,
        done: { text: draft.doneText.trim(), proofs: draft.proofs },
        fileIds: draft.files.flatMap((file) => (file.ref ? [file.ref.id] : [])),
        // A Spot for myself is not reviewed: I would sign off my own work.
        review: mine ? false : draft.review,
      });
      useDesk.getState().putTask(task);
      useDesk.getState().changeDraft(() => EMPTY_DRAFT);
      setBusy(false);
      // To where the Spot now is: my own In, or Out.
      window.location.hash = mine ? "#/inbox" : "#/sent";
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };

  // Files dropped anywhere on the page are attached, as on the box before; nothing else is taken.
  const drop = (event: DragEvent) => {
    event.preventDefault();
    if (event.dataTransfer.files.length > 0) attach([...event.dataTransfer.files], setError);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: files are dropped on it by mouse; "+" adds them too.
    <div className="page create" onDragOver={(event) => event.preventDefault()} onDrop={drop}>
      <Bar name={CREATE} />
      <section className="create-form" aria-label={CREATE_SPOT}>
        <span className="label" id="create-to">
          To
        </span>
        <div className="control">
          <div className="people" role="radiogroup" aria-labelledby="create-to">
            {row.map((person) => (
              // biome-ignore lint/a11y/useSemanticElements: a face to press, one of a row.
              <button
                key={person.id}
                type="button"
                role="radio"
                aria-checked={draft.to === person.id}
                aria-label={person.name}
                title={person.name}
                className={draft.to === person.id ? "pick on" : "pick"}
                onClick={() => change({ to: person.id })}
              >
                <Face avatar={person.avatar} />
                <span className="name">{person.name}</span>
              </button>
            ))}
          </div>
        </div>

        <span className="label" id="create-files">
          Attachments
        </span>
        {/* biome-ignore lint/a11y/useSemanticElements: the files attached, named by the row's label. */}
        <div className="control files" role="group" aria-labelledby="create-files">
          {draft.files.map((file) => (
            <Diamond
              key={file.key}
              file={{ name: file.name, id: file.ref?.id }}
              pending={!file.ref}
              onRemove={() => changeFiles((now) => now.filter((f) => f.key !== file.key))}
            />
          ))}
          <AddDiamond onFiles={(files) => attach(files, setError)} />
        </div>

        <label className="label" htmlFor="create-title">
          Title
        </label>
        <div className="control">
          <input
            id="create-title"
            className="field title"
            type="text"
            value={draft.title}
            maxLength={120}
            onChange={(event) => change({ title: event.target.value })}
          />
        </div>

        <label className="label" htmlFor="create-done">
          The Definition of Done
          {mine && <small className="hint">{OPTIONAL}</small>}
        </label>
        <div className="control">
          <textarea
            id="create-done"
            className="field done"
            aria-label="The Definition of Done"
            value={draft.doneText}
            maxLength={2000}
            onChange={(event) => change({ doneText: event.target.value })}
          />
        </div>

        <label className="label" htmlFor="create-prompt">
          Prompt
        </label>
        <div className="control">
          <textarea
            id="create-prompt"
            className="field prompt-field"
            value={draft.prompt}
            maxLength={20000}
            onChange={(event) => change({ prompt: event.target.value })}
          />
        </div>

        <span className="label" id="create-needs">
          Needs
        </span>
        <div className="control">
          <ArtifactPicker
            kinds={draft.proofs}
            onChange={(proofs) => change({ proofs })}
            heads
            labelledBy="create-needs"
          />
        </div>

        <label className="label" htmlFor="create-review">
          Review before done
        </label>
        <div className="control">
          <ReviewSwitch
            id="create-review"
            named={false}
            on={draft.review}
            onChange={(review) => change({ review })}
            mine={mine}
          />
        </div>

        <span className="label foot" aria-hidden="true" />
        <div className="control foot">
          {error && <Slip>{error}</Slip>}
          <button
            type="button"
            className="send press"
            disabled={!ready}
            onClick={() => void send()}
          >
            <I of={IconPlayerPlayFilled} className="fill" />
            <span>Send</span>
          </button>
        </div>
      </section>
    </div>
  );
}
