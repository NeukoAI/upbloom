import { randomUUID } from "node:crypto";
import { Area, type UserId } from "@upbloom/contract";
import { Day } from "@upbloom/contract/plan";
import { SignalKind } from "@upbloom/contract/progress";
import { areaOf, bonus, dailyScore, daysBefore } from "@upbloom/core/progress";
import type { Db } from "@upbloom/db";
import { sql } from "kysely";

const counted = ["you", "verified"];

/** Recomputes one person's Daily scores for one day. Running it again changes nothing. */
export const scoreDay = (db: Db, userId: UserId, day: Day): Promise<void> =>
  db.transaction().execute(async (tx) => {
    const signals = await tx
      .selectFrom("signals")
      .select(["kind", "day", "value"])
      .where("user_id", "=", userId)
      .where("provenance", "in", counted)
      .where("day", ">=", daysBefore(day, 30))
      .where("day", "<=", day)
      .execute();
    const todosDone = await tx
      .selectFrom("todos")
      .select(["todos.id", "todos.area"])
      .distinct()
      .innerJoin("completions", "completions.todo_id", "todos.id")
      .where("todos.user_id", "=", userId)
      .where("todos.day", "=", day)
      .where("todos.removed_at", "is", null)
      .where("completions.undone_at", "is", null)
      .where("completions.provenance", "in", counted)
      .execute();
    const goalsFinished = await tx
      .selectFrom("goals")
      .innerJoin("users", "users.id", "goals.user_id")
      .select("goals.area")
      .where("goals.user_id", "=", userId)
      .where("goals.status", "=", "done")
      .where("goals.removed_at", "is", null)
      .where(sql<string>`(goals.status_at at time zone users.timezone)::date`, "=", day)
      .execute();
    const earlier = await tx
      .selectFrom("daily_scores")
      .select(["area", "score", "thin"])
      .where("user_id", "=", userId)
      .where("day", "=", day)
      .execute();

    const parsed = signals.map((s) => ({
      kind: SignalKind.parse(s.kind),
      day: Day.parse(s.day),
      value: s.value,
    }));
    const changed = Area.options.flatMap((area) => {
      const points =
        bonus.todoDone * todosDone.filter((t) => t.area === area).length +
        bonus.goalFinished * goalsFinished.filter((g) => g.area === area).length;
      const scored = dailyScore(
        area,
        day,
        parsed.filter((s) => areaOf(s.kind) === area),
        points,
      );
      const before = earlier.find((row) => row.area === area);
      const same =
        before === undefined
          ? scored.score === null
          : before.score === scored.score && before.thin === scored.thin;
      return same ? [] : [{ user_id: userId, area, day, ...scored }];
    });
    if (changed.length === 0) return;

    await tx
      .insertInto("daily_scores")
      .values(changed)
      .onConflict((oc) =>
        oc.columns(["user_id", "area", "day"]).doUpdateSet((eb) => ({
          score: eb.ref("excluded.score"),
          thin: eb.ref("excluded.thin"),
          computed_at: new Date(),
        })),
      )
      .execute();
    await tx
      .insertInto("activity_log")
      .values({
        user_id: userId,
        group_id: randomUUID(),
        op_key: `upbloom:score:${day}:${randomUUID()}`,
        actor: "upbloom",
        provenance: "verified",
        action: "progress.scored",
        target_id: userId,
      })
      .execute();
  });
