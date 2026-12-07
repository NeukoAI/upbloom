import { Action, type Changes } from "@upbloom/contract/changes";
import { staleViews } from "@upbloom/core/changes";
import { asUser, type Db } from "@upbloom/db";
import type { Caller } from "../auth.ts";

const pageSize = 1000;

export const changesSince = (db: Db, caller: Caller, after: string): Promise<Changes> =>
  asUser(db, caller.claims, async (tx) => {
    const entries = await tx
      .selectFrom("activity_log")
      .select(["id", "action"])
      .where("id", ">", after)
      .orderBy("id")
      .limit(pageSize)
      .execute();
    return {
      cursor: entries.at(-1)?.id ?? after,
      stale: staleViews(entries.map((entry) => Action.parse(entry.action))),
    };
  });
