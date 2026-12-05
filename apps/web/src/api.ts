import type {
  AgentInfo,
  ArtifactFile,
  ArtifactKindInfo,
  AskLine,
  Avatar,
  DefinitionOfDone,
  DeskEventName,
  DeskState,
  ExtensionInfo,
  FileRef,
  FolderList,
  LogLine,
  Metrics,
  Period,
  Permission,
  Person,
  Receipt,
  Run,
  Settings,
  SettingsPatch,
  Task,
} from "@spot/core";

/*
 * The desk's HTTP API (design section 6) and its event stream: everything the screens use. It is
 * also the extension API (docs/extensions.md), so nothing here goes around it.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function answer<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = res.statusText || `The desk answered ${res.status}.`;
    try {
      const body = (await res.json()) as { error?: unknown };
      if (typeof body.error === "string") message = body.error;
    } catch {
      // Not JSON: keep the status text.
    }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return answer<T>(res);
}

export type JoinInput = { hubUrl: string; invite: string; name: string };
export type SendInput = {
  to: string;
  title: string;
  prompt: string;
  done: DefinitionOfDone;
  fileIds: string[];
  /** Review before done (unit S22): the sender signs the work off before it counts as done. */
  review?: boolean;
};
export type ReviseInput = Omit<SendInput, "to">;
/**
 * What a person hands back by hand (unit S27): a link, a file of their own at the hub, or a line of
 * text; the desk finds the kind it is for (an email's "Dana | Outage", say).
 */
export type GivenInput = { link: string } | { fileId: string } | { text: string };
/** Accepting a run by hand (unit S22): with something of my own, or with nothing. */
export type AcceptInput = Partial<{ link: string; fileId: string; text: string }>;
/** What I did by hand, and the artifact that shows it (unit S19). */
export type ByHandInput = { summary: string } & GivenInput;
export type AskInput = { text: string; folder: string; agent?: string; model?: string | null };
export type ExecuteInput = {
  prompt: string;
  folder: string;
  agent?: string;
  model?: string | null;
  permission?: Permission;
};

const id = (value: string) => encodeURIComponent(value);

