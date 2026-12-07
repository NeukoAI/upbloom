import { sValidator } from "@hono/standard-validator";
import { type ErrorBody, type ErrorCode, routes } from "@upbloom/contract/api";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import { changesSince } from "./changes.ts";
import { addGoal, changeGoal, listGoals } from "./goals.ts";
import {
  calendarChanged,
  connectGoogle,
  listConnectors,
  listEvents,
  turnOff,
} from "./connectors.ts";
import { changeGrant, listAgents } from "./grants.ts";
import { ingestSignals } from "./ingest.ts";
import { addTodo, completeTodo, listTodos } from "./plan.ts";
import { getProgress } from "./progress.ts";
import { listActivity, undoGroup } from "./undo.ts";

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

export const v1 = (store: Store) =>
  new Hono<Env>()
    .get(
      honoPath(routes.listTodos.path),
      sValidator("query", routes.listTodos.query, rejectInvalid),
      async (c) => c.json(await listTodos(store, c.get("caller"), c.req.valid("query").day)),
    )
    .post(
      honoPath(routes.addTodo.path),
      sValidator("json", routes.addTodo.body, rejectInvalid),
      async (c) => {
        const { op_id, ...add } = c.req.valid("json");
        return c.json(await addTodo(store, c.get("caller"), op_id, add));
      },
    )
    .post(
      honoPath(routes.completeTodo.path),
      sValidator("param", routes.completeTodo.params, rejectInvalid),
      sValidator("json", routes.completeTodo.body, rejectInvalid),
      async (c) =>
        c.json(
          await completeTodo(
            store,
            c.get("caller"),
            c.req.valid("json").op_id,
            c.req.valid("param").todo_id,
          ),
        ),
    )
    .get(
      honoPath(routes.listGoals.path),
      sValidator("query", routes.listGoals.query, rejectInvalid),
      async (c) => c.json(await listGoals(store, c.get("caller"), c.req.valid("query").status)),
    )
    .post(
      honoPath(routes.addGoal.path),
      sValidator("json", routes.addGoal.body, rejectInvalid),
      async (c) => {
        const { op_id, ...add } = c.req.valid("json");
        return c.json(await addGoal(store, c.get("caller"), op_id, add));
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
            store,
            c.get("caller"),
            op_id,
            c.req.valid("param").goal_id,
            action,
            replace_goal_id,
          ),
        );
      },
    )
    .post(
      honoPath(routes.addSignals.path),
      sValidator("json", routes.addSignals.body, rejectInvalid),
      async (c) => {
        const { op_id, signals } = c.req.valid("json");
        return c.json(await ingestSignals(store, c.get("caller"), op_id, signals));
      },
    )
    .get(
      honoPath(routes.getProgress.path),
      sValidator("query", routes.getProgress.query, rejectInvalid),
      async (c) => c.json(await getProgress(store, c.get("caller"), c.req.valid("query").day)),
    )
    .get(
      honoPath(routes.listActivity.path),
      sValidator("query", routes.listActivity.query, rejectInvalid),
      async (c) => c.json(await listActivity(store, c.get("caller"), c.req.valid("query").before)),
    )
    .post(
      honoPath(routes.undo.path),
      sValidator("json", routes.undo.body, rejectInvalid),
      async (c) => {
        const { op_id, group_id } = c.req.valid("json");
        return c.json(await undoGroup(store, c.get("caller"), op_id, group_id));
      },
    )
    .get(honoPath(routes.listAgents.path), async (c) =>
      c.json(await listAgents(store, c.get("caller"))),
    )
    .post(
      honoPath(routes.changeGrant.path),
      sValidator("param", routes.changeGrant.params, rejectInvalid),
      sValidator("json", routes.changeGrant.body, rejectInvalid),
      async (c) => {
        const { op_id, ...change } = c.req.valid("json");
        return c.json(
          await changeGrant(store, c.get("caller"), op_id, c.req.valid("param").agent, change),
        );
      },
    )
    .get(honoPath(routes.listConnectors.path), async (c) =>
      c.json(await listConnectors(store, c.get("caller"))),
    )
    .post(
      honoPath(routes.connectGoogle.path),
      sValidator("json", routes.connectGoogle.body, rejectInvalid),
      async (c) => {
        const { op_id, server_auth_code, redirect_uri } = c.req.valid("json");
        return c.json(
          await connectGoogle(store, c.get("caller"), op_id, server_auth_code, redirect_uri),
        );
      },
    )
    .post(
      honoPath(routes.turnOffConnector.path),
      sValidator("param", routes.turnOffConnector.params, rejectInvalid),
      sValidator("json", routes.turnOffConnector.body, rejectInvalid),
      async (c) =>
        c.json(
          await turnOff(
            store,
            c.get("caller"),
            c.req.valid("json").op_id,
            c.req.valid("param").source,
          ),
        ),
    )
    .get(
      honoPath(routes.listEvents.path),
      sValidator("query", routes.listEvents.query, rejectInvalid),
      async (c) => c.json(await listEvents(store, c.get("caller"), c.req.valid("query").day)),
    )
    .get(
      honoPath(routes.changes.path),
      sValidator("query", routes.changes.query, rejectInvalid),
      async (c) =>
        c.json(await changesSince(store, c.get("caller"), c.req.valid("query").after ?? "0")),
    );

const GoogleNotice = z.object({
  "x-goog-channel-token": z.string().max(500),
  "x-goog-resource-state": z.string().max(50),
});

export const webhooks = (store: Store) =>
  new Hono().post(
    "/webhooks/google-calendar",
    sValidator("header", GoogleNotice, (result, c) =>
      result.success ? undefined : c.body(null, 400),
    ),
    async (c) => {
      const notice = c.req.valid("header");
      const known = await calendarChanged(
        store,
        notice["x-goog-channel-token"],
        notice["x-goog-resource-state"],
      );
      return c.body(null, known ? 204 : 404);
    },
  );
