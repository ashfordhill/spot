import type {
  AgentInfo,
  DefinitionOfDone,
  DeskEventName,
  DeskState,
  FileRef,
  FolderList,
  Permission,
  Run,
  Settings,
  SettingsPatch,
  Task,
} from "@spot/core";

/*
 * The desk's HTTP API (design section 6) and its event stream: everything the screens use. It is
 * also the plugin API, so nothing here goes around it.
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
};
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
  task: (taskId: string) => call<Task>("GET", `/api/tasks/${id(taskId)}`),
  send: (body: SendInput) => call<Task>("POST", "/api/tasks", body),
  reject: (taskId: string, reason: string) =>
    call<Task>("POST", `/api/tasks/${id(taskId)}/reject`, { reason }),
  execute: (taskId: string, body: ExecuteInput) =>
    call<Run>("POST", `/api/tasks/${id(taskId)}/execute`, body),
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
  settings: () => call<Settings>("GET", "/api/settings"),
  patchSettings: (patch: SettingsPatch) => call<Settings>("PATCH", "/api/settings", patch),
  folders: (under?: string) =>
    call<FolderList>(
      "GET",
      under === undefined ? "/api/folders" : `/api/folders?under=${encodeURIComponent(under)}`,
    ),
  agents: () => call<AgentInfo[]>("GET", "/api/agents"),
};

const eventNames: DeskEventName[] = ["state", "task", "run", "log", "ask", "plugins"];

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
