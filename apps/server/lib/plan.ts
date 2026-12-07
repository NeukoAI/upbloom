import { randomUUID } from "node:crypto";
import type { UserId } from "@upbloom/contract";
import type { Action } from "@upbloom/contract/changes";
import { type Day, Todo, type TodoCommand, TodoId, TodoList } from "@upbloom/contract/plan";
import { dayIn, isDone } from "@upbloom/core/plan";
import { asUser, type DB, type Db, type UserTx } from "@upbloom/db";
import type { Selectable } from "kysely";
import type { Caller } from "../auth.ts";

export class NotFound extends Error {}

type Add = Extract<TodoCommand, { action: "add" }>;

const today = async (tx: UserTx, userId: UserId, now: Date): Promise<Day> => {
  const { timezone } = await tx
    .selectFrom("users")
    .select("timezone")
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
  return dayIn(timezone, now);
};

const withCompletions = async (tx: UserTx, rows: readonly Selectable<DB["todos"]>[]) => {
  const completions =
    rows.length === 0
      ? []
      : await tx
          .selectFrom("completions")
          .selectAll()
          .where(
            "todo_id",
            "in",
            rows.map((r) => r.id),
          )
          .orderBy("created_at")
          .execute();
  return rows.map((row) => {
    const mine = completions.filter((c) => c.todo_id === row.id);
    return Todo.parse({
      id: row.id,
      title: row.title,
      area: row.area,
      day: row.day,
      added_by: row.provenance,
      done: isDone(mine.map((c) => ({ undoneAt: c.undone_at }))),
      completions: mine
        .filter((c) => c.undone_at === null)
        .map((c) => ({ by: c.provenance, actor: c.actor, at: c.created_at.toISOString() })),
    });
  });
};

export const listTodos = (db: Db, caller: Caller, day: Day | undefined): Promise<TodoList> =>
  asUser(db, caller.claims, async (tx, userId) => {
    const listDay = day ?? (await today(tx, userId, new Date()));
    const rows = await tx
      .selectFrom("todos")
      .selectAll()
      .where("day", "=", listDay)
      .orderBy("created_at")
      .execute();
    return TodoList.parse({ day: listDay, todos: await withCompletions(tx, rows) });
  });

const getTodo = (db: Db, caller: Caller, id: TodoId): Promise<Todo> =>
  asUser(db, caller.claims, async (tx) => {
    const rows = await tx.selectFrom("todos").selectAll().where("id", "=", id).execute();
    const [todo] = await withCompletions(tx, rows);
    if (todo === undefined) throw new NotFound(`No To-do ${id}`);
    return todo;
  });

interface Write {
  readonly targetId: string;
  readonly action: Action | null;
}

const isOpKeyConflict = (error: unknown): boolean =>
  error instanceof Error &&
  "constraint" in error &&
  error.constraint === "activity_log_user_id_op_key_key";

const once = async (
  db: Db,
  caller: Caller,
  opKey: string,
  write: (tx: UserTx, userId: UserId) => Promise<Write>,
): Promise<string> => {
  const attempt = () =>
    asUser(db, caller.claims, async (tx, userId) => {
      const key = `${caller.actor}:${opKey}`;
      const prior = await tx
        .selectFrom("activity_log")
        .select("target_id")
        .where("op_key", "=", key)
        .executeTakeFirst();
      if (prior !== undefined) return prior.target_id;
      const { targetId, action } = await write(tx, userId);
      if (action !== null) {
        await tx
          .insertInto("activity_log")
          .values({
            user_id: userId,
            group_id: randomUUID(),
            op_key: key,
            actor: caller.actor,
            provenance: caller.provenance,
            action,
            target_id: targetId,
          })
          .execute();
      }
      return targetId;
    });
  try {
    return await attempt();
  } catch (error) {
    if (isOpKeyConflict(error)) return attempt();
    throw error;
  }
};

export const addTodo = async (db: Db, caller: Caller, opKey: string, add: Omit<Add, "action">) => {
  const id = await once(db, caller, opKey, async (tx, userId) => {
    const todo = await tx
      .insertInto("todos")
      .values({
        user_id: userId,
        title: add.title,
        area: add.area,
        day: add.day ?? (await today(tx, userId, new Date())),
        created_by: caller.actor,
        provenance: caller.provenance,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { targetId: todo.id, action: "todo.added" };
  });
  return getTodo(db, caller, TodoId.parse(id));
};

export const completeTodo = async (db: Db, caller: Caller, opKey: string, todoId: TodoId) => {
  await once(db, caller, opKey, async (tx, userId) => {
    const todo = await tx
      .selectFrom("todos")
      .select("id")
      .where("id", "=", todoId)
      .executeTakeFirst();
    if (todo === undefined) throw new NotFound(`No To-do ${todoId}`);
    const added = await tx
      .insertInto("completions")
      .values({
        user_id: userId,
        todo_id: todoId,
        actor: caller.actor,
        provenance: caller.provenance,
      })
      .onConflict((oc) =>
        oc.columns(["user_id", "todo_id", "actor"]).where("undone_at", "is", null).doNothing(),
      )
      .returning("id")
      .executeTakeFirst();
    return { targetId: todoId, action: added === undefined ? null : "todo.completed" };
  });
  return getTodo(db, caller, todoId);
};

export const run = (db: Db, caller: Caller, opKey: string, command: TodoCommand): Promise<Todo> => {
  switch (command.action) {
    case "add":
      return addTodo(db, caller, opKey, command);
    case "complete":
      return completeTodo(db, caller, opKey, command.todo_id);
    default: {
      const unhandled: never = command;
      return unhandled;
    }
  }
};
