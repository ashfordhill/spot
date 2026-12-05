import type { ArtifactFile, Person, Task } from "@spot/core";
import { IconChevronDown } from "@tabler/icons-react";
import { type ComponentType, type CSSProperties, useEffect, useState } from "react";
import { api } from "../api.ts";
import { openRun } from "../dashboard/Dashboard.tsx";
import { HandledBox } from "../dashboard/HandledBox.tsx";
import { FileOther, FilePicture, FileTable, FileText, type SvgProps } from "../icons/index.tsx";
import { when } from "../parts/ago.ts";
import { Bar } from "../parts/Bar.tsx";
import { Face } from "../parts/Face.tsx";
import { I } from "../parts/Icon.tsx";
import { usePeople } from "../parts/Passed.tsx";
import { Slip } from "../parts/Slip.tsx";
import { useDesk } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";
import {
  type FileType,
  foldersOf,
  handedBack,
  kindWords,
  sizeWords,
  TYPE_HUES,
  typeOf,
} from "./files.ts";

/*
 * Artifacts (design section 8; unit S31, as a list of files; unit S39, the owner: "make the
 * Artifacts view look like a file explorer"): every file handed back as an artifact in a Spot I can
 * read, as its sender or as one who worked on it (`GET /api/artifacts`). Files only: not links,
 * emails, an extension's kinds, nor the files a Spot was sent with.
 *
 * The bar: "Artifacts" and the count of files. Under it one panel, a listing as a file manager's
 * details view, its head the columns' names, staying at the top while the listing scrolls:
 *   Name         the type's small icon, tinted by its type (a picture, a table, a text or document,
 *                another: files.ts), and the file's name in the mono font. Opens the file in a new
 *                tab, as artifacts open elsewhere.
 *   Spot         the title of the Spot it belongs to; opens the Spot as Spot opens it elsewhere: my
 *                run of it, my record of one I did by hand, else its box. A press of its own.
 *   Kind         in words: "PNG image", "CSV table", "PDF document", "Markdown text", "ZIP file".
 *   Size         at the right: "820 B", "14 KB", "1.4 MB"; "-" when not known.
 *   From         the face and the name of who made it, with the agent's name when an agent made it
 *                ("Bob, with Claude Code"; "You, with Claude Code" for mine, unit S37).
 *   Handed back  the time of day in Today and Yesterday ("16:40"), else the day ("12/02").
 * The files are in folders by when they were handed back: Today, Yesterday, Earlier this week, Last
 * week, then each month ("November 2026"); the newest folder first, the newest file first in each;
 * a folder with nothing in it is not there. A folder's head is a section's head (the chevron, its
 * name, its count): pressed, the folder folds away or opens again; all are open at first, and one
 * folded stays folded while the app is open (the store's `filesFolded`). No search, no sorting, no
 * deleting.
 *
 * Narrow (420 wide): the name, with the Spot under it, dim; From's face alone; the time. No Kind, no
 * Size. Empty: "No files yet. A file handed back as an artifact shows here."
 */

export const NO_FILES = "No files yet. A file handed back as an artifact shows here.";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Each type's icon. */
const TYPE_ICONS: Record<FileType, ComponentType<SvgProps>> = {
  picture: FilePicture,
  table: FileTable,
  text: FileText,
  other: FileOther,
};

/**
 * Who made a file: "Bob, with Claude Code"; "Bob" by hand; "Someone" when nobody is known. `person`
 * is named as a screen names people (`usePeople`): I am "You, with Claude Code" (unit S37).
 */
export function madeBy(file: Pick<ArtifactFile, "agent" | "byHand">, person: Person | null) {
  const name = person?.name ?? "Someone";
  return file.agent && !file.byHand ? `${name}, with ${file.agent}` : name;
}

function Row({ file, now, onTask }: { file: ArtifactFile; now: Date; onTask: () => void }) {
  const people = usePeople();
  const person = people.find((one) => one.id === file.by) ?? null;
  const by = madeBy(file, person);
  const type = typeOf(file.name);
  const Icon = TYPE_ICONS[type];
  const tint = type === "other" ? undefined : ({ "--hue": TYPE_HUES[type] } as CSSProperties);
  return (
    <li className="file-row" data-file={file.id}>
      <a
        className="file-name press"
        href={api.fileUrl(file.id)}
        target="_blank"
        rel="noopener noreferrer"
        title={`Open ${file.name}`}
      >
        <Icon className={`i type ${type}`} style={tint} />
        <span className="name">{file.name}</span>
      </a>
      <button
        type="button"
        className="file-task press"
        title={`Open the Spot: ${file.title}`}
        onClick={onTask}
      >
        {file.title}
      </button>
      <span className="kind">{kindWords(file.name)}</span>
      <span className="size">{sizeWords(file.size)}</span>
      <span className="maker" title={by}>
        {person ? <Face avatar={person.avatar} tiny /> : <span className="face tiny" />}
        <span className="name">{by}</span>
      </span>
      <time className="when" dateTime={file.at} title={`Handed back ${when(file.at, true)}`}>
        {handedBack(file.at, now)}
      </time>
    </li>
  );
}

