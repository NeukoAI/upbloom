import { StreamableHTTPTransport } from "@hono/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { tools } from "@upbloom/contract/api";
import { TodoCommand } from "@upbloom/contract/plan";
import type { Db } from "@upbloom/db";
import type { Context } from "hono";
import type { Caller } from "../auth.ts";
import type { Env } from "./http.ts";
import { listTodos, NotFound, run } from "./plan.ts";

const failed = (message: string) => ({
  isError: true,
  content: [{ type: "text" as const, text: message }],
});

const answer = <T extends object>(summary: string, result: T) => ({
  content: [{ type: "text" as const, text: summary }],
  structuredContent: { ...result },
});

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
        if (error instanceof NotFound) return failed(error.message);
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
