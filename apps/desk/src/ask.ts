import { type AskBody, type AskLine, buildAskPrompt } from "@spot/core";
import type { AgentSession } from "./agents/types.ts";
import { HttpError } from "./errors.ts";
import {
  askedKinds,
  type DeskContext,
  existingFolder,
  fetchAttachments,
  taskFolders,
} from "./runs.ts";
import type { AskSession } from "./store.ts";

/*
 * Asking my agent about a task (design section 7): the person's agent, with permission "read",
 * in the folder they chose. The first question goes with the task; later ones carry the same
 * session on (when the agent and folder are the same). The transcript is kept in `asks` and each
 * line is told on the event stream (`ask`) as it is written.
 */

export class Asks {
  /** The tasks whose question is being answered, and the agent answering it. */
  private readonly answering = new Map<string, AgentSession | null>();
  private readonly gone = new Set<Promise<void>>();
  private closing = false;

  constructor(private readonly ctx: DeskContext) {
    ctx.store.closeOpenAsks();
  }

  lines(taskId: string): AskLine[] {
    return this.ctx.store.asks(taskId);
  }

  /** Starts the answer and returns; the lines arrive as events. */
  async ask(taskId: string, body: AskBody): Promise<void> {
    const { ctx } = this;
    if (this.answering.has(taskId)) throw new HttpError(409, "Your agent is still answering.");
    this.answering.set(taskId, null);
    try {
      const folder = existingFolder(body.folder);
      const settings = ctx.settings();
      const agentId = body.agent ?? settings.agent;
      const adapter = await ctx.agents.ready(agentId);
      const model = body.model === undefined ? settings.model : body.model;
      const task = await ctx.task(taskId);
      const attachmentPaths = await fetchAttachments(ctx, task);
      // A desk that is closing starts no agent.
      if (this.closing) throw new HttpError(503, "The desk is closing.");

      const before = ctx.store.askSession(taskId);
      const resume =
        before && before.agent === agentId && before.folder === folder ? before.session : null;
      const prompt = resume
        ? body.text
        : buildAskPrompt({
            task,
            senderName: ctx.personName(task.from),
            attachmentPaths,
            labels: askedKinds(ctx.kinds, task).map((kind) => kind.label),
            question: body.text,
          });

      this.tell(taskId, ctx.store.addAsk(taskId, "me", body.text, false));
      const answer = ctx.store.addAsk(taskId, "agent", "", true);
      this.tell(taskId, answer);

      const session = adapter.start({
        cwd: folder,
        prompt,
        extraDirs: [taskFolders(ctx.home, taskId).inDir],
        permission: "read",
        model,
        resume,
        allow: [],
      });
      this.answering.set(taskId, session);
      const gone = this.follow(taskId, session, answer, {
        session: resume ?? "",
        agent: agentId,
        folder,
      });
      this.gone.add(gone);
      void gone.then(() => this.gone.delete(gone));
    } catch (error) {
      this.answering.delete(taskId);
      throw error;
    }
  }

  /** Stops every answer being written. */
  async close(): Promise<void> {
    this.closing = true;
    for (const session of this.answering.values()) session?.stop();
    await Promise.race([
      Promise.allSettled([...this.gone]),
      new Promise((resolve) => setTimeout(resolve, 5000).unref()),
    ]);
  }

  /** Writes the answer as the agent gives it. */
  private async follow(
    taskId: string,
    session: AgentSession,
    answer: AskLine,
    where: AskSession,
  ): Promise<void> {
    const texts: string[] = [];
    let line = answer;
    let ended = false;
    const write = (text: string, open: boolean) => {
      if (this.closing) return;
      line = { ...line, text, open };
      this.ctx.store.updateAsk(taskId, line, where.session ? where : null);
      this.tell(taskId, line);
    };
    try {
      for await (const event of session.events) {
        if (event.type === "session") {
          where.session = event.id;
        } else if (event.type === "text") {
          texts.push(event.text);
          write(texts.join("\n\n"), true);
        } else if (event.type === "turn-end") {
          ended = true;
          const text = event.error
            ? `The agent could not answer: ${event.error}`
            : event.finalText.trim() || texts.join("\n\n");
          write(text, false);
        }
      }
    } catch (error) {
      if (!ended) write(`The agent could not answer: ${String(error)}`, false);
      ended = true;
    } finally {
      if (!ended) write(texts.join("\n\n") || "The agent stopped without an answer.", false);
      this.answering.delete(taskId);
    }
  }

  private tell(taskId: string, line: AskLine): void {
    this.ctx.events.emit("ask", { taskId, line });
  }
}
