import type { UserId } from "@upbloom/contract";
import {
  Goal,
  type GoalAction,
  type GoalCommand,
  GoalId,
  GoalList,
  GoalStatus,
} from "@upbloom/contract/plan";
import { goalActionLogged, isHabit, nextStatus, roomFor } from "@upbloom/core/plan";
import { asUser, type DB, type UserTx } from "@upbloom/db";
import { sql, type Selectable } from "kysely";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";
import { requireGrant } from "./grants.ts";
import { Conflict, Forbidden, NotFound, once, today } from "./write.ts";

type Add = Omit<Extract<GoalCommand, { action: "add" }>, "action">;

const toGoal = (row: Selectable<DB["goals"]>): Goal =>
  Goal.parse({
    id: row.id,
    title: row.title,
    area: row.area,
    habit: row.habit,
    status: row.status,
    added_by: row.provenance,
  });

export const listGoals = (store: Store, caller: Caller, status: GoalStatus | undefined) =>
  asUser(store.db, caller.claims, async (tx) => {
    let query = tx
      .selectFrom("goals")
      .selectAll()
      .where("removed_at", "is", null)
      .orderBy("created_at");
    if (status !== undefined) query = query.where("status", "=", status);
    return GoalList.parse({ goals: (await query.execute()).map(toGoal) });
  });

const getGoal = (store: Store, caller: Caller, id: GoalId): Promise<Goal> =>
  asUser(store.db, caller.claims, async (tx) => {
    const row = await tx
      .selectFrom("goals")
      .selectAll()
      .where("id", "=", id)
      .where("removed_at", "is", null)
      .executeTakeFirst();
    if (row === undefined) throw new NotFound(`No Goal ${id}`);
    return toGoal(row);
  });

const holdCap = async (tx: UserTx, userId: UserId) => {
  await sql`select pg_advisory_xact_lock(hashtextextended(${userId}, 0))`.execute(tx);
  return tx
    .selectFrom("goals")
    .select(["id", "habit"])
    .where("status", "=", "active")
    .where("removed_at", "is", null)
    .execute();
};

const makeRoom = async (
  tx: UserTx,
  userId: UserId,
  habit: boolean,
  replacing: GoalId | undefined,
) => {
  const room = roomFor(await holdCap(tx, userId), habit, replacing);
  if (!room.ok) throw new Conflict(room.reason);
  if (replacing === undefined) return [];
  await tx
    .updateTable("goals")
    .set({ status: "deferred", status_at: new Date() })
    .where("id", "=", replacing)
    .execute();
  return [{ targetId: replacing, action: "goal.deferred" as const, prior: "active" }];
};

export const addGoal = async (store: Store, caller: Caller, opKey: string, add: Add) => {
  const id = await once(store, caller, opKey, async (tx, userId) => {
    const habit = isHabit({ everyDay: add.every_day, minutes: add.minutes });
    const suggested = caller.provenance === "agent_says";
    if (suggested) await requireGrant(tx, caller, "add_todos");
    const also = suggested ? [] : await makeRoom(tx, userId, habit, add.replace_goal_id);
    const goal = await tx
      .insertInto("goals")
      .values({
        user_id: userId,
        title: add.title,
        area: add.area,
        habit,
        status: suggested ? "suggested" : "active",
        created_by: caller.actor,
        provenance: caller.provenance,
      })
      .returning("id")
      .executeTakeFirstOrThrow();
    return { targetId: goal.id, action: suggested ? "goal.suggested" : "goal.added", also };
  });
  return getGoal(store, caller, GoalId.parse(id));
};

export const changeGoal = async (
  store: Store,
  caller: Caller,
  opKey: string,
  goalId: GoalId,
  action: GoalAction,
  replacing: GoalId | undefined,
) => {
  if (caller.provenance === "agent_says") {
    throw new Forbidden("Only the person can change a Goal they already have.");
  }
  await once(store, caller, opKey, async (tx, userId) => {
    const goal = await tx
      .selectFrom("goals")
      .select(["status", "habit"])
      .where("id", "=", goalId)
      .where("removed_at", "is", null)
      .executeTakeFirst();
    if (goal === undefined) throw new NotFound(`No Goal ${goalId}`);
    const status = GoalStatus.parse(goal.status);
    const next = nextStatus(status, action);
    if (next === undefined) throw new Conflict(`A ${status} Goal cannot ${action}.`);
    const also = next === "active" ? await makeRoom(tx, userId, goal.habit, replacing) : [];
    await tx
      .updateTable("goals")
      .set({ status: next, status_at: new Date() })
      .where("id", "=", goalId)
      .execute();
    return {
      targetId: goalId,
      action: goalActionLogged(action),
      prior: status,
      also,
      scoreDays: next === "done" ? [await today(tx, userId, new Date())] : [],
    };
  });
  return getGoal(store, caller, goalId);
};

export const runGoal = (store: Store, caller: Caller, opKey: string, command: GoalCommand) => {
  if (command.action === "add") return addGoal(store, caller, opKey, command);
  return changeGoal(store, caller, opKey, command.goal_id, command.action, command.replace_goal_id);
};
