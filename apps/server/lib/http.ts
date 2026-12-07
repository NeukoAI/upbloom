import { sValidator } from "@hono/standard-validator";
import { type ErrorBody, type ErrorCode, routes } from "@upbloom/contract/api";
import type { Db } from "@upbloom/db";
import { type Context, Hono } from "hono";
import type { Caller } from "../auth.ts";
import { changesSince } from "./changes.ts";
import { addGoal, changeGoal, listGoals } from "./goals.ts";
import { addTodo, completeTodo, listTodos } from "./plan.ts";

export interface Env {
  Variables: { caller: Caller };
}

export const errorBody = (code: ErrorCode, message: string): ErrorBody => ({
  error: { code, message },
});

const honoPath = (path: string) => path.replace(/\{(\w+)\}/g, ":$1");

const rejectInvalid = (
  result: { success: boolean; error?: readonly { message: string }[] },
  c: Context,
) => {
  if (!result.success) {
    const message = result.error?.map((issue) => issue.message).join("; ") ?? "Invalid request";
    return c.json(errorBody("invalid_request", message), 400);
  }
  return undefined;
};

export const v1 = (db: Db) =>
  new Hono<Env>()
    .get(
      honoPath(routes.listTodos.path),
      sValidator("query", routes.listTodos.query, rejectInvalid),
      async (c) => c.json(await listTodos(db, c.get("caller"), c.req.valid("query").day)),
    )
    .post(
      honoPath(routes.addTodo.path),
      sValidator("json", routes.addTodo.body, rejectInvalid),
      async (c) => {
        const { op_id, ...add } = c.req.valid("json");
        return c.json(await addTodo(db, c.get("caller"), op_id, add));
      },
    )
    .post(
      honoPath(routes.completeTodo.path),
      sValidator("param", routes.completeTodo.params, rejectInvalid),
      sValidator("json", routes.completeTodo.body, rejectInvalid),
      async (c) =>
        c.json(
          await completeTodo(
            db,
            c.get("caller"),
            c.req.valid("json").op_id,
            c.req.valid("param").todo_id,
          ),
        ),
    )
    .get(
      honoPath(routes.listGoals.path),
      sValidator("query", routes.listGoals.query, rejectInvalid),
      async (c) => c.json(await listGoals(db, c.get("caller"), c.req.valid("query").status)),
    )
    .post(
      honoPath(routes.addGoal.path),
      sValidator("json", routes.addGoal.body, rejectInvalid),
      async (c) => {
        const { op_id, ...add } = c.req.valid("json");
        return c.json(await addGoal(db, c.get("caller"), op_id, add));
      },
    )
    .post(
      honoPath(routes.changeGoal.path),
      sValidator("param", routes.changeGoal.params, rejectInvalid),
      sValidator("json", routes.changeGoal.body, rejectInvalid),
      async (c) => {
        const { op_id, action, replace_goal_id } = c.req.valid("json");
        return c.json(
          await changeGoal(
            db,
            c.get("caller"),
            op_id,
            c.req.valid("param").goal_id,
            action,
            replace_goal_id,
          ),
        );
      },
    )
    .get(
      honoPath(routes.changes.path),
      sValidator("query", routes.changes.query, rejectInvalid),
      async (c) =>
        c.json(await changesSince(db, c.get("caller"), c.req.valid("query").after ?? "0")),
    );
