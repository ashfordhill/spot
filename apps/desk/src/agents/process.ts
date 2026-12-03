import { type ChildProcess, execFile, spawn } from "node:child_process";
import { createInterface } from "node:readline";

/*
 * What the command-line adapters share: starting a command and reading its output a line at a
 * time, stopping it (SIGTERM, then SIGKILL after 3 s), and asking a command for its version.
 */

export type Exit = { code: number | null; signal: NodeJS.Signals | null; error: Error | null };

export type Proc = {
  /** Called with each line of its output, in order. */
  onLine(handler: (line: string) => void): void;
  /** Kept when the process has gone and its output has been read to the end. */
  exited: Promise<Exit>;
  /** The last 2000 characters it wrote to stderr. */
  stderr(): string;
  /** Writes to its input; false once the input is closed. */
  write(text: string): boolean;
  closeInput(): void;
  /** SIGTERM, then SIGKILL 3 s later if it is still there. */
  kill(): void;
};

const KILL_AFTER_MS = 3000;

export function startProcess(
  command: string,
  args: string[],
  options: { cwd: string; env: NodeJS.ProcessEnv },
): Proc {
  let child: ChildProcess;
  try {
    child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      stdio: ["pipe", "pipe", "pipe"],
    });
  } catch (error) {
    return notStarted(error instanceof Error ? error : new Error(String(error)));
  }
  let failed: Error | null = null;

  let tail = "";
  child.stderr?.setEncoding("utf8");
  child.stderr?.on("data", (chunk: string) => {
    tail = (tail + chunk).slice(-2000);
  });
  // A closed input (the process went first) is not an error of ours.
  child.stdin?.on("error", () => {});

  const handlers: ((line: string) => void)[] = [];
  const pending: string[] = [];
  const lines = createInterface({
    input: child.stdout as NodeJS.ReadableStream,
    crlfDelay: Infinity,
  });
  lines.on("line", (line) => {
    if (handlers.length === 0) pending.push(line);
    for (const handler of handlers) handler(line);
  });
  const outputRead = new Promise<void>((resolve) => lines.once("close", () => resolve()));

  let killTimer: NodeJS.Timeout | null = null;
  const gone = new Promise<Exit>((resolve) => {
    child.once("error", (error) => {
      failed ??= error;
      // A process that never started gives no "close".
      if (child.pid === undefined) resolve({ code: null, signal: null, error: failed });
    });
    child.once("close", (code, signal) => resolve({ code, signal, error: failed }));
  });
  const exited = gone.then(async (exit) => {
    if (killTimer) clearTimeout(killTimer);
    await Promise.race([outputRead, new Promise((resolve) => setTimeout(resolve, 100))]);
    return exit;
  });

  let inputOpen = true;
  return {
    onLine(handler) {
      handlers.push(handler);
      for (const line of pending.splice(0)) handler(line);
    },
    exited,
    stderr: () => tail,
    write(text) {
      if (!inputOpen || !child.stdin || child.stdin.destroyed) return false;
      child.stdin.write(text);
      return true;
    },
    closeInput() {
      if (!inputOpen) return;
      inputOpen = false;
      child.stdin?.end();
    },
    kill() {
      inputOpen = false;
      if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
      child.kill("SIGTERM");
      killTimer ??= setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      }, KILL_AFTER_MS);
      killTimer.unref();
    },
  };
}

/** A process that could not be started at all. */
function notStarted(error: Error): Proc {
  return {
    onLine() {},
    exited: Promise.resolve({ code: null, signal: null, error }),
    stderr: () => "",
    write: () => false,
    closeInput() {},
    kill() {},
  };
}

/** What a command writes for `args` (say, `--version`), or why it could not be run. */
export function commandOutput(
  command: string,
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
): Promise<{ ok: true; text: string } | { ok: false; reason: string }> {
  return new Promise((resolve) => {
    execFile(command, args, { env, timeout: 15_000, maxBuffer: 8 * 1024 * 1024 }, (error, out) => {
      if (error) {
        const code = (error as NodeJS.ErrnoException).code;
        resolve({
          ok: false,
          reason:
            code === "ENOENT"
              ? `${command} was not found on PATH.`
              : `${command} ${args.join(" ")} failed: ${error.message.split("\n")[0]}`,
        });
        return;
      }
      resolve({ ok: true, text: String(out) });
    });
  });
}

/** The text cut to `max` characters, the last one an ellipsis when it was longer. */
export function cut(text: string, max: number): string {
  return text.length <= max ? text : `${text.slice(0, max - 1)}…`;
}

/** Whitespace, newlines included, made single spaces: a tool line is one line. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}
