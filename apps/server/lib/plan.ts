import { countsTowardScore } from "@upbloom/contract";
import { Day, Todo, type TodoCommand, TodoId, TodoList } from "@upbloom/contract/plan";
import { isDone } from "@upbloom/core/plan";
import { asUser, type DB, type UserTx } from "@upbloom/db";
import type { Selectable } from "kysely";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import { requireGrant } from "./grants.ts";
import { NotFound, once, today } from "./write.ts";

type Add = Extract<TodoCommand, { action: "add" }>;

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

export const listTodos = (store: Store, caller: Caller, day: Day | undefined): Promise<TodoList> =>
  asUser(store.db, caller.claims, async (tx, userId) => {
    const listDay = day ?? (await today(tx, userId, new Date()));
    const rows = await tx
      .selectFrom("todos")
      .selectAll()
      .where("day", "=", listDay)
      .where("removed_at", "is", null)
      .orderBy("created_at")
      .execute();
    return TodoList.parse({ day: listDay, todos: await withCompletions(tx, rows) });
  });

const getTodo = (store: Store, caller: Caller, id: TodoId): Promise<Todo> =>
  asUser(store.db, caller.claims, async (tx) => {
    const rows = await tx
      .selectFrom("todos")
      .selectAll()
      .where("id", "=", id)
      .where("removed_at", "is", null)
      .execute();
    const [todo] = await withCompletions(tx, rows);
    if (todo === undefined) throw new NotFound(`No To-do ${id}`);
    return todo;
  });

export const addTodo = async (
  store: Store,
  caller: Caller,
  opKey: string,
  add: Omit<Add, "action">,
) => {
  const id = await once(store, caller, opKey, async (tx, userId) => {
    await requireGrant(tx, caller, "add_todos");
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
  return getTodo(store, caller, TodoId.parse(id));
};

export const completeTodo = async (store: Store, caller: Caller, opKey: string, todoId: TodoId) => {
  await once(store, caller, opKey, async (tx, userId) => {
    const todo = await tx
      .selectFrom("todos")
      .select("day")
      .where("id", "=", todoId)
      .where("removed_at", "is", null)
      .executeTakeFirst();
    if (todo === undefined) throw new NotFound(`No To-do ${todoId}`);
    await requireGrant(tx, caller, "add_todos");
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
    return {
      targetId: todoId,
      action: added === undefined ? null : "todo.completed",
      scoreDays: countsTowardScore(caller.provenance) ? [Day.parse(todo.day)] : [],
    };
  });
  return getTodo(store, caller, todoId);
};

export const run = (
  store: Store,
  caller: Caller,
  opKey: string,
  command: TodoCommand,
): Promise<Todo> => {
  switch (command.action) {
    case "add":
      return addTodo(store, caller, opKey, command);
    case "complete":
      return completeTodo(store, caller, opKey, command.todo_id);
    default: {
      const unhandled: never = command;
      return unhandled;
    }
  }
};
