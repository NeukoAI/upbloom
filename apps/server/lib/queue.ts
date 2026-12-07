import type { UserId } from "@upbloom/contract";
import type { Day } from "@upbloom/contract/plan";
import type { Db } from "@upbloom/db";
import type { WorkerUtils } from "graphile-worker";
import { z } from "zod";

export const ScoreJob = z.object({ user_id: z.uuid(), day: z.iso.date() });

/** One key per job and its target, so writes that land before it runs share one run. */
export const jobKey = (task: string, ...parts: readonly string[]): string =>
  [task, ...parts].join(":");

export interface Queue {
  readonly score: (userId: UserId, days: readonly Day[]) => Promise<void>;
}

export interface Store {
  readonly db: Db;
  readonly queue: Queue;
}

export const graphileQueue = (utils: WorkerUtils): Queue => ({
  score: async (userId, days) => {
    for (const day of new Set(days)) {
      await utils.addJob("score", ScoreJob.parse({ user_id: userId, day }), {
        jobKey: jobKey("score", userId, day),
      });
    }
  },
});
