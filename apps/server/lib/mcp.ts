import { StreamableHTTPTransport } from "@hono/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { GroupId } from "@upbloom/contract/activity";
import { tools } from "@upbloom/contract/api";
import { GoalCommand, TodoCommand } from "@upbloom/contract/plan";
import type { Context } from "hono";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import type { Env } from "./http.ts";
import { listTodos, run } from "./plan.ts";
import { listGoals, runGoal } from "./goals.ts";
import { ingestSignals } from "./ingest.ts";
import { getProgress } from "./progress.ts";
import { groupOfKey, undoGroup } from "./undo.ts";
import { Conflict, Forbidden, NotFound } from "./write.ts";

const failed = (message: string) => ({
  isError: true,
  content: [{ type: "text" as const, text: message }],
});

const answer = <T extends object>(summary: string, result: T) => ({
  content: [{ type: "text" as const, text: summary }],
  structuredContent: { ...result },
});

const isRefusal = (error: unknown): error is Error =>
  error instanceof NotFound || error instanceof Conflict || error instanceof Forbidden;

const serverFor = (store: Store, caller: Caller) => {
  const server = new McpServer({ name: "upbloom", version: "1" });

  server.registerTool(
    "list_todos",
    {
      description: tools.list_todos.description,
      inputSchema: tools.list_todos.input,
      outputSchema: tools.list_todos.output,
      annotations: { readOnlyHint: true },
    },
    async ({ day }) => {
      const list = await listTodos(store, caller, day);
      return answer(`${String(list.todos.length)} To-dos on ${list.day}.`, list);
    },
  );

  server.registerTool(
    "manage_todo",
    {
      description: tools.manage_todo.description,
      inputSchema: tools.manage_todo.input,
      outputSchema: tools.manage_todo.output,
      annotations: { idempotentHint: true },
    },
    async (input) => {
      const command = TodoCommand.safeParse(input);
      if (!command.success) {
        return failed(
          input.action === "add" ? "To add, send title and area." : "To complete, send todo_id.",
        );
      }
      try {
        const todo = await run(store, caller, input.idempotency_key, command.data);
        return answer(`${todo.title}: ${todo.done ? "done" : "open"}.`, todo);
      } catch (error) {
        if (isRefusal(error)) return failed(error.message);
        throw error;
      }
    },
  );

  server.registerTool(
    "list_goals",
    {
      description: tools.list_goals.description,
      inputSchema: tools.list_goals.input,
      outputSchema: tools.list_goals.output,
      annotations: { readOnlyHint: true },
    },
    async ({ status }) => {
      const list = await listGoals(store, caller, status);
      return answer(`${String(list.goals.length)} Goals.`, list);
    },
  );

  server.registerTool(
    "manage_goal",
    {
      description: tools.manage_goal.description,
      inputSchema: tools.manage_goal.input,
      outputSchema: tools.manage_goal.output,
      annotations: { idempotentHint: true },
    },
    async (input) => {
      const command = GoalCommand.safeParse(input);
      if (!command.success) {
        return failed(
          input.action === "add"
            ? "To add, send title, area, every_day and minutes."
            : `To ${input.action}, send goal_id.`,
        );
      }
      try {
        const goal = await runGoal(store, caller, input.idempotency_key, command.data);
        return answer(`${goal.title}: ${goal.status}.`, goal);
      } catch (error) {
        if (isRefusal(error)) return failed(error.message);
        throw error;
      }
    },
  );

  server.registerTool(
    "ingest_signals",
    {
      description: tools.ingest_signals.description,
      inputSchema: tools.ingest_signals.input,
      outputSchema: tools.ingest_signals.output,
      annotations: { idempotentHint: true },
    },
    async ({ idempotency_key, signals }) => {
      try {
        const ingested = await ingestSignals(store, caller, idempotency_key, signals);
        return answer(`Stored ${String(ingested.count)} Signals.`, ingested);
      } catch (error) {
        if (isRefusal(error)) return failed(error.message);
        throw error;
      }
    },
  );

  server.registerTool(
    "get_progress",
    {
      description: tools.get_progress.description,
      inputSchema: tools.get_progress.input,
      outputSchema: tools.get_progress.output,
      annotations: { readOnlyHint: true },
    },
    async ({ day }) => {
      const progress = await getProgress(store, caller, day);
      const line = progress.areas
        .map((a) => `${a.area} ${a.daily_score === null ? "no data" : String(a.daily_score)}`)
        .join(", ");
      return answer(`${progress.day}: ${line}.`, progress);
    },
  );

  server.registerTool(
    "undo",
    {
      description: tools.undo.description,
      inputSchema: tools.undo.input,
      outputSchema: tools.undo.output,
      annotations: { idempotentHint: true, destructiveHint: true },
    },
    async ({ idempotency_key, undo_key }) => {
      try {
        const group = await groupOfKey(store, caller, undo_key);
        const undone = await undoGroup(store, caller, idempotency_key, GroupId.parse(group));
        return answer(`Reversed ${String(undone.undone)} changes.`, undone);
      } catch (error) {
        if (isRefusal(error)) return failed(error.message);
        throw error;
      }
    },
  );

  return server;
};

export const handleMcp = (store: Store) => async (c: Context<Env>) => {
  const server = serverFor(store, c.get("caller"));
  const transport = new StreamableHTTPTransport({ enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(c);
};
