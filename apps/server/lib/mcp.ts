import { StreamableHTTPTransport } from "@hono/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { tools } from "@upbloom/contract/api";
import { GoalCommand, TodoCommand } from "@upbloom/contract/plan";
import type { Db } from "@upbloom/db";
import type { Context } from "hono";
import type { Caller } from "../auth.ts";
import type { Env } from "./http.ts";
import { listTodos, run } from "./plan.ts";
import { listGoals, runGoal } from "./goals.ts";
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

const serverFor = (db: Db, caller: Caller) => {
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
      const list = await listTodos(db, caller, day);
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
        const todo = await run(db, caller, input.idempotency_key, command.data);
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
      const list = await listGoals(db, caller, status);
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
        const goal = await runGoal(db, caller, input.idempotency_key, command.data);
        return answer(`${goal.title}: ${goal.status}.`, goal);
      } catch (error) {
        if (isRefusal(error)) return failed(error.message);
        throw error;
      }
    },
  );

  return server;
};

export const handleMcp = (db: Db) => async (c: Context<Env>) => {
  const server = serverFor(db, c.get("caller"));
  const transport = new StreamableHTTPTransport({ enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(c);
};