export const api = {
  state: () => call<DeskState>("GET", "/api/state"),
  join: (body: JoinInput) => call<DeskState>("POST", "/api/join", body),
  inbox: () => call<Task[]>("GET", "/api/tasks?box=inbox"),
  sent: () => call<Task[]>("GET", "/api/tasks?box=sent"),
  /** Every task I sent or received, newest first. */
  tasks: () => call<Task[]>("GET", "/api/tasks"),
  task: (taskId: string) => call<Task>("GET", `/api/tasks/${id(taskId)}`),
  send: (body: SendInput) => call<Task>("POST", "/api/tasks", body),
  revise: (taskId: string, body: ReviseInput) =>
    call<Task>("POST", `/api/tasks/${id(taskId)}/revise`, body),
  withdraw: (taskId: string) => call<Task>("POST", `/api/tasks/${id(taskId)}/withdraw`),
  /** Out of the bin, back to where it was (unit S36). */
  restore: (taskId: string) => call<Task>("POST", `/api/tasks/${id(taskId)}/restore`),
  reject: (taskId: string, reason: string) =>
    call<Task>("POST", `/api/tasks/${id(taskId)}/reject`, { reason }),
  /** The receiver hands a waiting task to someone else. */
  pass: (taskId: string, to: string) => call<Task>("POST", `/api/tasks/${id(taskId)}/pass`, { to }),
  /** The receiver finishes a waiting task by hand, with a link or a file (unit S19). */
  finishByHand: (taskId: string, body: ByHandInput) =>
    call<Task>("POST", `/api/tasks/${id(taskId)}/done-by-hand`, body),
  /** The sender signs off work done for their review (unit S22). */
  signOff: (taskId: string) => call<Task>("POST", `/api/tasks/${id(taskId)}/sign-off`),
  /** The sender returns work in review, with what should change (unit S22). */
  returnWork: (taskId: string, reason: string) =>
    call<Task>("POST", `/api/tasks/${id(taskId)}/return`, { reason }),
  /** The receiver's one line to the sender, once the run has ended ("" takes it away). */
  note: (taskId: string, note: string) =>
    call<Task>("PUT", `/api/tasks/${id(taskId)}/note`, { note }),
  /** The receipt as data (unit S17): the hub's, or the receiver's own run's when the hub is away. */
  receipt: (taskId: string) => call<Receipt>("GET", `/api/tasks/${id(taskId)}/receipt`),
  execute: (taskId: string, body: ExecuteInput) =>
    call<Run>("POST", `/api/tasks/${id(taskId)}/execute`, body),
  runs: () => call<Run[]>("GET", "/api/runs"),
  run: (runId: string) => call<Run>("GET", `/api/runs/${id(runId)}`),
  log: (runId: string, after = 0) =>
    call<LogLine[]>("GET", `/api/runs/${id(runId)}/log?after=${after}`),
  say: (runId: string, text: string) => call<void>("POST", `/api/runs/${id(runId)}/say`, { text }),
  stop: (runId: string) => call<Run>("POST", `/api/runs/${id(runId)}/stop`),
  permit: (runId: string, allow: boolean) =>
    call<Run>("POST", `/api/runs/${id(runId)}/permit`, { allow }),
  check: (runId: string) => call<Run>("POST", `/api/runs/${id(runId)}/check`),
  /** Accepted by hand (unit S22), with a link, a file or a line of text when one is given. */
  accept: (runId: string, body: AcceptInput = {}) =>
    call<Run>("POST", `/api/runs/${id(runId)}/done`, body),
  askLines: (taskId: string) => call<AskLine[]>("GET", `/api/tasks/${id(taskId)}/ask`),
  ask: (taskId: string, body: AskInput) => call<void>("POST", `/api/tasks/${id(taskId)}/ask`, body),
  /** Sends the file's bytes as they are; the desk passes them on to the hub. */
  upload: async (file: File): Promise<FileRef> =>
    answer<FileRef>(
      await fetch(`/api/files?name=${encodeURIComponent(file.name)}`, {
        method: "POST",
        headers: { "content-type": file.type || "application/octet-stream" },
        body: file,
      }),
    ),
  fileUrl: (fileId: string) => `/api/files/${id(fileId)}`,
  /** Every file handed back as an artifact in a task I can read, newest first (unit S31). */
  artifacts: () => call<ArtifactFile[]>("GET", "/api/artifacts"),
  /** Prompt metrics (unit S35): everyone's numbers and my own words, over a period. */
  metrics: (period: Period) => call<Metrics>("GET", `/api/metrics?period=${period}`),
  settings: () => call<Settings>("GET", "/api/settings"),
  patchSettings: (patch: SettingsPatch) => call<Settings>("PATCH", "/api/settings", patch),
  folders: (under?: string) =>
    call<FolderList>(
      "GET",
      under === undefined ? "/api/folders" : `/api/folders?under=${encodeURIComponent(under)}`,
    ),
  agents: () => call<AgentInfo[]>("GET", "/api/agents"),
  patchMe: (body: { name?: string; avatar?: Avatar }) => call<Person>("PATCH", "/api/me", body),
  /** The extensions installed, then those Spot ships that are not (unit S27). */
  extensions: () => call<ExtensionInfo[]>("GET", "/api/extensions"),
  /** Installs one Spot ships, by its id. */
  installExtension: (extensionId: string) =>
    call<ExtensionInfo>("POST", "/api/extensions", { id: extensionId }),
  /** Adds one from a folder on this machine. */
  addExtension: (path: string) => call<ExtensionInfo>("POST", "/api/extensions", { path }),
  switchExtension: (extensionId: string, enabled: boolean) =>
    call<ExtensionInfo>("PATCH", `/api/extensions/${id(extensionId)}`, { enabled }),
  removeExtension: (extensionId: string) =>
    call<void>("DELETE", `/api/extensions/${id(extensionId)}`),
  /** The kinds of artifact this desk has (unit S27): every chip, the picker and the fields. */
  artifactKinds: () => call<ArtifactKindInfo[]>("GET", "/api/artifact-kinds"),
};

const eventNames: DeskEventName[] = [
  "state",
  "task",
  "run",
  "log",
  "ask",
  "extensions",
  "artifact-kinds",
];

/**
 * Follows the desk's event stream. `onOpen` is called each time it (re)connects: the stream sends
 * nothing on connect, so that is when to read the state and the boxes again. Returns a function
 * that stops it.
 */
export function listen(
  onEvent: (name: DeskEventName, data: unknown) => void,
  onOpen: () => void,
): () => void {
  const source = new EventSource("/api/events");
  source.onopen = () => onOpen();
  for (const name of eventNames) {
    source.addEventListener(name, (event) => {
      onEvent(name, JSON.parse((event as MessageEvent<string>).data));
    });
  }
  return () => source.close();
}
