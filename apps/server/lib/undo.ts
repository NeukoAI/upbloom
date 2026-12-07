import type { UserId } from "@upbloom/contract";
import { ActivityList, type GroupId, type Undone } from "@upbloom/contract/activity";
import { Action } from "@upbloom/contract/changes";
import { Day, GoalStatus } from "@upbloom/contract/plan";
import { dayIn, reversalOf } from "@upbloom/core/plan";
import { asUser, type UserTx } from "@upbloom/db";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import { Conflict, type Entry, Forbidden, NotFound, once } from "./write.ts";

const pageSize = 50;

export const listActivity = (store: Store, caller: Caller, before: string | undefined) =>
  asUser(store.db, caller.claims, async (tx) => {
    let query = tx
      .selectFrom("activity_log as a")
      .selectAll("a")
      .select((eb) =>
        eb
          .exists(
            eb.selectFrom("activity_log as u").select("u.id").whereRef("u.undoes", "=", "a.id"),
          )
          .as("undone"),
      )
      .orderBy("a.id", "desc")
      .limit(pageSize);
    if (before !== undefined) query = query.where("a.id", "<", before);
    const rows = await query.execute();
    return ActivityList.parse({
      entries: rows.map((row) => ({
        id: row.id,
        group_id: row.group_id,
        actor: row.actor,
        by: row.provenance,
        action: row.action,
        target_id: row.target_id,
        at: row.created_at.toISOString(),
        undoes: row.undoes,
        undone: row.undone,
      })),
    });
  });

interface Logged {
  readonly id: string;
  readonly action: Action;
  readonly actor: string;
  readonly targetId: string;
  readonly prior: string | null;
  readonly at: Date;
}

const reverse = async (tx: UserTx, userId: UserId, entry: Logged): Promise<Day[]> => {
  const reversal = reversalOf(entry.action);
  const now = new Date();
  switch (reversal.kind) {
    case "remove_todo": {
      const todo = await tx
        .updateTable("todos")
        .set({ removed_at: now })
        .where("id", "=", entry.targetId)
        .where("removed_at", "is", null)
        .returning("day")
        .executeTakeFirst();
      return todo === undefined ? [] : [Day.parse(todo.day)];
    }
    case "withdraw_completion": {
      await tx
        .updateTable("completions")
        .set({ undone_at: now })
        .where("todo_id", "=", entry.targetId)
        .where("actor", "=", entry.actor)
        .where("undone_at", "is", null)
        .execute();
      const todo = await tx
        .selectFrom("todos")
        .select("day")
        .where("id", "=", entry.targetId)
        .executeTakeFirstOrThrow();
      return [Day.parse(todo.day)];
    }
    case "remove_goal":
      await tx
        .updateTable("goals")
        .set({ removed_at: now })
        .where("id", "=", entry.targetId)
        .execute();
      return [];
    case "restore_goal": {
      const restored = await tx
        .updateTable("goals")
        .set({ status: GoalStatus.parse(entry.prior), status_at: now })
        .where("id", "=", entry.targetId)
        .where("status", "=", reversal.expect)
        .where("removed_at", "is", null)
        .returning("id")
        .executeTakeFirst();
      if (restored === undefined)
        throw new Conflict("That Goal has changed since. Change it directly.");
      if (reversal.expect !== "done") return [];
      const { timezone } = await tx
        .selectFrom("users")
        .select("timezone")
        .where("id", "=", userId)
        .executeTakeFirstOrThrow();
      return [dayIn(timezone, entry.at)];
    }
    case "none":
      throw new Conflict(reversal.reason);
    default: {
      const unhandled: never = reversal;
      return unhandled;
    }
  }
};

export const undoGroup = async (
  store: Store,
  caller: Caller,
  opKey: string,
  groupId: GroupId,
): Promise<Undone> => {
  await once(store, caller, opKey, async (tx, userId) => {
    const rows = await tx
      .selectFrom("activity_log")
      .select(["id", "action", "actor", "target_id", "prior", "created_at"])
      .where("group_id", "=", groupId)
      .orderBy("id", "desc")
      .execute();
    if (rows.length === 0) throw new NotFound(`No changes in group ${groupId}`);
    if (caller.provenance === "agent_says" && rows.some((r) => r.actor !== caller.actor)) {
      throw new Forbidden("An Agent can undo only its own changes.");
    }
    const already = await tx
      .selectFrom("activity_log")
      .select("id")
      .where(
        "undoes",
        "in",
        rows.map((r) => r.id),
      )
      .executeTakeFirst();
    if (already !== undefined) return { targetId: groupId, action: null };

    const entries: Entry[] = [];
    const scoreDays: Day[] = [];
    for (const row of rows) {
      const entry = {
        id: row.id,
        action: Action.parse(row.action),
        actor: row.actor,
        targetId: row.target_id,
        prior: row.prior,
        at: row.created_at,
      };
      scoreDays.push(...(await reverse(tx, userId, entry)));
      entries.push({ targetId: entry.targetId, action: "undone", undoes: entry.id });
    }
    const [first, ...also] = entries;
    if (first === undefined) return { targetId: groupId, action: null };
    return { ...first, also, scoreDays };
  });
  return asUser(store.db, caller.claims, async (tx) => {
    const mine = await tx
      .selectFrom("activity_log as u")
      .innerJoin("activity_log as g", "g.group_id", "u.group_id")
      .select((eb) => eb.fn.countAll<string>().as("n"))
      .where("u.op_key", "=", `${caller.actor}:${opKey}`)
      .executeTakeFirst();
    return { undone: Number(mine?.n ?? 0) };
  });
};

export const groupOfKey = (store: Store, caller: Caller, key: string) =>
  asUser(store.db, caller.claims, async (tx) => {
    const row = await tx
      .selectFrom("activity_log")
      .select("group_id")
      .where("op_key", "=", `${caller.actor}:${key}`)
      .executeTakeFirst();
    if (row === undefined) throw new NotFound(`You made no change with the key ${key}.`);
    return row.group_id;
  });
