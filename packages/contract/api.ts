import { z } from "zod";
import { Changes, ChangesQuery } from "./changes.ts";
import {
  CompleteTodo,
  ManageTodoInput,
  NewTodo,
  Todo,
  TodoList,
  TodoListQuery,
  TodoParams,
} from "./plan.ts";

export const ErrorCode = z.enum(["unauthorized", "not_found", "invalid_request", "internal"]);
export type ErrorCode = z.infer<typeof ErrorCode>;

export const ErrorBody = z
  .object({ error: z.object({ code: ErrorCode, message: z.string() }) })
  .meta({ id: "ErrorBody" });
export type ErrorBody = z.infer<typeof ErrorBody>;

export const routes = {
  listTodos: {
    method: "get",
    path: "/v1/todos",
    summary: "List the To-dos for one day. Defaults to today.",
    query: TodoListQuery,
    response: TodoList,
  },
  addTodo: {
    method: "post",
    path: "/v1/todos",
    summary: "Add a To-do.",
    body: NewTodo,
    response: Todo,
  },
  completeTodo: {
    method: "post",
    path: "/v1/todos/{todo_id}/completions",
    summary: "Mark a To-do done.",
    params: TodoParams,
    body: CompleteTodo,
    response: Todo,
  },
  changes: {
    method: "get",
    path: "/v1/changes",
    summary: "Which views changed since a cursor.",
    query: ChangesQuery,
    response: Changes,
  },
} as const;

// MCP needs an object at the top of each schema, so outputs drop the registry id that makes a $ref.
export const tools = {
  list_todos: {
    description:
      "List the person's To-dos for one day, with who completed each. Defaults to today.",
    input: TodoListQuery,
    output: z.object(TodoList.shape),
  },
  manage_todo: {
    description:
      "Add a To-do, or mark one done. Your completion shows as Agent says until the person or a Source backs it.",
    input: ManageTodoInput,
    output: z.object(Todo.shape),
  },
} as const;
