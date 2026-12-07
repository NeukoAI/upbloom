import { Action, type Changes } from "@upbloom/contract/changes";
import { staleViews } from "@upbloom/core/changes";
import { asUser } from "@upbloom/db";
import type { Caller } from "../auth.ts";
import type { Store } from "./queue.ts";

const pageSize = 1000;

export const changesSince = (store: Store, caller: Caller, after: string): Promise<Changes> =>
  asUser(store.db, caller.claims, async (tx) => {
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
