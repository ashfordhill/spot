import type { ArtifactFile, Person, Task } from "@spot/core";
import { useEffect, useState } from "react";
import { api } from "../api.ts";
import { openRun } from "../dashboard/Dashboard.tsx";
import { HandledBox } from "../dashboard/HandledBox.tsx";
import { bytes, when } from "../parts/ago.ts";
import { Bar } from "../parts/Bar.tsx";
import { Face } from "../parts/Face.tsx";
import { usePeople } from "../parts/Passed.tsx";
import { Slip } from "../parts/Slip.tsx";
import { useDesk } from "../store.ts";
import { TaskBox } from "../taskbox/TaskBox.tsx";

/*
 * Artifacts (unit S31): every file handed back as an artifact in a task I can read, as its sender
 * or as one who worked on it, newest first (`GET /api/artifacts`). A row: the file's name with its
 * extension and a small mark for its type ("MD", "CSV", "PDF"); its size; the task it belongs to,
 * by its title; who made it, the face and the name, with the agent's name when an agent made it
 * ("Bob, with Claude Code"); when. Pressing the name opens the file in a new tab, as artifacts
 * open elsewhere; pressing the task opens it as Spot opens it elsewhere: my run of it, my record
 * of a task I did by hand, else the task's box. Only files handed back: not links, emails, an
 * extension's kinds, nor the files a task was sent with. No folders, no search, no sorting, no
 * deleting. Empty: "No files yet. A file handed back as an artifact shows here."
 */

export const NO_FILES = "No files yet. A file handed back as an artifact shows here.";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The small mark for a file's type: its extension, in capitals ("MD", "CSV"); "FILE" with none. */
export function typeMark(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot + 1) : "";
  return ext === "" || ext.length > 4 ? "FILE" : ext.toUpperCase();
}

/**
 * Who made a file: "Bob, with Claude Code"; "Bob" by hand; "Someone" when nobody is known. `person`
 * is named as a screen names people (`usePeople`): I am "You, with Claude Code" (unit S37).
 */
export function madeBy(file: Pick<ArtifactFile, "agent" | "byHand">, person: Person | null) {
  const name = person?.name ?? "Someone";
  return file.agent && !file.byHand ? `${name}, with ${file.agent}` : name;
}

function Row({ file, onTask }: { file: ArtifactFile; onTask: () => void }) {
  const people = usePeople();
  const person = people.find((one) => one.id === file.by) ?? null;
  const by = madeBy(file, person);
  return (
    <li className="file-row" data-file={file.id}>
      <a
        className="file-name press"
        href={api.fileUrl(file.id)}
        target="_blank"
        rel="noopener noreferrer"
        title={`Open ${file.name}`}
      >
        <span className="ext">{typeMark(file.name)}</span>
        <span className="name">{file.name}</span>
      </a>
      <span className="size">{bytes(file.size)}</span>
      <button
        type="button"
        className="file-task press"
        title={`Open the Spot: ${file.title}`}
        onClick={onTask}
      >
        {file.title}
      </button>
      <span className="maker" title={by}>
        {person ? <Face avatar={person.avatar} tiny /> : <span className="face tiny" />}
        <span className="name">{by}</span>
      </span>
      <time className="when" dateTime={file.at}>
        {when(file.at)}
      </time>
    </li>
  );
}

export function Artifacts() {
  const tasks = useDesk((desk) => desk.tasks);
  const runs = useDesk((desk) => desk.runs);
  const handled = useDesk((desk) => desk.state?.handled);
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
            <span>File</span>
            <span className="size">Size</span>
            <span>Spot</span>
            <span>Made by</span>
            <span className="when">When</span>
          </div>
          {files && files.length > 0 && (
            <ul className="file-rows">
              {files.map((file) => (
                <Row key={file.id} file={file} onTask={() => void openTask(file)} />
              ))}
            </ul>
          )}
          {files && files.length === 0 && <p className="queue-none">{NO_FILES}</p>}
        </section>
      </div>
      {boxed && <TaskBox key={boxed.id} use="look" task={boxed} onClose={() => setBoxed(null)} />}
      {record && <HandledBox record={record} onClose={() => setRecordId(null)} />}
    </div>
  );
}