/** A folder's head: the chevron, its name, its count. Pressed, it folds the folder or opens it. */
function FolderHead({
  name,
  count,
  shut,
  onFold,
}: {
  name: string;
  count: number;
  shut: boolean;
  onFold: () => void;
}) {
  return (
    <h3 className="queue-fold">
      <button
        type="button"
        className="queue-head press"
        aria-expanded={!shut}
        title={shut ? `Unfold ${name}` : `Fold ${name}`}
        onClick={onFold}
      >
        <I of={IconChevronDown} className="chevron" />
        <span>{name}</span>
        <span className="count">{count}</span>
      </button>
    </h3>
  );
}

export function Artifacts() {
  const tasks = useDesk((desk) => desk.tasks);
  const runs = useDesk((desk) => desk.runs);
  const handled = useDesk((desk) => desk.state?.handled);
  const folded = useDesk((desk) => desk.filesFolded);
  const fold = useDesk((desk) => desk.foldFiles);
  const [files, setFiles] = useState<ArtifactFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The task whose box is open (one I sent, or one I cannot open otherwise).
  const [boxed, setBoxed] = useState<Task | null>(null);
  const [recordId, setRecordId] = useState<string | null>(null);

  // Read again whenever a task or a run changes: a file handed back since is in the list.
  // biome-ignore lint/correctness/useExhaustiveDependencies: tasks and runs are the reason to read.
  useEffect(() => {
    let live = true;
    api.artifacts().then(
      (list) => {
        if (live) setFiles(list);
      },
      (e) => {
        if (live) setError(message(e));
      },
    );
    return () => {
      live = false;
    };
  }, [tasks, runs]);

  const openTask = async (file: ArtifactFile) => {
    const run = runs.find((one) => one.taskId === file.taskId);
    if (run) return openRun(run.id);
    if (handled?.some((record) => record.taskId === file.taskId)) return setRecordId(file.taskId);
    try {
      setBoxed(tasks[file.taskId] ?? (await api.task(file.taskId)));
    } catch (e) {
      setError(message(e));
    }
  };
  const record = handled?.find((one) => one.taskId === recordId) ?? null;
  const count = files?.length ?? 0;
  // The folders as of this render; a day that turns while the page is open is seen on the next.
  const now = new Date();
  const folders = foldersOf(files ?? [], now);

  return (
    <div className="page artifacts">
      <Bar
        name="Artifacts"
        badge={
          count > 0 && (
            <span className="pill" title={`${count} files`}>
              {count}
            </span>
          )
        }
      />
      <div className="panel">
        {error && <Slip>{error}</Slip>}
        <section className="task-queue file-table" aria-label="Files">
          <div className="files-head" aria-hidden="true">
            <span>Name</span>
            <span>Spot</span>
            <span className="kind">Kind</span>
            <span className="size">Size</span>
            <span>From</span>
            <span className="when">Handed back</span>
          </div>
          {folders.map((folder) => {
            const shut = folded.includes(folder.key);
            return (
              <section
                key={folder.key}
                className={shut ? "queue-group file-folder shut" : "queue-group file-folder"}
                aria-label={folder.name}
              >
                <FolderHead
                  name={folder.name}
                  count={folder.files.length}
                  shut={shut}
                  onFold={() => fold(folder.key)}
                />
                {!shut && (
                  <ul className="file-rows">
                    {folder.files.map((file) => (
                      <Row key={file.id} file={file} now={now} onTask={() => void openTask(file)} />
                    ))}
                  </ul>
                )}
              </section>
            );
          })}
          {files && files.length === 0 && <p className="queue-none">{NO_FILES}</p>}
        </section>
      </div>
      {boxed && <TaskBox key={boxed.id} use="look" task={boxed} onClose={() => setBoxed(null)} />}
      {record && <HandledBox record={record} onClose={() => setRecordId(null)} />}
    </div>
  );
}
