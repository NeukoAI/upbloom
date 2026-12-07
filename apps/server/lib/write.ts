import { randomUUID } from "node:crypto";
import type { UserId } from "@upbloom/contract";
import type { Action } from "@upbloom/contract/changes";
import type { Day } from "@upbloom/contract/plan";
import { dayIn } from "@upbloom/core/plan";
import { asUser, type UserTx } from "@upbloom/db";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";

export class NotFound extends Error {}
export class Conflict extends Error {}
export class Forbidden extends Error {}

export const today = async (tx: UserTx, userId: UserId, now: Date): Promise<Day> => {
  const { timezone } = await tx
    .selectFrom("users")
    .select("timezone")
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
  return dayIn(timezone, now);
};

interface Entry {
  readonly targetId: string;
  readonly action: Action;
}

interface Write {
  readonly targetId: string;
  readonly action: Action | null;
  readonly also?: readonly Entry[];
  readonly scoreDays?: readonly Day[];
}

const isOpKeyConflict = (error: unknown): boolean =>
  error instanceof Error &&
  "constraint" in error &&
  error.constraint === "activity_log_user_id_op_key_key";

export const once = async (
  store: Store,
  caller: Caller,
  opKey: string,
  write: (tx: UserTx, userId: UserId) => Promise<Write>,
): Promise<string> => {
  const attempt = () =>
    asUser(store.db, caller.claims, async (tx, userId) => {
      const key = `${caller.actor}:${opKey}`;
      const prior = await tx
        .selectFrom("activity_log")
        .select("target_id")
        .where("op_key", "=", key)
        .executeTakeFirst();
      if (prior !== undefined) return { targetId: prior.target_id, userId, scoreDays: [] };
      const { targetId, action, also = [], scoreDays = [] } = await write(tx, userId);
      if (action !== null) {
        const groupId = randomUUID();
        const entries = [{ targetId, action }, ...also];
        await tx
          .insertInto("activity_log")
          .values(
            entries.map((entry, n) => ({
              user_id: userId,
              group_id: groupId,
              op_key: n === 0 ? key : `#${String(n)}:${key}`,
              actor: caller.actor,
              provenance: caller.provenance,
              action: entry.action,
              target_id: entry.targetId,
            })),
          )
          .execute();
      }
      return { targetId, userId, scoreDays: action === null ? [] : scoreDays };
    });
  const written = await attempt().catch((error: unknown) => {
    if (isOpKeyConflict(error)) return attempt();
    throw error;
  });
  if (written.scoreDays.length > 0) await store.queue.score(written.userId, written.scoreDays);
  return written.targetId;
};
